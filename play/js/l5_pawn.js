/* Void Gambit - Level 5, White Pawn: the Evil Fire Mage's motion (VG.L5P). NOT wired into the game: it needs VG.L5 (l5_rigs.js) and is driven by the dev page tools/l5_pawn_preview.html.

   Everything is a PURE FUNCTION of (state, t): L5P.stand / idle(rig, t) write every joint from scratch through VG.L5.solve (no accumulated state), the .glb body follows because solve() ends in rig.glbSync.
   The sculpt holds its arms as built (the left forearm up with an open palm, the right fist round the staff): that is the rest pose, so the proxy's arms hang STRAIGHT down (zero delta) and only breathe.

   LEVITATION: the mage floats. HOVER is the boot clearance the GAME adds to the rig's root (the file's feet are on y = 0): root.position.y = HOVER. The idle's own bob (+-BOB m) and tilt are already in the pose
   (hips and feet move together, so the legs hang straight), and info.bob / info.tilt report them. One knee is slightly bent (the right foot is raised a few cm and forward).
   The cloak's sway comes from the shader's _SKIRT mask (rig.wind + the hips' velocity); the staff and the open palm have their anchors for the game's flame / fireball VFX:
     L5P.anchors(rig) -> { scepter: Vector3 (the fist), orb: Vector3 (the staff's fire orb), palm: Vector3 (4-5 cm above the left palm: the palm fireball), ground: Vector3 (the ring of fire under the boots, y = 0) } in WORLD space.
   States: stand (rest, no motion), idle (levitation bob, breathing, a faint head tilt, cloak wind), glide (travel: forward tilt, legs trailing under the cloak, no steps).
   The file's boots and shins are trimmed out of the body (tools/l5_trim_legs.js): nothing hangs below the tattered hem. */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI;
  const HOVER = .14, BOB = .035, TILT = .03;
  const D = { shW: .24, upper: .37, fore: .35 };                                               // the proxy's arm dims (l5_rigs.js WP_DIM): a hand target at (shW, -(upper + fore)) is the straight, hanging arm = the sculpt's rest pose
  const REACH = D.upper + D.fore;

  const STAND = () => ({ hip: { p: [0, 0, 0], r: [0, 0, 0] }, spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
    footL: { p: [.09, 0, 0], yaw: 0, toe: 0 }, footR: { p: [-.09, .05, .05], yaw: 0, toe: .12 },                              // the right knee is bent a little: the foot hangs raised and forward
    handL: { p: [D.shW, -REACH + .004, 0], q: [0, 0, 0], pole: [.6, -.1, -.6] }, handR: { p: [-D.shW, -REACH + .004, 0], q: [0, 0, 0], pole: [-.6, -.1, -.6] }, curlL: .1, curlR: .6, thumbL: .1, thumbR: .5 });

  function stand(rig, t) { const P = STAND(); L5.solve(rig, P); rig.wind = null; return info(t, 0, 0); }
  function info(t, bob, tilt) { return { hover: HOVER, bob, tilt, y: HOVER + bob }; }
  function idle(rig, t) {
    const P = STAND(), b = Math.sin(t * 1.6), br = Math.sin(t * 1.1 + .5), bob = BOB * b, tl = TILT * Math.sin(t * .9 + 1);
    P.hip = { p: [0, bob, 0], r: [.02 * Math.sin(t * 1.3 + 2), 0, tl] }; P.footL.p[1] = bob; P.footR.p[1] = bob + .05 + .008 * Math.sin(t * 1.9);                                  // hips and feet rise together: the legs hang straight
    P.spine = [.012 * br, 0, -tl * .5]; P.chest = [.016 * br, 0, -tl * .4]; P.head = [.01 * br, .06 * Math.sin(t * .45), tl * .7];
    P.handL.p[1] += .006 * Math.sin(t * 1.7 + 1); P.handL.p[0] += .004 * Math.sin(t * 1.3); P.handR.p[1] += .004 * Math.sin(t * 1.5);
    L5.solve(rig, P); rig.wind = new T.Vector3(.035 * Math.sin(t * .8), 0, .03 * Math.sin(t * .55 + 1)); return info(t, bob, tl);
  }
  /* glide: the travel state (the Dark Wizard's weightless drift, l5_wiz.js walk): no steps at all. k = 0..1 is how far the glide is blended in (the game eases it with speed, so
     starting and stopping never snap); k = 0 is exactly idle(). The whole figure tilts forward into the travel, the bob slows and deepens, the (cloak-hidden) legs trail back so the
     leg-weighted hem streams behind, and the cloak wind blows backward. Still a pure function of (rig, t, k). */
  function glide(rig, t, k) {
    k = Math.max(0, Math.min(1, k || 0)); if (k <= 1e-3) return idle(rig, t);
    const P = STAND(), b = Math.sin(t * 1.6), br = Math.sin(t * 1.1 + .5), tl = TILT * Math.sin(t * .9 + 1) * (1 - .5 * k), cyc = t * 2.4;
    const bob = BOB * b * (1 - k) + .028 * Math.sin(cyc) * k, trail = .16 * k;
    P.hip = { p: [0, bob, 0], r: [.02 * Math.sin(t * 1.3 + 2) * (1 - k) + .15 * k, .03 * Math.sin(cyc * .5) * k, tl] };                          // the forward tilt into the glide
    P.footL.p = [.09, bob, -trail]; P.footR.p = [-.09, bob + .05 * (1 - k), .05 * (1 - k) - trail - .03 * k]; P.footL.toe = .25 * k; P.footR.toe = .12 + .15 * k;   // legs trail together (no stride)
    P.spine = [.012 * br + .05 * k, 0, -tl * .5]; P.chest = [.016 * br + .03 * k, 0, -tl * .4]; P.head = [.01 * br - .06 * k, .06 * Math.sin(t * .45) * (1 - k), tl * .7];   // the head stays level: eyes on the target
    P.handL.p[1] += .006 * Math.sin(t * 1.7 + 1); P.handL.p[0] += .004 * Math.sin(t * 1.3); P.handR.p[1] += .004 * Math.sin(t * 1.5);
    L5.solve(rig, P); rig.wind = new T.Vector3(.035 * Math.sin(t * .8) * (1 - .5 * k), 0, .03 * Math.sin(t * .55 + 1) * (1 - k) - .07 * k); return info(t, bob, tl);
  }
  const _a = ['scepter_anchor', 'scepter_orb', 'left_palm_anchor', 'ground_ring'];
  function anchors(rig) {
    const o = {}, A = rig.anchors; rig.J.root.updateMatrixWorld(true);
    ['scepter_anchor', 'scepter_orb', 'left_palm_anchor', 'ground_ring'].forEach(n => { o[n] = A[n].getWorldPosition(new T.Vector3()); });
    return { scepter: o.scepter_anchor, orb: o.scepter_orb, palm: o.left_palm_anchor, ground: o.ground_ring };
  }
  VG.L5P = { HOVER, BOB, TILT, SCALE: 1.15 / 1.30, STAND, stand, idle, glide, anchors };   // SCALE: the game shrinks the 1.30 m sculpt to 1.15 m so it reads as a Pawn next to the 1.66-2.0 m pieces
})();
