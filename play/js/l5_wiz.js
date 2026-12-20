/* Void Gambit - Level 5, the Light Wizard (VG.L5WZ.wizard_light) and the Dark Wizard (VG.L5WZ.wizard_dark): placeholder motion. Needs VG.L5 (l5_rigs.js). The kill choreography (wand-lock, beams) comes with the finisher pass.

   Same contract as l5_da.js: every state is a PURE FUNCTION of (rig, t): idle / stand / walk / cast write every joint from scratch (VG.L5.solve for the body, then the arms by FK) and end in rig.glbSync.
   REST POSE. The sculpt's arms are baked (l5_wiz.py) into a chest-held pose: elbows in, the wand hand (right) near the sternum, the other hand raised with an open palm. The retarget in l5_rigs.js applies each proxy joint as a delta from the FILE's rest, so the
   arms are NOT solved by L5.solve (its IK starts from hanging arms): arms() sets J.uA / J.fA / J.hand as deltas in the chest's own frame (identity = the chest-held pose), and `aim` solves a two-bone reach to a point relative to the shoulder using the file's own
   rest bone lengths (rig.wizRest, captured in attachGLB). The cast pose (the sculpt's extended arm) is `aim` with u = 1.
   Light Wizard: grounded duel stance (left foot forward, right back, torso leaning in), quick athletic stride. Dark Wizard: levitates (hips and feet 26 cm up), no legs: the hem is a solid skirt weighted _SKIRT, so the cloth shader carries the sway; weightless drift. */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, mixn = (a, b, u) => a + (b - a) * u;
  const foot = (u, S) => { if (u < .5) return { z: mixn(S, -S, u / .5), y: 0, toe: clamp((u - .38) * 2.2, 0, .35) }; const v = (u - .5) / .5; return { z: mixn(-S, S, sm(v)), y: Math.sin(PI * v) * .12, toe: .35 * (1 - sm(v * 1.6)) - .18 * Math.sin(PI * v) }; };

  const _e = new T.Euler(), _qa = new T.Quaternion(), _qb = new T.Quaternion(), _qU = new T.Quaternion(), _qF = new T.Quaternion(), _id = new T.Quaternion(), _d = new T.Vector3(), _dn = new T.Vector3(), _pp = new T.Vector3(), _E = new T.Vector3(), _W = new T.Vector3(),
    _rU = new T.Vector3(), _rF = new T.Vector3(), _t = new T.Vector3();
  const qE = (a, out) => out.setFromEuler(_e.set(a[0], a[1], a[2]));

  /* a two-bone reach of arm s to the point `rel` (root-aligned axes, relative to the shoulder) with the elbow toward `pole`, from the file's rest bones; blended in by u. Leaves the upper-arm and forearm WORLD-in-chest deltas in qU / qF. */
  function aim(rig, s, rel, pole, u) {
    const R = rig.wizRest; if (!R) { _qU.identity(); _qF.identity(); return; }
    const S = R['uA' + s], E0 = R['fA' + s], W0 = R['hand' + s], L1 = E0.distanceTo(S), L2 = W0.distanceTo(E0);
    _d.set(rel[0], rel[1], rel[2]); let r = _d.length(); const rm = (L1 + L2) * .997; if (r > rm) { _d.multiplyScalar(rm / r); r = rm; } if (r < .05) { _d.set(0, -.05, 0); r = .05; }
    _dn.copy(_d).divideScalar(r); const a = (L1 * L1 - L2 * L2 + r * r) / (2 * r), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)); _pp.set(pole[0], pole[1], pole[2]); _pp.addScaledVector(_dn, -_pp.dot(_dn)); if (_pp.lengthSq() < 1e-6) _pp.set(0, -1, 0); _pp.normalize();
    _E.copy(_dn).multiplyScalar(a).addScaledVector(_pp, h); _W.copy(_d);
    _rU.copy(E0).sub(S).normalize(); _rF.copy(W0).sub(E0).normalize(); _qU.setFromUnitVectors(_rU, _t.copy(_E).normalize()); _qF.setFromUnitVectors(_rF, _t.copy(_W).sub(_E).normalize());
    _id.identity(); _qU.slerp(_id, 1 - u); _qF.slerp(_id, 1 - u);
  }
  /* arms: A = { L: { up, fo, hd (Euler deltas), aim: { rel, pole, u } }, R: {...} }; everything optional. Identity = the chest-held rest pose. */
  function arms(rig, A) {
    const J = rig.J;
    ['L', 'R'].forEach(s => {
      const a = (A && A[s]) || {}; _qU.identity(); _qF.identity(); if (a.aim) aim(rig, s, a.aim.rel, a.aim.pole, a.aim.u == null ? 1 : a.aim.u);
      const ua = J['uA' + s], fa = J['fA' + s], hd = J['hand' + s];
      ua.quaternion.copy(a.up ? qE(a.up, _qa).multiply(_qU) : _qU);                                                                         // the upper arm: its own swing on top of the reach
      _qb.copy(_qU).invert().multiply(_qF); fa.quaternion.copy(a.fo ? _qb.multiply(qE(a.fo, _qa)) : _qb);                                       // the forearm: relative to the (reached) upper arm
      hd.quaternion.copy(a.hd ? qE(a.hd, _qa) : _id.identity());
      rig.fingers[s].forEach(f => f.forEach(p => p.rotation.set(0, 0, 0))); rig.thumbs[s].forEach(p => p.rotation.set(0, 0, 0));              // the file's fingers keep their own rest curl (a fist round the wand / an open palm)
    });
    rig.J.root.updateMatrixWorld(true); if (rig.glbSync) rig.glbSync();
  }

  function make(id) {
    const dark = id === 'wizard_dark', HOV = dark ? .26 : 0, WALK_T = dark ? 2.6 : 1.7, STRIDE = dark ? .12 : .30, WALK_V = dark ? .34 : 4 * STRIDE / WALK_T;
    const STAND = () => dark
      ? { hip: { p: [0, HOV, 0], r: [.05, 0, 0] }, spine: [.04, 0, 0], chest: [.02, 0, 0], neck: [.02, 0, 0], head: [.08, 0, 0], footL: { p: [.10, HOV, -.02], yaw: 0, toe: .25 }, footR: { p: [-.10, HOV, -.04], yaw: 0, toe: .25 }, curlL: 0, curlR: 0, thumbL: 0, thumbR: 0 }
      : { hip: { p: [0, -.05, 0], r: [0, .10, 0] }, spine: [.07, 0, 0], chest: [.04, 0, 0], neck: [.02, 0, 0], head: [.08, -.10, 0], footL: { p: [.16, 0, .16], yaw: -.10, toe: 0 }, footR: { p: [-.17, 0, -.18], yaw: .30, toe: 0 }, curlL: 0, curlR: 0, thumbL: 0, thumbR: 0 };
    const wind = (rig, t, speed, k) => { rig.wind = new T.Vector3(.05 * Math.sin(t * .8) * k, 0, .04 * Math.sin(t * .55 + 1) * k - speed * .03); };
    const run = (rig, P, A) => { L5.solve(rig, P); arms(rig, A); };
    function stand(rig, t) { run(rig, STAND(), null); wind(rig, t, 0, 0); return STAND(); }
    function idle(rig, t) {
      const P = STAND(), b = Math.sin(t * 1.5), g = Math.sin(t * .6);
      P.chest[0] += .018 * b; P.spine[0] += .010 * b; P.neck[0] += .006 * b; P.head[1] += .05 * Math.sin(t * .4); P.head[2] = .018 * g;
      if (dark) { P.hip.p[1] += .025 * Math.sin(t * .9); P.hip.r[0] += .012 * Math.sin(t * .7 + 1); P.footL.p[1] = P.hip.p[1]; P.footR.p[1] = P.hip.p[1]; }
      run(rig, P, { L: { up: [.012 * b, 0, .008 * g], hd: [.04 * Math.sin(t * 1.1), 0, 0] }, R: { up: [.010 * b, 0, -.008 * g], fo: [.015 * Math.sin(t * 1.3 + 1), 0, 0] } }); wind(rig, t, 0, 1); return P;
    }
    function walk(rig, t) {
      const P = STAND(), ph = (t / WALK_T) % 1, ph2 = (ph + .5) % 1, cyc = 2 * PI * ph;
      if (dark) {                                                                                                                       // weightless drift: no steps, a slow bob and a forward lean that builds with speed
        P.hip = { p: [0, HOV + .03 * Math.sin(cyc * 2), 0], r: [.14, .04 * Math.sin(cyc), .03 * Math.sin(cyc)] }; P.spine = [.06, -.04 * Math.sin(cyc), 0]; P.chest = [.03, 0, 0]; P.head = [.07, .03 * Math.sin(cyc), 0];
        P.footL = { p: [.10, P.hip.p[1], -.14 - .05 * Math.sin(cyc)], yaw: 0, toe: .3 }; P.footR = { p: [-.10, P.hip.p[1], -.18 - .05 * Math.sin(cyc + 1)], yaw: 0, toe: .3 };
      } else {
        const fl = foot(ph, STRIDE), fr = foot(ph2, STRIDE);
        P.footL = { p: [.13, fl.y, fl.z], yaw: -.05, toe: fl.toe }; P.footR = { p: [-.13, fr.y, fr.z], yaw: .05, toe: fr.toe };
        P.hip = { p: [0, -.016 * Math.cos(2 * cyc) - .07, 0], r: [0, .08 * Math.sin(cyc), .025 * Math.sin(cyc)] }; P.spine = [.11, -.05 * Math.sin(cyc), -.02 * Math.sin(cyc)]; P.chest = [.04, -.05 * Math.sin(cyc), 0]; P.head = [.09, .03 * Math.sin(cyc), 0];
      }
      run(rig, P, { L: { up: [-.07 * Math.sin(cyc), 0, 0], hd: [.03 * Math.sin(cyc), 0, 0] }, R: { up: [.012 * Math.sin(cyc), 0, 0] } }); wind(rig, t, WALK_V, dark ? .5 : .4); return P;
    }
    /* the cast pose: the right arm thrust out (the sculpt's own extended arm), the wand along it; u = 0..1 eases it in over a second. Placeholder for the finisher pass. */
    function cast(rig, t, u, flick, off) {   // flick: extra wrist angle (rad); off: [x, y, z] added to the reach target (the sweep / whip of the arm)
      u = u == null ? sm(t / 1.0) : u; flick = flick || 0; off = off || [0, 0, 0]; const P = STAND(); P.chest[0] += .06 * u; P.spine[0] += .05 * u; P.head[0] += .03 * u;
      run(rig, P, { R: { aim: { rel: dark ? [-.06 + off[0], .10 + off[1], .70 + off[2]] : [-.10 + off[0], .18 + off[1], .66 + off[2]], pole: [-.4, -.8, -.1], u }, hd: [-.25 * u + flick, 0, 0] }, L: dark ? { aim: { rel: [.20, .26, .30], pole: [.5, -.2, -.4], u }, hd: [0, 0, 0] } : {} }); wind(rig, t, 0, .6); return P;
    }
    return { WALK_T, WALK_V, STRIDE, STAND, stand, idle, walk, cast, arms, aim };
  }

  VG.L5WZ = { wizard_light: make('wizard_light'), wizard_dark: make('wizard_dark') };
})();
