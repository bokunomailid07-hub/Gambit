/* Void Gambit - Theme 3 environment (VG.CENV): a floating obsidian-and-coral asteroid slab adrift in a nebula rift.
   - Board: 64 bevelled tiles in ONE InstancedMesh (pearl-coral / obsidian), a glowing frame (cyan on the Astral side, magenta on the Abyssal side).
   - Slab: a low-poly flat-shaded asteroid with glowing coral fault lines, stalactites underneath; floating rocks orbit it (one InstancedMesh).
   - Flora: bioluminescent tendrils (two InstancedMeshes: cel stalks + glowing bulbs) that sway in the vertex shader; no per-frame CPU work.
   - Spores: one Points object animated on the GPU (a drift phase uniform the CPU advances by dt * speed, so a speed change never jumps).
   - Sky: a nebula shader (two cheap fbm layers + a rift band + stars) on a camera-centred sphere.
   - Check reactivity: while a king is in check the nebula, the rim light on every piece (shared uniforms in js/cosmos_rigs.js), the key light and the spore drift
     ease toward an alert grade, and ease back when the check is answered. Everything is lerped by dt: frame-rate independent.
   Registered with VG.ThemeRuntime as 'cosmos': mount / unmount / release / rehearse (every one-shot effect + the dissolve twins compiled before the first capture). */
(function () {
  const VG = window.VG, T = window.THREE, RT = VG.ThemeRuntime, ENV = VG.ENV, PI = Math.PI, TAU = PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a), hdr = (h, k) => new T.Color(h).multiplyScalar(k), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mobile = () => !!(RT && RT.profile.mobile);
  let G = null, E = null, saved = null;
  const CK = { v: 0 };   // eased check level 0..1

  const NOISE = 'float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
    'float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
    'float fbm(vec3 p){ float a = .5, s = 0.0; for (int i = 0; i < 3; i++) { s += a * vn(p); p = p * 2.03 + 3.1; a *= .5; } return s; }\n';

  function toon(col, o = {}) { const m = new T.MeshToonMaterial(Object.assign({ color: col, gradientMap: VG.CX && VG.CX.mats('white').body.gradientMap }, o)); return m; }

  function build(ctx) {
    G = new T.Group(); G.name = 'cosmosWorld'; E = {}; const sh = !!(VG.theme && VG.theme.shadows);

    /* ---------- sky: nebula + rift + stars ---------- */
    const sky = new T.Mesh(new T.SphereGeometry(90, 40, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { uT: { value: 0 }, uCk: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: 'uniform float uT; uniform float uCk; varying vec3 vD;\n' + NOISE +
        'void main(){ vec3 d = normalize(vD); float n1 = fbm(d * 2.1 + vec3(uT * .006, 0., uT * .004)); float n2 = fbm(d * 4.3 + n1 * 1.7 + vec3(0., uT * .01, 0.));\n' +
        ' vec3 c = mix(vec3(.012, .01, .04), vec3(.035, .02, .09), smoothstep(-.4, .6, d.y));\n' +
        ' vec3 mag = mix(vec3(1., 0., .5), vec3(1., .1, .2), uCk), uv = vec3(.62, 0., 1.), cy = vec3(0., .94, 1.);\n' +
        ' c += uv * .32 * smoothstep(.38, .82, n1) + mag * .28 * smoothstep(.5, .9, n2) * smoothstep(-.6, .5, -d.x) + cy * .16 * smoothstep(.55, .95, n2) * smoothstep(-.3, .7, d.x);\n' +
        ' vec3 rn = normalize(vec3(.25, .9, -.45)); float rd = abs(dot(d, rn)) + (n2 - .5) * .08; float rift = exp(-rd * 26.) * smoothstep(-.2, .3, d.z * -1. + .2);\n' +
        ' c += mix(vec3(.9, .35, 1.), vec3(1., .3, .45), uCk) * rift * (1.1 + .6 * uCk) + vec3(1.) * exp(-rd * 90.) * .7 * smoothstep(-.2, .3, -d.z + .2);\n' +
        ' float st = h3(floor(d * 260.)); c += vec3(.8, .9, 1.) * step(.9965, st) * (.5 + .5 * sin(uT * 2. + st * 90.));\n' +
        ' c *= 1. + uCk * .35; gl_FragColor = vec4(c, 1.); }' }));
    sky.renderOrder = -10; sky.frustumCulled = false; G.add(sky); E.sky = sky;

    /* ---------- board ---------- */
    const tileG = new T.BoxGeometry(.955, .12, .955, 1, 1, 1); tileG.translate(0, -.06, 0);
    const tiles = new T.InstancedMesh(tileG, toon('#ffffff'), 64), m4 = new T.Matrix4(), cc = new T.Color();
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const i = r * 8 + c, light = (c + r) % 2 === 1, v = (Math.sin(c * 12.9 + r * 78.2) * 43758.5 % 1 + 1) % 1; m4.makeTranslation(c - 3.5, (v - .5) * .006, 3.5 - r); tiles.setMatrixAt(i, m4); tiles.setColorAt(i, light ? cc.set('#c99a8c').offsetHSL((v - .5) * .02, 0, (v - .5) * .05) : cc.set('#1d1728').offsetHSL(0, 0, (v - .5) * .03)); }
    tiles.receiveShadow = true; G.add(tiles); E.tiles = tiles;
    const under = new T.Mesh(new T.BoxGeometry(8.06, .16, 8.06), toon('#07050c')); under.position.y = -.1; under.receiveShadow = true; G.add(under);
    // glowing seams between the tiles (one merged mesh) and the frame
    const seams = []; for (let i = 0; i <= 8; i++) { const p = i - 4; seams.push(new T.BoxGeometry(8.0, .01, .02).translate(0, -.035, p), new T.BoxGeometry(.02, .01, 8.0).translate(p, -.035, 0)); }
    const seam = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(seams), new T.MeshBasicMaterial({ color: hdr('#8a5cff', 1.1) })); G.add(seam); seams.forEach(g => g.dispose());
    const frameM = toon('#120e1a'), frame = new T.Group(); G.add(frame);
    [[0, 4.25, 8.9, .5], [0, -4.25, 8.9, .5], [4.25, 0, .5, 8.0], [-4.25, 0, .5, 8.0]].forEach(([x, z, w, d]) => { const b = new T.Mesh(new T.BoxGeometry(w, .22, d), frameM); b.position.set(x, -.08, z); b.receiveShadow = true; frame.add(b); });
    const edgeC = new T.MeshBasicMaterial({ color: hdr('#00f0ff', 2.2) }), edgeM = new T.MeshBasicMaterial({ color: hdr('#ff007f', 2.2) }), edgeU = new T.MeshBasicMaterial({ color: hdr('#9e00ff', 2) });
    [[0, 4.03, 8.06, .03, edgeC], [0, -4.03, 8.06, .03, edgeM], [4.03, 2, .03, 4.03, edgeC], [-4.03, 2, .03, 4.03, edgeC], [4.03, -2, .03, 4.03, edgeM], [-4.03, -2, .03, 4.03, edgeM],
      [0, 4.48, 8.94, .025, edgeC], [0, -4.48, 8.94, .025, edgeM], [4.48, 0, .025, 8.94, edgeU], [-4.48, 0, .025, 8.94, edgeU]].forEach(([x, z, w, d, m]) => { const b = new T.Mesh(new T.BoxGeometry(w, .03, d), m); b.position.set(x, .02, z); frame.add(b); });
    [[-4.25, -4.25], [4.25, -4.25], [-4.25, 4.25], [4.25, 4.25]].forEach(([x, z]) => { const p = new T.Mesh(new T.OctahedronGeometry(.18, 0), z > 0 ? edgeC : edgeM); p.position.set(x, .32, z); p.scale.y = 1.8; frame.add(p); E.pylons = (E.pylons || []).concat(p); const b = new T.Mesh(new T.CylinderGeometry(.16, .24, .26, 6), frameM); b.position.set(x, .05, z); frame.add(b); });

    /* ---------- the asteroid slab ---------- */
    const slabG = new T.IcosahedronGeometry(1, 3), sp = slabG.attributes.position, cols = new Float32Array(sp.count * 3), v = new T.Vector3(), ob = new T.Color('#191322'), co = new T.Color('#c0624f'), deep = new T.Color('#0b0812');
    const vkey = (x, y, z) => Math.round(x * 1000) + ',' + Math.round(y * 1000) + ',' + Math.round(z * 1000), jit = {};
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i); const k = vkey(v.x, v.y, v.z); if (!jit[k]) jit[k] = 1 + (Math.sin(v.x * 7.1 + v.z * 3.7) * Math.cos(v.y * 5.3 + v.x * 2.1)) * .12 + rnd(-.04, .04);
      v.multiplyScalar(jit[k]); v.set(v.x * 7.4, v.y * 2.6, v.z * 7.4); if (v.y > -.25) v.y = -.25 - (Math.abs(v.x) + Math.abs(v.z)) * .004; if (v.y < -1) v.y *= 1 + (1 - Math.hypot(v.x, v.z) / 7.5) * .9; sp.setXYZ(i, v.x, v.y, v.z);
    }
    for (let i = 0; i < sp.count; i += 3) { const y = (sp.getY(i) + sp.getY(i + 1) + sp.getY(i + 2)) / 3, f = Math.sin(sp.getX(i) * 1.3 + sp.getZ(i) * .7) > .55 ? co : y < -2.5 ? deep : ob; for (let j = 0; j < 3; j++) { cols[(i + j) * 3] = f.r; cols[(i + j) * 3 + 1] = f.g; cols[(i + j) * 3 + 2] = f.b; } }
    slabG.setAttribute('color', new T.BufferAttribute(cols, 3)); slabG.deleteAttribute('uv'); slabG.computeVertexNormals();
    const slab = new T.Mesh(slabG, toon('#ffffff', { vertexColors: true })); slab.receiveShadow = true; G.add(slab); E.slab = slab;
    // glowing fault lines down the flanks, stalactites under the slab
    const faults = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + rnd(-.15, .15), r0 = rnd(6.6, 7.2), pts = []; let y = -.3; for (let j = 0; j < 6; j++) { const r = r0 * (1 - j * .05), aa = a + Math.sin(j * 1.7 + i) * .05; pts.push(new T.Vector3(Math.cos(aa) * r, y, Math.sin(aa) * r)); y -= rnd(.25, .45); } faults.push(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, .035, 4, false)); }
    const fault = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(faults), new T.MeshBasicMaterial({ color: hdr('#ff6a4a', 2.1) })); G.add(fault); faults.forEach(g => g.dispose()); E.fault = fault;
    const stal = []; for (let i = 0; i < 22; i++) { const a = rnd(0, TAU), r = rnd(0, 5.6), h = rnd(1, 3.4); stal.push(new T.ConeGeometry(rnd(.25, .6), h, 5).rotateX(PI).translate(Math.cos(a) * r, -2.2 - h / 2 + (r / 6), Math.sin(a) * r)); }
    const st = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(stal.map(g => { g.deleteAttribute('uv'); return g; })), toon('#140f1c')); G.add(st); stal.forEach(g => g.dispose());

    /* ---------- tendril flora (instanced, swayed in the vertex shader) ---------- */
    const N = mobile() ? 46 : 78, stalkG = new T.CylinderGeometry(.018, .06, 1, 6, 8, true).translate(0, .5, 0), bulbG = new T.SphereGeometry(.075, 8, 6).translate(0, 1.02, 0);
    const sway = (m, u) => { m.onBeforeCompile = s => { s.uniforms.uT = u.uT; s.uniforms.uSw = u.uSw; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform float uSw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nfloat cxPh = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3; float cxH = clamp(position.y, 0.0, 1.1); transformed.x += sin(uT * 1.1 * uSw + cxPh) * cxH * cxH * .22; transformed.z += cos(uT * .8 * uSw + cxPh * 1.3) * cxH * cxH * .16;\n#endif'); }; m.customProgramCacheKey = () => 'cxSway' + m.type; };
    E.sw = { uT: { value: 0 }, uSw: { value: 1 } };
    const stalkM = toon('#ffffff'); sway(stalkM, E.sw); const bulbM = new T.MeshBasicMaterial({ color: '#ffffff' }); sway(bulbM, E.sw);
    const stalks = new T.InstancedMesh(stalkG, stalkM, N), bulbs = new T.InstancedMesh(bulbG, bulbM, N), q = new T.Quaternion(), s3 = new T.Vector3(), p3 = new T.Vector3(), e = new T.Euler();
    for (let i = 0; i < N; i++) {
      let x, z; do { const a = rnd(0, TAU), r = rnd(4.75, 6.9); x = Math.cos(a) * r; z = Math.sin(a) * r; } while (Math.abs(x) < 4.7 && Math.abs(z) < 4.7);
      const h = rnd(.5, 1.6), white = z > rnd(-1.5, 1.5); p3.set(x, -.3, z); q.setFromEuler(e.set(rnd(-.2, .2), rnd(0, TAU), rnd(-.2, .2))); s3.set(1, h, 1); m4.compose(p3, q, s3);
      stalks.setMatrixAt(i, m4); bulbs.setMatrixAt(i, m4); stalks.setColorAt(i, cc.set(white ? '#2a6a70' : '#3d1260')); bulbs.setColorAt(i, cc.set(white ? (i % 3 ? '#00f0ff' : '#80ffdb') : (i % 3 ? '#ff007f' : '#9e00ff')).multiplyScalar(2.2));
    }
    stalks.frustumCulled = bulbs.frustumCulled = false; G.add(stalks, bulbs);
    // bulbs: same base matrix as their stalk but unscaled (no squashed spheres); the stalk height rides in an instanced attribute and the tip sways exactly like the stalk tip
    const hgt = new Float32Array(N);
    for (let i = 0; i < N; i++) { stalks.getMatrixAt(i, m4); m4.decompose(p3, q, s3); hgt[i] = s3.y; s3.set(1, 1, 1); m4.compose(p3, q, s3); bulbs.setMatrixAt(i, m4); }
    bulbG.setAttribute('aH', new T.InstancedBufferAttribute(hgt, 1));
    bulbM.onBeforeCompile = s => { s.uniforms.uT = E.sw.uT; s.uniforms.uSw = E.sw.uSw; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform float uSw; attribute float aH;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += aH - 1.02;\n#ifdef USE_INSTANCING\nfloat cxPh = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3; transformed.x += sin(uT * 1.1 * uSw + cxPh) * .22; transformed.z += cos(uT * .8 * uSw + cxPh * 1.3) * .16;\n#endif'); };
    bulbM.customProgramCacheKey = () => 'cxBulb';
    E.stalks = stalks; E.bulbs = bulbs;

    /* ---------- floating rocks ---------- */
    const NR = mobile() ? 16 : 28, rocks = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), toon('#241b30'), NR); E.rockMeta = [];
    for (let i = 0; i < NR; i++) { const m = { r: rnd(9, 22), a: rnd(0, TAU), y: rnd(-5, 6), s: rnd(.25, 1.3), w: rnd(.01, .04) * (Math.random() < .5 ? -1 : 1), rx: rnd(0, TAU), ry: rnd(0, TAU), sp: rnd(.1, .4) }; E.rockMeta.push(m); }
    rocks.frustumCulled = false; G.add(rocks); E.rocks = rocks;

    /* ---------- spores (GPU drift) ---------- */
    const NS = mobile() ? 260 : 560, spG = new T.BufferGeometry(), base = new Float32Array(NS * 3), sc = new Float32Array(NS * 3), sd = new Float32Array(NS);
    const pal = ['#00f0ff', '#80ffdb', '#ff007f', '#9e00ff', '#ffffff'];
    for (let i = 0; i < NS; i++) { const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * 13; base[i * 3] = Math.cos(a) * r; base[i * 3 + 1] = rnd(0, 9); base[i * 3 + 2] = Math.sin(a) * r; cc.set(pal[i % 5]); sc[i * 3] = cc.r; sc[i * 3 + 1] = cc.g; sc[i * 3 + 2] = cc.b; sd[i] = Math.random(); }
    spG.setAttribute('position', new T.BufferAttribute(base, 3)); spG.setAttribute('color', new T.BufferAttribute(sc, 3)); spG.setAttribute('aS', new T.BufferAttribute(sd, 1));
    const spM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexColors: true, uniforms: { uPh: { value: 0 }, uT: { value: 0 }, uScale: { value: 300 } },
      vertexShader: 'uniform float uPh; uniform float uT; uniform float uScale; attribute float aS; varying vec3 vC; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y + uPh * (.35 + aS * .65), 9.0) - 1.4; p.x += sin(uT * .4 + aS * 30.) * .35; p.z += cos(uT * .33 + aS * 21.) * .35; vC = color; vA = smoothstep(-1.4, -.6, p.y) * (1. - smoothstep(6.5, 7.6, p.y)) * (.55 + .45 * sin(uT * 2.3 + aS * 50.)); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (2.2 + aS * 3.5) * uScale / max(.1, -mv.z) * .012; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord - .5; float f = 1. - smoothstep(.1, .5, length(d)); gl_FragColor = vec4(vC * 1.8, f * vA); if (gl_FragColor.a < .01) discard; }' });
    const spores = new T.Points(spG, spM); spores.frustumCulled = false; spores.renderOrder = 5; G.add(spores); E.spores = spores;

    /* ---------- lights ---------- */
    const hemi = new T.HemisphereLight('#a8c2d4', '#2a1a34', .5), key = new T.DirectionalLight('#fff4e4', .95), rimC = new T.DirectionalLight('#7fe9ff', .22), rimM = new T.DirectionalLight('#ff4fa8', .22);
    key.position.set(-5, 11, 6); rimC.position.set(-7, 4, 9); rimM.position.set(7, 4, -9); G.add(hemi, key, key.target, rimC, rimM);
    if (RT) RT.configureSun(key, { enabled: sh, extent: 6.5, size: mobile() ? 1024 : 2048 }); else key.castShadow = sh;
    E.key = key; E.hemi = hemi; E.rimC = rimC; E.rimM = rimM; E.keyBase = key.color.clone(); E.keyAlert = new T.Color('#ff9ab8');
    ctx.scene.add(G);
  }

  /* ---------- swap in / out ---------- */
  function enter(ctx) {
    if (!G) build(ctx); else if (!G.parent) ctx.scene.add(G); const sc = ctx.scene;
    saved = { fog: sc.fog, env: sc.environment, bg: ctx.bgScene.background, exp: ctx.S.grade.exposure.value, bloom: [ctx.S.grade.bloom.strength, ctx.S.grade.bloom.radius, ctx.S.grade.bloom.threshold], hl: ENV.hlCols };
    ctx.stoneObjs.forEach(o => { o.visible = false; }); const E0 = ctx.S.env; if (E0) { if (E0.haze) E0.haze.visible = false; if (E0.dust) E0.dust.visible = false; }
    G.visible = true; sc.fog = new T.FogExp2('#0d0920', .011); sc.environment = null; ctx.bgScene.background = new T.Color('#05030c');
    ctx.S.grade.exposure.value = .95; ctx.S.grade.bloom.strength = .5; ctx.S.grade.bloom.radius = .42; ctx.S.grade.bloom.threshold = 1.15;
    ENV.hlCols = { colors: { capture: '#ff2a8a', select: '#c8fff4', check: '#ff2a4a', last: '#a98bff', move: '#00f0ff' }, k: { capture: 2.4, select: 1.2, check: 2.7, last: .9, move: 1.8 } };
    CK.v = 0;
  }
  function leave(ctx) {
    if (!G || !saved) return; const sc = ctx.scene; G.visible = false; ctx.stoneObjs.forEach(o => { o.visible = true; }); const E0 = ctx.S.env; if (E0) { if (E0.haze) E0.haze.visible = true; if (E0.dust) E0.dust.visible = true; }
    sc.fog = saved.fog; sc.environment = saved.env; ctx.bgScene.background = saved.bg; ctx.S.grade.exposure.value = saved.exp; ctx.S.grade.bloom.strength = saved.bloom[0]; ctx.S.grade.bloom.radius = saved.bloom[1]; ctx.S.grade.bloom.threshold = saved.bloom[2]; ENV.hlCols = saved.hl;
    const U = VG.CX && VG.CX.U; if (U) { U.rimK.value = 1; U.rim.white.value.set(VG.CX.PAL.white.rim); U.rim.black.value.set(VG.CX.PAL.black.rim); }
  }

  /* ---------- per frame (no allocation) ---------- */
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler(), _cw = new T.Color(), _cb = new T.Color(), _hw = new T.Color('#ffffff'), _hb = new T.Color('#ff1f4a');
  let sporePh = 0;
  function update(S, dt, t, camera) {
    if (!G || !G.visible) return;
    msaaTick();
    const g = VG.game, chk = !!(g && g.active && !g.over && g.status && g.status.check); CK.v += ((chk ? 1 : 0) - CK.v) * Math.min(1, dt * 2.2); const k = CK.v;
    E.sky.position.copy(camera.position); const su = E.sky.material.uniforms; su.uT.value = t; su.uCk.value = k;
    E.sw.uT.value = t; E.sw.uSw.value = 1 + k * 1.2;
    sporePh += dt * (.32 + k * .9); const pu = E.spores.material.uniforms; pu.uPh.value = sporePh; pu.uT.value = t; if (VG.S3) pu.uScale.value = VG.S3.H;
    for (let i = 0; i < E.rockMeta.length; i++) { const m = E.rockMeta[i], a = m.a + t * m.w; _p.set(Math.cos(a) * m.r, m.y + Math.sin(t * .3 + m.r) * .4, Math.sin(a) * m.r); _q.setFromEuler(_e.set(m.rx + t * m.sp, m.ry + t * m.sp * .7, 0)); _s.setScalar(m.s); _m.compose(_p, _q, _s); E.rocks.setMatrixAt(i, _m); }
    E.rocks.instanceMatrix.needsUpdate = true;
    if (E.pylons) for (let i = 0; i < E.pylons.length; i++) { const p = E.pylons[i]; p.rotation.y = t * .6 + i; p.position.y = .34 + Math.sin(t * 1.2 + i) * .05; }
    // check reactivity: rim colour / strength on every piece, the key light, the rim lights
    const U = VG.CX && VG.CX.U; if (U) { U.rimK.value = 1 + k * .7 + k * .25 * Math.sin(t * 6); U.rim.white.value.copy(_cw.set(VG.CX.PAL.white.rim)).lerp(_hw, k * .6); U.rim.black.value.copy(_cb.set(VG.CX.PAL.black.rim)).lerp(_hb, k * .7); }
    E.key.color.copy(E.keyBase).lerp(E.keyAlert, k * .45); E.rimM.intensity = .22 + k * .6; E.rimC.intensity = .22 + k * .2;
    if (VG.audioC) VG.audioC.tension(k);
    E.fault.material.color.setRGB(2.1 * (1 + k * .4), .9 * (1 - k * .5), .62 * (1 + k * .3));
    if (S.hlGroup) S.hlGroup.children.forEach(h => { const u = h.userData; if (!u || !u.gl) return; const f = (.78 + .22 * Math.sin(t * 8 + u.ph) + (ENV.vn(t * 9 + u.ph, 1, 4) - .5) * .35) * u.a * 1.2; u.gl.material.opacity = .42 * f; u.bars.forEach(b => b.material.color.copy(u.base).multiplyScalar(.55 + .6 * f)); });
  }
  /* ---------- multisampled anti-aliasing ----------
     The canvas' own antialias flag does nothing here: the game draws through the bloom composer into a half-float render target, and that target had no MSAA,
     so every edge (rings, blades, armour, the ink outline) was aliased. While Cosmos is up the composer's read target gets 4x MSAA (WebGL2), resolved by three
     after each pass. The final pass is told not to swap, so ONE target needs samples (4x desktop, 2x phones). At a pixel ratio of 1.75+ the supersampling already smooths edges and the
     samples are dropped (4x MSAA at 2x on a big monitor would cost ~200 MB). The governor / quality can change the ratio at any time, so it is re-checked per frame. */
  const MS = { rb: null, fp: null, sw: true, r: null };
  function msaaMount(ctx, c) {
    const r = ctx.renderer, comp = ctx.composer; if (!r || !comp || !r.capabilities.isWebGL2 || !comp.passes.length) return;
    MS.r = r; MS.fp = comp.passes[comp.passes.length - 1]; MS.sw = MS.fp.needsSwap; MS.fp.needsSwap = false; MS.rb = comp.readBuffer; msaaTick();
    c.restore(() => { if (MS.fp) MS.fp.needsSwap = MS.sw; if (MS.rb && MS.rb.samples) { MS.rb.samples = 0; MS.rb.dispose(); } MS.rb = MS.fp = MS.r = null; });
  }
  function msaaTick() { const rb = MS.rb; if (!rb) return; const want = MS.r.getPixelRatio() >= 1.75 || (VG.gfx && VG.gfx.settings.quality === 'low') ? 0 : (RT && RT.profile.mobile ? 2 : 4); /* phones: 2x (a half-float target is bandwidth-heavy on tilers) */ if (rb.samples !== want) { rb.samples = want; rb.dispose(); } }

  VG.CENV = { enter, leave, update, get check() { return CK.v; }, get msaa() { return MS.rb ? MS.rb.samples : -1; } };

  /* ---------- Theme 3 as a ThemeRuntime container ---------- */
  if (RT) RT.register('cosmos', {
    perf: { managed: true, throttle: {} },
    prepare: async () => { if (VG.CX && VG.CX.preload) await VG.CX.preload(); },   // sculpted GLB bodies listed in models/cosmos/manifest.json (procedural cel rigs otherwise)
    mount(ctx, c) {
      enter(ctx); c.own(G); msaaMount(ctx, c); if (VG.CX && VG.CX.mountHalos) VG.CX.mountHalos(ctx, c);
      const sp = c.pool({ scene: ctx.scene, max: 2048, additive: true, map: RT.glowTexture() }), dp = c.pool({ scene: ctx.scene, max: 512, additive: false, map: RT.puffTexture() });
      RT.fx.sparkle = sp; RT.fx.dust = dp; const SFX = VG.SFX, dust0 = SFX.dust;
      SFX.dust = (pos, o = {}) => dp.emit(pos, { kind: 1, n: o.n || 6, size: o.size || .5, life: o.life || .9, spread: o.spread || .35, up: o.up == null ? .5 : o.up, cols: [o.col || '#6b5a8a'], k: 1 });
      c.restore(() => { SFX.dust = dust0; RT.fx.sparkle = RT.fx.dust = null; });
      if (ctx.fx) c.restore(RT.disposingRemove(ctx.fx));
      if (VG.CM && VG.CM.mount) VG.CM.mount(ctx, c);   // the choreography's preallocated smear / beam / callout objects
      if (VG.audioC) { VG.audioC.start(); c.restore(() => VG.audioC.stop()); }
    },
    // every one-shot effect + the dissolve twins of the rigs compiled before the first capture
    rehearse(ctx, c) {
      const X = VG.S3, S = X.S, p = new T.Vector3(0, -40, 0), q = new T.Vector3(1, -40, 0), undoCM = VG.CM && VG.CM.rehearse ? VG.CM.rehearse() : null, run = f => { try { f(); } catch (e) { console.warn('[VG.ThemeRuntime] cosmos rehearsal step failed', e); } };
      [() => X.ring(p, 'white', .1, 1, .2), () => X.ring(p, 'white', .1, 1, .2, .1, true), () => X.flash(p, 'white', 1, .1, true), () => X.flash(p, 'white', 1, .1), () => X.sparks(p, 4, 'white', 1, .2, .1), () => X.sparks(p, 4, 'white', 1, .2, .1, { white: true }),
        () => X.embers(p, 4, 'white', .2), () => X.beam(p, q, 'white', .1, .03), () => X.bolt(p, q, 'white', .1, .05), () => X.slash(p, 'white', 1, 0, .1), () => X.lock(p, 'white', .1), () => X.scorch(p, 'white', 1, .1), () => X.arcs(p, q, 'white', .1), () => X.crack(p, 'white', 1, .1),
      ].forEach(run);
      run(() => {   // dissolve twins on the real skinned meshes (one piece of each team), compiled with the scene, then put back
        const undo = [];
        ['white', 'black'].forEach(team => { const a = S.actors.find(x => x.team === team && x.ch && x.ch.cx); if (!a) return; const tw = VG.CX.dissolveTwins(team, a.ch.mask); a.ch.meshes.forEach((m, i) => { undo.push([m, m.material]); m.material = m.userData.ink ? tw[2] : i === 0 ? tw[0] : tw[1]; }); tw.forEach(m => c.held.push(m)); });
        try { RT.compile(ctx); } finally { undo.forEach(([m, mt]) => { m.material = mt; }); }
      });
      return undoCM;   // RT.rehearse compiles once more with the smear ribbon visible, then calls this
    },
    unmount: ctx => leave(ctx),
    release() { if (VG.CX) VG.CX.release(); },
    endMatch(ctx, c) { c.pools.forEach(p => p.clear()); }
  });
})();
