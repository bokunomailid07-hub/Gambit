/* Void Gambit - Theme 2 choreography (VG.SEQW): how the gunmen and swordsmen travel and kill.
   Travel is composed, never a hop or a sprint: a measured walk (the rig's stride follows the distance covered, running is locked out) with the coat / cape
   swaying from the motion, ending in a clean planted settle on the square.
   Every kill follows the same beat, modelled on the reference clips: the attacker squares up and walks (never runs) to striking range -> the camera pushes in
   -> the attacker SNAPS into a signature Action Pose and holds a beat of stillness and tension -> one explosive strike (a whip-snap draw and shot, or a fast
   slash arc with the cape following through) -> a 45-65 ms hit-stop at the frame of contact with an impact frame and a sparkle burst -> a calm, unbothered
   finisher hold while the victim dissolves in stars (all-ages, no blood) -> the camera eases back to the board and the winner walks onto the square.
   Weapon poses (rest / ready / aim / wind / hit ...) and the body channels (stance, lunge, crouch, kick, flare ...) are read by js/western_rigs.js. */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, v3 = X.v3, { tween, wait, ease, lerp } = X, SPK = VG.SPK, AW = VG.audioW, AU = VG.audio, W = VG.W, SFX = VG.SFX, orb = X.orb;
  const phase = VG.SEQ._phase, face = VG.SEQ._face, PI = Math.PI;
  const HS = ms => Math.max(45, Math.min(65, ms || 55));   // hit-stop is always 45-65 ms
  const hs = ms => { S.hs = HS(ms) / 1000; }, shake = k => { S.shake = Math.max(S.shake, k); };
  const GOLD = '#ffd36a';
  const colFx = (c, fn) => { const o = S.fxCol; S.fxCol = c; try { return fn(); } finally { S.fxCol = o; } };
  const body = (V, f = .56) => V.pos.clone().add(v3(0, V.ch.hSq * f, 0));
  const go = (a, B, dur, o = {}) => { const p0 = a.pos.clone(); return tween(dur, (p, raw) => { a.pos.x = lerp(p0.x, B.x, p); a.pos.z = lerp(p0.z, B.z, p); o.tick && o.tick(p, raw); }, o.ease || ease.io); };
  const adj = (A, P, back) => { const d = P.clone().sub(A.pos).setY(0), L = d.length(); return A.pos.clone().addScaledVector(d.normalize(), Math.max(0, L - back)); };
  const stepsTo = (A, B) => Math.max(1, Math.round(Math.max(Math.abs(B.x - A.pos.x), Math.abs(B.z - A.pos.z))));
  const dirTo = (A, P) => P.clone().sub(A.pos).setY(0).normalize();

  /* ---- footsteps: a little dust + a boot on the boards (and spurs for the Gunslinger) ---- */
  W.onStep = (a, ch, side, wt, run) => {
    const p = a.pos.clone(); p.y = .04; const off = v3(side ? .1 : -.1, 0, 0).applyAxisAngle(v3(0, 1, 0), a.yaw || 0); p.add(off);
    SFX.dust(p, { n: 2, size: .24 + .08 * wt, up: .16, spread: .14, life: .7 }); AW.step(wt * .9); if (ch.def.gait.spur && side) AW.spur(.8);
  };

  /* ---- pose helpers ---- */
  const ensure = A => { if (!A.pose) A.pose = { R: cp(A.ch.getPose('R', 'rest')), L: cp(A.ch.getPose('L', 'rest')) }; return A.pose; };
  const cp = t => ({ p: t.p.clone(), d: t.d.clone(), r: t.r || 0, two: t.two || 0 });
  // tween the weapon hands to named poses (or pose objects); spec = { R: 'aim', L: 'ready' }
  function poseTo(A, spec, dur, e = ease.io) {
    ensure(A); const from = { R: cp(A.pose.R), L: cp(A.pose.L) }, to = {}; ['R', 'L'].forEach(s => { const t = spec[s]; if (t) to[s] = typeof t === 'string' ? A.ch.getPose(s, t) : t; });
    const apply = k => ['R', 'L'].forEach(s => { const t = to[s]; if (!t) return; const f = from[s], c = A.pose[s]; c.p.lerpVectors(f.p, t.p, k); c.d.lerpVectors(f.d, t.d, k).normalize(); c.r = lerp(f.r, t.r || 0, k); c.two = lerp(f.two, t.two || 0, k); });
    if (dur <= 0) { apply(1); return Promise.resolve(); } return tween(dur, p => apply(p), e);
  }
  const CH = ['stance', 'lunge', 'crouch', 'kick', 'flare', 'lean', 'twist', 'aimTwist', 'chestPitch'];
  const reset = A => { CH.forEach(k => { A[k] = 0; }); A.recR = 0; A.recL = 0; A.pump = 0; A.hop = 0; A.glare = 0; A.zx = 0; A.look = 0; A.noRun = 0; };
  const tw = (dur, fn, e) => tween(dur, fn, e || ease.io);
  // set several body channels from their current values toward targets over one tween
  const bodyTo = (A, tgt, dur, e) => { const f = {}; Object.keys(tgt).forEach(k => { f[k] = A[k] || 0; }); return tw(dur, p => { Object.keys(tgt).forEach(k => { A[k] = lerp(f[k], tgt[k], p); }); }, e); };

  /* ---- travel: a composed walk (stride follows the distance, running locked out) ---- */
  const SPEED = { king: .72, queen: .85, bishop: .8, knight: .95, rook: .7, pawn: .8 };
  async function walk(A, B, o = {}) {
    const n = stepsTo(A, B), per = (o.per || .9) / (o.speed || SPEED[A.type] || .8); A.noRun = 1; A.hop = 0;
    await go(A, B, per * n + .3, { ease: o.ease || ease.io });
  }
  // a clean planted arrival: a small knee give, weight settles, a soft boot on the boards
  async function settle(A, k = 1) { AW.step(.7 * k); SFX.dust(A.pos.clone().setY(.05), { n: 3, size: .34, life: .7, spread: .22, up: .12 }); await tw(.16, p => { A.crouch = .07 * k * Math.sin(p * PI); }); A.crouch = 0; }

  /* ---- capture camera: a short push-in on the duel, then back to the board view ---- */
  function camPush(A, V, k = .6) {
    const o = { r: orb.rT, x: orb.txT, z: orb.tzT, el: orb.elT }, P = V || A;
    orb.txT = lerp(A.pos.x, P.pos.x, .55); orb.tzT = lerp(A.pos.z, P.pos.z, .55); orb.rT = Math.max(3.4, o.r * k); orb.elT = Math.max(.42, o.el - .16);
    let done = false; return () => { if (done) return; done = true; orb.txT = o.x; orb.tzT = o.z; orb.rT = o.r; orb.elT = o.el; };
  }

  /* ---- plain move: square up, walk, settle ---- */
  async function playMove(A, B) {
    ensure(A); face(A, B); phase(0);
    await Promise.all([tw(.3, p => { A.glare = .5 * p; }), poseTo(A, { R: 'rest', L: 'rest' }, .3)]);
    phase(1); await walk(A, B);
    phase(2); X.ring(B, 'white', .15, 1.0, .45, .06); await settle(A, A.type === 'rook' ? 1.2 : 1);
    phase(3); await tw(.3, p => { A.glare = .5 * (1 - p); }); reset(A);
  }

  /* ---- shared pieces of a kill ---- */
  // cold lock-on: both square up, the attacker's stare hardens, weapons come to ready; absolutely still
  async function lockOn(A, V, glareT = .5) {
    face(A, V.pos); face(V, A.pos); ensure(A); phase(0); colFx(GOLD, () => X.lock(V.pos, 'white', 1.4));
    await Promise.all([tw(glareT, p => { A.glare = ease.o(p); A.stance = .6 * ease.o(p); }), poseTo(A, { R: 'ready', L: 'ready' }, glareT)]);
  }
  // walk (never run) to the striking distance
  async function closeIn(A, V, back, o = {}) {
    const stand = adj(A, V.pos, back); face(A, V.pos); if (A.pos.distanceTo(stand) < .2) return; phase(0);
    await walk(A, stand, { per: .8, speed: o.speed || SPEED[A.type] }); face(A, V.pos); await settle(A, .8);
  }
  // the signature Action Pose: the camera pushes in, the attacker SNAPS into the pose, then holds a beat of tension. Returns the camera restore.
  async function actionPose(A, V, spec, chans, o = {}) {
    face(A, V.pos); const back = camPush(A, V, o.cam || .6); phase(1);
    (o.snd || (() => AW.draw(.6)))();
    const snapP = Promise.all([poseTo(A, spec, o.snap || .14, ease.o), bodyTo(A, chans, o.snap || .14, ease.o)]);
    // the one-liner starts with the snap; the tension hold stretches until its last word, so the line lands ON the strike / shot (0 when this piece has no clip)
    const lead = VG.vox && VG.vox.cue ? await VG.vox.cue(A) : 0; await snapP;
    const hold = Math.max(o.hold == null ? .42 : o.hold, lead - (o.snap || .14) - (o.after == null ? .15 : o.after)), base = A.chestPitch || 0;   // o.after = seconds from the end of the hold to the actual strike/shot
    await tw(hold, p => { A.chestPitch = base + Math.sin(p * 11) * .0035; A.glare = 1; });   // held breath: the stillness before the strike
    A.chestPitch = base; return back;
  }
  // the moment of contact: hit-stop, impact frame, sparkles, the victim reels back and dissolves. Resolves when the victim is gone.
  // The victim stays silent: no voice, yell or stagger thud from the target, only the attacker's foley / one-liner and the sparkle + chime capture effects.
  async function connect(A, V, o = {}) {
    const c = o.at || body(V, .58), h = HS(o.hs); hs(h); SPK.impact(c, o.col || GOLD, o.size || 1, { shake: o.shake == null ? .45 : o.shake }); SPK.burst(c, { n: o.n || 46, spread: 2.6, up: 2.6, cols: o.cols });
    X.sparks(c, 10, 'white', 4, .35, .06, { white: true, g: 4 }); (o.snd || (() => {}))();
    VG.vox && VG.vox.impact(A, h / 1000);   // foley accents; the caption card fades out as the strike lands (a take with no spoken words shows its callout badge instead). The clip itself started at the Action Pose and is never cut here
    setTimeout(() => { AW.chime(1, 0, 5); AW.sparkle(.9, .08); }, 160);
    await react(A, V, o);
  }

  /* ================= VICTIM AFTERMATH: how the target goes down depends on what struck it (all-ages: no blood, and the victim never makes a sound) =================
     SWORD + ARROW (every white attacker)  kneel: sparkle burst at the strike, clutch the struck neck / chest and stagger, drop onto BOTH knees (pelvis lowers, torso slumps forward),
                                           tip forward onto the face, hold ~.5 s, then fade away in gentle dispersing sparkles
     GUNSHOT (every black attacker)        backfall: muzzle flash + impact sparkles, the chest snaps back with the arms flailing, the body is driven backward and falls flat on its back
                                           (heavy = a longer airborne knock-back for the shotguns and the launcher; revolvers / rifle / SMG fall with a crisp staggered back-fall), hold ~.5 s, then fade
     Nothing disintegrates instantly any more: every regular kill ends in the slow sparkle fade (SPK.dissolve) after the body has come to rest. */
  const FXK = { 'white:king': 'kneel', 'white:queen': 'kneel', 'white:rook': 'kneel', 'white:bishop': 'kneel', 'white:knight': 'kneel', 'white:pawn': 'kneel',
                'black:king': 'backfall', 'black:queen': 'backfall', 'black:rook': 'heavy', 'black:bishop': 'heavy', 'black:knight': 'heavy', 'black:pawn': 'backfall' };
  const ZONE = { 'white:king': 'neck', 'white:queen': 'neck', 'white:rook': 'neck', 'white:bishop': 'neck', 'white:knight': 'neck', 'white:pawn': 'chest' };   // every blade cuts at neck / collar height; the arrow lands in the chest
  const UPV = v3(0, 1, 0), BOARD = 4.3;
  const hitFrame = (A, V) => {   // world direction of the hit (attacker -> victim) in the victim's own frame (+z forward, +x its left)
    const yaw = V.yaw || 0, d = V.pos.clone().sub(A.pos).setY(0); if (d.lengthSq() < 1e-6) d.set(Math.sin(yaw + PI), 0, Math.cos(yaw + PI)); d.normalize();
    return { d, fx: d.x * Math.cos(yaw) - d.z * Math.sin(yaw), fz: d.x * Math.sin(yaw) + d.z * Math.cos(yaw) };
  };
  // tip the whole figure about its feet toward a local direction (fx, fz); th = 0 upright, ~1.5 lying down
  const tilt = (V, fx, fz, th) => { const n = UPV.clone().cross(v3(fx, 0, fz)); if (n.lengthSq() < 1e-6) return; V.ch.group.quaternion.setFromAxisAngle(n.normalize(), th); V.ch.group.position.y = Math.min(.06, th * .04); };
  const slideTo = (V, d, dist, dur, e = ease.o) => { const p0 = V.pos.clone(); return tw(dur, p => { V.pos.x = Math.max(-BOARD, Math.min(BOARD, p0.x + d.x * dist * p)); V.pos.z = Math.max(-BOARD, Math.min(BOARD, p0.z + d.z * dist * p)); }, e); };
  // hands clutching a wound: both hands to the zone, the near one on it, the other reaching across (chest-local, same units as the rig's pose tables)
  const clutch = (zone, ws) => {
    const Z = { neck: [.07, .07, .09], chest: [.06, -.1, .16], belly: [.05, -.25, .15], ribs: [.15, -.17, .12], shoulder: [.17, -.02, .1] }[zone] || [.06, -.1, .16], mk = (x, y, z) => ({ p: v3(x, y, z), d: v3(0, -.35, 1).normalize(), r: 0, two: 0 });
    const near = mk(ws * Z[0], Z[1], Z[2]), far = mk(ws * Z[0] * .45, Z[1] - .02, Z[2] + .03);
    return ws > 0 ? { L: near, R: { p: far.p.clone().setX(-Math.abs(far.p.x) * .6 - .03), d: far.d, r: 0, two: 0 } } : { R: near, L: { p: far.p.clone().setX(Math.abs(far.p.x) * .6 + .03), d: far.d, r: 0, two: 0 } };
  };
  async function react(A, V, o = {}) {
    const key = A.team + ':' + A.type, kind = o.fx || FXK[key] || 'backfall', F = hitFrame(A, V), ws = Math.random() < .5 ? -1 : 1, cg = V.ch.group, yaw = V.yaw || 0, fwd = v3(Math.sin(yaw), 0, Math.cos(yaw));
    const dust = (k = 1) => SFX.dust(V.pos.clone().setY(.05), { n: Math.round(5 * k), size: .38, up: .14, spread: .4 * k, life: .8 });   // a puff of boards-dust where the body lands (silent)
    const lay = (fx, fz, dur, th = 1.5, e = ease.i) => tw(dur, p => tilt(V, fx, fz, th * p), e);
    // arms thrown out from the impact: the hands wobble outward-and-up (all-ages comic flail, no sound)
    const flail = (dur, amp = 1) => tw(dur, p => { const k = Math.sin(p * PI * 4.5) * .06 * amp * (1 - .5 * p), P = V.pose; P.R.p.set(-.3 - k * .6, .12 + k, .03); P.L.p.set(.3 + k * .6, .12 - k, .03); P.R.d.set(-.85, .4 + k * 2, .12).normalize(); P.L.d.set(.85, .4 - k * 2, .12).normalize(); P.R.two = P.L.two = 0; }, ease.lin);
    // the gentle ending shared by every kill: a soft dispersing sparkle wash while the resting body fades smoothly away
    const fade = at => { SPK.burst(at, { n: 34, spread: 1.2, up: 1.6, life: 1.4, size: .11, g: .3, cols: o.cols }); return SPK.dissolve(V, { dur: 1.0, cols: o.cols }); };
    V.stag = 0; V.noRun = 1; ensure(V);
    try {
      if (kind === 'kneel') {   // SWORD / ARROW: clutch + stagger -> both knees -> face-first -> hold -> fade
        const zone = o.zone || ZONE[key] || 'neck';
        await Promise.all([poseTo(V, clutch(zone, ws), .1, ease.o), bodyTo(V, { crouch: .3, lean: .24, twist: ws * .2, chestPitch: .12 }, .14, ease.o), slideTo(V, F.d, .3, .26), tw(.26, p => { V.stag = .45 * Math.sin(p * PI); })]);   // the cut lands: clutch the neck / chest and stagger a step
        await wait(.1);
        await Promise.all([tw(.6, p => { V.kneel = p; }, ease.io), bodyTo(V, { crouch: 0, lean: .5, twist: ws * .1, chestPitch: .18 }, .6, ease.io), slideTo(V, F.d, .06, .6, ease.io)]);   // pelvis lowers, shins fold under, down onto both knees, torso slumping
        dust(.8); await wait(.28);                                                                                                                                                  // kneeling and slumped, hands still at the wound
        const slack = { R: { p: v3(-.2, 0, .16), d: v3(0, -1, .15).normalize(), r: 0, two: 0 }, L: { p: v3(.2, 0, .16), d: v3(0, -1, .15).normalize(), r: 0, two: 0 } };
        await Promise.all([tw(.55, p => { V.prone = p; }, ease.i), poseTo(V, slack, .45), bodyTo(V, { lean: .32, chestPitch: .0, twist: 0 }, .55, ease.io)]);                       // tips forward onto the face
        dust(1.2); await wait(.5);                                                                                                                                                  // lies face-down on the square
        await fade(V.pos.clone().addScaledVector(fwd, .35).setY(.22));
      } else {   // GUNSHOT: chest snaps back, arms flail -> driven backward -> flat on the back -> hold -> fade (heavy = launcher / shotguns throw the body further)
        const heavy = kind === 'heavy', D = heavy ? 1.1 : .5, air = heavy ? .56 : .36;
        await Promise.all([bodyTo(V, { lean: -.42, chestPitch: -.3, crouch: 0, twist: ws * .12 }, .1, ease.o), poseTo(V, { R: { p: v3(-.3, .14, .03), d: v3(-.85, .4, .12).normalize(), r: 0, two: 0 }, L: { p: v3(.3, .14, .03), d: v3(.85, .4, .12).normalize(), r: 0, two: 0 } }, .09, ease.o),
                           slideTo(V, F.d, heavy ? .4 : .2, .12), tw(.12, p => { V.stag = p; })]);                                                                                      // the kinetic jolt: chest arches back, arms thrown out
        if (!heavy) await Promise.all([flail(.2, 1), tw(.2, p => { tilt(V, F.fx, F.fz, .22 * ease.o(p)); }, ease.o), slideTo(V, F.d, .2, .2)]);                                            // a crisp backward stagger step
        await Promise.all([slideTo(V, F.d, D, air, ease.o), flail(air, 1.2),
                           tw(air, p => { V.zx = (heavy ? .4 : .08) * 4 * p * (1 - p); tilt(V, F.fx, F.fz, (heavy ? .3 : .22) + (1.5 - (heavy ? .3 : .22)) * ease.i(p)); })]);                 // loses footing, driven backward and down
        V.zx = 0; tilt(V, F.fx, F.fz, 1.5); dust(heavy ? 1.8 : 1.2); shake(heavy ? .3 : .15);
        await Promise.all([bodyTo(V, { lean: 0, chestPitch: 0, twist: 0 }, .3, ease.o), tw(.4, p => { tilt(V, F.fx, F.fz, 1.5 - .07 * Math.sin(p * PI)); V.stag = 1 - p; }), slideTo(V, F.d, heavy ? .3 : .1, .4),
                           poseTo(V, { R: { p: v3(-.42, .04, .05), d: v3(-1, 0, .1).normalize(), r: 0, two: 0 }, L: { p: v3(.42, .04, .05), d: v3(1, 0, .1).normalize(), r: 0, two: 0 } }, .3)]);   // lands flat, arms slack
        await wait(.5);                                                                                                                                                              // ground hold
        await fade(V.pos.clone().addScaledVector(F.d, .55).setY(.2));
      }
    } finally { cg.quaternion.identity(); cg.position.set(0, 0, 0); V.zx = 0; V.stag = 0; V.kneel = 0; V.prone = 0; }
  }
  // calm finisher hold, the camera eases back, weapons lowered, a composed walk onto the square
  async function aftermath(A, B, back, o = {}) {
    phase(3); await tw(o.hold || .35, p => { A.chestPitch = (A.chestPitch || 0) * (1 - p); });
    back && back();
    await Promise.all([poseTo(A, { R: 'rest', L: 'rest' }, .6), tw(.6, p => { ['stance', 'lunge', 'crouch', 'kick', 'lean', 'twist', 'flare', 'aimTwist'].forEach(k => { A[k] = (A[k] || 0) * (1 - p); }); A.glare = (A.glare || 0) * (1 - .4 * p); })]);
    await walk(A, B, { per: .9 }); await settle(A, .8); await tw(.3, p => { A.glare = (A.glare || 0) * (1 - p); }); reset(A);
  }
  // fire one gun: muzzle flash, tracer, report, crisp recoil snap, a casing
  function fire(A, side, V, o = {}) {
    const m = A.ch.muzzle(side), tp = o.at || body(V, o.f || .58), dir = tp.clone().sub(m).normalize(); SPK.muzzle(m, dir, o.col || '#ffd27a', o.k || 1); SPK.tracer(m, tp, o.tcol || '#ffe7a0', o.w || .035); (o.snd || (() => AW.revolver(1, 1)))();
    A['rec' + side] = 1; X.tween(o.recT || .18, p => { A['rec' + side] = 1 - ease.o(p); }); if (!o.noCase) SPK.casing(A.ch.anchor('muzzle' + side), side === 'R' ? -1 : 1); shake(o.sh == null ? .18 : o.sh);
    if (o.hit !== false) { SPK.burst(tp, { n: 6, spread: 1.2, up: 1.4, life: .5, size: .1, g: 2 }); X.sparks(tp, 4, 'white', 3, .25, .05, { white: true, g: 4 }); V.stag = Math.max(V.stag || 0, .25); setTimeout(() => { if (!V.dead && (V.stag || 0) < .35) V.stag = 0; }, 90); }
  }
  // a wisp of gun smoke curling off a muzzle during the calm hold
  const smoke = (A, side, n = 3) => { const m = A.ch.anchor('muzzle' + side); if (m) SFX.dust(m, { n, size: .22, up: .5, spread: .05, life: 1.3 }); };
  // the anime slash: a bright camera-facing arc at the target, plus extra crossing lines for the big finishers
  function slashFx(V, col, lines = 1, ang = -.5, size = 1.5, f = .55) {
    const c = body(V, f); colFx(col, () => X.slash(c, 'white', size, ang, .35));
    for (let i = 1; i < lines; i++) setTimeout(() => colFx(col, () => X.slash(c, 'white', size * (.85 + .1 * i), ang + i * 1.9, .3)), 35 * i);
  }

  /* ================= GUNMEN (black): still, cold draw/aim -> whip-snap shot + recoil + flash -> calm hold ================= */
  // Twin-Revolver Gunslinger (king): hands hovering low by the holsters, a held stare, then a whip-snap twin draw and two shots
  async function gunslinger(A, V, B) {
    await lockOn(A, V, .55); AW.spur(1);
    const back = await actionPose(A, V, { R: 'wind', L: 'wind' }, { stance: 1, crouch: .26, lean: .04 }, { hold: .55, after: .1, snd: () => AW.spur(.6) });   // gunfighter's crouch, hands over the irons
    AW.draw(1); AW.draw(.8, .03);
    await Promise.all([poseTo(A, { R: 'aim', L: 'aim' }, .08, ease.o), bodyTo(A, { crouch: .12, lean: -.04 }, .08, ease.o)]);   // whip-snap draw
    fire(A, 'R', V, { snd: () => AW.revolver(1.05, .97), f: .55, recT: .16 }); A.kick = .3; await wait(.085);
    fire(A, 'L', V, { snd: () => AW.revolver(1, 1.04), f: .6, recT: .16, hit: false }); A.kick = .35; X.tween(.25, p => { A.kick = .35 * (1 - p); });
    phase(2); const dis = connect(A, V, { size: 1.15, hs: 60 });
    await wait(.25); smoke(A, 'R'); smoke(A, 'L'); await dis;                                                            // unbothered: guns still level, smoke curling
    smoke(A, 'R', 2); await wait(.3);                                                                                     // Django beat: a composed, cold hold over the smoking barrels before the guns come down
    await poseTo(A, { R: 'ready', L: 'ready' }, .5); AW.click(.0); await aftermath(A, B, back, { hold: .3 });
  }
  // Cold-Precision Marksman (queen): shouldered and settled, breath held, one clean shot
  async function marksman(A, V, B) {
    await lockOn(A, V, .6);
    const back = await actionPose(A, V, { R: 'aim' }, { stance: 1, lean: .05, crouch: .06 }, { snap: .3, hold: .6, snd: () => AW.click(0) });
    fire(A, 'R', V, { snd: () => AW.carbine(1), k: 1.5, f: .62, w: .04, sh: .45, recT: .3 }); A.kick = .6; X.tween(.4, p => { A.kick = .6 * (1 - p); });
    phase(2); await connect(A, V, { size: 1.0, hs: 60, dist: .55 }); smoke(A, 'R', 2); AW.bolt(1, .0); X.tween(.3, p => { A.pump = Math.sin(p * PI); });
    await aftermath(A, B, back);
  }
  // Tactical Shotgun Enforcer (rook, the heavy gunman): walks in, braces, one booming blast, racks the pump
  async function enforcer(A, V, B) {
    await closeIn(A, V, 1.7, { speed: .7 }); await lockOn(A, V, .5);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: 'aim' }, { stance: 1, crouch: .14, lean: .1 }, { snap: .2, hold: .45, after: .02, snd: () => AW.pump(0) });
    const p0 = A.pos.clone(), dir = dirTo(A, V.pos).multiplyScalar(-.22);
    fire(A, 'R', V, { snd: () => AW.shotgun(1), k: 2.2, w: .09, sh: .8, f: .6, recT: .45, col: '#ffb060' }); A.kick = 1;
    tw(.45, p => { A.kick = 1 - ease.o(p); const s = Math.sin(Math.min(1, p * 2) * PI * .5) * (1 - p * .4); A.pos.x = p0.x + dir.x * s; A.pos.z = p0.z + dir.z * s; });
    phase(2); await connect(A, V, { size: 1.5, hs: 65, dist: .95, n: 70, shake: .7 }); smoke(A, 'R', 4);
    X.tween(.5, p => { A.pump = Math.sin(p * PI); }); await wait(.25); await aftermath(A, B, back);
  }
  // Weathered Cowboy Heavy Enforcer (bishop, ribbed-shroud pump shotgun): walks in, racks the pump, plants his boots, one crushing blast with a hard recoil kick, racks again
  async function heavy(A, V, B) {
    await closeIn(A, V, 1.8, { speed: .65 }); await lockOn(A, V, .5);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: 'aim' }, { stance: 1, crouch: .2, lean: .12 }, { snap: .22, hold: .55, after: .03, snd: () => AW.pump(0) });
    X.tween(.3, p => { A.pump = Math.sin(p * PI); }); await wait(.2);
    const p0 = A.pos.clone(), dir = dirTo(A, V.pos).multiplyScalar(-.3);
    fire(A, 'R', V, { snd: () => AW.shotgun(1.1), k: 2.4, w: .1, sh: 1, f: .6, recT: .5, col: '#ffb060' }); A.kick = 1.1;
    tw(.5, p => { A.kick = 1.1 * (1 - ease.o(p)); const s = Math.sin(Math.min(1, p * 2) * PI * .5) * (1 - p * .4); A.pos.x = p0.x + dir.x * s; A.pos.z = p0.z + dir.z * s; });
    phase(2); await connect(A, V, { size: 1.6, hs: 65, dist: 1, n: 80, shake: .8 }); smoke(A, 'R', 4);
    X.tween(.5, p => { A.pump = Math.sin(p * PI); }); await wait(.3); await aftermath(A, B, back, { hold: .4 });
  }
  // Chaotic Demo-Wildcard (knight): planted, launcher shouldered, a rocket with backblast and a wide sparkle blast
  async function wildcard(A, V, B) {
    await lockOn(A, V, .45);
    const back = await actionPose(A, V, { R: 'aim' }, { stance: 1, crouch: .12, lean: .06 }, { snap: .22, hold: .4, snd: () => AW.click(0) });
    const m = A.ch.anchor('muzzleR'), tp = body(V, .5), bk = A.ch.anchor('backR'); AW.launch(0, .5); shake(.45); A.kick = .9; X.tween(.5, p => { A.kick = .9 * (1 - ease.o(p)); }); A.recR = 1; X.tween(.35, p => { A.recR = 1 - p; });
    SFX.dust(bk, { n: 10, size: .8, up: .3, spread: .5, life: 1.0 }); SPK.burst(bk, { n: 20, cols: ['#ffd36a', '#ffab3a', '#ff59d6'], spread: 2, up: .6, life: .7, size: .12 }); SPK.muzzle(m, dirTo(A, V.pos).setY(.02), '#ffb060', 2);
    await new Promise(res => SPK.rocket(m, tp, .55, res));
    phase(2); AW.blast(1); SFX.dust(tp, { n: 14, size: 1.0, up: .5, spread: .9, life: 1.2 }); X.ring(V.pos, 'white', .2, 3.6, .6, .12); X.ring(V.pos, 'white', .1, 2.4, .45, .06, true); colFx('#ff59d6', () => X.ring(V.pos, 'white', .15, 2.8, .5, .08));
    SPK.burst(tp, { n: 110, spread: 4.4, up: 4, life: 1.4, size: .2, g: 3.4 }); await connect(A, V, { at: tp, size: 2.0, hs: 65, dist: 1.2, n: 40, shake: .9, dis: 1.1 });
    await aftermath(A, B, back);
  }
  // Living Wooden Mobster Dummy (black pawn, drum SMG): a stiff lock-on, the tommy gun levelled with a long held beat, then one short controlled burst
  async function mobster(A, V, B) {
    await closeIn(A, V, 2.1); await lockOn(A, V, .45);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: 'aim' }, { stance: 1, crouch: .2, lean: .04, twist: -.1 }, { hold: .55, after: .08, snd: () => { AW.draw(.7); AW.clack(.8); } });
    const n = 4, gap = .075; AW.tommyBurst(n, gap, 1);
    for (let i = 0; i < n; i++) {
      fire(A, 'R', V, { snd: () => {}, k: 1.2, f: .52 + .05 * (i % 2), w: .03, sh: .16, recT: .07, hit: false });
      A.kick = .25; X.tween(gap, p => { A.kick = .25 * (1 - p); });
      if (i < n - 1) await wait(gap);
    }
    phase(2); smoke(A, 'R', 4);
    await connect(A, V, { at: body(V, .55), size: 1, hs: 55, dist: .5 });   // the burst lands: hit-stop, sparkle burst, the target goes down in silence
    await aftermath(A, B, back, { hold: .4 });
  }

  /* ================= SWORDSMEN (white): coiled wind-up -> fast decisive slash arc + cape follow-through -> 45-65 ms hit-stop -> finisher hold ================= */
  /* Samurai rule: no fencing thrusts or pokes. Every blade kill is a wide sweeping cut at neck / upper-collar height, driven by the hips and torso:
     the blade is coiled back over the right shoulder through the tension hold, whips through the front of the target's neck (contact = hit-stop),
     and carries on to a composed follow-through on the left. diag = a high-to-low diagonal instead of the flat horizontal. Hand poses are chest-local. */
  const NP = (x, y, z, dx, dy, dz) => ({ p: v3(x, y, z), d: v3(dx, dy, dz).normalize(), r: 0, two: 0 });
  const NECK = { wind: NP(-.25, .06, -.01, -.72, .12, -.68), mid: NP(-.05, .05, .27, -.05, .04, 1), thru: NP(.2, .02, .12, .9, -.04, .42),
                 dwind: NP(-.23, .19, .01, -.6, .52, -.6), dmid: NP(-.05, .07, .27, -.1, .2, 1), dthru: NP(.18, -.13, .14, .8, -.38, .45) };
  const NECK_F = .84;   // neck height on the victim, as a fraction of its height
  // the sweep: blade from the coiled wind-up through the neck to the follow-through. Calls onHit at the contact frame (the hit-stop lands there) and resolves at the follow-through.
  async function neckSweep(A, V, o = {}) {
    const d = !!o.diag, mid = d ? NECK.dmid : NECK.mid, thru = d ? NECK.dthru : NECK.thru, p0 = A.pos.clone(), dir = dirTo(A, V.pos), adv = o.adv == null ? .3 : o.adv;
    (o.snd || (() => AW.whoosh(.85, 1.15)))(); SPK.ribbon(A, 'R', o.rib || '#fff1c0', .4, .8);
    const L = o.L ? { L: o.L } : {};
    await Promise.all([poseTo(A, Object.assign({ R: mid }, L), .055, ease.i), bodyTo(A, { twist: .12, flare: 1, lunge: .7, lean: .16, crouch: (A.crouch || 0) * .7 }, .055, ease.i), tw(.055, p => { A.pos.x = p0.x + dir.x * adv * p; A.pos.z = p0.z + dir.z * adv * p; }, ease.i)]);
    const hit = o.onHit ? o.onHit() : null;   // contact: the hit-stop freezes the sweep right across the neck
    await Promise.all([poseTo(A, { R: thru }, .09, ease.o), bodyTo(A, { twist: .55, lunge: .85, lean: .2 }, .09, ease.o)]);
    return { hit };   // the target's fall (a promise) is handed back inside an object so the caller does not wait for it: the attacker settles while the target goes down (whiteSettle)
  }
  // one decisive cut: a short step-in while the blade whips through, a slash arc, the cape and coat flaring after it
  async function cut(A, V, spec, chans, o = {}) {
    const p0 = A.pos.clone(), dir = dirTo(A, V.pos), adv = o.adv == null ? .3 : o.adv; (o.snd || (() => AW.whoosh(.7, 1.1)))(); SPK.ribbon(A, o.side || 'R', o.rib || '#fff1c0', .4, .8);
    await Promise.all([poseTo(A, spec, o.t || .09, ease.i), bodyTo(A, Object.assign({ flare: 1 }, chans), o.t || .09, ease.i), tw(o.t || .09, p => { A.pos.x = p0.x + dir.x * adv * p; A.pos.z = p0.z + dir.z * adv * p; }, ease.i)]);
  }
  // Gothic Noble Duelist (king, bastard sword): blade coiled high over the right shoulder, then a great diagonal cleave across the collar
  async function duelist(A, V, B) {
    await closeIn(A, V, 1.5); await lockOn(A, V, .5);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: NECK.dwind, L: 'guard' }, { stance: 1, crouch: .26, lean: -.04, flare: .3, twist: -.38 }, { hold: .5, snd: () => AW.swish(.5) });
    const sweep = await neckSweep(A, V, { diag: true, L: 'balance', snd: () => { AW.whoosh(.95, 1.2); AW.swish(.6); },
      onHit: () => { phase(2); slashFx(V, '#fff3c4', 2, -.55, 1.7, NECK_F); return connect(A, V, { at: body(V, NECK_F), size: 1.3, hs: 60, dist: .6, snd: () => AW.cut(1.1) }); } });
    await whiteSettle(A, B, back, sweep.hit);
  }
  // Masked Cape Vigilante (queen, Toledo saber + parry dagger): saber coiled back at the shoulder, a flat sweeping cut at neck height, the dagger crossing after it
  async function vigilante(A, V, B) {
    const cols = ['#d9c0ff', '#ffd36a', '#5be7ff', '#ff59d6'];
    await closeIn(A, V, 1.3); await lockOn(A, V, .5);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: NECK.wind, L: 'guard' }, { stance: 1, crouch: .3, lunge: .2, flare: .4, twist: -.4 }, { hold: .45, snd: () => AW.swish(.6) });
    const sweep = await neckSweep(A, V, { rib: '#d9c0ff', snd: () => AW.swish(1),
      onHit: () => { phase(2); slashFx(V, '#d9c0ff', 1, .05, 1.5, NECK_F); SPK.ribbon(A, 'L', '#ffffff', .35, .5); setTimeout(() => { poseTo(A, { L: 'cross' }, .1, ease.i); slashFx(V, '#ffffff', 1, -.25, 1.3, NECK_F - .04); }, 70);
        return connect(A, V, { at: body(V, NECK_F), size: 1.25, hs: 55, dist: .55, cols, snd: () => AW.cut(1) }); } });
    await whiteSettle(A, B, back, sweep.hit);
  }
  // Frontier Marshal (rook, broad frontier blade): sword coiled high, off hand held guard, then a driving diagonal cut at collar height
  async function champion(A, V, B) {
    await closeIn(A, V, 1.45, { speed: .7 }); await lockOn(A, V, .5);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: NECK.dwind, L: 'guard' }, { stance: 1, crouch: .32, lean: .06, twist: -.32 }, { hold: .5, snd: () => { AW.draw(.6); AW.step(1.2); } });
    const sweep = await neckSweep(A, V, { diag: true, adv: .35, L: 'hit', rib: '#ffd9a0', snd: () => AW.whoosh(.95, 1.1),
      onHit: () => { phase(2); slashFx(V, '#ffd9a0', 1, -.6, 1.5, NECK_F); shake(.4); return connect(A, V, { at: body(V, NECK_F), size: 1.5, hs: 65, dist: .6, n: 60, snd: () => AW.cut(1.15) }); } });
    await whiteSettle(A, B, back, sweep.hit);
  }
  // Silver-Filigree Officer Duelist (bishop, swept-hilt saber): coat and cape flaring as the saber coils back over the shoulder, a long held breath, then one wide horizontal sweep across the neck and a composed follow-through
  async function officer(A, V, B) {
    const cols = ['#e8ecff', '#ffd36a', '#5be7ff', '#ff9ad6'];
    await closeIn(A, V, 1.5, { speed: .7 }); await lockOn(A, V, .5);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: NECK.wind, L: 'balance' }, { stance: 1, crouch: .3, lean: -.02, flare: .5, twist: -.4 }, { hold: .6, after: .08, snd: () => AW.swish(.5) });
    const sweep = await neckSweep(A, V, { adv: .45, L: 'balance', rib: '#e8ecff', snd: () => { AW.whoosh(1, 1.2); AW.swish(.8); },
      onHit: () => { phase(2); slashFx(V, '#e8ecff', 2, .02, 1.8, NECK_F); return connect(A, V, { at: body(V, NECK_F), size: 1.5, hs: 55, dist: .7, n: 60, cols, snd: () => AW.cut(1.15), shake: .5 }); } });
    await whiteSettle(A, B, back, sweep.hit);
  }
  // Stealth Shinobi (knight, twin blades): a crouched coil, the ninjato sweeps flat across the neck, the wakizashi crosses right behind it
  async function shinobi(A, V, B) {
    const cols = ['#9ec4ff', '#ffd36a', '#5be7ff', '#ff59d6'];
    await closeIn(A, V, 1.2); await lockOn(A, V, .4);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const back = await actionPose(A, V, { R: NECK.wind, L: 'ready' }, { stance: 1, crouch: .38, lean: .12, flare: .5, twist: -.42 }, { hold: .45, snd: () => AW.swish(.4) });
    SPK.afterimage(A, '#7fb2ff', 2, .25);
    const sweep = await neckSweep(A, V, { rib: '#9ec4ff', snd: () => AW.swish(1),
      onHit: () => { phase(2); slashFx(V, '#9ec4ff', 1, .1, 1.4, NECK_F); SPK.ribbon(A, 'L', '#ffffff', .3, .4); setTimeout(() => { poseTo(A, { L: 'cross' }, .1, ease.i); slashFx(V, '#ffffff', 1, -.3, 1.3, NECK_F - .03); }, 60);
        return connect(A, V, { at: body(V, NECK_F), size: 1.3, hs: 55, dist: .55, cols, snd: () => AW.cut(1) }); } });
    await whiteSettle(A, B, back, sweep.hit);
  }
  /* White post-strike settle ("stilling down"). The old finish waited for the target's whole fall (about 3 s) with the attacker frozen in the lunge, then deepened the crouch, decayed every channel by a
     per-frame product (so it depended on the frame rate) and finally walked to the square at about a second per cell. This one is a timeline that reads each channel's value once and blends from it,
     so it looks the same at any frame rate, and it starts the moment the cut lands, in parallel with the target's fall:
       A. while the target goes down   follow-through (the blade carries past the target, the lunge eases off, the crouch never gets deeper than the strike left it), then one blend into a balanced,
                                       combat-ready stance in place; the cape / coat settle on their own springs (the flare channel eases out, never snaps)
       B. once the square is empty     glide onto its centre at a walking pace (capped at vmax), plant the feet (soft knee give, a boot on the boards, a little dust), a still beat in the ready stance,
                                       then every channel eases to zero (the idle pose) and the guard lowers
     Each piece keeps its own pace: knight and pawn are quick and sharp; queen and bishop are poised and upright; king and rook are heavy, with a firm planted stance and more dust.
     Only the White pieces use this; the Black gunmen keep aftermath(). `victimDone` is the promise of the target's fall. */
  const WSET = {   // hold: follow-through beat; ready: blend into the ready stance; rest: relax to idle; beat: still beat in the ready stance; stance / crouch: the ready stance; plant: weight of the footfall; vmax: top glide speed (squares per second)
    king:   { hold: .30, ready: .80, rest: .55, beat: .20, stance: .40, crouch: .05, plant: 1.1, vmax: 1.05, dust: 1.4, shake: .12 },
    rook:   { hold: .32, ready: .85, rest: .60, beat: .22, stance: .50, crouch: .06, plant: 1.3, vmax: 1.0, dust: 1.6, shake: .16 },
    queen:  { hold: .22, ready: .62, rest: .45, beat: .16, stance: .30, crouch: .03, plant: .8, vmax: 1.25, dust: 1, shake: 0 },
    bishop: { hold: .24, ready: .66, rest: .45, beat: .16, stance: .26, crouch: .02, plant: .8, vmax: 1.15, dust: 1, shake: 0 },
    knight: { hold: .10, ready: .42, rest: .30, beat: .08, stance: .45, crouch: .08, plant: .55, vmax: 1.6, dust: .8, shake: 0 },
    pawn:   { hold: .08, ready: .40, rest: .28, beat: .06, stance: .40, crouch: .06, plant: .5, vmax: 1.5, dust: .8, shake: 0 }
  };
  async function whiteSettle(A, B, back, victimDone) {
    const P = WSET[A.type] || WSET.pawn; phase(3); A.noRun = 1; A.hop = 0;
    // A. stand the cut down in place while the target falls
    const stand = (async () => {
      await bodyTo(A, { lunge: Math.min(A.lunge || 0, .55), crouch: Math.min(A.crouch || 0, .2), lean: Math.min(A.lean || 0, .08), twist: Math.min(A.twist || 0, .45) }, .12, ease.o); await wait(P.hold);
      await Promise.all([poseTo(A, { R: 'ready', L: 'ready' }, P.ready * .8, ease.io),
        bodyTo(A, { stance: P.stance, lunge: 0, crouch: P.crouch, lean: 0, twist: 0, aimTwist: 0, chestPitch: 0, kick: 0, glare: .6 }, P.ready, ease.io), bodyTo(A, { flare: 0 }, P.ready * 1.3, ease.o)]);
    })();
    await Promise.all([stand, victimDone]);
    back && back();   // the camera eases back to the board once the target is gone
    // B. the square is empty: glide onto its centre in the ready stance, plant, a still beat, relax to idle
    const d = Math.hypot(B.x - A.pos.x, B.z - A.pos.z); if (d > .02) await go(A, B, Math.max(P.ready * .6, d / P.vmax), { ease: ease.io }); A.pos.x = B.x; A.pos.z = B.z;
    AW.step(.7 * P.plant); SFX.dust(A.pos.clone().setY(.05), { n: Math.round(3 * P.dust), size: .3 + .08 * P.dust, life: .7, spread: .22, up: .12 }); if (P.shake) shake(P.shake);
    const c0 = A.crouch || 0; await tw(.18, p => { A.crouch = c0 + .06 * P.plant * Math.sin(p * PI); }); A.crouch = c0;
    await wait(P.beat);
    await Promise.all([poseTo(A, { R: 'rest', L: 'rest' }, P.rest, ease.io), bodyTo(A, { stance: 0, crouch: 0, lunge: 0, lean: 0, twist: 0, aimTwist: 0, chestPitch: 0, kick: 0, flare: 0, glare: 0 }, P.rest, ease.io)]);
    reset(A);
  }
  // a glowing bolt of light with a comet tail: shaft + head + additive halo, shedding sparkles all the way; cb fires on arrival (owns and frees all its GPU resources)
  let _halo = null;
  function glowArrow(p0, p1, dur, col, cb) {
    const T = X.T, c = new T.Color(col), hot = c.clone().lerp(new T.Color('#ffffff'), .55).multiplyScalar(3.2), glow = c.clone().multiplyScalar(3.6);
    if (!_halo) { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.3, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); _halo = new T.CanvasTexture(cv); _halo.encoding = T.sRGBEncoding; }
    const g = new T.Group(), mb = k => new T.MeshBasicMaterial({ color: k, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    const shaft = new T.Mesh(new T.CylinderGeometry(.012, .012, .62, 6), mb(hot)), head = new T.Mesh(new T.ConeGeometry(.04, .13, 6), mb(hot)), tail = new T.Mesh(new T.ConeGeometry(.05, 1.5, 8, 1, true), mb(glow));
    shaft.rotation.x = head.rotation.x = Math.PI / 2; head.rotation.x = Math.PI / 2; head.position.z = .37; tail.rotation.x = -Math.PI / 2; tail.position.z = -1.05; tail.material.opacity = .55; tail.material.side = T.DoubleSide;
    const halo = new T.Sprite(new T.SpriteMaterial({ map: _halo, color: glow, blending: T.AdditiveBlending, transparent: true, depthWrite: false })); halo.scale.setScalar(.7); halo.position.z = .3;
    g.add(shaft, head, tail, halo); g.position.copy(p0); X.scene.add(g); const dir = p1.clone().sub(p0).normalize(); g.quaternion.setFromUnitVectors(v3(0, 0, 1), dir); let acc = 0;
    X.addFx({ max: dur, upd: (dt, k) => {
      g.position.lerpVectors(p0, p1, Math.min(1, k * k * .35 + k * .65)); halo.scale.setScalar(.55 + .25 * Math.sin(k * 40)); tail.material.opacity = .55 * (1 - .4 * k);
      acc += dt; if (acc > .012) { acc = 0; SPK.burst(g.position.clone(), { n: 3, cols: [col, '#ffffff'], spread: .35, up: .1, life: .45, size: .09, g: .3 }); }
    }, done: () => { X.scene.remove(g); [shaft, head, tail].forEach(m => { m.geometry.dispose(); m.material.dispose(); }); halo.material.dispose(); cb && cb(); } });
  }
  // Hooded Elf Archer (white pawn), Hawkeye style: a slow, held draw; arrow one (emerald) streaks in; the hand snaps to the quiver, re-nocks and re-draws in a blink;
  // arrow two (gold-white) flies a heartbeat later and lands the kill with the full impact, then the usual kneel and fade
  async function archer(A, V, B) {
    await closeIn(A, V, 2.7); await lockOn(A, V, .45);   // calm approach first, weapons relaxed; the engagement (lock-on + combat pose) only starts at striking range
    const COL = ['#bff5c8', '#ffd36a', '#5be7ff', '#ff9ad6'], E1 = '#5dffa0', E2 = '#ffe08a';
    A.nock = 1; A.strung = 1; A.draw = 0; A.elbowR = 0; A.glow = 0;
    const ramp = tw(.14 + .6, p => { const k = ease.io(p); A.draw = k; A.elbowR = .9 * k; A.glow = k; });   // the draw swells and the arrowhead heats up through the snap and the tension hold
    const back = await actionPose(A, V, { R: 'draw', L: 'aim' }, { stance: 1, crouch: .2, lean: -.04, twist: -.3 }, { hold: .55, after: .06, snd: () => AW.bowDraw(.7) });
    await ramp;
    const loose = (col, tp, dur, cb) => { const m = A.ch.muzzle('R') || body(A, .62); A.nock = 0; A.strung = 0; A.draw = 0; AW.twang(1); AW.arrowWhoosh(1); SPK.muzzle(m, tp.clone().sub(m).normalize(), col, .7); glowArrow(m, tp, dur, col, cb); shake(.1);
      poseTo(A, { R: 'release' }, .05, ease.o); tw(.3, p => { A.elbowR = .9 * (1 - ease.o(p)); }); };
    // arrow one: lands at the chest and rocks the target back a step (not the kill)
    const t1 = body(V, .5); let hit1; const landed = new Promise(r => { hit1 = r; });
    loose(E1, t1, .13, () => { SPK.impact(t1, E1, .6, { shake: .2 }); SPK.burst(t1, { n: 22, cols: [E1, '#ffffff', '#5be7ff'], spread: 1.8, up: 1.6, life: .7, size: .12 }); AW.thunk(.6); hs(45);
      const d = V.pos.clone().sub(A.pos).setY(0).normalize(), p0 = V.pos.clone(); V.noRun = 1; tw(.3, p => { V.pos.x = p0.x + d.x * .22 * ease.o(p); V.pos.z = p0.z + d.z * .22 * ease.o(p); V.stag = .7 * Math.sin(Math.min(1, p * 1.2) * PI * .8); }, ease.o).then(() => { V.stag = 0; }); hit1(); });
    await landed; phase(2);
    // quiver -> nock -> redraw in a blink (the second arrow is already burning)
    await poseTo(A, { R: 'quiv' }, .09, ease.o); A.nock = 1; A.strung = 1; A.glow = 1; SPK.burst(A.ch.muzzle('R') || body(A, .62), { n: 10, cols: [E2, '#ffffff'], spread: .8, up: .6, life: .4, size: .09 });
    await Promise.all([poseTo(A, { R: 'draw' }, .15, ease.o), tw(.15, p => { A.draw = ease.o(p); A.elbowR = .9 * ease.o(p); A.glow = 1 + .4 * p; })]);
    await wait(.05); face(A, V.pos);
    // arrow two: gold-white, straight through the neck line, lands with the full impact
    const t2 = body(V, .62), done2 = new Promise(r => { loose(E2, t2, .12, r); });
    await done2; shake(.2);
    const hit = connect(A, V, { at: t2, size: 1.3, hs: 60, dist: .5, cols: COL.concat([E1, E2]), snd: () => AW.thunk(1) });   // (the target's fall runs while the archer lowers the bow)
    A.elbowR = 0; A.glow = 0; A.nock = 0; A.strung = 0; A.draw = 0; await whiteSettle(A, B, back, hit);
  }

  const KILL = { 'black:king': gunslinger, 'black:queen': marksman, 'black:rook': enforcer, 'black:bishop': heavy, 'black:knight': wildcard, 'black:pawn': mobster, 'white:king': duelist, 'white:queen': vigilante, 'white:rook': champion, 'white:bishop': officer, 'white:knight': shinobi, 'white:pawn': archer };
  async function playKill(A, V, B) {
    const fn = KILL[A.team + ':' + A.type]; V.noRun = 1; ensure(A); ensure(V); const cam = { r: orb.rT, x: orb.txT, z: orb.tzT, el: orb.elT };
    try { await fn(A, V, B); } finally { A.hop = 0; A.zx = 0; orb.rT = cam.r; orb.txT = cam.x; orb.tzT = cam.z; orb.elT = cam.el; }   // the camera always returns to the board view
  }

  /* a checkmated king: slumps and dissolves */
  async function defeat(a, o = {}) { ensure(a); const c = body(a, .6); SPK.impact(c, GOLD, 1.3, { shake: .5 }); SPK.burst(c, { n: 60 }); AW.chime(1.2, 0, 6); await SPK.stagger(a, a.pos.clone().add(v3(0, 0, 1)), .3, .3); await SPK.dissolve(a, { dur: 1.2 }); }

  const SEQW = {}; VG.TYPES.forEach(t => { SEQW[t + 'Move'] = playMove; SEQW[t + 'Cap'] = playKill; });
  VG.SEQW = SEQW; VG.WM = { poseTo, walk, fire, connect, defeat, KILL, ensure, reset, camPush, actionPose };
})();
