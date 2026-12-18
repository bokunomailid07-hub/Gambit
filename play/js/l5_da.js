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
    return { WALK_T, WALK_V, STRIDE, STAND: S, stand, idle, walk, wings, halo };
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
