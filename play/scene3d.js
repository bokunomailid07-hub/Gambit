/* Void Gambit - 3D scene core: renderer + bloom, the stone chamber (js/chamber.js) and board (js/board_stone.js), orbit camera, actors, FX. */
(function () {
  const VG = window.VG, R = VG.R, T = R.T, PAL = R.PAL, v3 = R.v3, clamp = R.clamp;
  const rnd = (a, b) => a + Math.random() * (b - a), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;
  const hdr = (hex, k) => new T.Color(hex).multiplyScalar(k);
  const S = { actors: [], fx: [], tweens: [], hl: [], time: 0, hs: 0, runId: 0, mode: 'muster', busy: false, onPhase: null, onBusy: null, shake: 0 };
  let renderer, composer, bloom, scene, camera, bgScene, bgCam, fxGroup, boardGroup, galaxy, planet, hlGroup, W = 800, H = 450, canvas, envTex, keyLight;
  const orb = { az: .5, azT: .5, el: .74, elT: .74, r: 13, rT: 13, tx: 0, tz: 0, txT: 0, tzT: 0, uAz: 0, uEl: 0, teamAz: 0, drag: false };

  /* ---------- textures ---------- */
  function radialTex(stops, size = 64) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    stops.forEach(s => g.addColorStop(s[0], s[1])); x.fillStyle = g; x.fillRect(0, 0, size, size); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
  }
  const glowTex = () => S._glow || (S._glow = radialTex([[0, 'rgba(255,255,255,1)'], [.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]));

  /* ---------- backdrop + chamber: built by js/chamber.js (architecture, torches, fog), the board by js/board_stone.js ---------- */
  function buildBackdrop() { bgScene = new T.Scene(); bgCam = new T.PerspectiveCamera(42, 16 / 9, 1, 700); S.bgUpdate = null; }

  /* ---------- reflections: a dim stone chamber, warm torch panels and one cool window ---------- */
  function makeEnv(rd) {
    const es = new T.Scene(), sph = new T.Mesh(new T.SphereGeometry(40, 24, 16), new T.MeshBasicMaterial({ color: '#08090d', side: T.BackSide })); es.add(sph);
    const panel = (c, k, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: hdr(c, k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
    panel('#ffb060', 3.2, -24, 6, 6, 10, 14); panel('#ff9a40', 3, 24, 6, 8, 10, 14); panel('#ff8a30', 2.2, 0, 5, -28, 16, 10); panel('#a8c0ff', 5, -10, 30, -8, 18, 10); panel('#6a7ab0', .9, 20, 14, 18, 16, 8); panel('#503a2c', .6, 0, -20, 0, 30, 30);
    const pm = new T.PMREMGenerator(rd); const tex = pm.fromScene(es, .03).texture; pm.dispose(); return tex;
  }
  /* ---------- board (js/board_stone.js) ---------- */
  function buildBoard() { const b = VG.ENV.buildBoard(scene, S); boardGroup = b.board; hlGroup = b.hl; }
  function setHighlights(list) { VG.ENV.setHighlights(hlGroup, list); }

  /* ---------- init ---------- */
  const FinalShader = {
    uniforms: { tDiffuse: { value: null }, exposure: { value: .92 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform sampler2D tDiffuse; uniform float exposure; varying vec2 vUv; float aces1(float x){ const float a=2.51,b=.03,c=2.43,d=.59,e=.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.,1.); } void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb*exposure; float l=max(dot(c,vec3(.2126,.7152,.0722)),1e-4); vec3 m=clamp(c*(aces1(l)/l),0.,1.); m=pow(m,vec3(1./2.2)); vec2 q=vUv-.5; m*=1.-dot(q,q)*1.15; gl_FragColor=vec4(m,1.); }'
  };
  function init(cv) {
    const phone = !!(VG.ThemeRuntime && VG.ThemeRuntime.profile.mobile);
    canvas = cv; renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.25 : 2));   // phones render at most 1.25x: smooth frames, no overheating
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = phone ? T.PCFShadowMap : T.PCFSoftShadowMap; renderer.outputEncoding = T.sRGBEncoding; renderer.autoClear = false;
    scene = new T.Scene(); camera = new T.PerspectiveCamera(36, 16 / 9, .1, 200); fxGroup = new T.Group(); scene.add(fxGroup);
    envTex = makeEnv(renderer); scene.environment = envTex; scene.environmentIntensity = 1;
    const n0 = scene.children.length;
    buildBackdrop(); buildBoard(); VG.ENV.buildChamber(scene, bgScene, bgCam, S);   // chamber: fog, columns, torches, moonlight
    const stoneObjs = scene.children.slice(n0).filter(o => o !== hlGroup);          // everything Theme 1 added (kept so the theme switcher can hide it)
    composer = new T.EffectComposer(renderer); const bgp = new T.RenderPass(bgScene, bgCam); composer.addPass(bgp);
    const mp = new T.RenderPass(scene, camera); mp.clear = false; mp.clearDepth = true; composer.addPass(mp);
    bloom = new T.UnrealBloomPass(new T.Vector2(512, 512), .5, .6, 1.05); composer.addPass(bloom); const finalPass = new T.ShaderPass(FinalShader); composer.addPass(finalPass);
    VG.gfx && VG.gfx.attach({ renderer, composer, bloom }, phone ? 1.25 : 2);   // graphics settings: frame-rate target, quality, adaptive resolution (gfx.js)
    S.grade = { bloom, exposure: finalPass.uniforms.exposure };   // per-theme lighting grade (js/themes.js)
    VG.theme && VG.theme.attach({ scene, bgScene, renderer, composer, bloom, S, stoneObjs, hl: hlGroup, fx: fxGroup });
    resize(); new ResizeObserver(resize).observe(canvas.parentElement || canvas); window.addEventListener('resize', resize);
    let lx = 0, ly = 0;
    // touch: one finger orbits, two fingers pinch to zoom (a second pointer cancels the orbit), lifting one finger of a pinch hands the orbit to the other
    const ptrs = new Map(); let pinch = 0; const span = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    canvas.addEventListener('pointerdown', e => { ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 2) { pinch = span(); orb.drag = false; } else if (ptrs.size === 1) { orb.drag = true; lx = e.clientX; ly = e.clientY; } try { canvas.setPointerCapture(e.pointerId); } catch (_) { } });
    canvas.addEventListener('pointermove', e => {
      const p = ptrs.get(e.pointerId); if (p) { p.x = e.clientX; p.y = e.clientY; }
      if (ptrs.size === 2) { const d = span(); orb.uR = clamp((orb.uR || 0) - (d - pinch) * .014, -3, 5); pinch = d; return; }
      if (!orb.drag) return; orb.uAz -= (e.clientX - lx) * .0065; orb.uEl = clamp(orb.uEl + (e.clientY - ly) * .004, -.5, .55); lx = e.clientX; ly = e.clientY;
    });
    const up = e => { ptrs.delete(e.pointerId); if (ptrs.size === 1) { const r = [...ptrs.values()][0]; orb.drag = true; lx = r.x; ly = r.y; } else orb.drag = false; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('dblclick', () => { orb.uAz = 0; orb.uEl = 0; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); orb.uR = clamp((orb.uR || 0) + e.deltaY * .004, -3, 5); }, { passive: false });
    S.ready = true; requestAnimationFrame(frame);
  }
  function resize() {
    const p = canvas.parentElement || canvas, w = Math.max(320, p.clientWidth), h = Math.max(240, p.clientHeight); if (w === W && h === H && S._sized) return; W = w; H = h; S._sized = 1;
    renderer.setSize(W, H, false); composer.setSize(W, H); bloom.setSize(W, H); camera.aspect = W / H; camera.updateProjectionMatrix(); bgCam.aspect = W / H; bgCam.updateProjectionMatrix();
  }

  /* ---------- main loop ---------- */
  let last = 0;
  function frame(ts) {
    requestAnimationFrame(frame); if (VG.gfx && !VG.gfx.gate(ts)) return;   // frame-rate target: skipped ticks leave `last` alone, so dt spans the whole gap
    // dt clamped: a frame dip runs slow-motion for a moment instead of jumping; a long stall (tab / app resumed) counts as one frame
    const gap = (ts - last) / 1000 || 0, raw = gap > .25 ? 1 / 60 : Math.min(.05, gap); last = ts; const pace = S.ts || 1; let dt = raw * pace; if (S.hs > 0) { S.hs -= raw; dt = raw * .04 * pace; }   // S.ts: a theme's global pace (Theme 3 runs its choreography slower); hit-stop stays in real time
    if (!VG.ready) return; S.time += dt; update(dt, raw); renderFrame();
  }
  function update(dt, raw) {
    const t = S.time;
    for (let i = S.tweens.length - 1; i >= 0; i--) { const tw = S.tweens[i]; tw.t += dt; const p = Math.min(1, tw.t / tw.dur); tw.fn(tw.ease(p), p); if (p >= 1) { S.tweens.splice(i, 1); tw.res(); } }
    for (let i = S.fx.length - 1; i >= 0; i--) { const f = S.fx[i]; f.t += dt; f.upd && f.upd(dt, f.t / f.max); if (f.t >= f.max) { f.done && f.done(); S.fx.splice(i, 1); } }
    S.actors.forEach(a => actorUpdate(a, dt, t)); S.ambient && S.ambient(dt);
    // camera: behind your side, upper diagonal three-quarter, then whatever the player has dragged
    const k = Math.min(1, raw * 3.2); orb.az += (orb.azT - orb.az) * Math.min(1, raw * 2.6); orb.el += (orb.elT - orb.el) * k; orb.r += (orb.rT - orb.r) * k; orb.tx += (orb.txT - orb.tx) * k; orb.tz += (orb.tzT - orb.tz) * k;
    const asp = W / H, rr = (orb.r + (orb.uR || 0)) * Math.min(1.9, Math.max(1, 1.55 / asp)), az = orb.az + orb.uAz + .035 * Math.sin(t * .15), el = clamp(orb.el + orb.uEl + .012 * Math.sin(t * .11), orb.elMin == null ? .22 : orb.elMin, 1.35);
    S.shake = Math.max(0, S.shake - raw * 1.5); const sh = S.shake * .09;
    camera.position.set(orb.tx + Math.sin(az) * Math.cos(el) * rr + rnd(-sh, sh), .5 + Math.sin(el) * rr + rnd(-sh, sh), orb.tz + Math.cos(az) * Math.cos(el) * rr + rnd(-sh, sh)); camera.lookAt(orb.tx, .45 + (orb.lookUp || 0), orb.tz);
    // backdrop turns slowly on its own; orbiting the board never moves it
    if (S.bgUpdate) S.bgUpdate(raw, t);
    VG.ENV.update(S, raw, t);   // torch flicker, embers, rune glow, move/capture inlays
  }
  function renderFrame() { composer.render(); }

  /* ---------- actors ---------- */
  const cellPos = (c, r) => v3(c - 3.5, 0, 3.5 - r);
  function mkActor(type, team, c, r) {
    const ch = VG.build(type, team), g = new T.Group(); g.add(ch.group); scene.add(g); const p = cellPos(c, r); g.position.copy(p);
    const a = { type, team, ch, group: g, yaw: team === 'white' ? Math.PI : 0, yawT: team === 'white' ? Math.PI : 0, bob: rnd(0, 10), speed: 0, gait: 0, zx: 0, wp: { p: v3(0, 0, 0), d: v3(0, 1, 0) }, blade: { on: type === 'pawn' || type === 'rook' ? 0 : 1, lenMul: 1 }, eye: 0, last: p.clone(), vx: 0, vz: 0, dead: false, pos: g.position };
    if (ch.cc) ch.cc.actor = a; g.rotation.y = a.yaw; const P0 = ch.P && (ch.P.guard || ch.P.grip); if (P0) setPose(a, P0, P0, 0); trailInit(a); return a;
  }
  function setPose(a, P0, P1, k) {
    a.wp.p.copy(P0.p).lerp(P1.p, k); a.wp.d.copy(P0.d).lerp(P1.d, k).normalize(); a.twist = lerp(P0.twist, P1.twist, k); a.lean = lerp(P0.lean, P1.lean, k);
  }
  const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; };
  const _vel = new T.Vector3();
  function actorUpdate(a, dt, t) {
    if (a.dead || !dt) return; const g = a.group, v = _vel.copy(g.position).sub(a.last).multiplyScalar(1 / Math.max(dt, 1e-4)); a.last.copy(g.position);   // (scratch vector: no allocation per piece per frame)
    a.vsm = a.vsm ? a.vsm.lerp(v, Math.min(1, dt * 8)) : v.clone(); const sp = Math.hypot(a.vsm.x, a.vsm.z); a.speed = Math.min(sp / 2.4, 1.4); a.gait += sp * dt * 6.2;
    const c = Math.cos(a.yaw), s = Math.sin(a.yaw); a.vx = a.vsm.x * c - a.vsm.z * s; a.vz = a.vsm.x * s + a.vsm.z * c;
    a.yaw += angDiff(a.yaw, a.yawT) * Math.min(1, dt * 6); g.rotation.y = a.yaw; g.position.y = a.zx;
    // lock the glare onto the nearest opposing piece
    let best = null, bd = 1e9; for (const o of S.actors) { if (o.team === a.team || o.dead) continue; const dd = o.pos.distanceToSquared(g.position); if (dd < bd) { bd = dd; best = o; } }
    if (best) { const dx = best.pos.x - g.position.x, dz = best.pos.z - g.position.z; a.gazeYaw = angDiff(a.yaw, Math.atan2(dx, dz)); a.gazePitch = .0; }
    a.ch.update(a, dt, t); trailUpdate(a);
  }
  // blade ribbon
  function trailInit(a) {
    if (!a.ch.weapon) return; const N = 14, geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3)); geo.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx = []; for (let i = 0; i < N - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } geo.setIndex(idx);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.frustumCulled = false; a.group.add(m); a.trail = { mesh: m, ring: Array.from({ length: N }, () => ({ t: new T.Vector3(), b: new T.Vector3() })), head: 0, n: 0, N, glow: new T.Color(PAL[a.team].glow) };
  }
  const _tip = new T.Vector3(), _base = new T.Vector3();
  function trailUpdate(a) {
    const tr = a.trail; if (!tr) return; const bl = a.ch.weapon.blade; bl.getWorldPosition(_base); _tip.set(1, 0, 0).applyMatrix4(bl.matrixWorld); a.group.worldToLocal(_base); a.group.worldToLocal(_tip);
    // a ring of preallocated points (newest at `head`) instead of unshift + two clones + a new Color every frame
    const N = tr.N, speed = tr.n ? _tip.distanceTo(tr.ring[tr.head].t) : 0; tr.head = (tr.head + N - 1) % N; tr.ring[tr.head].t.copy(_tip); tr.ring[tr.head].b.copy(_base); if (tr.n < N) tr.n++;
    const pos = tr.mesh.geometry.attributes.position, col = tr.mesh.geometry.attributes.color, glow = tr.glow, on = a.blade.on > .3 ? Math.min(1, speed * 10) : 0;
    for (let i = 0; i < N; i++) { const p = tr.ring[(tr.head + Math.min(i, tr.n - 1)) % N], f = (1 - i / tr.N) * on * .9; pos.setXYZ(i * 2, p.t.x, p.t.y, p.t.z); pos.setXYZ(i * 2 + 1, p.b.x, p.b.y, p.b.z); col.setXYZ(i * 2, glow.r * f * 2, glow.g * f * 2, glow.b * f * 2); col.setXYZ(i * 2 + 1, glow.r * f * .3, glow.g * f * .3, glow.b * f * .3); }
    pos.needsUpdate = true; col.needsUpdate = true; tr.mesh.visible = on > .02;
  }
  function removeActor(a) { a.dead = true; scene.remove(a.group); if (a.trail) { scene.remove(a.trail.mesh); a.trail.mesh.geometry.dispose(); a.trail.mesh.material.dispose(); a.trail = null; } if (a.ch && a.ch.dispose) a.ch.dispose(); }   // a.ch.dispose: rigs that own GPU data (Theme 2 skeletons) free it here

  /* ---------- tween + fx helpers ---------- */
  const ease = { lin: t => t, io: t => (t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2), o: t => 1 - Math.pow(1 - t, 3), i: t => t * t * t };
  function tween(dur, fn, e = t => t) { return new Promise(res => { S.tweens.push({ t: 0, dur, fn, ease: e, res }); }); }
  const wait = d => tween(d, () => { });
  function addFx(o) { o.t = 0; S.fx.push(o); return o; }
  const colRGB = team => S.fxCol || PAL[team].glow;   // S.fxCol: a weapon's own slash colour, set by the choreography while it spawns effects
  function flash(pos, team, size, dur, white) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: glowTex(), color: white ? hdr('#ffffff', 4) : hdr(colRGB(team), 4), blending: T.AdditiveBlending, depthWrite: false, transparent: true })); s.position.copy(pos); fxGroup.add(s);
    addFx({ max: dur, upd: (dt, k) => { s.scale.setScalar(size * (.4 + .9 * ease.o(k))); s.material.opacity = 1 - k; }, done: () => fxGroup.remove(s) });
  }
  function ring(pos, team, r0, r1, dur, w = .12, white) {
    const m = new T.Mesh(new T.RingGeometry(1 - w, 1, 56), new T.MeshBasicMaterial({ color: white ? hdr('#fff', 3) : hdr(colRGB(team), 3.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.set(pos.x, .02, pos.z); fxGroup.add(m);
    addFx({ max: dur, upd: (dt, k) => { m.scale.setScalar(lerp(r0, r1, ease.o(k))); m.material.opacity = 1 - k; }, done: () => fxGroup.remove(m) });
  }
  function sparks(pos, n, team, speed, life, size, o = {}) {
    const g = new T.BufferGeometry(), p = new Float32Array(n * 3), vel = []; for (let i = 0; i < n; i++) { p.set([pos.x, pos.y, pos.z], i * 3); const a = rnd(0, TAU), e = o.dir ? 0 : rnd(-.2, 1), d = o.dir ? o.dir.clone().add(v3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(o.spread || .6)).normalize() : v3(Math.cos(a) * Math.sqrt(1 - e * e), e, Math.sin(a) * Math.sqrt(1 - e * e)); vel.push(d.multiplyScalar(speed * rnd(.3, 1))); }
    g.setAttribute('position', new T.BufferAttribute(p, 3)); const m = new T.Points(g, new T.PointsMaterial({ size, map: glowTex(), color: o.white ? hdr('#fff', 3) : hdr(colRGB(team), 3.2), transparent: true, depthWrite: false, blending: T.AdditiveBlending })); m.frustumCulled = false; fxGroup.add(m);
    addFx({ max: life, upd: (dt, k) => { const a = g.attributes.position; for (let i = 0; i < n; i++) { vel[i].y -= (o.g ?? 6) * dt; a.setXYZ(i, a.getX(i) + vel[i].x * dt, Math.max(.01, a.getY(i) + vel[i].y * dt), a.getZ(i) + vel[i].z * dt); } a.needsUpdate = true; m.material.opacity = 1 - k; }, done: () => { fxGroup.remove(m); g.dispose(); } });
  }
  function embers(pos, n, team, life, spread = .5) {
    const g = new T.BufferGeometry(), p = new Float32Array(n * 3), ph = []; for (let i = 0; i < n; i++) { p.set([pos.x + rnd(-spread, spread), pos.y + rnd(-.1, spread), pos.z + rnd(-spread, spread)], i * 3); ph.push(rnd(0, 6)); }
    g.setAttribute('position', new T.BufferAttribute(p, 3)); const m = new T.Points(g, new T.PointsMaterial({ size: .07, map: glowTex(), color: hdr(colRGB(team), 3), transparent: true, depthWrite: false, blending: T.AdditiveBlending })); m.frustumCulled = false; fxGroup.add(m);
    addFx({ max: life, upd: (dt, k) => { const a = g.attributes.position; for (let i = 0; i < n; i++) a.setXYZ(i, a.getX(i) + Math.sin(S.time * 2 + ph[i]) * .1 * dt, a.getY(i) + (.25 + ph[i] * .04) * dt, a.getZ(i) + Math.cos(S.time * 2 + ph[i]) * .1 * dt); a.needsUpdate = true; m.material.opacity = (1 - k) * (.6 + .4 * Math.sin(S.time * 14 + ph[0])); }, done: () => { fxGroup.remove(m); g.dispose(); } });
  }
  const _up = v3(0, 1, 0);
  function segMesh(color, k) { const m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 8, 1, true), new T.MeshBasicMaterial({ color: hdr(color, k), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); fxGroup.add(m); return m; }
  function place(m, p0, p1, w) { const d = p1.clone().sub(p0), L = Math.max(d.length(), 1e-3); m.position.copy(p0).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(_up, d.normalize()); m.scale.set(w, L, w); }
  function bolt(p0, p1, team, dur, w, cb) {
    const core = segMesh('#ffffff', 3), halo = segMesh(colRGB(team), 3.4); let done = false;
    addFx({ max: dur + .001, upd: (dt, k) => { k = clamp(k, 0, 1); const h = p0.clone().lerp(p1, k), tl = p0.clone().lerp(p1, Math.max(0, k - .3)); place(core, tl, h, w * .35); place(halo, tl, h, w); if (!done && k >= 1) { done = true; cb && cb(); } }, done: () => { fxGroup.remove(core, halo); } });
  }
  function beam(p0, p1, team, dur, w) {
    const core = segMesh('#ffffff', 3.4), halo = segMesh(colRGB(team), 3.4); place(core, p0, p1, w * .3); place(halo, p0, p1, w);
    addFx({ max: dur, upd: (dt, k) => { const f = 1 - k * .7; core.scale.x = core.scale.z = w * .3 * f; halo.scale.x = halo.scale.z = w * f; core.material.opacity = halo.material.opacity = 1 - k; }, done: () => fxGroup.remove(core, halo) });
  }
  function arcs(p0, p1, team, dur) {
    const lines = [0, 1, 2].map(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(8 * 3), 3)); const l = new T.Line(g, new T.LineBasicMaterial({ color: hdr(colRGB(team), 3.4), transparent: true, blending: T.AdditiveBlending })); l.frustumCulled = false; fxGroup.add(l); return l; });
    let acc = 1;
    addFx({ max: dur, upd: (dt, k) => { acc += dt; if (acc > .045) { acc = 0; lines.forEach(l => { const a = l.geometry.attributes.position; for (let i = 0; i < 8; i++) { const f = i / 7, j = i === 0 || i === 7 ? 0 : .09; const q = p0.clone().lerp(p1, f); a.setXYZ(i, q.x + rnd(-j, j), q.y + rnd(-j, j), q.z + rnd(-j, j)); } a.needsUpdate = true; }); } }, done: () => lines.forEach(l => { fxGroup.remove(l); l.geometry.dispose(); }) });
  }
  function scorch(pos, team, r, dur) {
    const m = new T.Mesh(new T.CircleGeometry(r, 32), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .5, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(pos.x, .014, pos.z); fxGroup.add(m);
    const rg = new T.Mesh(new T.RingGeometry(r * .9, r, 40), new T.MeshBasicMaterial({ color: hdr(colRGB(team), 2.4), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); rg.rotation.x = -Math.PI / 2; rg.position.set(pos.x, .016, pos.z); fxGroup.add(rg);
    addFx({ max: dur, upd: (dt, k) => { m.material.opacity = .5 * (1 - k); rg.material.opacity = .8 * (1 - k); }, done: () => fxGroup.remove(m, rg) });
  }
  function crack(pos, team, len, dur) {
    const grp = new T.Group(); grp.position.set(pos.x, .02, pos.z); fxGroup.add(grp);
    for (let b = 0; b < 8; b++) { const pts = [v3(0, 0, 0)]; let x = 0, z = 0, a = b / 8 * TAU + rnd(-.3, .3); for (let k = 0; k < 6; k++) { a += rnd(-.5, .5); x += Math.cos(a) * len / 6 * rnd(.7, 1.2); z += Math.sin(a) * len / 6 * rnd(.7, 1.2); pts.push(v3(x, 0, z)); } grp.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: hdr(colRGB(team), 3), transparent: true, blending: T.AdditiveBlending }))); }
    addFx({ max: dur, upd: (dt, k) => { const s = ease.o(clamp(k * 4, 0, 1)); grp.scale.set(s, 1, s); grp.children.forEach(l => l.material.opacity = 1 - clamp((k - .4) / .6, 0, 1)); }, done: () => { fxGroup.remove(grp); } });
  }
  function lock(pos, team, dur) {
    const grp = new T.Group(); grp.position.set(pos.x, .03, pos.z); fxGroup.add(grp);
    for (let i = 0; i < 4; i++) { const m = new T.Mesh(new T.RingGeometry(.52, .58, 12, 1, i * TAU / 4, 1.0), new T.MeshBasicMaterial({ color: hdr(colRGB(team), 3), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; grp.add(m); }
    addFx({ max: dur, upd: (dt, k) => { grp.rotation.y = k * 4; const a = Math.min(1, k * 6) * (1 - clamp((k - .85) / .15, 0, 1)); grp.scale.setScalar(1.2 - .2 * Math.min(1, k * 5)); grp.children.forEach(m => m.material.opacity = a); }, done: () => fxGroup.remove(grp) });
  }
  function scanFx(att, vic, eyeFn, dur) {
    const hv = vic.ch.hSq * 1.05, geo = new T.PlaneGeometry(.9, 1), mt = new T.MeshBasicMaterial({ color: hdr(colRGB(att.team), 2.2), transparent: true, opacity: .0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }), pl = new T.Mesh(geo, mt); fxGroup.add(pl);
    const bar = new T.Mesh(new T.BoxGeometry(1, .02, .02), new T.MeshBasicMaterial({ color: hdr('#ffffff', 3), transparent: true, blending: T.AdditiveBlending })); fxGroup.add(bar);
    const ln = [0, 1].map(() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(6), 3)); const l = new T.Line(g, new T.LineBasicMaterial({ color: hdr(colRGB(att.team), 2.6), transparent: true, blending: T.AdditiveBlending })); l.frustumCulled = false; fxGroup.add(l); return l; });
    addFx({ max: dur, upd: (dt, k) => {
      const tri = k < .5 ? k * 2 : 2 - k * 2, y = ease.io(tri) * hv, vp = vic.pos, ap = att.pos, ang = Math.atan2(ap.x - vp.x, ap.z - vp.z); pl.position.set(vp.x, y * .5 + .02, vp.z); pl.rotation.y = ang; pl.scale.set(1, Math.max(.001, y), 1); mt.opacity = .25; bar.position.set(vp.x, y + .02, vp.z); bar.rotation.y = ang;
      const e = eyeFn(), side = v3(Math.cos(ang), 0, -Math.sin(ang)).multiplyScalar(.45); [1, -1].forEach((s, i) => { const a = ln[i].geometry.attributes.position; a.setXYZ(0, e.x, e.y, e.z); a.setXYZ(1, vp.x + side.x * s, y, vp.z + side.z * s); a.needsUpdate = true; });
    }, done: () => { fxGroup.remove(pl, bar, ...ln); } });
  }

  // a crescent slash that flashes across a target, always facing the camera
  function slash(pos, team, size, ang, dur) {
    const mt = c => new T.MeshBasicMaterial({ color: c, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    const g = new T.Group(); g.add(new T.Mesh(new T.RingGeometry(.62, 1, 40, 1, 0, Math.PI * .85), mt(hdr(colRGB(team), 3.6))), new T.Mesh(new T.RingGeometry(.8, .96, 40, 1, Math.PI * .06, Math.PI * .7), mt(hdr('#ffffff', 3.4)))); g.position.copy(pos); fxGroup.add(g);
    addFx({ max: dur, upd: (dt, k) => { g.quaternion.copy(camera.quaternion); g.rotateZ(ang + k * .35); g.scale.setScalar(size * (.5 + .9 * ease.o(k))); g.children.forEach(m => { m.material.opacity = 1 - k * k; }); }, done: () => { fxGroup.remove(g); g.children.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); } });
  }
  // a defeated statue bursts into stone chunks (js/shatter_fx.js)
  function breakActor(a, kind, o = {}) { VG.SFX.shatter(a, o); }
  function removeActorLater(a) { a.dead = true; setTimeout(() => { scene.remove(a.group); if (a.trail) { scene.remove(a.trail.mesh); a.trail.mesh.geometry.dispose(); a.trail.mesh.material.dispose(); a.trail = null; } if (a.ch && a.ch.dispose) a.ch.dispose(); }, 100); }

  /* ---------- thumbnails (portraits, lineup) rendered once with a second small renderer ---------- */
  let snapR = null, snapEnv = null;
  function snapshot(type, team, w = 220, h = 300, yaw = .55, ref) {
    if (!snapR) { snapR = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); snapR.outputEncoding = T.sRGBEncoding; snapR.toneMapping = T.ACESFilmicToneMapping; snapR.toneMappingExposure = .85; snapEnv = makeEnv(snapR); }
    const sc = new T.Scene(); sc.environment = snapEnv; const ch = VG.build(type, team); sc.add(ch.group); ch.group.rotation.y = yaw;
    const a = { bob: 1, wp: { p: v3(0, 0, 0), d: v3(0, 1, 0) }, blade: { on: 1, lenMul: 1 }, eye: .3, speed: 0, gait: 0, twist: 0, lean: 0 }, P0 = ch.P && (ch.P.guard || ch.P.grip); if (P0) { a.wp.p.copy(P0.p); a.wp.d.copy(P0.d); a.twist = P0.twist; a.lean = P0.lean; }
    for (let i = 0; i < 60; i++) ch.update(a, .03, 1 + i * .03, { position: v3(0, 1, 6) });
    const k = new T.DirectionalLight('#e4ecff', 2.6); k.position.set(-3, 5, 4); sc.add(k, new T.HemisphereLight('#8fa4e0', '#1a1c28', .9), new T.PointLight(PAL[team].glow, 4, 8).translateX(2.5).translateY(1).translateZ(-2));
    const hh = ref || ch.hSq, cam = new T.PerspectiveCamera(24, w / h, .1, 50), dist = (hh * (type === 'knight' && !ref ? .9 : .72)) / Math.tan(12 * Math.PI / 180); cam.position.set(0, hh * .52, dist); cam.lookAt(0, hh * .48, 0);
    snapR.setSize(w, h, false); snapR.setClearColor(0x000000, 0); snapR.render(sc, cam); return snapR.domElement.toDataURL('image/png');
  }

  VG.S3 = { S, orb, T, v3, lerp, clamp, rnd, TAU, ease, tween, wait, addFx, flash, ring, sparks, embers, bolt, beam, arcs, scorch, crack, lock, scanFx, slash, breakActor, mkActor, removeActor, setPose, cellPos, setHighlights, init, snapshot, get camera() { return camera; }, get scene() { return scene; }, get W() { return W; }, get H() { return H; } };
})();
