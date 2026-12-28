/* Void Gambit - Level 5 wizard kill FX (VG.L5FX). Needs THREE only. Everything is in WORLD coordinates under `parent` (the scene root) and POOLED: nothing is allocated per frame.
   - makeFx(parent, low) -> fx:
       fx.charge(pos, id, k, t) / fx.chargeOff()    the wand-tip charge during the wind-up: a compact flare (a few cm, growing with k = 0..1) with three short crackling arcs and spitting sparks.
       fx.beam.set(id, from, to, tail, head, alpha, t)   the spell: a short whip-like BOLT (not a full-length beam): a glow ribbon, a white-hot core, a long crackle arc, three forked branches that re-roll 24x a second, and sparks / embers shed along it.
           `tail` / `head` are fractions of from -> to; the head runs ahead and the tail follows, so the bolt travels and then collapses into the target. id picks the colours.
           Light: incandescent magenta #ff1493 -> violet #da70d6, white-hot core. Dark: toxic jade #107c10 -> emerald #00ff66, yellow-green core, plus two dark helical tendrils (normal blending) winding round it.
       fx.beam.off()
       fx.cling(obj3d, team, n, lift)              blood beads that ride on an object (the winner's robe hem) for ~3 s
       fx.flash(pos, hex, size)                      one additive sprite flare
       fx.burst(pos, id, n)                          sparks of the victor's colour
       fx.blood(pos, dir, victimTeam, n, speed)      a directional spray of drops + glitter, coloured by the VICTIM's side:
           white: neon cyan #00f0ff / #38d9ff on a #0099cc wet base + ice-cyan / white glitter;  black: royal cobalt #0d3b9c / #1545c2 on a #071c4d base + sapphire / silver-blue glitter.
           Drops that land leave a wet decal on the tile (held ~2.2 s, then faded over 1 s) and the glitter flecks stay twinkling for 2-3 s, then fade.
       fx.pool(x, z, r, team)                        a bigger wet puddle under the hit
       fx.pump()                                     starts the self-driving update loop (it runs until nothing is alive, then disposes the fx); call fx.hold = true while a sequence runs and false at its end
   Cost: one Points (180 Full / 80 Low), one InstancedMesh of drops (110 / 56), 22 / 12 decal discs, four ribbon meshes, one sprite. Additive blending, depthWrite off. */
(function () {
  'use strict';
  const VG = (window.VG = window.VG || {}), T = window.THREE, PI = Math.PI;
  const PAL = {
    wizard_light: { outer: '#ff1493', mid: '#da70d6', core: '#fff0ff', spark: ['#ff1493', '#da70d6', '#ffffff', '#f0b8ff'] },
    wizard_dark: { outer: '#107c10', mid: '#00ff66', core: '#e8ff4a', spark: ['#00ff66', '#107c10', '#d8ff5a', '#7dffa8'] },
    white_knight: { outer: '#ff3c00', mid: '#ff8a1a', core: '#fff3c4', spark: ['#ff8a1a', '#ffb347', '#fff0b0', '#ff4a10'] },   // the twin eye beams (l5_theme.js capKnight)
    white_king: { outer: '#6fa8ff', mid: '#cfe4ff', core: '#ffffff', spark: ['#e6f2ff', '#9cc6ff', '#ffffff', '#c7d6e8'] },   // silver lightning (l5_theme.js capKing: the chains and the chop)
    white_pawn: { outer: '#e63900', mid: '#ff7b00', core: '#fff3c4', spark: ['#ffd23f', '#ff9e1b', '#fff0b0', '#ff5a10'] },   // the Fire Mage's charge, firebolt and detonation (l5_theme.js capMage), the sheet's flame colours
    angel: { outer: '#7fc4ff', mid: '#e4f4ff', core: '#ffffff', spark: ['#ffffff', '#cfeaff', '#8fd0ff', '#fff2d2'] },   // the greatsword's ice-blue edge (l5_theme.js capAngel: the cut)
    black_knight: { outer: '#1d6bd8', mid: '#7fd8ff', core: '#ffffff', spark: ['#bfe9ff', '#7fd8ff', '#ffffff', '#4aa8ff'] },   // the frost burst at the claw
    devil: { outer: '#ff2a1f', mid: '#ff6a00', core: '#ffd9a8', spark: ['#ff2a1f', '#ff6a00', '#ffb347', '#ff4a10'] }   // the hellgate's embers (l5_theme.js capDevil)
  };
  const BLOOD = {
    white: { drops: ['#00f0ff', '#38d9ff'], base: '#0099cc', glit: ['#eaffff', '#b8f6ff', '#ffffff', '#7ff0ff'] },
    black: { drops: ['#0d3b9c', '#1545c2'], base: '#071c4d', glit: ['#9fbcff', '#cfd9ee', '#7a98ff', '#e2e8f5'] }
  };
  const _z = new T.Vector3(0, 0, 1), _o = new T.Object3D(), _a = new T.Vector3(), _b = new T.Vector3(), _w1 = new T.Vector3(), _w2 = new T.Vector3(), _c = new T.Color(), _up = new T.Vector3(0, 1, 0);
  const hash = (i, s, k) => { const x = Math.sin(i * 12.9898 + s * 78.233 + k * 37.719) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; };
  const rnd = () => Math.random();

  function glowTex() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.28, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  }

  /* a crossed-quad ribbon (two perpendicular strips, so it reads from every angle) of SEG segments, one geometry, positions rewritten per frame */
  function ribbon(parent, SEG, hw, amp, opacity, order) {
    const nv = (SEG + 1) * 4, pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = [];
    for (let i = 0; i < SEG; i++) { const a = i * 4, b = (i + 1) * 4; idx.push(a, a + 1, b, a + 1, b + 1, b, a + 2, a + 3, b + 2, a + 3, b + 3, b + 2); }
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage)); geo.setAttribute('color', new T.BufferAttribute(col, 3).setUsage(T.DynamicDrawUsage)); geo.setIndex(idx);
    const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false });
    const mesh = new T.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = order || 6; mesh.visible = false; mesh.userData.noMerge = true; parent.add(mesh);
    return { SEG, hw, amp, mesh, geo, mat, pos, col, opacity };
  }
  function paint(r, ca, cb) {   // a gradient along the length: ca at the wand, cb at the target, fading to nothing at the tail end
    for (let i = 0; i <= r.SEG; i++) { const u = i / r.SEG; _c.copy(ca).lerp(cb, u); const k = Math.min(1, u * 8) * (1 - .15 * u); for (let j = 0; j < 4; j++) { const o = (i * 4 + j) * 3; r.col[o] = _c.r * k; r.col[o + 1] = _c.g * k; r.col[o + 2] = _c.b * k; } }
    r.geo.attributes.color.needsUpdate = true;
  }
  const _p1 = new T.Vector3(), _p2 = new T.Vector3();
  /* lays a ribbon along from -> to between the fractions tail..head: random jitter (re-rolled per `step`), a travelling whip wobble, an optional helix; thin at the tail, full at the head */
  function layout(r, from, to, tail, head, step, seed, scaleW, helix, t, wob) {
    _a.copy(to).sub(from); const len = _a.length() || 1; _a.divideScalar(len); _w1.crossVectors(_a, _up); if (_w1.lengthSq() < 1e-4) _w1.set(1, 0, 0); _w1.normalize(); _w2.crossVectors(_a, _w1).normalize();
    for (let i = 0; i <= r.SEG; i++) {
      const s = i / r.SEG, u = tail + (head - tail) * s, env = Math.pow(Math.sin(PI * s), .7) * r.amp * Math.min(1, len * .35), j1 = hash(i, step, seed) * env, j2 = hash(i, step, seed + 5) * env, wv = Math.sin(s * 9 - t * 38 + seed) * (wob || 0) * Math.sin(PI * s);
      const w = r.hw * scaleW * (.18 + .82 * Math.pow(s, .8)) * (i === r.SEG ? .7 : 1);
      _b.copy(from).addScaledVector(_a, len * u).addScaledVector(_w1, j1 + wv).addScaledVector(_w2, j2);
      if (helix) { const ph = s * 13 - t * 16 + seed; _b.addScaledVector(_w1, Math.cos(ph) * helix * Math.sin(PI * s)).addScaledVector(_w2, Math.sin(ph) * helix * Math.sin(PI * s)); }
      const o = i * 12, P = r.pos;
      P[o] = _b.x + _w1.x * w; P[o + 1] = _b.y + _w1.y * w; P[o + 2] = _b.z + _w1.z * w;
      P[o + 3] = _b.x - _w1.x * w; P[o + 4] = _b.y - _w1.y * w; P[o + 5] = _b.z - _w1.z * w;
      P[o + 6] = _b.x + _w2.x * w; P[o + 7] = _b.y + _w2.y * w; P[o + 8] = _b.z + _w2.z * w;
      P[o + 9] = _b.x - _w2.x * w; P[o + 10] = _b.y - _w2.y * w; P[o + 11] = _b.z - _w2.z * w;
    }
    r.geo.attributes.position.needsUpdate = true;
  }

  /* three procedural splat shapes (grey + alpha, tinted by the decal's colour): a lobed edge, a few satellite droplets and a brighter wet rim */
  let SPLAT = null;
  function splatTextures() {
    if (SPLAT) return SPLAT; SPLAT = []; let sd = 7;
    const rr = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let v = 0; v < 3; v++) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), C = 64, R = 33, K = 5 + v * 2, p1 = rr() * 6.28, p2 = rr() * 6.28, p3 = rr() * 6.28, NP = 56, pts = [];
      for (let i = 0; i < NP; i++) { const a = i / NP * 6.2832, r = R * (1 + .26 * Math.sin(K * a + p1) + .17 * Math.sin((K + 3) * a + p2) + .09 * Math.sin(2 * a + p3) + (rr() - .5) * .1); pts.push([C + Math.cos(a) * r, C + Math.sin(a) * r]); }
      g.beginPath(); for (let i = 0; i <= NP; i++) { const a = pts[i % NP], b = pts[(i + 1) % NP], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; if (i === 0) g.moveTo(mx, my); else g.quadraticCurveTo(a[0], a[1], mx, my); } g.closePath();
      g.fillStyle = 'rgb(200,200,200)'; g.fill(); g.lineWidth = 5; g.strokeStyle = 'rgb(255,255,255)'; g.stroke();   // the brighter wet rim
      g.fillStyle = 'rgb(150,150,150)'; g.beginPath(); g.arc(C - 6, C - 4, R * .42, 0, 6.28); g.fill();   // a deeper centre, so the pool has body
      for (let i = 0; i < 6 + v * 2; i++) { const a = rr() * 6.28, d = R * (1.3 + rr() * .45), s = 1.6 + rr() * 3.4; g.fillStyle = 'rgb(235,235,235)'; g.beginPath(); g.arc(C + Math.cos(a) * d, C + Math.sin(a) * d, s, 0, 6.28); g.fill(); }   // satellite droplets
      const tx = new T.CanvasTexture(cv); tx.needsUpdate = true; SPLAT.push(tx);
    }
    return SPLAT;
  }
  function makeFx(parent, low, team) {
    const NS = low ? 80 : 180, ND = low ? 90 : 170, NC = low ? 18 : 34, tex = glowTex(), fx = { hold: false, t: 0, _dead: false, _pump: false };
    /* ---- the spell: a whip-like bolt (glow + white-hot core + crackle arc + forks + sparks), dark tendrils for the Dark Wizard ---- */
    const glow = ribbon(parent, 16, .085, .05, .8, 6), core = ribbon(parent, 16, .03, .015, 1, 7), crack = ribbon(parent, 14, .016, .2, .95, 7), forks = [0, 1, 2].map(() => ribbon(parent, 8, .013, .09, .95, 7)),
      tend = [0, 1].map(() => ribbon(parent, 16, .058, .03, .96, 7)), tendRim = [0, 1].map(() => ribbon(parent, 16, .1, .03, .55, 6)), chgR = [0, 1, 2].map(() => ribbon(parent, 6, .011, .05, .95, 8));
    tend.forEach(r => { r.mat.blending = T.NormalBlending; r.mat.needsUpdate = true; });   // a deep black core (normal blending) over a wider, fainter additive emerald rim
    const boltR = [glow, core, crack].concat(forks), rib = boltR.concat(tend, tendRim, chgR);
    const beam = fx.beam = { on: false, id: '', _tl: 0, _acc: 0 };
    beam.set = (id, from, to, tail, head, alpha, t) => {
      const P = PAL[id]; if (!P) return; const dark = id === 'wizard_dark';
      if (beam.id !== id) { beam.id = id; paint(glow, new T.Color(P.outer), new T.Color(P.mid)); paint(core, new T.Color(P.mid), new T.Color('#ffffff')); paint(crack, new T.Color(P.mid), new T.Color(P.core)); forks.forEach(r => paint(r, new T.Color(P.mid), new T.Color(P.core))); tend.forEach(r => paint(r, new T.Color('#000000'), new T.Color('#010302'))); tendRim.forEach(r => paint(r, new T.Color('#0d6a38'), new T.Color('#27d37a'))); }
      const dt = Math.min(.1, Math.max(0, t - beam._tl)); beam._tl = t; beam.on = alpha > .01 && head - tail > .004;
      boltR.forEach(r => { r.mesh.visible = beam.on; r.mat.opacity = r.opacity * alpha; }); tend.concat(tendRim).forEach(r => { r.mesh.visible = beam.on && dark; r.mat.opacity = r.opacity * alpha; });
      if (!beam.on) return; const step = Math.floor(t * 24), pulse = 1 + .22 * Math.sin(t * 70), len = _p1.copy(to).sub(from).length() || 1;
      layout(glow, from, to, tail, head, step, 1, pulse, 0, t, .05); layout(core, from, to, tail, head, step, 2, pulse, 0, t, .03); layout(crack, from, to, tail, head, step, 3, 1, 0, t, 0);
      if (dark) { layout(tend[0], from, to, tail, head, step, 5, 1, .16, t, 0); layout(tend[1], from, to, tail, head, step, 6 + 3.1, 1, .13, t, 0); layout(tendRim[0], from, to, tail, head, step, 5, 1, .16, t, 0); layout(tendRim[1], from, to, tail, head, step, 6 + 3.1, 1, .13, t, 0); }
      for (let k = 0; k < forks.length; k++) {   // forked lightning: each branch leaves the bolt at a random point and flies off sideways and ahead, then re-rolls
        const r = forks[k], v = hash(k + 3, step, 7), vis = hash(k, step, 4) > -.25 && head - tail > .03; r.mesh.visible = vis; if (!vis) continue;
        const u = tail + (head - tail) * (.2 + .75 * (.5 + .5 * hash(k, step, 1))); _p1.copy(from).addScaledVector(_p2.copy(to).sub(from), u);
        _a.copy(to).sub(from).normalize(); _w1.crossVectors(_a, _up).normalize(); _w2.crossVectors(_a, _w1).normalize();
        _p2.copy(_p1).addScaledVector(_a, .25 + .35 * Math.abs(v)).addScaledVector(_w1, hash(k, step, 2) * .85).addScaledVector(_w2, hash(k, step, 3) * .85);
        layout(r, _p1, _p2, 0, 1, step, 11 + k, 1, 0, t, 0);
      }
      beam._acc += dt * (low ? 70 : 130); const n = Math.min(10, Math.floor(beam._acc)); if (n > 0) {   // sparks and embers shed along the bolt, drifting back and down
        beam._acc -= n; _a.copy(to).sub(from).normalize(); for (let q = 0; q < n; q++) { const u = tail + (head - tail) * rnd(); _p1.copy(from).addScaledVector(_p2.copy(to).sub(from), u); _b.set(rnd() - .5, rnd() - .3, rnd() - .5).addScaledVector(_a, -.7).normalize(); spark(_p1, _b, 1.6, .4, .5, P.spark[q % P.spark.length], .5, 0, false); } }
    };
    beam.off = () => { beam.on = false; rib.forEach(r => { r.mesh.visible = false; }); };
    /* the tip charge (wind-up): a compact flare and a few short crackling arcs at the wand tip, growing with k */
    const chg = { s: new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })), _tl: 0, _acc: 0 }; chg.s.visible = false; chg.s.renderOrder = 9; chg.s.userData.noMerge = true; parent.add(chg.s);
    fx.charge = (pos, id, k, t) => {
      const P = PAL[id]; if (!P) return; const dt = Math.min(.1, Math.max(0, t - chg._tl)); chg._tl = t; k = Math.max(0, Math.min(1, k));
      chg.s.visible = k > .02; chg.s.position.copy(pos); chg.s.material.color.set(P.mid); chg.s.material.opacity = .9; chg.s.scale.setScalar((.09 + .2 * k) * (.75 + .25 * Math.sin(t * 58) + .15 * hash(1, Math.floor(t * 30), 2)));
      const step = Math.floor(t * 30);
      for (let j = 0; j < 3; j++) { const r = chgR[j], vis = k > .12 && hash(j, step, 6) > -.35; r.mesh.visible = vis; if (!vis) continue; if (r._c !== id) { r._c = id; paint(r, new T.Color(P.mid), new T.Color(P.core)); }
        _b.set(hash(j, step, 8), hash(j, step, 9) * .8, hash(j, step, 10)).normalize().multiplyScalar(.1 + .16 * k * (.6 + .4 * Math.abs(hash(j, step, 11)))); _p2.copy(pos).add(_b); r.mat.opacity = r.opacity; layout(r, pos, _p2, 0, 1, step, 31 + j, 1, 0, t, 0); }
      chg._acc += dt * (24 + 70 * k); const n = Math.min(6, Math.floor(chg._acc)); if (n > 0) { chg._acc -= n; for (let q = 0; q < n; q++) { _b.set(rnd() - .5, rnd() - .2, rnd() - .5).normalize(); spark(pos, _b, 1.3 + k, .3, .32, P.spark[q % P.spark.length], .4, 0, false); } }
    };
    fx.chargeOff = () => { chg.s.visible = false; chgR.forEach(r => { r.mesh.visible = false; }); };
    /* ---- sparks + glitter: one Points, additive; glitter that lands stays and twinkles ---- */
    const sg = new T.BufferGeometry(), SP = new Float32Array(NS * 3), SV = new Float32Array(NS * 3), SC = new Float32Array(NS * 3), SB = new Float32Array(NS * 3), sAge = new Float32Array(NS).fill(9), sLife = new Float32Array(NS), sG = new Float32Array(NS), sRest = new Uint8Array(NS), sPh = new Float32Array(NS), sHold = new Float32Array(NS), sLive = new Uint8Array(NS);
    for (let i = 0; i < NS; i++) SP[i * 3 + 1] = -50;
    sg.setAttribute('position', new T.BufferAttribute(SP, 3).setUsage(T.DynamicDrawUsage)); sg.setAttribute('color', new T.BufferAttribute(SC, 3).setUsage(T.DynamicDrawUsage));
    const smat = new T.PointsMaterial({ size: low ? .13 : .1, map: tex, vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true, fog: false });
    const pts = new T.Points(sg, smat); pts.frustumCulled = false; pts.renderOrder = 8; pts.userData.noMerge = true; parent.add(pts); let sNext = 0;
    function spark(o, dir, spd, spread, life, hex, g, hold, twinkle) {
      const i = sNext, j = i * 3; sNext = (sNext + 1) % NS;
      SP[j] = o.x; SP[j + 1] = o.y; SP[j + 2] = o.z; const s = spd * (.5 + rnd() * .8);
      SV[j] = (dir.x + (rnd() - .5) * spread) * s; SV[j + 1] = (dir.y + (rnd() - .5) * spread) * s; SV[j + 2] = (dir.z + (rnd() - .5) * spread) * s;
      _c.set(hex); SB[j] = _c.r; SB[j + 1] = _c.g; SB[j + 2] = _c.b; sAge[i] = 0; sLife[i] = life * (.7 + rnd() * .6); sG[i] = g; sRest[i] = 0; sHold[i] = hold || 0; sPh[i] = rnd() * 6.28 * (twinkle ? 1 : 0); sLive[i] = 1;
    }
    fx.burst = (pos, id, n) => { const P = PAL[id]; if (!P) return; _a.set(0, 0, 0); for (let k = 0; k < Math.round(n * (low ? .5 : 1)); k++) { _a.set(rnd() - .5, rnd() * .9 + .1, rnd() - .5).normalize(); spark(pos, _a, 3.2, .25, .55, P.spark[k % P.spark.length], .6, 0, false); } };
    /* the impact (replaces the big pale ball): a tight bright radial flash and a jagged spark burst - six short crackling lines shot outward, plus fast sparks */
    const impR = [0, 1, 2, 3, 4, 5].map(() => ribbon(parent, 6, .014, .11, .95, 8)), imp = { t: 9, on: false, p: new T.Vector3(), d: impDirs(), s: 1 };
    function impDirs() { return [0, 1, 2, 3, 4, 5].map(() => new T.Vector3()); }
    fx.impact = (pos, id, size) => {
      const P = PAL[id]; if (!P) return; imp.t = 0; imp.on = true; imp.s = size || 1; imp.p.copy(pos);
      impR.forEach((r, k) => { paint(r, new T.Color(P.core), new T.Color(P.mid)); imp.d[k].set(rnd() - .5, rnd() - .25, rnd() - .5).normalize().multiplyScalar((.45 + rnd() * .7) * imp.s); });
      fx.flash(pos, P.core, .26 * imp.s);
      for (let k = 0; k < Math.round(16 * (low ? .6 : 1)); k++) { _a.set(rnd() - .5, rnd() * .8 - .2, rnd() - .5).normalize(); spark(pos, _a, 6.5, .2, .3, P.spark[k % P.spark.length], .5, 0, false); }
    };
    fx.flash = (pos, hex, size) => { f.t = 0; f.size = size || 1.6; f.s.position.copy(pos); f.s.material.color.set(hex); f.s.visible = true; f.on = true; };
    const f = { s: new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })), t: 9, on: false, size: 1.6 }; f.s.visible = false; f.s.renderOrder = 9; f.s.userData.noMerge = true; parent.add(f.s);
    /* ---- blood drops (instanced, gravity) and the wet decals they leave ---- */
    const dgeo = new T.SphereGeometry(.024, 8, 6), shimMat = new T.MeshBasicMaterial({ transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false, fog: false }), shim = new T.InstancedMesh(dgeo, shimMat, ND), shimOn = new Uint8Array(ND), shimZero = new T.Matrix4().makeScale(0, 0, 0), dmat = new T.MeshBasicMaterial({ fog: false }), drops = new T.InstancedMesh(dgeo, dmat, ND); drops.frustumCulled = false; drops.userData.noMerge = true; parent.add(drops);
    shim.frustumCulled = false; shim.userData.noMerge = true; shim.renderOrder = 8; parent.add(shim); for (let i = 0; i < ND; i++) shim.setMatrixAt(i, shimZero);   // additive halos behind the hem beads
    const dFolO = new Array(ND).fill(null), dFol = new Uint8Array(ND), dOff = new Float32Array(ND * 3), DP = new Float32Array(ND * 3), DV = new Float32Array(ND * 3), dAge = new Float32Array(ND).fill(9), dLife = new Float32Array(ND), dSz = new Float32Array(ND), dRest = new Uint8Array(ND), dTeam = new Uint8Array(ND), dKind = new Uint8Array(ND);   // dKind: 0 blood, 1 cloth shred, 2 wind-blown ash
    const WIND = { x: 1.7, z: .55 };   // the graveyard wind (ash drifts along it)
    let dNext = 0, dFlush = false;
    drops.setColorAt(0, _c.set('#000000')); _o.position.set(0, -50, 0); _o.scale.setScalar(0); _o.updateMatrix(); for (let i = 0; i < ND; i++) drops.setMatrixAt(i, _o.matrix); drops.instanceMatrix.needsUpdate = true;
    const cgeo = new T.PlaneGeometry(2, 2), SPL = splatTextures(), decals = []; let cNext = 0;
    for (let i = 0; i < NC; i++) { const m = new T.Mesh(cgeo, new T.MeshStandardMaterial({ color: '#0099cc', map: SPL[i % 3], emissive: '#00aadd', emissiveIntensity: .3, roughness: .06, metalness: .2, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.rotation.x = -PI / 2; m.visible = false; m.userData.noMerge = true; parent.add(m); decals.push({ m, on: false, t: 0, r1: .1, hold: 2.2 }); }
    function decal(x, z, r, hex, glowHex, hold, ang, el) {
      const d = decals[cNext]; cNext = (cNext + 1) % NC; d.on = true; d.t = 0; d.r1 = r * 1.7 * (.8 + rnd() * .5); d.m.material.map = SPL[Math.floor(rnd() * 3)]; d.hold = hold || 2.2; d.m.position.set(x, .013 + .0004 * cNext, z); d.m.rotation.z = ang != null ? ang : rnd() * 6.28; d.el = el || 1; d.m.scale.set(.001, .001, 1);
      d.m.material.color.set(hex); d.m.material.emissive.set(glowHex); d.m.visible = true; d.m.material.opacity = .9;
    }
    fx.pool = (x, z, r, team) => { const B = BLOOD[team] || BLOOD.white; decal(x, z, r, B.base, B.drops[0], 2.6); };
    fx.blood = (pos, dir, team, n, speed) => {
      const B = BLOOD[team] || BLOOD.white, ti = team === 'black' ? 1 : 0, nn = Math.round(n * (low ? .5 : 1));
      for (let k = 0; k < nn; k++) {   // drops
        const i = dNext, jj = i * 3, s = speed * (.45 + rnd() * .75);
        dNext = (dNext + 1) % ND; DP[jj] = pos.x; DP[jj + 1] = pos.y; DP[jj + 2] = pos.z;
        DV[jj] = (dir.x + (rnd() - .5) * .9) * s; DV[jj + 1] = (dir.y + .35 + (rnd() - .3) * .9) * s; DV[jj + 2] = (dir.z + (rnd() - .5) * .9) * s;
        dAge[i] = 0; dLife[i] = 1.4; dSz[i] = .6 + rnd() * 1.1; dRest[i] = 0; dFol[i] = 0; dFolO[i] = null; dKind[i] = 0; dTeam[i] = ti; _c.set(B.drops[k % B.drops.length]); drops.setColorAt(i, _c);
      }
      if (drops.instanceColor) drops.instanceColor.needsUpdate = true;
      for (let k = 0; k < Math.round(nn * 1.1); k++) {   // glitter: flies, lands, stays and twinkles 2-3 s
        _a.set(dir.x + (rnd() - .5) * 1.1, dir.y + .3 + rnd() * .7, dir.z + (rnd() - .5) * 1.1); spark(pos, _a.normalize(), speed * .9, .3, 1.1, B.glit[k % B.glit.length], 1, 2 + rnd() * 1.2, true);
      }
    };
    /* blood beads that cling to an object (the winner's robe hem) and ride along with it for ~3 s */
    fx.cling = (obj, team, n, lift, o) => {
      o = o || {};
      const B = BLOOD[team] || BLOOD.white, ti = team === 'black' ? 1 : 0; const nn = Math.round(n * (low ? .6 : 1));
      for (let k = 0; k < nn; k++) { const i = dNext, jj = i * 3, a = rnd() * 6.283, rad = (o.rad0 != null ? o.rad0 : .2) + rnd() * (o.rad != null ? o.rad : .28); dNext = (dNext + 1) % ND;
        dOff[jj] = Math.cos(a) * rad; dOff[jj + 1] = (lift || 0) + (o.y0 != null ? o.y0 : .08) + rnd() * rnd() * (o.h != null ? o.h : .8); dOff[jj + 2] = Math.sin(a) * rad; dFol[i] = 1; dFolO[i] = obj; dKind[i] = 0; dAge[i] = 0; dLife[i] = o.life ? o.life[0] + rnd() * (o.life[1] - o.life[0]) : 2.6 + rnd() * .8; dSz[i] = (o.sz || 1) * (.75 + rnd() * .8); dRest[i] = 0; dTeam[i] = ti; _c.set(k % 2 ? B.glit[k % B.glit.length] : B.drops[k % B.drops.length]); drops.setColorAt(i, _c); shim.setColorAt(i, _c); shimOn[i] = 1; }
      if (drops.instanceColor) drops.instanceColor.needsUpdate = true; if (shim.instanceColor) shim.instanceColor.needsUpdate = true;
    };
    /* ---- the unified spatter: spatter({ victimTeam, origin, impactDir, attackType, stage, scale, n, attackerHemAnchor }) ----
       Every droplet is ballistic (gravity + light drag) and stretches along its velocity; a landing stamps a pooled floor decal that points along the travel direction
       (a shallow landing is a streak, a steep one a round splat). attackType picks the launch profile: slash / pierce / crush / burst / maul_rip (stage 'bite' | 'rip') / agony_bash / shred. */
    const RAD = Math.PI / 180, _dv = new T.Vector3();
    function launch(at, o, dx, dz, sw) {   // fills _dv with a velocity and returns [size, glitterWeight]
      let az = 0, el = 0, sp = 4, sz = 1, forward = true;
      switch (at) {
        case 'pierce': if (rnd() < .15) { az = Math.PI + (rnd() - .5) * 1.2; el = (10 + rnd() * 25) * RAD; sp = 2.6 * (.5 + rnd() * .7); sz = .45; } else { az = (rnd() - .5) * 30 * RAD; el = ((o.elev || 5) + (rnd() - .5) * 30) * RAD; sp = 5.2 * (.55 + rnd() * .7); sz = .7 + rnd() * .5; } break;
        case 'crush': az = rnd() * 6.283; el = (5 + rnd() * 35) * RAD; sp = 3.1 * (.45 + rnd() * .8); sz = 1.15 + rnd() * 1; break;
        case 'burst': if (rnd() < .25) { az = (rnd() - .5) * 70 * RAD; el = (10 + rnd() * 40) * RAD; } else { az = rnd() * 6.283; el = (rnd() * 75 - 5) * RAD; } sp = 6.2 * (.4 + rnd() * .9); sz = .38 + rnd() * .5; break;
        case 'maul_rip': if (o.stage === 'bite') { const side = rnd() < .5 ? 1 : -1; if (rnd() < .2) { az = Math.PI + (rnd() - .5) * 1; el = (10 + rnd() * 30) * RAD; sp = 2.8; sz = .45; } else if (rnd() < .3) { az = side * 90 * RAD + (rnd() - .5) * .4; el = (52 + rnd() * 18) * RAD; sp = 7.4 * (.8 + rnd() * .3); sz = 1.2 + rnd() * .5; } else { az = side * (90 + (rnd() - .5) * 50) * RAD; el = (12 + rnd() * 40) * RAD; sp = 4.9 * (.5 + rnd() * .7); sz = .6 + rnd() * .7; } }
          else { az = (rnd() - .5) * 40 * RAD; el = (8 + rnd() * 30) * RAD; sp = 6.6 * (.6 + rnd() * .6); sz = 1.1 + rnd() * .9; } break;
        case 'agony_bash': az = rnd() * 6.283; el = rnd() * 18 * RAD; sp = 2.8 * (.35 + rnd() * .9); sz = 1.1 + rnd() * 1.1; break;
        case 'shred': az = rnd() * 6.283; el = (10 + rnd() * 55) * RAD; sp = 1.5 * (.4 + rnd()); sz = .9 + rnd() * .8; break;
        default: az = (rnd() - .5) * sw; el = (4 + rnd() * 15) * RAD; sp = 4.6 * (.55 + rnd() * .75); sz = .65 + rnd() * .7;   // slash: a planar fan along the swing tangent
      }
      const ca = Math.cos(az), sa = Math.sin(az), hx = dx * ca - dz * sa, hz = dx * sa + dz * ca, ce = Math.cos(el);
      _dv.set(hx * ce * sp, Math.sin(el) * sp, hz * ce * sp); return sz;
    }
    fx.spatter = o => {
      const team = o.victimTeam === 'black' ? 'black' : 'white', B = BLOOD[team], ti = team === 'black' ? 1 : 0, at = o.attackType || 'slash', sc = o.scale || 1, org = o.origin;
      let dx = o.impactDir ? o.impactDir.x : 0, dz = o.impactDir ? o.impactDir.z : 1; const hl = Math.hypot(dx, dz) || 1; dx /= hl; dz /= hl;
      const kind = at === 'shred' ? 1 : 0, sw = (65 + rnd() * 25) * RAD, n = Math.round((o.n || (at === 'burst' ? 56 : at === 'shred' ? 14 : 38)) * sc * (low ? .55 : 1));
      for (let k = 0; k < n; k++) {
        const sz = launch(at, o, dx, dz, sw), i = dNext, jj = i * 3; dNext = (dNext + 1) % ND;
        DP[jj] = org.x; DP[jj + 1] = at === 'agony_bash' ? Math.max(org.y, .08) : org.y; DP[jj + 2] = org.z; DV[jj] = _dv.x; DV[jj + 1] = _dv.y; DV[jj + 2] = _dv.z;
        dAge[i] = 0; dLife[i] = kind ? 1.8 + rnd() * .8 : 1.6; dSz[i] = sz * (kind ? .7 : 1); dRest[i] = 0; dFol[i] = 0; dKind[i] = kind; dTeam[i] = ti;
        _c.set(kind ? ['#26232b', '#3a3540', '#1c1a20'][k % 3] : B.drops[k % B.drops.length]); drops.setColorAt(i, _c);
      }
      if (drops.instanceColor) drops.instanceColor.needsUpdate = true;
      if (!kind) {
        const ng = Math.round(n * (at === 'burst' ? 2 : .9) * (low ? .8 : 1));   // glitter: flies the same arcs, lands, stays and twinkles
        for (let k = 0; k < ng; k++) { launch(at, o, dx, dz, sw); _a.copy(_dv); const l = _a.length() || 1; _a.divideScalar(l); spark(org, _a, l * .85, .12, 1.1, B.glit[k % B.glit.length], 1, 2 + rnd() * 1.2, true); }
        if (at === 'agony_bash' || o.pool) decal(org.x, org.z, (o.pool || .6) * sc, B.base, B.drops[0], 3.4);   // the thick pool under the head
      }
      if (o.attackerHemAnchor) fx.cling(o.attackerHemAnchor, team, 8 + Math.floor(rnd() * 7), o.hemLift || 0, { life: [1.5, 2], h: .62 });
    };
    /* the burn-to-ash disintegration of a victim (White Pawn fireball): flakes spread over the body's height, wind-driven, plus a few embers */
    fx.ash = o => {
      const org = o.origin, h = o.height || 1.6, n = Math.round((o.n || 60) * (low ? .6 : 1));
      for (let k = 0; k < n; k++) {
        const i = dNext, jj = i * 3, a = rnd() * 6.283, r = Math.sqrt(rnd()) * (o.radius || .28); dNext = (dNext + 1) % ND;
        DP[jj] = org.x + Math.cos(a) * r; DP[jj + 1] = org.y + .1 + rnd() * h; DP[jj + 2] = org.z + Math.sin(a) * r; DV[jj] = (rnd() - .5) * .8; DV[jj + 1] = rnd() * .6; DV[jj + 2] = (rnd() - .5) * .8;
        dAge[i] = 0; dLife[i] = 3 + rnd() * 1.8; dSz[i] = .5 + rnd() * 1.1; dRest[i] = 0; dFol[i] = 0; dKind[i] = 2; dTeam[i] = 0; _c.set(['#2c2a2a', '#3e3a38', '#1a1818', '#4a4542'][k % 4]); drops.setColorAt(i, _c);
      }
      if (drops.instanceColor) drops.instanceColor.needsUpdate = true;
      for (let k = 0; k < Math.round(n * .45); k++) { _a.set(WIND.x * .25 + (rnd() - .5) * .6, .3 + rnd() * .7, WIND.z * .25 + (rnd() - .5) * .6).normalize(); _b.set(org.x + (rnd() - .5) * .4, org.y + .1 + rnd() * h, org.z + (rnd() - .5) * .4); spark(_b, _a, 1.3, .3, 1.6, ['#ff7a1a', '#ffb02e', '#ff4500'][k % 3], -.04, 0, true); }
    };
    fx.scorch = (x, z, r) => { decal(x, z, r, '#070606', '#000000', 3.4); };
    /* ---- the update (all pooled, no allocation) ---- */
    let any = 0;
    fx.step = dt => {
      dt = Math.min(dt, .05); fx.t += dt; any = 0;
      for (let i = 0; i < NS; i++) {
        if (!sLive[i]) continue; const j = i * 3; sAge[i] += dt;
        if (sAge[i] >= sLife[i]) { sLive[i] = 0; SP[j + 1] = -50; SC[j] = SC[j + 1] = SC[j + 2] = 0; continue; }
        any++;
        if (!sRest[i]) {
          SV[j + 1] -= 9.8 * sG[i] * dt; SP[j] += SV[j] * dt; SP[j + 1] += SV[j + 1] * dt; SP[j + 2] += SV[j + 2] * dt;
          if (SP[j + 1] <= .025 && sHold[i] > 0) { SP[j + 1] = .025; sRest[i] = 1; sLife[i] = sAge[i] + sHold[i]; }   // a glitter fleck lands and stays
        }
        const fade = Math.min(1, (sLife[i] - sAge[i]) / (sRest[i] ? .9 : .3)), tw = sPh[i] > 0 ? .5 + .5 * Math.sin(fx.t * 13 + sPh[i]) * Math.sin(fx.t * 5.3 + sPh[i] * 2) : 1, k = fade * (sPh[i] > 0 ? .35 + .9 * Math.max(0, tw) : 1);
        SC[j] = SB[j] * k; SC[j + 1] = SB[j + 1] * k; SC[j + 2] = SB[j + 2] * k;
      }
      sg.attributes.position.needsUpdate = true; sg.attributes.color.needsUpdate = true;
      let dOn = false;
      for (let i = 0; i < ND; i++) {
        if (dAge[i] >= dLife[i]) { if (shimOn[i]) { shimOn[i] = 0; shim.setMatrixAt(i, shimZero); dFlush = true; } continue; } dOn = true; any++; dAge[i] += dt; const j = i * 3;
        if (dFol[i]) { const fo = dFolO[i]; if (fo) { fo.updateWorldMatrix(true, false); _a.set(dOff[j], dOff[j + 1], dOff[j + 2]).applyMatrix4(fo.matrixWorld); _o.position.copy(_a); } const fk = Math.min(1, (dLife[i] - dAge[i]) / .6) * Math.min(1, dAge[i] / .12), tw = .8 + .35 * Math.sin(fx.t * 14 + i * 2.3), kk = dSz[i] * 2.3 * fk; _o.quaternion.identity(); _o.scale.set(kk, kk * .85, kk); _o.updateMatrix(); drops.setMatrixAt(i, _o.matrix); if (shimOn[i]) { const ks = kk * 2.1 * tw; _o.scale.set(ks, ks, ks); _o.updateMatrix(); shim.setMatrixAt(i, _o.matrix); } continue; }
        if (!dRest[i]) {
          const kd = dKind[i];
          if (kd === 2) {   // ash: pulled toward the wind, a little buoyancy, a lazy curl, never settles into a puddle
            DV[j] += ((WIND.x - DV[j]) * 1.5 + Math.sin(dAge[i] * 5 + i) * 1.3) * dt; DV[j + 2] += ((WIND.z - DV[j + 2]) * 1.5 + Math.cos(dAge[i] * 4.3 + i * 1.7) * 1.3) * dt; DV[j + 1] = DV[j + 1] * (1 - 1.1 * dt) + .8 * dt;
            DP[j] += DV[j] * dt; DP[j + 1] = Math.max(.03, DP[j + 1] + DV[j + 1] * dt); DP[j + 2] += DV[j + 2] * dt;
          } else {
            const dr = 1 - Math.min(.5, (kd === 1 ? 1.6 : .35) * dt); DV[j] *= dr; DV[j + 1] = DV[j + 1] * dr - (kd === 1 ? 3.9 : 9.8) * dt; DV[j + 2] *= dr;   // gravity + light air drag
            DP[j] += DV[j] * dt; DP[j + 1] += DV[j + 1] * dt; DP[j + 2] += DV[j + 2] * dt;
            if (DP[j + 1] <= .02) {
              const hsp = Math.hypot(DV[j], DV[j + 2]), vsp = Math.abs(DV[j + 1]); DP[j + 1] = .02; dRest[i] = 1; dAge[i] = Math.max(dAge[i], dLife[i] - .5);
              if (kd === 0 && rnd() < .62) { const B = BLOOD[dTeam[i] ? 'black' : 'white'], sh = hsp / (hsp + vsp * .6 + 1e-4), el = hsp > .35 ? 1 + 2.5 * sh * sh : 1;   // a shallow landing leaves a streak along the travel direction, a steep one a round splat
                decal(DP[j], DP[j + 2], .05 + dSz[i] * .05, B.base, B.drops[0], 2.0 + rnd() * .6, hsp > .35 ? Math.atan2(-DV[j + 2], DV[j]) : null, el); }
            }
          }
        }
        const fadeK = Math.min(1, (dLife[i] - dAge[i]) / .35); _o.position.set(DP[j], DP[j + 1], DP[j + 2]);
        if (!dRest[i] && dKind[i] !== 2) { const sp = Math.sqrt(DV[j] * DV[j] + DV[j + 1] * DV[j + 1] + DV[j + 2] * DV[j + 2]); if (sp > .05) { _a.set(DV[j] / sp, DV[j + 1] / sp, DV[j + 2] / sp); _o.quaternion.setFromUnitVectors(_z, _a); const k = dSz[i]; _o.scale.set(k * .8, k * .8, k * (1 + Math.min(4.5, sp * .9))); } }
        else if (dKind[i] === 2) { const k = dSz[i] * Math.min(1, (dLife[i] - dAge[i]) / .9) * 1.2; _o.rotation.set(dAge[i] * 3.1 + i, dAge[i] * 2.3 + i * .7, 0); _o.scale.set(k, k * .25, k * .8); }
        else { _o.quaternion.identity(); const k = dSz[i] * fadeK * 1.4; _o.scale.set(k, k * .2, k); }
        _o.updateMatrix(); drops.setMatrixAt(i, _o.matrix);
      }
      if (dOn || dFlush) { drops.instanceMatrix.needsUpdate = true; shim.instanceMatrix.needsUpdate = true; dFlush = dOn; }
      decals.forEach(d => { if (!d.on) return; any++; d.t += dt; const g = Math.min(1, d.t / .16), u = Math.max(0, (d.t - d.hold) / 1.0); d.m.scale.set(Math.max(.001, d.r1 * (d.el || 1) * (1 - Math.pow(1 - g, 3))), Math.max(.001, d.r1 * .88 / Math.sqrt(d.el || 1) * (1 - Math.pow(1 - g, 3))), 1); d.m.material.opacity = .8 * (1 - u); if (u >= 1) { d.on = false; d.m.visible = false; } });
      if (imp.on) { any++; imp.t += dt; const u = imp.t / .26, step = Math.floor(imp.t * 40); if (u >= 1) { imp.on = false; impR.forEach(r => { r.mesh.visible = false; }); } else impR.forEach((r, k) => { r.mesh.visible = true; r.mat.opacity = r.opacity * (1 - u) * (1 - u); _p2.copy(imp.p).add(imp.d[k]); layout(r, imp.p, _p2, Math.min(.9, u * .8), Math.min(1, .25 + u * 3.5), step, 41 + k, 1, 0, imp.t, 0); }); }
      if (f.on) { any++; f.t += dt; const u = Math.min(1, f.t / (f.size < .6 ? .16 : .38)); f.s.scale.setScalar(f.size * (.5 + 2.4 * (1 - Math.pow(1 - u, 2)))); f.s.material.opacity = .8 * Math.pow(1 - u, 2); if (u >= 1) { f.on = false; f.s.visible = false; } }
      fx._busy = any > 0;
    };
    fx.busy = () => fx.hold || beam.on || fx._busy;
    /* the self-driving loop: steps the pool until nothing is alive, then frees the GPU resources (decals keep fading after the sequence has ended) */
    fx.pump = async () => {
      if (fx._pump) return; fx._pump = true; const X = VG.S3; let last = performance.now();
      try { do { await X.tween(.1, () => { const n = performance.now(); fx.step((n - last) / 1000); last = n; }, X.ease.lin); } while (fx.busy() && !fx._dead); } finally { fx._pump = false; fx.dispose(); }
    };
    fx.dispose = () => {
      if (fx._dead) return; fx._dead = true;
      rib.concat(impR).forEach(r => { parent.remove(r.mesh); r.geo.dispose(); r.mat.dispose(); }); parent.remove(pts); sg.dispose(); smat.dispose(); parent.remove(drops); drops.dispose(); parent.remove(shim); shim.dispose(); shimMat.dispose(); dgeo.dispose(); dmat.dispose();
      decals.forEach(d => { parent.remove(d.m); d.m.material.dispose(); }); cgeo.dispose(); /* the three splat textures are shared by every pool and live for the page */ parent.remove(f.s); f.s.material.dispose(); parent.remove(chg.s); chg.s.material.dispose(); tex.dispose();
    };
    return fx;
  }

  /* one shared pool for kills that have no fx of their own: spawnBloodSpatter({ victimTeam, origin, impactDir, attackType, attackerHemAnchor, scale }) - it creates the pool on demand, keeps it alive while anything is airborne or fading, and frees it afterwards */
  let shared = null;
  const sharedFx = low => { if (!shared || shared._dead) shared = makeFx(VG.S3.scene, low); return shared; };
  function spawnBloodSpatter(o) { const fx = sharedFx(!!o.low); fx.spatter(o); fx.pump(); return fx; }
  VG.L5FX = { makeFx, PAL, BLOOD, spawnBloodSpatter, sharedFx };
})();
