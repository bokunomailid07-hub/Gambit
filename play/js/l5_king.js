/* Void Gambit - Level 5, White King: the Alucard-inspired gothic royal's motion (VG.L5K). needs VG.L5 (l5_rigs.js); l5_theme.js drives it in game (idle / walk / the kill), the dev page tools/l5_king_preview.html outside it.

   Everything is a PURE FUNCTION of (state, t): L5K.idle / stand / walk(rig, t) write every joint from scratch through VG.L5.solve (no accumulated state, so any frame can be rendered on its own; the .glb body follows
   because solve() ends in rig.glbSync). The chain's lightning is driven through VG.L5.setLightning (1 = the idle crackle, up to ~2.5 while he electrocutes).

   States:
     stand      the royal stance: tall, feet a shoulder width apart, arms relaxed slightly outward (an A-pose), chin down under the brim
     idle       stand + slow, powerful breathing, a faint head turn, the coat tails swaying in the storm wind, the chain's lightning crackling
     walk       a slow, deliberate, heavy stride (WALK_T s per stride pair), the right hand resting near the chain on his chest, the coat trailing back with speed
     kill       the chain grapple and the chop (capKing in l5_theme.js), a pure function of t, blended into the stride for the advance onto the square */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, mixn = (a, b, u) => a + (b - a) * u;
  const WALK_T = 2.2, STRIDE = .30, WALK_V = 4 * STRIDE / WALK_T;                  // a full stride pair takes WALK_T s and the root advances 4 * STRIDE per pair: .55 m/s

  const STAND = () => ({ hip: { p: [0, 0, 0], r: [0, 0, 0] }, spine: [0, 0, 0], chest: [-.02, 0, 0], neck: [.02, 0, 0], head: [.08, 0, 0], footL: { p: [.14, 0, 0], yaw: -.08, toe: 0 }, footR: { p: [-.14, 0, 0], yaw: .08, toe: 0 },
    handL: { p: [.245, -.48, .06], q: [0, 0, 0], pole: [.08, -.5, -.85] }, handR: { p: [-.245, -.48, .06], q: [0, 0, 0], pole: [-.08, -.5, -.85] }, curlL: .28, curlR: .28, thumbL: .2, thumbR: .2 });

  /* the coat tails: the same panel sway the Vampire uses; negative rotation.x = the hem trails BACK. `wind` pushes them a little sideways in the storm. */
  function sway(rig, t, speed, wind) {
    const p = rig.parts; if (!p || !p.skirtFL) return; wind = wind || 0; const lag = clamp(speed * .55, 0, .5), br = .03 * Math.sin(t * 1.9 + 1) + .02 * wind * Math.sin(t * 1.3);
    ['skirtFL', 'skirtFR'].forEach(n => { p[n].rotation.x = -lag * .8 + br; }); ['skirtSL', 'skirtSR'].forEach(n => { p[n].rotation.x = -lag + br; });
    ['skirtBL', 'skirtBR'].forEach(n => { p[n].rotation.x = -lag * 1.5 + br * 1.4 + Math.sin(t * 2.3) * .02 * (.3 + speed + wind); });
    p.skirtFL.rotation.z = -.04 - lag * .1 + wind * .03; p.skirtFR.rotation.z = .04 + lag * .1 + wind * .03; p.skirtSL.rotation.z = wind * .04; p.skirtSR.rotation.z = wind * .04;
  }
  function stand(rig, t) {
    const P = STAND(); L5.solve(rig, P); sway(rig, t, 0, .3); rig.wind = null; L5.setLightning(rig, 1); return P;
  }
  function idle(rig, t) {
    const P = STAND(), b = Math.sin(t * 1.5), g = Math.sin(t * .6);                                      // slow, powerful breathing: the chest rises and the shoulders lift a touch
    P.chest[0] += .020 * b; P.spine[0] += .012 * b; P.neck[0] += .008 * b; P.head[1] = .07 * Math.sin(t * .4); P.head[2] = .02 * g; P.handL.p[1] += .012 * b; P.handR.p[1] += .012 * b; P.handL.p[0] += .008 * g; P.handR.p[0] -= .008 * g;
    L5.solve(rig, P); sway(rig, t, 0, 1); rig.wind = new T.Vector3(.04 * Math.sin(t * .8), 0, .03 * Math.sin(t * .55 + 1));
    L5.setLightning(rig, 1 + .3 * Math.sin(t * 3.1) + .15 * Math.sin(t * 7.3)); return P;
  }
  /* one stride: stance (the foot slides back under the body) then swing (it lifts and goes forward); u is the phase 0..1 */
  const foot = u => { if (u < .5) return { z: mixn(STRIDE, -STRIDE, u / .5), y: 0, toe: clamp((u - .38) * 2.2, 0, .35) }; const v = (u - .5) / .5; return { z: mixn(-STRIDE, STRIDE, sm(v)), y: Math.sin(PI * v) * .12, toe: .35 * (1 - sm(v * 1.6)) - .18 * Math.sin(PI * v) }; };
  function walkP(t) {
    const P = STAND(), ph = (t / WALK_T) % 1, ph2 = (ph + .5) % 1, cyc = 2 * PI * ph, fl = foot(ph), fr = foot(ph2);
    P.footL = { p: [.12, fl.y, fl.z], yaw: -.05, toe: fl.toe }; P.footR = { p: [-.12, fr.y, fr.z], yaw: .05, toe: fr.toe };
    P.hip = { p: [0, -.014 * Math.cos(2 * cyc) - .05, 0], r: [0, .07 * Math.sin(cyc), .025 * Math.sin(cyc)] }; P.spine = [.05, -.05 * Math.sin(cyc), -.02 * Math.sin(cyc)]; P.chest = [.02, -.05 * Math.sin(cyc), 0]; P.neck = [.02, 0, 0]; P.head = [.07, .03 * Math.sin(cyc), 0];
    P.handL = { p: [.245, -.48, .05 - .09 * Math.sin(cyc)], q: [0, 0, 0], pole: [.08, -.5, -.85] };
    P.handR = { p: [-.13, -.14, .17], q: [-.5, 0, 0], pole: [-.2, -.15, -.8] }; P.curlR = .7; P.thumbR = .5;           // the right hand rests near the heavy chain on his chest
    return P;
  }
  function walk(rig, t) { const P = walkP(t); L5.solve(rig, P); sway(rig, t, WALK_V, .4); rig.wind = null; L5.setLightning(rig, 1 + .2 * Math.sin(t * 4.1)); return P; }

  /* a pose blend: numbers and arrays lerp, objects recurse (both poses come from STAND, so they share one shape) */
  function lerpP(a, b, u) { if (typeof a === 'number') return a + (b - a) * u; if (Array.isArray(a)) return a.map((v, i) => v + (b[i] - v) * u); const o = {}; for (const k in a) o[k] = k in b ? lerpP(a[k], b[k], u) : a[k]; return o; }
  /* the chain-grapple kill (l5_theme.js capKing), every pose a pure function of t: brace 0-.4 (fists back, knees bent) -> both gauntlets lash forward .4-.72 (the chains fly) -> yank back .72-1.08 ->
     the right arm rises overhead 1.08-1.42 while the left keeps its chain taut -> the chop 1.42-1.56 (the head comes off at 1.55) -> follow-through 1.85 -> back in the royal stance by 2.2 */
  const KP = {
    brace: P => { P.hip = { p: [0, -.05, -.02], r: [0, 0, 0] }; P.spine = [.08, 0, 0]; P.chest = [.04, 0, 0]; P.head = [.02, 0, 0]; P.footL = { p: [.19, 0, .07], yaw: -.15, toe: 0 }; P.footR = { p: [-.19, 0, -.1], yaw: .15, toe: 0 };
      P.handL = { p: [.27, -.33, -.14], q: [.3, 0, 0], pole: [.3, -.3, -.8] }; P.handR = { p: [-.27, -.33, -.14], q: [.3, 0, 0], pole: [-.3, -.3, -.8] }; P.curlL = P.curlR = 1; P.thumbL = P.thumbR = .8; },
    lash: P => { KP.brace(P); P.hip.p = [0, -.06, .05]; P.spine = [.14, 0, 0]; P.chest = [.06, 0, 0]; P.head = [-.04, 0, 0];
      P.handL = { p: [.17, .1, .52], q: [-.9, 0, 0], pole: [.5, -.4, -.6] }; P.handR = { p: [-.17, .1, .52], q: [-.9, 0, 0], pole: [-.5, -.4, -.6] }; P.curlL = P.curlR = .85; },
    yank: P => { KP.brace(P); P.hip.p = [0, -.05, -.06]; P.spine = [-.04, 0, 0]; P.chest = [-.06, 0, 0]; P.head = [.06, 0, 0];
      P.handL = { p: [.22, -.02, .26], q: [-.7, 0, 0], pole: [.5, -.4, -.6] }; P.handR = { p: [-.22, -.02, .26], q: [-.7, 0, 0], pole: [-.5, -.4, -.6] }; },
    raise: P => { KP.yank(P); P.spine = [-.06, .12, 0]; P.chest = [-.04, .15, 0]; P.head = [.02, -.05, 0]; P.handL = { p: [.2, -.02, .36], q: [-.8, 0, 0], pole: [.5, -.4, -.6] };
      P.handR = { p: [-.14, .55, 0], q: [-2.4, 0, 0], pole: [-.6, .2, -.6] }; P.curlR = 1; },
    chop: P => { KP.brace(P); P.hip.p = [0, -.1, .06]; P.spine = [.28, -.1, 0]; P.chest = [.12, -.12, 0]; P.head = [.1, 0, 0];
      P.handL = { p: [.24, -.25, .1], q: [-.3, 0, 0], pole: [.4, -.4, -.7] }; P.handR = { p: [-.06, -.2, .56], q: [-1.2, 0, 0], pole: [-.6, -.3, -.6] }; },
    follow: P => { KP.chop(P); P.hip.p = [0, -.06, .03]; P.spine = [.16, -.05, 0]; P.chest = [.06, -.05, 0]; P.handR = { p: [-.12, -.4, .3], q: [-.6, 0, 0], pole: [-.4, -.4, -.7] }; P.handL = { p: [.26, -.4, .06], q: [0, 0, 0], pole: [.08, -.5, -.85] }; }
  };
  const KK = [[0, null], [.4, 'brace'], [.72, 'lash'], [1.08, 'yank'], [1.42, 'raise'], [1.56, 'chop'], [1.85, 'follow'], [2.2, null]];
  const keyP = k => { const P = STAND(); if (k) KP[k](P); return P; };
  function killP(t) {
    if (t <= 0 || t >= KK[KK.length - 1][0]) return STAND();
    let i = 0; while (i < KK.length - 2 && t >= KK[i + 1][0]) i++;
    const a = KK[i], b = KK[i + 1], u = (t - a[0]) / (b[0] - a[0]); return lerpP(keyP(a[1]), keyP(b[1]), b[1] === 'chop' ? u * u : sm(u));   // the chop accelerates into the cut
  }
  /* kill(rig, t, walkT, wk): the kill pose at t, blended toward the stride at walkT by wk (0..1) for the advance onto the square, so the hand-off is continuous (no pop) */
  function kill(rig, t, walkT, wk) {
    wk = clamp(wk || 0, 0, 1); const P = wk > 0 ? lerpP(killP(t), walkP(walkT || 0), wk) : killP(t);
    L5.solve(rig, P); sway(rig, t, WALK_V * wk + (t > .4 && t < 1.7 ? .2 : 0), .6); rig.wind = null; return P;
  }
  VG.L5K = { WALK_T, WALK_V, STRIDE, STAND, sway, stand, idle, walk, walkP, kill, killP, KILL_T: { lash: .4, snare: .7, raise: 1.08, cut: 1.55, still: 2.2 } };
})();
