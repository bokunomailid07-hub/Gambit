/* Void Gambit - Level 5, White Pawn (Evil Fire Mage): the three fire and smoke zones (VG.L5FIRE). Needs only THREE; the game connects it in l5_theme.js.

   Three zones, all from the rig's anchors (L5P.anchors(rig), WORLD space):
     1. the staff crown (anchors.orb): flickering flame tongues rising from the branch cage around a glowing orb;
     2. the palm fireball (anchors.palm): a swirling ball of fire with wisps and a few embers;
     3. the ground ring (anchors.ground): a swirling ring of low flames under the boots, dark smoke and rising embers.
   COST: three draws per mage (the ground-ring mesh, the fire Points = additive, the smoke Points = normal blending) and nothing else: no lights, no textures, no per-frame allocation. The particles live in a fixed pool
   (Full 170 fire + 44 smoke, Low 110 + 22) simulated on the CPU (a few hundred small updates per mage), drawn as soft round sprites by a tiny shader that is SHARED between all mages (one program).
   The effects are written in WORLD coordinates: `holder` must cancel its parent's transform (the game sets holder.matrix = inverse(actor.matrixWorld) each frame, see l5_theme.js).
   API: make(holder, low) -> fx; step(fx, dt, anchors, k) (k 0..1 = intensity: 1 at rest, more when it casts);
        burst(fx, pos, n) (a flare of flames and embers at a world position); off(fx) (clear all and hide); dispose(fx).
   Colours (from the sheet): flame core #ffd23f -> #ff7b00 -> tips #e63900, smoke charcoal, embers #ff9a2a. */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), PI = Math.PI, TAU = PI * 2;
  const CORE = new T.Color('#ffd23f'), MID = new T.Color('#ff7b00'), TIP = new T.Color('#e63900'), EMB = new T.Color('#ff9a2a'), ASH = new T.Color('#4b4e58');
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

  /* ---- the ground ring: ONE mesh per mage, an open wall of flame tongues (kind 0) standing on a glowing flat ring (kind 1), drawn by one shader with value noise; additive, no depth write ---- */
  let MR = null, RGEO = {};
  function ringMat(low) {
    if (MR) return MR;
    const vs = `attribute float aKind; varying vec2 vUv; varying float vKind; void main() { vUv = uv; vKind = aKind; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
    const fs = `uniform float uTime; uniform float uK; varying vec2 vUv; varying float vKind;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }
      vec3 ramp(float v) { return v > .55 ? mix(vec3(1., .48, .0), vec3(1., .82, .25), (v - .55) / .45) : mix(vec3(.75, .12, .02), vec3(1., .48, .0), v / .55); }
      void main() {
        float v, a;
        if (vKind < .5) {                                    // the wall: tongues that swirl round the ring and lick upward
          float u = vUv.x * 14. + uTime * 1.1;
          float f = n(vec2(u, vUv.y * 2.6 - uTime * 2.4)) * .65 + n(vec2(u * 2.1 + 3., vUv.y * 5. - uTime * 3.4)) * .35;
          v = clamp(f * 1.45 - vUv.y * 1.15 + .22, 0., 1.); a = v * smoothstep(0., .08, vUv.y) * (1. - vUv.y * .35);
        } else {                                             // the flat ring: a hot glow with flicker
          float r = abs(vUv.x - .5) * 2.; float fl = .75 + .25 * n(vec2(vUv.y * 24. + uTime * 1.6, uTime * 2.));
          v = clamp((1. - r * r) * fl, 0., 1.) * .8; a = v * .7;
        }
        gl_FragColor = vec4(ramp(v) * (.8 + v), a * uK);
      }`;
    MR = new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { uTime: { value: 0 }, uK: { value: 1 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
    return MR;
  }
  function ringGeo(low) {
    const key = low ? 'l' : 'f'; if (RGEO[key]) return RGEO[key];
    const N = low ? 28 : 44, pos = [], uv = [], kind = [], idx = [];
    for (let i = 0; i <= N; i++) { const q = i / N * TAU, c = Math.cos(q), s = Math.sin(q);      // wall: bottom radius .47, top .41, .26 high
      pos.push(c * .47, 0, s * .47, c * .41, .26, s * .41); uv.push(i / N, 0, i / N, 1); kind.push(0, 0); }
    for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const b = pos.length / 3;
    for (let i = 0; i <= N; i++) { const q = i / N * TAU, c = Math.cos(q), s = Math.sin(q);      // flat ring: inner .3, outer .62 (uv.x 0 / 1 across the width, uv.y round)
      pos.push(c * .3, .004, s * .3, c * .62, .004, s * .62); uv.push(0, i / N, 1, i / N); kind.push(1, 1); }
    for (let i = 0; i < N; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('aKind', new T.Float32BufferAttribute(kind, 1)); g.setIndex(idx);
    return (RGEO[key] = g);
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
    const F = pointsOf(NF, MF), S = pointsOf(NS, MS), R = new T.Mesh(ringGeo(!!low), ringMat()); R.frustumCulled = false; R.renderOrder = 6; R.userData.noMerge = true; R.visible = false; holder.add(R, F, S);
    const mk = n => { const a = []; for (let i = 0; i < n; i++) a.push({ on: false, age: 0, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s0: .1, s1: .02, kind: 0, ph: 0, ax: 0, az: 0 }); return a; };
    return { R, F, S, fp: mk(NF - 2), sp: mk(NS), t: 0, acc: { st: 0, pa: 0, pe: 0, gr: 0, sm: 0, ge: 0 }, low: !!low, fi: 0, si: 0, holder };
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
    if (g) { fx.R.visible = true; fx.R.position.set(g.x, g.y, g.z); const pk = 1 + .05 * Math.sin(t * 5); fx.R.scale.set(.84 * pk, 1.15 + .12 * (k - 1), .84 * pk); MR.uniforms.uTime.value = t; MR.uniforms.uK.value = Math.min(1.3, .68 * k); } else fx.R.visible = false;
    // ---- emit ----
    if (o) { a.st += dt * 34 * k * lowK; while (a.st >= 1) { a.st -= 1; const r = rnd(0, .05), q = rnd(0, TAU);   // zone 1: tongues rising from the branch cage around the orb
        flame(fx, o.x + Math.cos(q) * r, o.y + rnd(-.02, .03), o.z + Math.sin(q) * r, rnd(-.06, .06), rnd(.7, 1.35), rnd(-.06, .06), rnd(.45, .85), rnd(.11, .17), .03, 1, rnd(.5, 1.4), q); } }
    if (pl) { a.pa += dt * 20 * k * lowK; while (a.pa >= 1) { a.pa -= 1; const q = rnd(0, TAU), r = .055;   // zone 2: wisps licking up from the ball and orbiting it
        flame(fx, pl.x + Math.cos(q) * r, pl.y + rnd(-.03, .03), pl.z + Math.sin(q) * r, Math.cos(q + 1.6) * .25, rnd(.35, .7), Math.sin(q + 1.6) * .25, rnd(.35, .6), rnd(.075, .11), .02, 2, 0, q); }
      a.pe += dt * 6 * k * lowK; while (a.pe >= 1) { a.pe -= 1; flame(fx, pl.x + rnd(-.04, .04), pl.y + .03, pl.z + rnd(-.04, .04), rnd(-.12, .12), rnd(.2, .5), rnd(-.12, .12), rnd(.8, 1.4), .014, .006, 3, 0, 0); } }
    if (g) { a.gr += dt * 22 * k * lowK; while (a.gr >= 1) { a.gr -= 1; const q = rnd(0, TAU), r = .46 + rnd(-.04, .04);   // zone 3: the ring of low flames, swirling
        flame(fx, g.x + Math.cos(q) * r, g.y + .012, g.z + Math.sin(q) * r, -Math.sin(q) * .9, rnd(.12, .3), Math.cos(q) * .9, rnd(.35, .55), rnd(.1, .14), .02, 4, 0, q); }
      a.sm += dt * 11 * k * lowK; while (a.sm >= 1) { a.sm -= 1; const q = rnd(0, TAU), r = rnd(.2, .46); smoke(fx, g.x + Math.cos(q) * r, g.y + .05, g.z + Math.sin(q) * r, -Math.sin(q) * .12 + rnd(-.04, .04), rnd(.28, .5), Math.cos(q) * .12 + rnd(-.04, .04), rnd(1.2, 1.9), .09, rnd(.28, .42)); }
      a.ge += dt * 7 * k * lowK; while (a.ge >= 1) { a.ge -= 1; const q = rnd(0, TAU), r = rnd(.2, .46); flame(fx, g.x + Math.cos(q) * r, g.y + .06, g.z + Math.sin(q) * r, rnd(-.1, .1), rnd(.35, .8), rnd(-.1, .1), rnd(1, 1.8), .014, .005, 3, 0, 0); } }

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
      scol[c4] = ASH.r; scol[c4 + 1] = ASH.g; scol[c4 + 2] = ASH.b; scol[c4 + 3] = .65 * Math.sin(Math.min(1, u * 6) * PI * .5) * (1 - u);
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
  function off(fx) { fx.R.visible = false; fx.fp.forEach(p => { p.on = false; }); fx.sp.forEach(p => { p.on = false; }); fx.F.geometry.attributes.aSize.array.fill(0); fx.S.geometry.attributes.aSize.array.fill(0); fx.F.geometry.attributes.aSize.needsUpdate = fx.S.geometry.attributes.aSize.needsUpdate = true; fx.acc.st = fx.acc.pa = fx.acc.pe = fx.acc.gr = fx.acc.sm = fx.acc.ge = 0; }
  function dispose(fx) { fx.holder.remove(fx.R, fx.F, fx.S); fx.F.geometry.dispose(); fx.S.geometry.dispose(); }

  VG.L5FIRE = { make, step, burst, off, dispose };
})();
