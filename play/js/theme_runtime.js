/* Void Gambit - COMMON THEME RUNTIME (VG.ThemeRuntime). One shared module that every 3D theme / set uses, so a new set (Theme 3, 4 ...) gets the same lifecycle and the same performance
   rules for free. Theme 1 (Arcane Citadel, id "stone") is registered as a pass-through container and keeps its exact behaviour.

   ── 1. isolated theme container with an explicit lifecycle ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
     VG.ThemeRuntime.register('mytheme', {
       prepare(ctx)        -> optional Promise: load GLBs / textures before the switch (never blocks a running animation)
       mount(ctx, c)       -> build (once) + scene.add + set fog / grade; use c.own(obj) for everything the theme puts in the scene, c.onTick(fn(dt,t)) for per-frame work,
                              c.pool(opts) for particle pools, c.restore(fn) for anything that must be undone, c.perf = { throttle: { keys: [...] } } to opt in to skeleton throttling
       unmount(ctx, c)     -> optional: put global scene state back (fog, visibility, exposure)
       release(ctx, c)     -> optional: free theme-private GPU data that is not reachable from c.own() (shared caches, PMREM textures ...)
     })
     VG.ThemeRuntime.switchTheme(from, to, ctx, { activate })  : prepare(to) -> activate() -> mount(to) -> (caller rebuilds the pieces) -> dispose(from) -> warm(to)
     container.dispose(ctx): stops tickers + timers, runs unmount, removes every owned object from the scene and calls .dispose() on every geometry, material, texture, skeleton, instanced
       buffer and shadow map in it (three.js re-uploads lazily if the theme is mounted again), clears pools, restores the renderer settings. Net GPU memory after a full cycle = start.

   ── 2. CPU: skeleton / wind-bone throttling ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
     VG.ThemeRuntime.throttle(ch, cfg?) wraps a character's update(): a piece that is moving, turning, posing or reacting to a capture runs at the full frame rate (plus a short cool-down so
     its cloth settles); a stationary piece runs its cloth / wind chains and breathing at ~20 Hz, staggered so only a third of the idle pieces are solved on any one frame.
   ── 3. GPU: fill-rate, shadows, draw calls ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
     applyRenderer(): pixel ratio min(dpr, 1.5) (1.25 on mobile viewports), restored on dispose. configureSun(): one directional shadow caster, 1024 map. shadowAllowed(mesh): false for
     ink hulls, hair, tiny parts, points / sprites. mergeStatic(root): merges static meshes that share a material into one draw call. Skinned bodies share one skeleton per piece.
     createParticlePool(): ONE Points object (custom per-particle size / alpha shader) = every sparkle, dust puff and muzzle spark of a theme in a single draw call, no per-effect allocation.
   ── 4. zero-hitch first capture ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
     warm(): renderer.compile() on a hidden set of every effect material + one real frame with the pieces present, so no program compiles during the first capture.
   ── 5. debug ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
     ?perf=1 (or the _dbg.html harness) logs renderer.info (draw calls, triangles, geometries, textures, programs) per theme mount / dispose and every 3 s. VG.ThemeRuntime.stats() returns it. */
(function () {
  const VG = window.VG = window.VG || {}, T = window.THREE, qs = new URLSearchParams(location.search);
  const RT = VG.ThemeRuntime = { version: 1, containers: {}, current: null, frame: 0, fx: {} };
  /* mobile = touch-first device or a phone-sized viewport; evaluated when it is used (a window can be resized / rotated while a theme is mounted) */
  const isMobile = () => (window.matchMedia && matchMedia("(pointer: coarse)").matches) || Math.min(screen.width, screen.height) < 700 || window.innerWidth <= 820;
  const profile = RT.profile = { get mobile() { return isMobile(); }, get pixelRatioCap() { return isMobile() ? 1.25 : 1.5; }, shadowSize: 1024, idleEvery: 2, cooldown: 1.2, minSmallRadius: .035 };
  RT.debug = qs.has('perf') || /_dbg\.html$/.test(location.pathname);
  RT.flags = { noSkinMerge: qs.get('nomerge') === '1', noThrottle: qs.get('nothrottle') === '1' };   // A/B switches for debugging: ?nomerge=1 ?nothrottle=1
  const log = (...a) => { if (RT.debug) console.info('[VG.perf]', ...a); };

  /* ================================================================== disposal ================================================================== */
  const TEX = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'displacementMap', 'emissiveMap', 'envMap', 'gradientMap', 'lightMap', 'metalnessMap', 'normalMap', 'roughnessMap', 'specularMap', 'matcap'];
  function disposeMaterial(m, st) {
    if (!m || st.seen.has(m)) return; st.seen.add(m);
    if (!(st.keep && st.keep.has(m))) { TEX.forEach(k => { const t = m[k]; if (t && t.dispose && !st.seen.has(t) && !(st.keep && st.keep.has(t))) { st.seen.add(t); t.dispose(); st.textures++; } }); if (m.uniforms) for (const k in m.uniforms) { const t = m.uniforms[k] && m.uniforms[k].value; if (t && t.isTexture && !st.seen.has(t)) { st.seen.add(t); t.dispose(); st.textures++; } } m.dispose(); st.materials++; }
  }
  /* free the GPU side of everything under `root` (geometries, materials + their textures, skeleton bone textures, instance buffers, shadow maps). `keep` = Set of resources to leave alone. */
  RT.disposeTree = function (root, keep) {
    const st = { seen: new Set(), keep, geometries: 0, materials: 0, textures: 0, skeletons: 0 };
    root.traverse(o => {
      if (o.geometry && !st.seen.has(o.geometry) && !(keep && keep.has(o.geometry))) { st.seen.add(o.geometry); o.geometry.dispose(); st.geometries++; }
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => disposeMaterial(m, st));
      if (o.isSkinnedMesh && o.skeleton && !st.seen.has(o.skeleton)) { st.seen.add(o.skeleton); o.skeleton.dispose(); st.skeletons++; }
      if (o.isInstancedMesh && o.dispose) o.dispose();
      if (o.isLight && o.shadow && o.shadow.map) { o.shadow.map.dispose(); o.shadow.map = null; }
    });
    return st;
  };

  /* ================================================================== renderer + shadow policy ================================================================== */
  let rendSaved = null;
  RT.applyRenderer = function (ctx, cfg) {
    const r = ctx.renderer, S3 = VG.S3, cap = (cfg && cfg.pixelRatioCap) || profile.pixelRatioCap, pr = Math.min(window.devicePixelRatio || 1, cap), G = VG.gfx;
    if (!rendSaved) rendSaved = { pr: r.getPixelRatio(), base: G && G.base }; if (G) return G.setBase(cap);   // the graphics settings own the pixel ratio (quality / adaptive scale) if (Math.abs(r.getPixelRatio() - pr) < 1e-3) return pr;
    r.setPixelRatio(pr); if (ctx.composer) { ctx.composer.setPixelRatio(pr); if (S3) ctx.composer.setSize(S3.W, S3.H); if (ctx.bloom && S3) ctx.bloom.setSize(S3.W, S3.H); } return pr;
  };
  RT.restoreRenderer = function (ctx) {
    if (!rendSaved) return; const r = ctx.renderer, S3 = VG.S3, pr = rendSaved.pr, G = VG.gfx, b0 = rendSaved.base; rendSaved = null; if (G && b0) { G.setBase(b0); return; } if (Math.abs(r.getPixelRatio() - pr) < 1e-3) return;
    r.setPixelRatio(pr); if (ctx.composer) { ctx.composer.setPixelRatio(pr); if (S3) ctx.composer.setSize(S3.W, S3.H); if (ctx.bloom && S3) ctx.bloom.setSize(S3.W, S3.H); }
  };
  /* the theme's single shadow-casting directional light */
  RT.configureSun = function (light, o = {}) {
    const size = o.size || profile.shadowSize, sc = light.shadow.camera, ext = o.extent || 8; light.castShadow = o.enabled !== false;
    sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.near = o.near || 1; sc.far = o.far || 45; sc.updateProjectionMatrix(); light.shadow.mapSize.set(size, size); light.shadow.bias = o.bias == null ? -.0006 : o.bias; light.shadow.radius = o.radius == null ? 3 : o.radius;
  };
  const NO_SHADOW_MAT = /^(ink|hair|hair_hi|stubble|lash|brow|catch|pupil|eye_white|iris|mouth)(\.\d+)?$/;
  /* may this mesh cast a shadow? never: ink hulls, hair / lashes / eyes, tiny parts, points, sprites, lines */
  RT.shadowAllowed = function (mesh, matName) {
    if (!mesh.isMesh || mesh.isSprite || mesh.userData.ink || /^(ink|hair|lash|brow|eye)/i.test(mesh.name || '')) return false; if (matName && NO_SHADOW_MAT.test(matName)) return false;
    const g = mesh.geometry; if (g && !mesh.isSkinnedMesh) { if (!g.boundingSphere) g.computeBoundingSphere(); const s = mesh.scale; if (g.boundingSphere && g.boundingSphere.radius * Math.max(s.x, s.y, s.z) < profile.minSmallRadius) return false; } return true;
  };

  /* ================================================================== static geometry merge ================================================================== */
  /* Merge every static, opaque, single-material mesh under `root` that shares (material, castShadow, receiveShadow) into ONE mesh. Skips: skinned / instanced meshes, transparent materials,
     renderOrder != 0, anything under an `exclude` object (animated parts) or flagged userData.noMerge. Returns { before, after }. */
  RT.mergeStatic = function (root, o = {}) {
    const BGU = T.BufferGeometryUtils; if (!BGU || !BGU.mergeBufferGeometries) return { before: 0, after: 0 };
    root.updateMatrixWorld(true); const ex = new Set(o.exclude || []), inv = root.matrixWorld.clone().invert(), buckets = new Map(); let before = 0;
    const skipped = ob => { for (let p = ob; p; p = p.parent) { if (ex.has(p) || p.userData.noMerge) return true; if (p === root) break; } return false; };
    root.traverse(ob => {
      if (!ob.isMesh || ob.isInstancedMesh || ob.isSkinnedMesh || !ob.visible || ob.renderOrder !== 0 || skipped(ob)) return; const m = ob.material; if (!m || Array.isArray(m) || m.transparent || m.wireframe || (m.userData && m.userData.noMerge)) return;
      const k = m.uuid + '|' + (ob.castShadow ? 1 : 0) + (ob.receiveShadow ? 1 : 0); let b = buckets.get(k); if (!b) buckets.set(k, b = { m, cast: ob.castShadow, recv: ob.receiveShadow, list: [] }); b.list.push(ob); before++;
    });
    let after = 0;
    buckets.forEach(b => {
      if (b.list.length < 2) { after += b.list.length; return; }
      const geos = b.list.map(ob => { let g = ob.geometry.index ? ob.geometry.toNonIndexed() : ob.geometry.clone(); const n = g.attributes.position.count; for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals(); if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2)); g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, ob.matrixWorld)); return g; });
      const mg = BGU.mergeBufferGeometries(geos, false); geos.forEach(g => g.dispose()); if (!mg) { after += b.list.length; return; }
      const mesh = new T.Mesh(mg, b.m); mesh.castShadow = b.cast; mesh.receiveShadow = b.recv; mesh.userData.merged = true; mesh.name = 'merged'; root.add(mesh); after++;
      b.list.forEach(ob => { if (ob.parent) ob.parent.remove(ob); if (!o.keepGeometry) ob.geometry.dispose(); });
    });
    log('mergeStatic', before, '->', after, 'meshes'); return { before, after };
  };

  /* ================================================================== particle pool (one draw call for every sparkle / puff / spark) ================================================================== */
  const glow = { tex: null };
  RT.glowTexture = function () {
    if (glow.tex) return glow.tex; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 22);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 6 : 30; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.closePath(); x.fill();
    return (glow.tex = new T.CanvasTexture(c));
  };
  let puff = null; RT.puffTexture = function () { if (puff) return puff; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.5, 'rgba(255,255,255,.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return (puff = new T.CanvasTexture(c)); };
  /* opts: { max, map, additive (default true), worldSize (true: size is a world size like a Sprite; false: like PointsMaterial.size) } */
  RT.createParticlePool = function (scene, o = {}) {
    const max = o.max || 1024, P = new Float32Array(max * 3), V = new Float32Array(max * 3), C = new Float32Array(max * 3), SZ = new Float32Array(max), AL = new Float32Array(max), LIFE = new Float32Array(max), AGE = new Float32Array(max), GR = new Float32Array(max), DR = new Float32Array(max), GRW = new Float32Array(max), S0 = new Float32Array(max), PH = new Float32Array(max), KIND = new Uint8Array(max);
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(P, 3).setUsage(T.DynamicDrawUsage)); geo.setAttribute('color', new T.BufferAttribute(C, 3).setUsage(T.DynamicDrawUsage)); geo.setAttribute('aSize', new T.BufferAttribute(SZ, 1).setUsage(T.DynamicDrawUsage)); geo.setAttribute('aAlpha', new T.BufferAttribute(AL, 1).setUsage(T.DynamicDrawUsage));
    const additive = o.additive !== false, mat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending, uniforms: { uMap: { value: o.map || RT.glowTexture() }, uScale: { value: 400 } },
      vertexShader: 'attribute float aSize; attribute float aAlpha; varying vec3 vC; varying float vA; uniform float uScale; void main(){ vC = color; vA = aAlpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = aSize * uScale / max(0.1, -mv.z); gl_Position = projectionMatrix * mv; }',
      vertexColors: true, fragmentShader: 'uniform sampler2D uMap; varying vec3 vC; varying float vA; void main(){ vec4 t = texture2D(uMap, gl_PointCoord); gl_FragColor = vec4(vC * t.rgb, t.a * vA); if (gl_FragColor.a < 0.003) discard; }' });
    const pts = new T.Points(geo, mat); pts.frustumCulled = false; pts.renderOrder = 6; pts.userData.noMerge = true; pts.name = 'particlePool'; scene.add(pts);
    let head = 0, alive = 0; const pool = { points: pts, material: mat, get alive() { return alive; }, max };
    const tmp = new T.Color();
    /* emit n particles: o = { n, cols[], spread, up, life, size, r, g, drag, speed } ; kind 0 = sparkle burst, 1 = dust puff */
    pool.emit = function (pos, e = {}) {
      const n = e.n || 12, cols = e.cols || ['#ffffff'], spread = e.spread == null ? 2.2 : e.spread, up = e.up == null ? 2.6 : e.up, life = e.life || 1, size = e.size || .15, r = e.r || .08, grav = e.g == null ? 3.2 : e.g, kind = e.kind || 0, k0 = e.k == null ? 2.2 : e.k;
      for (let j = 0; j < n; j++) {
        const i = head; head = (head + 1) % max; if (LIFE[i] <= 0 || AGE[i] >= LIFE[i]) alive++; const i3 = i * 3, a = Math.random() * 6.2832;
        P[i3] = pos.x + (Math.random() * 2 - 1) * r; P[i3 + 1] = pos.y + (Math.random() * 2 - 1) * r; P[i3 + 2] = pos.z + (Math.random() * 2 - 1) * r;
        if (kind === 1) { const s = (.2 + Math.random() * .8) * spread * 2; V[i3] = Math.cos(a) * s; V[i3 + 1] = (.15 + Math.random() * .85) * up; V[i3 + 2] = Math.sin(a) * s; P[i3] = pos.x + (Math.random() * 2 - 1) * .12; P[i3 + 1] = pos.y + Math.random() * .1; P[i3 + 2] = pos.z + (Math.random() * 2 - 1) * .12; }
        else { const s = spread * (.25 + Math.random() * .75); V[i3] = Math.cos(a) * s; V[i3 + 1] = up * (.3 + Math.random() * .85); V[i3 + 2] = Math.sin(a) * s; }
        tmp.set(cols[Math.floor(Math.random() * cols.length)]).multiplyScalar(k0); C[i3] = tmp.r; C[i3 + 1] = tmp.g; C[i3 + 2] = tmp.b;
        LIFE[i] = life; AGE[i] = 0; S0[i] = size * (kind === 1 ? (.6 + Math.random() * .7) : 1); SZ[i] = S0[i]; GR[i] = kind === 1 ? 0 : grav; DR[i] = kind === 1 ? 1.8 : .9; GRW[i] = (e.alpha == null ? 1 : e.alpha) * (kind === 1 ? .75 + Math.random() * .4 : 1); PH[i] = Math.random() * 6.28; KIND[i] = kind; AL[i] = 0;
      }
    };
    let T0 = 0;
    pool.update = function (dt, t, camera, renderer) {
      if (renderer) { const h = renderer.getDrawingBufferSize(_sz).y; mat.uniforms.uScale.value = additive ? h * .5 : h * .5 / Math.tan((camera ? camera.fov : 36) * Math.PI / 360); }
      if (!alive) return; let n = 0;
      for (let i = 0; i < max; i++) {
        if (AGE[i] >= LIFE[i]) { if (AL[i] !== 0) { AL[i] = 0; SZ[i] = 0; } continue; }
        const i3 = i * 3; AGE[i] += dt; const k = AGE[i] / LIFE[i]; if (k >= 1) { AL[i] = 0; SZ[i] = 0; alive--; continue; } n++;
        if (KIND[i] === 1) { const dr = 1 - 1.8 * dt; V[i3] *= dr; V[i3 + 2] *= dr; V[i3 + 1] *= 1 - 1.2 * dt; P[i3] += V[i3] * dt; P[i3 + 1] += V[i3 + 1] * dt; P[i3 + 2] += V[i3 + 2] * dt; SZ[i] = S0[i] * (.5 + 1.3 * Math.min(1, k * 1.6)); AL[i] = (k < .12 ? k / .12 : 1 - (k - .12) / .88) * .5 * GRW[i]; }
        else { V[i3 + 1] -= GR[i] * dt; const dr = 1 - dt * .9; V[i3] *= dr; V[i3 + 1] *= dr; V[i3 + 2] *= dr; P[i3] += V[i3] * dt; P[i3 + 1] = Math.max(.02, P[i3 + 1] + V[i3 + 1] * dt); P[i3 + 2] += V[i3 + 2] * dt; AL[i] = Math.min(1, (1 - k) * 1.6) * (.75 + .25 * Math.sin(t * 40 + k * 9 + PH[i])) * GRW[i]; }
      }
      geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = geo.attributes.aSize.needsUpdate = geo.attributes.aAlpha.needsUpdate = true; pts.visible = true;
    };
    pool.clear = function () { LIFE.fill(0); AGE.fill(0); AL.fill(0); SZ.fill(0); alive = 0; geo.attributes.aAlpha.needsUpdate = geo.attributes.aSize.needsUpdate = true; };
    pool.dispose = function () { scene.remove(pts); geo.dispose(); mat.dispose(); };
    pts.visible = true; return pool;
  };
  const _sz = new T.Vector2();

  /* ================================================================== skeleton / wind-bone throttle ================================================================== */
  RT.perf = { enabled: false, cfg: null, skipped: 0, ran: 0, ms: 0, awake: 0, idle: 0 };
  let _chIdx = 0;
  /* props of the actor that change every frame by themselves and say nothing about "this piece is acting" */
  const NOISE = { bob: 1, gait: 1, speed: 1, vx: 1, vz: 1, yaw: 1, last: 1, vsm: 1, eye: 1, gazeYaw: 1, gazePitch: 1, __rtT: 1 };
  /* A piece is AWAKE (full-rate update, plus a cool-down so its cloth settles) while it moves, turns, or any pose / combat channel on its actor changes: stance, lunge, stagger, pose R/L,
     weapon channels, blade, zx ... Everything else is IDLE: its breathing / wind-cloth / hair chains are solved at ~30 Hz, staggered across pieces (half of the idle pieces on any one frame). */
  function signature(a) {
    let s = 0, i = 1; for (const k in a) { if (NOISE[k]) continue; const v = a[k]; if (typeof v === 'number') s += v * (1 + (i++ % 17) * .137); else if (v === true) s += 3.3 * (i++ % 11 + 1); }
    const r = a.pose && a.pose.R, l = a.pose && a.pose.L, w = a.wp; if (r) s += r.p.x * 3.1 + r.p.y * 5.3 + r.p.z * 7.7 + r.d.x * 11 + r.d.y * 13 + r.d.z * 17 + (r.r || 0) * 19 + (r.two || 0) * 23; if (l) s += l.p.x * 29 + l.p.y * 31 + l.p.z * 37 + l.d.x * 41 + l.d.y * 43 + l.d.z * 47 + (l.r || 0) * 53; if (w) s += w.p.x * 59 + w.p.y * 61 + w.p.z * 67 + w.d.x * 71 + w.d.y * 73 + w.d.z * 79; if (a.blade) s += (a.blade.on || 0) * 83 + (a.blade.lenMul || 0) * 89; return s;
  }
  /* wrap ch.update(a, dt, t) of a rig. Only active while the mounted container has perf.throttle set, so Theme 1 never sees it. */
  RT.throttle = function (ch) {
    const raw = ch.update, idx = _chIdx++, st = { acc: 0, awake: 0, sig: null, ready: 0 };
    ch.update = function (a, dt, t) {
      const P = RT.perf; if (!P.enabled || RT.flags.noThrottle || !a || !a.pos || !dt) return raw.call(ch, a, dt, t);
      const sig = signature(a), turning = Math.abs((a.yawT || 0) - (a.yaw || 0)) > .012, moving = a.speed > .03 || Math.abs(a.zx || 0) > .002, changed = st.sig === null || Math.abs(sig - st.sig) > 1e-5; st.sig = sig;
      if (moving || turning || changed || a.dead) st.awake = profile.cooldown; else st.awake -= dt; st.acc += dt;
      if (st.awake > 0 || !st.ready) { st.ready = 1; const d = st.acc; st.acc = 0; P.ran++; P.awake++; const t0 = performance.now(); raw.call(ch, a, d, t); P.ms += performance.now() - t0; return; }
      if ((RT.frame + idx) % profile.idleEvery !== 0) { P.skipped++; P.idle++; return; }
      const d = Math.min(st.acc, .05); st.acc = 0; P.ran++; P.idle++; const t0 = performance.now(); raw.call(ch, a, d, t); P.ms += performance.now() - t0;
    };
    return ch;
  };

  /* ================================================================== container + registry ================================================================== */
  function Container(id, def) { this.id = id; this.def = def || {}; this.mounted = false; this.owned = []; this.tickers = []; this.timers = []; this.pools = []; this.undo = []; this.perf = this.def.perf || null; this.disposers = []; this.held = []; }
  Container.prototype = {
    own(o) { if (o && this.owned.indexOf(o) < 0) this.owned.push(o); return o; },
    onTick(fn) { this.tickers.push(fn); return fn; },
    timeout(fn, ms) { const h = setTimeout(fn, ms); this.timers.push(h); return h; },
    restore(fn) { this.undo.push(fn); return fn; },
    onDispose(fn) { this.disposers.push(fn); return fn; },
    pool(o) { const p = RT.createParticlePool(o.scene || this.ctx.scene, o); this.pools.push(p); return p; },
    async prepare(ctx) { if (this.def.prepare) await this.def.prepare(ctx, this); },
    mount(ctx) {
      if (this.mounted) return; this.ctx = ctx; this.mounted = true; RT.current = this; const t0 = performance.now(), m0 = mem();
      if (this.perf) { RT.perf.cfg = this.perf.throttle || null; RT.perf.enabled = !!this.perf.throttle; if (this.perf.pixelRatioCap !== false && this.perf.managed) { RT.applyRenderer(ctx, this.perf); const h = () => RT.applyRenderer(ctx, this.perf); window.addEventListener('resize', h); this.undo.push(() => window.removeEventListener('resize', h)); } }
      if (this.def.mount) this.def.mount(ctx, this); log('mount', this.id, Math.round(performance.now() - t0) + 'ms', 'gpu', diff(m0, mem()));
    },
    /* put the whole theme away: stop loops, restore globals, remove it from the scene, free every GPU resource it owns */
    dispose(ctx, o = {}) {
      if (!this.mounted) return; ctx = ctx || this.ctx; const m0 = mem(), st = { geometries: 0, materials: 0, textures: 0, skeletons: 0 };
      this.tickers.length = 0; this.timers.forEach(clearTimeout); this.timers.length = 0;
      this.pools.forEach(p => { p.clear(); p.dispose(); }); this.pools.length = 0;
      if (this.def.unmount) this.def.unmount(ctx, this); this.undo.splice(0).reverse().forEach(f => { try { f(); } catch (e) { console.warn('[VG.ThemeRuntime] restore failed', e); } });
      this.owned.forEach(g => { if (g.parent) g.parent.remove(g); const r = RT.disposeTree(g, RT.sharedKeep); st.geometries += r.geometries; st.materials += r.materials; st.textures += r.textures; st.skeletons += r.skeletons; }); if (o.destroy) this.owned.length = 0;
      this.held.splice(0).forEach(m => m.dispose());   // pre-warm holders: their programs are released with them
      if (this.def.release) this.def.release(ctx, this); this.disposers.splice(0).forEach(f => { try { f(); } catch (e) { console.warn('[VG.ThemeRuntime] dispose hook failed', e); } });
      if (this.perf && RT.perf.cfg === this.perf.throttle) { RT.perf.enabled = false; RT.perf.cfg = null; } if (this.perf && this.perf.managed) RT.restoreRenderer(ctx);
      this.mounted = false; if (RT.current === this) RT.current = null; log('dispose', this.id, st, 'gpu', diff(m0, mem()));
    },
    endMatch() { this.pools.forEach(p => p.clear()); if (this.def.endMatch) this.def.endMatch(this.ctx, this); }
  };
  const mem = () => { const r = RT.renderer; if (!r) return null; const i = r.info; return { geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs ? i.programs.length : 0 }; };
  const diff = (a, b) => (a && b ? { geo: b.geo - a.geo, tex: b.tex - a.tex, prog: b.prog - a.prog } : null);
  RT.register = (id, def) => (RT.containers[id] = new Container(id, def));
  RT.get = id => RT.containers[id];
  RT.attach = ctx => { RT.renderer = ctx.renderer; RT.ctx = ctx; if (RT.debug) debugAttach(ctx); };
  /* the one place that orders a theme swap: prepare(to) -> activate() -> mount(to) -> rebuild() -> dispose(from) -> warm(to) */
  RT.switchTheme = async function (from, to, ctx, o = {}) {
    const A = RT.containers[from], B = RT.containers[to]; if (B) await B.prepare(ctx);
    if (o.activate) o.activate(); if (B) B.mount(ctx); if (o.rebuild) o.rebuild(); if (A && A !== B) A.dispose(ctx); if (B && B.def.warm !== false) RT.warm(ctx, B);
  };
  RT.tick = function (dt, t) { RT.frame++; const c = RT.current; if (c) { for (let i = 0; i < c.tickers.length; i++) c.tickers[i](dt, t); const cam = VG.S3 && VG.S3.camera; for (let i = 0; i < c.pools.length; i++) c.pools[i].update(dt, t, cam, RT.renderer); } if (RT.debug) debugTick(); };

  /* Run `fn` (which spawns effects off-stage and may return an undo callback), compile the whole scene with them present, then finish every effect. While it runs, Material.dispose is intercepted and the
     material is kept in c.held: one-shot effects dispose their materials when they end, and a program is destroyed with its last material - the held copies keep every effect program alive for the whole match. */
  /* renderer.compile() builds programs for the CURRENT render target's encoding - with none bound that is the sRGB canvas, but the game draws through the EffectComposer into a linear half-float target,
     whose programs have a different cache key (parameters.outputEncoding). So compile with the composer's own target bound, or the pre-warmed programs are never the ones used. */
  RT.compile = function (ctx) {
    const r = ctx.renderer, cam = VG.S3.camera, rt = ctx.composer && (ctx.composer.readBuffer || ctx.composer.renderTarget1), prev = r.getRenderTarget();
    try { if (rt) r.setRenderTarget(rt); r.compile(ctx.scene, cam); } finally { r.setRenderTarget(prev); }
  };
  RT.rehearse = function (ctx, c, fn) {
    const S = ctx.S, M = T.Material.prototype, d0 = M.dispose; let undo = null;
    M.dispose = function () { if (c.held.indexOf(this) < 0) c.held.push(this); };
    try { undo = fn(); RT.compile(ctx); } catch (e) { console.warn('[VG.ThemeRuntime] rehearsal failed', e); }
    finally { try { if (undo) undo(); S.fx.splice(0).forEach(f => { try { f.done && f.done(); } catch (e) { /* effect already gone */ } }); } finally { M.dispose = d0; S.shake = 0; } }
  };
  /* effect helpers that do `group.remove(mesh)` and never dispose: give them a disposing remove() (geometry + material; Sprite geometry is three's shared quad, never touched) */
  RT.disposingRemove = function (group) { const rm = group.remove; group.remove = function (...objs) { rm.apply(this, objs); objs.forEach(o => o.traverse(x => { if (x.geometry && !x.isSprite) x.geometry.dispose(); if (x.material) (Array.isArray(x.material) ? x.material : [x.material]).forEach(m => m.dispose()); })); return this; }; return () => { group.remove = rm; }; };

  /* a theme switch rebuilds every piece: free the GPU buffers of the pieces that were just removed (geometries still used by a live piece are left alone; CPU copies stay valid, three.js re-uploads lazily) */
  RT.releaseActors = function (old, live) {
    const keep = new Set(), mats = o => (o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []); let n = 0;
    live.forEach(a => a.group.traverse(o => { if (o.geometry) keep.add(o.geometry); mats(o).forEach(m => { keep.add(m); TEX.forEach(k => { if (m[k]) keep.add(m[k]); }); }); }));
    old.forEach(a => a.group.traverse(o => {
      if (o.geometry && !o.isSprite && !keep.has(o.geometry)) { keep.add(o.geometry); o.geometry.dispose(); n++; }
      mats(o).forEach(m => { if (keep.has(m)) return; keep.add(m); TEX.forEach(k => { const t = m[k]; if (t && t.dispose && !keep.has(t)) { keep.add(t); t.dispose(); } }); m.dispose(); });
    })); log('released', n, 'geometries (+ materials / textures) of the previous theme\'s pieces'); return n;
  };

  /* ================================================================== shader / particle pre-warm ================================================================== */
  /* Compile every effect material (and, with the pieces present, run one real frame so skinned toon + shadow-depth programs exist) BEFORE the first capture. */
  RT.warm = function (ctx, c) {
    const sc = ctx.scene, cam = VG.S3 && VG.S3.camera; if (!cam) return; const t0 = performance.now(), g = new T.Group(), tex = RT.glowTexture(), mk = (m, o) => { o.frustumCulled = false; o.visible = false; g.add(o); return o; };
    const pg = new T.BufferGeometry(); pg.setAttribute('position', new T.BufferAttribute(new Float32Array(3), 3)); pg.setAttribute('color', new T.BufferAttribute(new Float32Array(3), 3));
    mk(0, new T.Points(pg, new T.PointsMaterial({ size: .1, map: tex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
    mk(0, new T.Points(pg, new T.PointsMaterial({ size: .1, map: tex, color: 0xffffff, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
    mk(0, new T.Sprite(new T.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false }))); mk(0, new T.Sprite(new T.SpriteMaterial({ map: RT.puffTexture(), color: 0xffffff, transparent: true, depthWrite: false })));
    const q = new T.PlaneGeometry(1, 1); mk(0, new T.Mesh(q, new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }))); mk(0, new T.Mesh(q, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })));
    mk(0, new T.Mesh(q, new T.MeshBasicMaterial({ color: 0x080608, transparent: true, depthWrite: false, side: T.DoubleSide }))); mk(0, new T.Line(pg, new T.LineBasicMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending }))); mk(0, new T.Mesh(q, new T.MeshBasicMaterial({ color: 0xe0b040 })));
    if (c && c.def.warmObjects) c.def.warmObjects(ctx, c, g, mk);
    sc.add(g); try { RT.compile(ctx); } catch (e) { console.warn('[VG.ThemeRuntime] compile failed', e); } sc.remove(g);
    // the materials are KEPT (held by the container until dispose): a compiled program is destroyed the moment its last material is disposed, so a throw-away material would undo the pre-warm
    g.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (c) c.held.push(m); else m.dispose(); }); });
    // theme-specific one-shot effects, rehearsed once off-stage so their programs exist before the first capture
    if (c && c.def.rehearse) RT.rehearse(ctx, c, () => c.def.rehearse(ctx, c));
    // a real frame with the pieces + the pooled particles present: skinned toon / shadow-depth / pool programs
    if (c) c.pools.forEach(p => p.emit({ x: 0, y: -50, z: 0 }, { n: 1, life: .01, size: .001 }));
    try { ctx.renderer.shadowMap.needsUpdate = true; if (ctx.composer) ctx.composer.render(0); } catch (e) { console.warn('[VG.ThemeRuntime] warm frame failed', e); }
    if (c) c.pools.forEach(p => p.clear()); log('warm', Math.round(performance.now() - t0) + 'ms');
  };

  /* ================================================================== debug stats ================================================================== */
  let dbg = null, lastLog = 0;
  function debugAttach(ctx) {
    if (dbg || !ctx.composer) return; const r = ctx.renderer, comp = ctx.composer, render = comp.render.bind(comp); r.info.autoReset = false; dbg = { calls: 0, tris: 0, points: 0, lines: 0, ms: 0, frames: 0, max: 0 };
    comp.render = function (d) { r.info.reset(); const t0 = performance.now(); render(d); const ms = performance.now() - t0, i = r.info.render; dbg.calls += i.calls; dbg.tris += i.triangles; dbg.points += i.points; dbg.lines += i.lines; dbg.ms += ms; dbg.frames++; dbg.max = Math.max(dbg.max, ms); dbg.last = { calls: i.calls, triangles: i.triangles, points: i.points, lines: i.lines }; };
  }
  RT.stats = function () { const r = RT.renderer; if (!r) return null; const i = r.info, d = dbg || {}, l = d.last || { calls: i.render.calls, triangles: i.render.triangles }; return { theme: RT.current && RT.current.id, drawCalls: l.calls, triangles: l.triangles, points: l.points || 0, lines: l.lines || 0, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs ? i.programs.length : 0, pixelRatio: r.getPixelRatio(), cpuMsPerFrame: d.frames ? +(d.ms / d.frames).toFixed(2) : null, cpuMsMax: d.max ? +d.max.toFixed(1) : null, rigUpdatesRun: RT.perf.ran, rigUpdatesSkipped: RT.perf.skipped, rigAwake: RT.perf.awake, rigIdle: RT.perf.idle, rigMs: +RT.perf.ms.toFixed(2) }; };
  RT.resetStats = function () { if (dbg) { dbg.ms = 0; dbg.frames = 0; dbg.max = 0; } const P = RT.perf; P.ran = P.skipped = P.awake = P.idle = P.ms = 0; };
  function debugTick() { const now = performance.now(); if (now - lastLog < 3000) return; lastLog = now; const s = RT.stats(); if (s) { log(JSON.stringify(s)); RT.resetStats(); } }

  /* the Theme 1 container: a pass-through. Arcane Citadel keeps its own scene lifecycle (js/chamber.js + board_stone.js); it is registered so switchTheme() can treat every set the same way. */
  RT.register('stone', { warm: false });
})();
