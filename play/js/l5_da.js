/* Void Gambit - Level 5, the Devil (VG.L5DV) and the Angel (VG.L5AN): placeholder motion for the "no-face" hard-surface pair. Needs VG.L5 (l5_rigs.js). The kill choreography comes with the finisher pass.

   Same contract as l5_king.js: every state is a PURE FUNCTION of (rig, t): idle / stand / walk write every joint from scratch through VG.L5.solve (the .glb body follows because solve() ends in rig.glbSync).
   Extra joints (retargeted by glbSync like the 17 standard ones): wing_L/R and wingB_L/R (the Devil's bat wings, the Angel's blade-feathers) and, for the Angel, halo (J.halo.position bobs it, J.halo.rotation spins it).
   Posture (both): cold and grounded, the elbows tucked against the coat (the sculpt's arms are baked 7 degrees closer, see l5_pipeline.py KING_ADD), a 4.5 degree chin-down glare, no T-pose flare.
   Devil : heavy slow stride, the wings half folded and breathing; two crimson eye slits with wispy red trails (makeFx / fxEyes). Angel: a calmer, lighter stride; the right hand holds the greatsword down at his side; the broken halo bobs and turns slowly. */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, mixn = (a, b, u) => a + (b - a) * u;

  const STAND = arm => ({ hip: { p: [0, 0, 0], r: [0, 0, 0] }, spine: [0, 0, 0], chest: [-.02, 0, 0], neck: [.02, 0, 0], head: [.08, 0, 0], footL: { p: [.14, 0, 0], yaw: -.08, toe: 0 }, footR: { p: [-.14, 0, 0], yaw: .08, toe: 0 },
    handL: { p: [.245, -arm, .06], q: [0, 0, 0], pole: [.08, -.5, -.85] }, handR: { p: [-.245, -arm, .06], q: [0, 0, 0], pole: [-.08, -.5, -.85] }, curlL: .3, curlR: .3, thumbL: .2, thumbR: .2 });
  const foot = (u, S) => { if (u < .5) return { z: mixn(S, -S, u / .5), y: 0, toe: clamp((u - .38) * 2.2, 0, .35) }; const v = (u - .5) / .5; return { z: mixn(-S, S, sm(v)), y: Math.sin(PI * v) * .12, toe: .35 * (1 - sm(v * 1.6)) - .18 * Math.sin(PI * v) }; };

  /* wings: `open` 0..1 spreads them (rotation about the forward axis: the L wing's tips go outward with a NEGATIVE z rotation), `fold` sweeps them back (about the vertical axis), `t` drives the slow breathing */
  function wings(rig, t, open, fold, amp) {
    const J = rig.J; amp = amp == null ? 1 : amp;
    ['L', 'R'].forEach((s, i) => { const sd = i ? -1 : 1, a = Math.sin(t * 1.1 + i * .6), b = Math.sin(t * 1.7 + 1 + i * 1.3);
      J['wing_' + s].rotation.set(0, sd * (fold + .02 * a * amp), -sd * (open * .5 + .035 * a * amp)); J['wingB_' + s].rotation.set(.02 * b * amp, sd * .03 * b * amp, -sd * (open * .55 + .06 * b * amp)); });
  }
  function halo(rig, t, k) { const J = rig.J; if (!J.halo) return; J.halo.position.set(0, .022 * Math.sin(t * 1.35) * k, 0); J.halo.rotation.set(.03 * Math.sin(t * .7) * k, t * .35, .02 * Math.sin(t * .9 + 1) * k); }

  function make(id) {
    const dev = id === 'devil', ARM = dev ? .48 : .50, WALK_T = dev ? 2.0 : 2.2, STRIDE = dev ? .30 : .29, WALK_V = 4 * STRIDE / WALK_T, SWORD_X = dev ? 0 : -.10,   // the Angel's sword arm angles about 17 degrees out so the blade shows from the front
      S = () => { const P = STAND(ARM); if (SWORD_X) { P.handR.p[0] += SWORD_X; P.handR.pole[0] += SWORD_X * .6; } return P; };
    const sway = (rig, t, speed, wind) => {   // the torn coat: the same panel sway as the other coats, when the proxy has panels (it does not: the file's _SKIRT mask sways in the shader, driven by rig.wind)
      rig.wind = new T.Vector3(.04 * Math.sin(t * .8) * (wind || 0), 0, .03 * Math.sin(t * .55 + 1) * (wind || 0) - speed * .02);
    };
    const WS = dev ? { open: .30, fold: .10 } : { open: .22, fold: .06 };
    function stand(rig, t) { const P = S(); wings(rig, t, WS.open, WS.fold, .0); halo(rig, t, 1); L5.solve(rig, P); sway(rig, t, 0, 0); return P; }   // (wings / halo BEFORE solve: solve ends with glbSync, which copies every joint onto the file's bones)
    function idle(rig, t) {
      const P = S(), b = Math.sin(t * 1.5), g = Math.sin(t * .6);
      P.chest[0] += .018 * b; P.spine[0] += .010 * b; P.neck[0] += .006 * b; P.head[1] = .06 * Math.sin(t * .4); P.head[2] = .018 * g; P.handL.p[1] += .010 * b; P.handR.p[1] += .010 * b; P.handL.p[0] += .007 * g; P.handR.p[0] -= .007 * g;
      wings(rig, t, WS.open + .04 * b, WS.fold, 1); halo(rig, t, 1); L5.solve(rig, P); sway(rig, t, 0, 1); return P;
    }
    function walk(rig, t) {
      const P = S(), ph = (t / WALK_T) % 1, ph2 = (ph + .5) % 1, cyc = 2 * PI * ph, fl = foot(ph, STRIDE), fr = foot(ph2, STRIDE);
      P.footL = { p: [.12, fl.y, fl.z], yaw: -.05, toe: fl.toe }; P.footR = { p: [-.12, fr.y, fr.z], yaw: .05, toe: fr.toe };
      P.hip = { p: [0, -.014 * Math.cos(2 * cyc) - .05, 0], r: [0, .07 * Math.sin(cyc), .025 * Math.sin(cyc)] }; P.spine = [.05, -.05 * Math.sin(cyc), -.02 * Math.sin(cyc)]; P.chest = [.02, -.05 * Math.sin(cyc), 0]; P.neck = [.02, 0, 0]; P.head = [.07, .03 * Math.sin(cyc), 0];
      P.handL = { p: [.245, -ARM, .05 - .09 * Math.sin(cyc)], q: [0, 0, 0], pole: [.08, -.5, -.85] };
      if (dev) P.handR = { p: [-.245, -ARM, .05 + .09 * Math.sin(cyc)], q: [0, 0, 0], pole: [-.08, -.5, -.85] };                    // the Devil swings both arms a little
      else P.handR = { p: [-.25 + SWORD_X, -ARM, .07], q: [0, 0, 0], pole: [-.08 + SWORD_X * .6, -.5, -.85] };                                              // the Angel's sword arm hangs still
      wings(rig, t, WS.open + .10, WS.fold + .12, .8); halo(rig, t, .7); L5.solve(rig, P); sway(rig, t, WALK_V, .4); return P;
    }
    /* ---------- the Angel's kill (l5_theme.js capAngel), every pose a pure function of (t, o): o.F = the flight time (s), o.dip = how far the blade tips down at the cross (a short victim) ----------
       0 .. F       takeoff (a short crouch) and the winged flight: fast wingbeats, the body pitched forward, the legs trailing, the sword held low behind
       F .. F+.20   the brake: the wings flare forward, the torso winds up to the right and the sword cocks back over the right shoulder
       F+.20 .. .40 the horizontal swing across the victim's neck (the cut lands on the blade's crossing, about F+.30), follow-through to the left
       .40 .. .95   recovery into a hovering stance;   F+1.7 .. F+2.45 the descent onto the square, the wings folding back to idle */
    const lerpP = (a, b, u) => { if (typeof a === 'number') return a + (b - a) * u; if (Array.isArray(a)) return a.map((v, i) => v + (b[i] - v) * u); const r = {}; for (const k in a) r[k] = (b && k in b) ? lerpP(a[k], b[k], u) : a[k]; return r; };
    const KP = {
      crouch: P => { P.hip.p = [0, -.07, 0]; P.spine = [.10, 0, 0]; P.chest = [.02, 0, 0]; P.head = [.02, 0, 0]; P.handR.p = [-.30 + SWORD_X, -.42, -.04]; },
      fly: P => { P.hip.p = [0, 0, 0]; P.spine = [.24, 0, 0]; P.chest = [.10, 0, 0]; P.neck = [-.04, 0, 0]; P.head = [-.10, 0, 0];
        P.footL = { p: [.11, .14, -.24], yaw: -.04, toe: .6 }; P.footR = { p: [-.11, .10, -.18], yaw: .04, toe: .55 };
        P.handL = { p: [.27, -.36, -.08], q: [0, 0, 0], pole: [.08, -.5, -.85] }; P.handR = { p: [-.30, -.34, -.16], q: [.35, 0, 0], pole: [-.2, -.5, -.85] }; },
      brake: P => { KP.fly(P); P.spine = [-.04, -.18, 0]; P.chest = [-.04, -.20, 0]; P.neck = [0, .10, 0]; P.head = [.06, .12, 0]; P.footL = { p: [.12, .06, .06], yaw: -.05, toe: .4 }; P.footR = { p: [-.12, .04, .02], yaw: .05, toe: .4 };
        P.handL = { p: [.32, -.12, .18], q: [-.4, 0, 0], pole: [.4, -.4, -.7] }; P.handR = { p: [-.42, .12, -.08], q: [-1.45, 0, -2.0], pole: [-.7, .1, -.6] }; P.curlR = .9; },
      cock: P => { KP.brake(P); P.spine = [.02, -.26, 0]; P.chest = [0, -.26, 0]; P.handR = { p: [-.46, .16, -.14], q: [-1.40, 0, -2.35], pole: [-.7, .15, -.6] }; },
      cross: (P, o) => { KP.brake(P); P.spine = [.12, .02, 0]; P.chest = [.06, .04, 0]; P.neck = [0, 0, 0]; P.head = [.08, 0, 0]; P.handL = { p: [.34, -.18, .02], q: [0, 0, 0], pole: [.4, -.4, -.7] };
        P.handR = { p: [-.06, .02 - .25 * (o.dip || 0), .58], q: [-1.57 + (o.dip || 0), 0, .05], pole: [-.6, -.2, -.7] }; },
      follow: P => { KP.brake(P); P.spine = [.10, .22, 0]; P.chest = [.04, .24, 0]; P.neck = [0, -.08, 0]; P.head = [.06, -.10, 0]; P.handL = { p: [.30, -.30, -.10], q: [0, 0, 0], pole: [.3, -.5, -.8] };
        P.handR = { p: [.36, -.04, .26], q: [-1.50, 0, 1.75], pole: [-.4, -.4, -.7] }; },
      hover: P => { P.hip.p = [0, 0, 0]; P.spine = [.04, 0, 0]; P.chest = [0, 0, 0]; P.head = [.06, 0, 0]; P.footL = { p: [.12, .07, -.06], yaw: -.06, toe: .4 }; P.footR = { p: [-.12, .05, -.03], yaw: .06, toe: .38 }; }
    };
    const AK = [[0, null, 0], [.12, 'crouch', 0], [.42, 'fly', 1], [1, 'fly', 1], [1.10, 'brake', 1], [1.20, 'cock', 1], [1.30, 'cross', 1], [1.40, 'follow', 1], [1.95, 'hover', 1], [2.70, 'hover', 1], [3.45, null, 1]];   // times: s = t, with s = F mapped to 1 (keys >= 1 are F + (k - 1))
    const keyP = (k, o) => { const P = S(); if (k) KP[k](P, o); return P; };
    function killP(t, o) {
      const F = o.F || .65, map = k => (k <= 1 ? k * F : F + (k - 1)), T_END = map(AK[AK.length - 1][0]);
      if (t <= 0) return S(); if (t >= T_END) return S();
      let i = 0; while (i < AK.length - 2 && t >= map(AK[i + 1][0])) i++;
      const a = AK[i], b = AK[i + 1], u = (t - map(a[0])) / Math.max(1e-4, map(b[0]) - map(a[0]));
      return lerpP(keyP(a[1], o), keyP(b[1], o), b[1] === 'cross' ? u * u : sm(u));   // the swing accelerates into the cross
    }
    function killWings(rig, t, o) {   // continuous: one flap phase (faster through the flight), amplitude / spread envelopes per stage
      const F = o.F || .65, ph = 2 * PI * (2.2 * t + .6 * F * sm(t / F)), s = t - F, fl = Math.sin(ph);
      let open, fold, amp;
      if (t < F) { const w = sm(t / .14); open = mixn(WS.open, .78 + .55 * fl, w); fold = mixn(WS.fold, -.04, w); amp = .3; }
      else if (s < .45) { const w = sm(s / .12); open = mixn(.78 + .55 * fl, 1.30 - .08 * sm((s - .2) / .25), w); fold = mixn(-.04, -.18, w); amp = .2; }
      else if (s < 1.7) { const w = sm((s - .45) / .3); open = mixn(1.22, .72 + .32 * fl, w); fold = mixn(-.18, .0, w); amp = .4; }
      else { const w = sm((s - 1.7) / .75); open = mixn(.72 + .32 * fl * (1 - w), WS.open, w); fold = mixn(0, WS.fold, w); amp = mixn(.4, 1, w); }
      wings(rig, t, open, fold, amp);
    }
    function kill(rig, t, o) { o = o || {}; const P = killP(t, o); killWings(rig, t, o); halo(rig, t, 1); L5.solve(rig, P); sway(rig, t, t < (o.F || .65) ? 1.2 : .3, .6); return P; }
    /* ---------- the Devil's Hellgate Drag (l5_theme.js capDevil), every pose a pure function of t ----------
       0 .. .22 the wings flare back and out, the right arm rears up;  .22 .. .42 the slam down at the victim's tile (the rift opens);  .6 .. 1.55 both claws held low over the rift, dragging down in pumps;
       1.55 the rift snaps shut (a jolt);  1.7 .. 2.15 it rises;  2.15 .. 2.6 a short wing-assisted glide onto the square;  2.6 .. 2.85 the wings fold back to idle */
    const DK = {   // hand targets in BODY axes (up / forward of the standing figure, offsets from the chest), turned into chest space in dragP through the torso's lean, so a deep bend reaches down and forward instead of swinging the hands back
      rear: P => { P.spine = [-.06, 0, 0]; P.chest = [-.10, .12, 0]; P.neck = [-.04, 0, 0]; P.head = [-.14, 0, 0]; P.handR = { p: [-.28, .30, .10], q: [-.3, 0, 0], pole: [-.6, -.2, -.6] }; P.handL = { p: [.32, -.30, .16], q: [0, 0, 0], pole: [.08, -.5, -.85] }; P.curlR = .2; },
      slam: P => { P.hip.p = [0, -.14, .04]; P.spine = [.50, -.08, 0]; P.chest = [.24, -.10, 0]; P.neck = [.02, 0, 0]; P.head = [.10, 0, 0]; P.handR = { p: [-.20, -.42, .40], q: [.7, 0, 0], pole: [-.5, -.2, -.8] }; P.handL = { p: [.30, -.30, .14], q: [0, 0, 0], pole: [.08, -.5, -.85] }; P.curlR = 0; },
      grip: P => { P.hip.p = [0, -.12, .02]; P.spine = [.42, 0, 0]; P.chest = [.20, 0, 0]; P.head = [.10, 0, 0]; P.handR = { p: [-.24, -.40, .40], q: [.6, 0, 0], pole: [-.5, -.2, -.8] }; P.handL = { p: [.24, -.40, .40], q: [.6, 0, 0], pole: [.5, -.2, -.8] }; P.curlR = .75; P.curlL = .75; },
      drag: P => { DK.grip(P); P.hip.p = [0, -.16, 0]; P.spine = [.52, 0, 0]; P.chest = [.26, 0, 0]; P.handR.p = [-.24, -.48, .30]; P.handL.p = [.24, -.48, .30]; P.curlR = 1; P.curlL = 1; },
      snap: P => { DK.drag(P); P.handR.p = [-.20, -.52, .26]; P.handL.p = [.20, -.52, .26]; P.spine = [.56, 0, 0]; },
      rise: P => { P.spine = [.06, 0, 0]; P.chest = [.02, 0, 0]; P.head = [.02, 0, 0]; P.curlR = .3; P.curlL = .3; },
      glide: P => { P.spine = [.14, 0, 0]; P.chest = [.04, 0, 0]; P.head = [-.02, 0, 0]; P.footL = { p: [.12, .08, -.10], yaw: -.05, toe: .45 }; P.footR = { p: [-.12, .06, -.07], yaw: .05, toe: .42 }; }
    };
    const DKT = [[0, null], [.22, 'rear'], [.42, 'slam'], [.60, 'slam'], [.80, 'grip'], [1.30, 'drag'], [1.55, 'snap'], [1.70, 'snap'], [2.05, 'rise'], [2.25, 'glide'], [2.60, 'glide'], [2.85, null]], DRAG_END = 2.85;
    function dragP(t) {
      if (t <= 0 || t >= DRAG_END) return S();
      let i = 0; while (i < DKT.length - 2 && t >= DKT[i + 1][0]) i++;
      const a = DKT[i], b = DKT[i + 1], u = (t - a[0]) / Math.max(1e-4, b[0] - a[0]), P = lerpP((() => { const p = S(); if (a[1]) DK[a[1]](p); return p; })(), (() => { const p = S(); if (b[1]) DK[b[1]](p); return p; })(), b[1] === 'slam' && a[1] === 'rear' ? u * u : sm(u));
      if (t > .8 && t < 1.55) { const k = Math.sin(PI * (t - .8) / .75), pump = .045 * Math.sin(t * 17) * k; P.handR.p[1] += pump; P.handL.p[1] += pump; P.chest[0] += .03 * Math.sin(t * 17 + .6) * k; }   // the pulls come in jerks
      const th = P.spine[0] + P.chest[0] + .02, c = Math.cos(th), s = Math.sin(th);   // body axes -> chest space (the inverse of the torso's forward pitch)
      ['handL', 'handR'].forEach(k => { const h = P[k].p, y = h[1], z = h[2]; P[k].p = [h[0], y * c + z * s, -y * s + z * c]; });
      return P;
    }
    function dragWings(rig, t) {
      const ph = 2 * PI * 3 * t, fl = Math.sin(ph); let open, fold, amp;
      if (t < .22) { const w = sm(t / .22); open = mixn(WS.open, 1.05, w); fold = mixn(WS.fold, .24, w); amp = .3; }
      else if (t < 1.55) { open = 1.05 + .04 * Math.sin(t * 9); fold = .24; amp = .4 + .4 * sm((t - .8) / .3); }
      else if (t < 2.15) { const w = sm((t - 1.6) / .5); open = mixn(1.18 - .13 * sm((t - 1.55) / .08), .7 + .35 * fl, w); fold = mixn(.24, 0, w); amp = .3; }
      else if (t < 2.6) { open = .7 + .35 * fl; fold = 0; amp = .3; }
      else { const w = sm((t - 2.6) / .25); open = mixn(.7 + .35 * fl, WS.open, w); fold = mixn(0, WS.fold, w); amp = mixn(.3, 1, w); }
      wings(rig, t, open, fold, amp);
    }
    function drag(rig, t) { const P = dragP(t); dragWings(rig, t); L5.solve(rig, P); sway(rig, t, t > 2.15 && t < 2.6 ? 1 : .2, .6); return P; }
    if (dev) return { WALK_T, WALK_V, STRIDE, STAND: S, stand, idle, walk, wings, halo, drag, dragP, DRAG_END };
    return { WALK_T, WALK_V, STRIDE, STAND: S, stand, idle, walk, wings, halo, kill, killP, KILL_END: o => (o && o.F || .65) + 2.45 };
  }

  /* ---------- the Devil's eye trails: wispy crimson embers that rise and drift back from the two slits (a Points pool; every particle is a pure function of time, lagging the head's own velocity) ---------- */
  const _p = new T.Vector3(), _v = new T.Vector3();
  const soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.4, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); const t = new T.CanvasTexture(c); return t; })();
  function makeFx(holder, low) {
    const N = low ? 12 : 26, geo = new T.BufferGeometry(), pos = new Float32Array(N * 2 * 3), col = new Float32Array(N * 2 * 3); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3));
    const mat = new T.PointsMaterial({ size: low ? .075 : .06, map: soft, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true }), pts = new T.Points(geo, mat); pts.frustumCulled = false; holder.add(pts);
    return { pts, N, geo, mat, pos, col, prev: [new T.Vector3(), new T.Vector3()], pt: 0, ok: false };
  }
  function fxEyes(fx, rig, t, dt) {
    const G = rig.glb; if (!G || !fx) return; const holder = fx.pts.parent; dt = Math.max(1e-3, dt || .016); fx.pt = t;
    ['L', 'R'].forEach((s, e) => {
      const node = G.byName['eye_' + s]; if (!node) return; node.getWorldPosition(_p); holder.worldToLocal(_p); const v = _v.copy(_p).sub(fx.prev[e]).divideScalar(dt); if (!fx.ok) v.set(0, 0, 0); fx.prev[e].copy(_p);
      v.x = clamp(v.x, -2, 2); v.y = clamp(v.y, -2, 2); v.z = clamp(v.z, -2, 2);
      for (let i = 0; i < fx.N; i++) {
        const age = (t * .85 + i / fx.N + e * .37) % 1, k = (e * fx.N + i) * 3, r1 = Math.sin(i * 12.9898 + e * 4.1), r2 = Math.sin(i * 78.233 + e * 1.7), a = Math.pow(1 - age, 1.6) * .85;
        fx.pos[k] = _p.x + r1 * .012 * (1 + age * 2) - v.x * age * .25; fx.pos[k + 1] = _p.y + age * .13 + r2 * .008 - v.y * age * .25 + .03 * Math.sin(age * 9 + i); fx.pos[k + 2] = _p.z - age * .17 - v.z * age * .25;
        fx.col[k] = a; fx.col[k + 1] = a * .10; fx.col[k + 2] = a * .14;
      }
    });
    fx.ok = true; fx.geo.attributes.position.needsUpdate = true; fx.geo.attributes.color.needsUpdate = true;
  }
  function fxDispose(fx) { if (!fx) return; fx.pts.parent && fx.pts.parent.remove(fx.pts); fx.geo.dispose(); fx.mat.dispose(); }

  VG.L5DV = Object.assign(make('devil'), { makeFx, fxEyes, fxDispose });
  VG.L5AN = make('angel');
})();
