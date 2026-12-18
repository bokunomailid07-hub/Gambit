/* Void Gambit - Level 5, White Pawn (Evil Fire Mage): the three fire and smoke zones (VG.L5FIRE). Needs only THREE; the game connects it in l5_theme.js.

   Three zones, all from the rig's anchors (L5P.anchors(rig), WORLD space):
     1. the staff crown (anchors.orb): flickering flame tongues rising from the branch cage around a glowing orb;
     2. the palm fireball (anchors.palm): a swirling ball of fire with wisps and a few embers;
     3. the ground fire (anchors.ground): a ring of 22 soft, overlapping flame cards (radius .21 m: it stays inside its own square) with curling dark smoke and rising embers.
   The tongues of all three zones are camera-facing ribbons (cylindrical billboards that lean a little toward the camera so they read from a high gameplay camera), drawn by one shader
   (two-octave value noise: jagged edges, a tip that breaks up, yellow-white base -> orange -> red-orange tips); their world positions and heights are written per frame into one dynamic buffer.
   COST: three draws per mage (ONE tongue mesh = every flame tongue of the three zones, the fire Points = additive, the smoke Points = normal blending) and nothing else: no lights, no textures, no per-frame allocation. The particles live in a fixed pool
   (Full 170 fire + 44 smoke, Low 110 + 22) simulated on the CPU (a few hundred small updates per mage), drawn as soft round sprites by a tiny shader that is SHARED between all mages (one program).
   The effects are written in WORLD coordinates: `holder` must cancel its parent's transform (the game sets holder.matrix = inverse(actor.matrixWorld) each frame, see l5_theme.js).
   API: make(holder, low) -> fx; step(fx, dt, anchors, k) (k 0..1 = intensity: 1 at rest, more when it casts);
        burst(fx, pos, n) (a flare of flames and embers at a world position); off(fx) (clear all and hide); dispose(fx).
   Colours (from the sheet): flame core #ffd23f -> #ff7b00 -> tips #e63900, smoke charcoal, embers #ff9a2a. */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), PI = Math.PI, TAU = PI * 2;
  const CORE = new T.Color('#ffd23f'), MID = new T.Color('#ff7b00'), TIP = new T.Color('#e63900'), EMB = new T.Color('#ff9e1b'), ASH = new T.Color('#1c1e24');
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* one shared program per kind: soft round sprites sized in world units */
  const _v2 = new T.Vector2();
  let MF = null, MS = null;
  function mats() {
    if (MF) return;
    const vs = `attribute float aSize; attribute vec4 aCol; uniform float uScale; varying vec4 vCol;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.); vCol = aCol; gl_PointSize = max(0., aSize * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`;
    const fsF = `varying vec4 vCol; void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float a = pow(1. - d, 1.6); gl_FragColor = vec4(vCol.rgb * (1. + .9 * a * a), vCol.a * a); }`;
    const fsS = `varying vec4 vCol; void main() { float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float a = (1. - d * d); gl_FragColor = vec4(vCol.rgb, vCol.a * a * a); }`;
    MF = new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fsF, uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    MS = new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fsS, uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false });
  }

  /* ---- the flame tongues: ONE mesh per mage (ground 14, palm 5, crown 7; Low 9 / 4 / 5). Each tongue is a quad (4 vertices); the vertex shader stands it up at its world base point and turns it to face the camera about the vertical axis,
     leaning its top a little toward the camera; the fragment shader cuts the jagged flame shape out of scrolling value noise. Additive, no depth write, one shared program. ---- */
  let MR = null;
  function tongueMat() {
    if (MR) return MR;
    const vs = `attribute vec3 aBase; attribute vec2 aDim; attribute vec2 aPh; varying vec2 vUv; varying float vSeed; varying float vT; varying float vKind;
      void main() {
        vec3 f = vec3(cameraPosition.x - aBase.x, 0., cameraPosition.z - aBase.z); f = normalize(f + vec3(1e-4, 0., 0.));
        vec3 r = vec3(f.z, 0., -f.x); float y = position.y;
        vec3 p = aBase + r * position.x * aDim.x + vec3(0., y * aDim.y, 0.) + f * (y * y * aDim.y * .20);
        vUv = vec2(position.x * 2., y); vSeed = fract(aPh.x); vT = aPh.y; vKind = floor(aPh.x);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`;
    const fs = `varying vec2 vUv; varying float vSeed; varying float vT; varying float vKind;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
      vec3 ramp(float v) { vec3 tip = vec3(1., .27, .0), mid = vec3(1., .5, .06), hot = vec3(1., .68, .10);   // #ff4500 tips -> orange -> #ffae19 base (no white-hot)
        return v < .5 ? mix(tip, mid, v / .5) : mix(mid, hot, (v - .5) / .5); }
      void main() {
        float y = vUv.y, x = vUv.x;
        float t = vT * (1.5 + vKind * .35);
        vec2 q = vec2(x * 1.25 + vSeed * 9., y * 2.3 - t * 2.3);
        float nz = n(q) * .6 + n(q * 2.1 + vec2(3.7, -t * 1.4)) * .4;
        float xx = x + (nz - .5) * .95 * y;
        float w = max(1. - .6 * y, .25); float body = exp(-pow(abs(xx) / w, 2.) * 2.4);   // a soft gaussian body: no hard triangle edges
        float d = body * (1. - y * .55) + (nz - .5) * .5 * (.2 + y) - y * .12;
        float a = smoothstep(.0, .95, d) * (1. - smoothstep(.3, 1., y)) * .62;   // soft alpha edge: flame cards, not hard triangles
        float v = clamp((1. - y) * .86 + (nz - .5) * .55 - .10 + d * .15, 0., 1.);       // heat falls with height: yellow-orange base, orange body, red tips
        gl_FragColor = vec4(ramp(v) * (.7 + .25 * v) * 1.25, min(1., a * 1.25));   // 1.25x brighter / more opaque so the orange-yellow pops on dark stone
      }`;
    MR = new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
    return MR;
  }
  const NG = [22, 13], NP = [5, 4], NC = [7, 5];   // tongues per zone: [Full, Low]
  function tongueGeo(n) {
    const pos = new Float32Array(n * 12), idx = [], g = new T.BufferGeometry();
    for (let i = 0; i < n; i++) { pos.set([-.5, 0, 0, .5, 0, 0, -.5, 1, 0, .5, 1, 0], i * 12); const a = i * 4; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(idx);
    g.setAttribute('aBase', new T.BufferAttribute(new Float32Array(n * 12), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aDim', new T.BufferAttribute(new Float32Array(n * 8), 2).setUsage(T.DynamicDrawUsage));
    g.setAttribute('aPh', new T.BufferAttribute(new Float32Array(n * 8), 2).setUsage(T.DynamicDrawUsage)); return g;
  }
  function tongueSet(low) {   // per-tongue constants: zone, angle, radius, base width, base height, seed
    const L = low ? 1 : 0, set = [];
    for (let i = 0; i < NG[L]; i++) set.push({ z: 0, a: i / NG[L] * TAU + rnd(-.18, .18), r: .22 + rnd(-.02, .02), w: rnd(.17, .25), h: rnd(.15, .25), seed: i * .137 + .05, ph: rnd(0, TAU), sp: rnd(7, 11) });
    for (let i = 0; i < NP[L]; i++) set.push({ z: 1, a: i / NP[L] * TAU + rnd(-.3, .3), r: .035, w: rnd(.045, .06), h: rnd(.09, .15), seed: 1 + i * .171 + .03, ph: rnd(0, TAU), sp: rnd(9, 14) });
    for (let i = 0; i < NC[L]; i++) set.push({ z: 2, a: i / NC[L] * TAU + rnd(-.3, .3), r: .035, w: rnd(.07, .095), h: rnd(.20, .32), seed: 2 + i * .113 + .07, ph: rnd(0, TAU), sp: rnd(6, 10) });
    return set;
  }
  function writeTongues(fx, o, pl, g, k) {
    const geo = fx.R.geometry, B = geo.attributes.aBase.array, D = geo.attributes.aDim.array, P = geo.attributes.aPh.array, t = fx.t; let any = false;
    fx.ts.forEach((q, i) => {
      const c = q.z === 0 ? g : q.z === 1 ? pl : o; let w = 0, h = 0, x = 0, y = 0, z = 0;
      if (c) { const fl = .82 + .18 * Math.sin(t * q.sp + q.ph) + .08 * Math.sin(t * q.sp * 2.3 + q.ph * 1.7); const kk = q.z === 0 ? Math.min(1.35, k) : Math.min(1.5, .8 + .2 * k);
        w = q.w * (.9 + .1 * fl); h = q.h * fl * kk; const sw = q.z === 0 ? .012 * Math.sin(t * 2.1 + q.ph) : 0; x = c.x + Math.cos(q.a) * (q.r + sw); z = c.z + Math.sin(q.a) * (q.r + sw); y = c.y + (q.z === 0 ? .004 : q.z === 1 ? .02 : -.01); any = true; }
      for (let v = 0; v < 4; v++) { const j = (i * 4 + v); B[j * 3] = x; B[j * 3 + 1] = y; B[j * 3 + 2] = z; D[j * 2] = w; D[j * 2 + 1] = h; P[j * 2] = q.seed; P[j * 2 + 1] = t + q.ph; }
    });
    geo.attributes.aBase.needsUpdate = geo.attributes.aDim.needsUpdate = geo.attributes.aPh.needsUpdate = true; fx.R.visible = any;
  }

  function pointsOf(n, mat) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('aSize', new T.BufferAttribute(new Float32Array(n), 1).setUsage(T.DynamicDrawUsage));
    g.setAttribute('aCol', new T.BufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage));
    const p = new T.Points(g, mat); p.frustumCulled = false; p.renderOrder = 7; p.userData.noMerge = true;
    p.onBeforeRender = (r, s, cam) => { r.getDrawingBufferSize(_v2); mat.uniforms.uScale.value = _v2.y / (2 * Math.tan(cam.fov * PI / 360)); };
    return p;
  }

  function make(holder, low) {
    mats();
    const NF = low ? 110 : 170, NS = low ? 22 : 44;
    const F = pointsOf(NF, MF), S = pointsOf(NS, MS), ts = tongueSet(!!low), R = new T.Mesh(tongueGeo(ts.length), tongueMat()); R.frustumCulled = false; R.renderOrder = 6; R.userData.noMerge = true; R.visible = false; holder.add(R, F, S);
    const mk = n => { const a = []; for (let i = 0; i < n; i++) a.push({ on: false, age: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: .1, s1: .02, kind: 0, ph: 0, ax: 0, az: 0 }); return a; };
    return { R, ts, F, S, fp: mk(NF - 2), sp: mk(NS), t: 0, acc: { st: 0, pa: 0, pe: 0, gr: 0, sm: 0, ge: 0 }, low: !!low, fi: 0, si: 0, holder };
  }

  function spawn(arr, idx) {   // next free slot, else recycle in ring order
    for (let k = 0; k < arr.length; k++) { const p = arr[(idx.v + k) % arr.length]; if (!p.on) { idx.v = (idx.v + k + 1) % arr.length; return p; } }
    const p = arr[idx.v]; idx.v = (idx.v + 1) % arr.length; return p;
  }
  function flame(fx, x, y, z, vx, vy, vz, life, s0, s1, kind, ax, az) {
    const p = spawn(fx.fp, fx._fi || (fx._fi = { v: 0 })); p.on = true; p.age = 0; p.life = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = s0; p.s1 = s1; p.kind = kind; p.ph = Math.random() * TAU; p.ax = ax || 0; p.az = az || 0;
  }
  function smoke(fx, x, y, z, vx, vy, vz, life, s0, s1) {
    const p = spawn(fx.sp, fx._si || (fx._si = { v: 0 })); p.on = true; p.age = 0; p.life = life; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.s0 = s0; p.s1 = s1; p.kind = 0; p.ph = Math.random() * TAU;
  }

  const _c = new T.Color();
  function ramp(u, out) { if (u < .35) out.copy(CORE).lerp(MID, u / .35); else out.copy(MID).lerp(TIP, (u - .35) / .65); return out; }

  function step(fx, dt, A, k) {
    if (!A) return; dt = Math.min(dt, .05); k = k == null ? 1 : k; fx.t += dt; const t = fx.t, lowK = fx.low ? .75 : 1, a = fx.acc;
    const o = A.orb, pl = A.palm, g = A.ground;
    writeTongues(fx, o, pl, g, k);
    // ---- emit ----
    if (o) { a.st += dt * 34 * k * lowK; while (a.st >= 1) { a.st -= 1; const r = rnd(0, .05), q = rnd(0, TAU);   // zone 1: tongues rising from the branch cage around the orb
        flame(fx, o.x + Math.cos(q) * r, o.y + rnd(-.02, .03), o.z + Math.sin(q) * r, rnd(-.06, .06), rnd(.7, 1.35), rnd(-.06, .06), rnd(.45, .85), rnd(.11, .17), .03, 1, rnd(.5, 1.4), q); } }
    if (pl) { a.pa += dt * 20 * k * lowK; while (a.pa >= 1) { a.pa -= 1; const q = rnd(0, TAU), r = .055;   // zone 2: wisps licking up from the ball and orbiting it
        flame(fx, pl.x + Math.cos(q) * r, pl.y + rnd(-.03, .03), pl.z + Math.sin(q) * r, Math.cos(q + 1.6) * .25, rnd(.35, .7), Math.sin(q + 1.6) * .25, rnd(.35, .6), rnd(.075, .11), .02, 2, 0, q); }
      a.pe += dt * 6 * k * lowK; while (a.pe >= 1) { a.pe -= 1; flame(fx, pl.x + rnd(-.04, .04), pl.y + .03, pl.z + rnd(-.04, .04), rnd(-.12, .12), rnd(.2, .5), rnd(-.12, .12), rnd(.8, 1.4), .014, .006, 3, 0, 0); } }
    if (g) {
      a.sm += dt * 10 * k * lowK; while (a.sm >= 1) { a.sm -= 1; const q = rnd(0, TAU), r = rnd(.12, .21);   // dark smoke curls out of the base of the flames, then drifts up and sideways in a slow curl
        smoke(fx, g.x + Math.cos(q) * r, g.y + .08, g.z + Math.sin(q) * r, -Math.sin(q) * .10 + rnd(-.04, .04), rnd(.22, .42), Math.cos(q) * .10 + rnd(-.04, .04), rnd(1.3, 2.0), .07, rnd(.20, .30)); }
      a.ge += dt * 9 * k * lowK; while (a.ge >= 1) { a.ge -= 1; const q = rnd(0, TAU), r = rnd(.08, .21); flame(fx, g.x + Math.cos(q) * r, g.y + .08, g.z + Math.sin(q) * r, rnd(-.08, .08), rnd(.35, .8), rnd(-.08, .08), rnd(1, 1.8), .014, .005, 3, 0, 0); } }

    // ---- simulate + write ----
    const FP = fx.F.geometry, fpos = FP.attributes.position.array, fsz = FP.attributes.aSize.array, fcol = FP.attributes.aCol.array;
    for (let i = 0; i < fx.fp.length; i++) {
      const p = fx.fp[i], j = i * 3, c4 = i * 4;
      if (!p.on) { fsz[i] = 0; continue; }
      p.age += dt; const u = p.age / p.life; if (u >= 1) { p.on = false; fsz[i] = 0; continue; }
      if (p.kind === 1) { p.x += (p.vx + Math.sin(t * 9 + p.ph) * .06) * dt; p.z += (p.vz + Math.cos(t * 8 + p.ph) * .06) * dt; p.y += p.vy * dt; p.vy *= 1 - .6 * dt; }   // staff tongues flicker sideways and slow as they rise
      else if (p.kind === 3) { p.x += (p.vx + Math.sin(t * 3 + p.ph) * .08) * dt; p.z += (p.vz + Math.cos(t * 2.6 + p.ph) * .08) * dt; p.y += p.vy * dt; }     // embers drift
      else { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      fpos[j] = p.x; fpos[j + 1] = p.y; fpos[j + 2] = p.z;
      let s = p.s0 + (p.s1 - p.s0) * u * u, al;
      if (p.kind === 3) { ramp(.1 + u * .2, _c).lerp(EMB, .6); al = (1 - u) * (.55 + .45 * Math.sin(t * 30 + p.ph)); s *= 1; }
      else { ramp(u, _c); al = (1 - u) * Math.min(1, u * 8 + .35); }
      fsz[i] = s; fcol[c4] = _c.r; fcol[c4 + 1] = _c.g; fcol[c4 + 2] = _c.b; fcol[c4 + 3] = al;
    }
    const sg = fx.S.geometry, spos = sg.attributes.position.array, ssz = sg.attributes.aSize.array, scol = sg.attributes.aCol.array;
    for (let i = 0; i < fx.sp.length; i++) {
      const p = fx.sp[i], j = i * 3, c4 = i * 4;
      if (!p.on) { ssz[i] = 0; continue; }
      p.age += dt; const u = p.age / p.life; if (u >= 1) { p.on = false; ssz[i] = 0; continue; }
      p.x += (p.vx + Math.sin(t * 1.7 + p.ph) * .05) * dt; p.y += p.vy * dt; p.z += (p.vz + Math.cos(t * 1.4 + p.ph) * .05) * dt; p.vy *= 1 - .25 * dt;
      spos[j] = p.x; spos[j + 1] = p.y; spos[j + 2] = p.z; ssz[i] = p.s0 + (p.s1 - p.s0) * Math.sqrt(u);
      scol[c4] = ASH.r; scol[c4 + 1] = ASH.g; scol[c4 + 2] = ASH.b; scol[c4 + 3] = .6 * Math.sin(Math.min(1, u * 6) * PI * .5) * (1 - u);
    }
    FP.attributes.position.needsUpdate = FP.attributes.aSize.needsUpdate = FP.attributes.aCol.needsUpdate = true;
    sg.attributes.position.needsUpdate = sg.attributes.aSize.needsUpdate = sg.attributes.aCol.needsUpdate = true;
    // the two glowing cores (the last two fire slots)
    core(fx, o, pl, t, k);
  }

  /* the glowing orb (staff) and the palm fireball: the two LAST fire slots are reserved for them, so they are always drawn and pulse */
  function core(fx, o, pl, t, k) {
    const FP = fx.F.geometry, pos = FP.attributes.position.array, sz = FP.attributes.aSize.array, col = FP.attributes.aCol.array, n = fx.fp.length;
    const put = (i, p, size, c, al) => { if (!p) { sz[i] = 0; return; } pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; sz[i] = size; col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b; col[i * 4 + 3] = al; };
    const f1 = 1 + .12 * Math.sin(t * 17) + .07 * Math.sin(t * 29 + 1), f2 = 1 + .1 * Math.sin(t * 13 + 2) + .08 * Math.sin(t * 23);
    _c.set('#ff8c1a'); put(n - 1, o, .3 * f1 * (.9 + .1 * k), _c, .95);                // the molten orb in the crown (#ff8c1a core, tips come from the tongues)
    _c.set('#ffb42e'); put(n - 2, pl, .2 * f2 * (.9 + .1 * k), _c, .95);               // the palm fireball (about 13 cm)
  }

  function burst(fx, pos, n) {   // a flare of flames and embers at a world position (a cast, a hit)
    n = n || 30; for (let i = 0; i < n; i++) { const q = rnd(0, TAU), up = rnd(.2, 1), sp = rnd(.6, 1.8); flame(fx, pos.x, pos.y, pos.z, Math.cos(q) * sp * (1 - up * .4), up * sp * 1.2, Math.sin(q) * sp * (1 - up * .4), rnd(.4, .9), rnd(.06, .12), .015, i % 3 ? 2 : 3, 0, q); }
  }
  function off(fx) { fx.R.visible = false; fx.R.geometry.attributes.aDim.array.fill(0); fx.R.geometry.attributes.aDim.needsUpdate = true; fx.fp.forEach(p => { p.on = false; }); fx.sp.forEach(p => { p.on = false; }); fx.F.geometry.attributes.aSize.array.fill(0); fx.S.geometry.attributes.aSize.array.fill(0); fx.F.geometry.attributes.aSize.needsUpdate = fx.S.geometry.attributes.aSize.needsUpdate = true; fx.acc.st = fx.acc.pa = fx.acc.pe = fx.acc.gr = fx.acc.sm = fx.acc.ge = 0; }
  function dispose(fx) { fx.holder.remove(fx.R, fx.F, fx.S); fx.R.geometry.dispose(); fx.F.geometry.dispose(); fx.S.geometry.dispose(); }

  VG.L5FIRE = { make, step, burst, off, dispose };
})();
