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
    const stand = adj(A, V.pos, back); if (A.pos.distanceTo(stand) < .2) { face(A, V.pos); return; } phase(1);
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
    VG.vox && VG.vox.impact(A, h / 1000);   // foley accents + the callout badge bursting onto the caption; the clip itself started at the Action Pose and is never cut here
    const reel = SPK.stagger(V, A.pos, o.dist || .5, o.reelT || .3); await wait(.16); AW.chime(1, 0, 5); AW.sparkle(.9, .08);
    const dis = SPK.dissolve(V, { dur: o.dis || 1.0 }); await reel; await dis;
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
  function slashFx(V, col, lines = 1, ang = -.5, size = 1.5) {
    const c = body(V, .55); colFx(col, () => X.slash(c, 'white', size, ang, .35));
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
    await lockOn(A, V, .5); await closeIn(A, V, 1.7, { speed: .7 });
    const back = await actionPose(A, V, { R: 'aim' }, { stance: 1, crouch: .14, lean: .1 }, { snap: .2, hold: .45, after: .02, snd: () => AW.pump(0) });
    const p0 = A.pos.clone(), dir = dirTo(A, V.pos).multiplyScalar(-.22);
    fire(A, 'R', V, { snd: () => AW.shotgun(1), k: 2.2, w: .09, sh: .8, f: .6, recT: .45, col: '#ffb060' }); A.kick = 1;
    tw(.45, p => { A.kick = 1 - ease.o(p); const s = Math.sin(Math.min(1, p * 2) * PI * .5) * (1 - p * .4); A.pos.x = p0.x + dir.x * s; A.pos.z = p0.z + dir.z * s; });
    phase(2); await connect(A, V, { size: 1.5, hs: 65, dist: .95, n: 70, shake: .7 }); smoke(A, 'R', 4);
    X.tween(.5, p => { A.pump = Math.sin(p * PI); }); await wait(.25); await aftermath(A, B, back);
  }
  // Goggled Tinker-Gunner (bishop): wrist-blaster burst, then one heavy brass-carbine shot
  async function tinker(A, V, B) {
    await lockOn(A, V, .5);
    const back = await actionPose(A, V, { L: 'aim', R: 'ready' }, { stance: 1, twist: -.12, crouch: .1 }, { hold: .4, after: .4 });
    for (let i = 0; i < 5; i++) { fire(A, 'L', V, { snd: () => AW.blaster(1), col: '#7dffcf', tcol: '#9dffe0', w: .028, k: .6, noCase: true, sh: .08 }); if (i < 4) await wait(.075); }
    await Promise.all([poseTo(A, { R: 'aim', L: 'ready' }, .1, ease.o), bodyTo(A, { twist: 0 }, .1)]);
    fire(A, 'R', V, { snd: () => AW.carbine(1.1), k: 1.4, f: .6, sh: .4 }); A.kick = .5; X.tween(.3, p => { A.kick = .5 * (1 - p); });
    phase(2); await connect(A, V, { size: 1.15, hs: 60, cols: ['#27e8a0', '#ffd36a', '#5be7ff', '#ff59d6'] }); smoke(A, 'R', 2); await aftermath(A, B, back);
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
  // Frontier Deputy / Mobster (pawn): a still beat, then one quick draw
  async function deputy(A, V, B) {
    await lockOn(A, V, .45);
    const back = await actionPose(A, V, { R: 'wind' }, { stance: .8, crouch: .18 }, { hold: .4 });
    AW.draw(.8); await poseTo(A, { R: 'aim' }, .09, ease.o);
    fire(A, 'R', V, { snd: () => AW.revolver(.9, 1.05), k: 1.1, f: .58 }); A.kick = .3; X.tween(.3, p => { A.kick = .3 * (1 - p); });
    phase(2); await connect(A, V, { size: .95, hs: 55, dist: .45 }); smoke(A, 'R', 2); await aftermath(A, B, back);
  }

  /* ================= SWORDSMEN (white): coiled wind-up -> fast decisive slash arc + cape follow-through -> 45-65 ms hit-stop -> finisher hold ================= */
  // one decisive cut: a short step-in while the blade whips through, a slash arc, the cape and coat flaring after it
  async function cut(A, V, spec, chans, o = {}) {
    const p0 = A.pos.clone(), dir = dirTo(A, V.pos), adv = o.adv == null ? .3 : o.adv; (o.snd || (() => AW.whoosh(.7, 1.1)))(); SPK.ribbon(A, o.side || 'R', o.rib || '#fff1c0', .4, .8);
    await Promise.all([poseTo(A, spec, o.t || .09, ease.i), bodyTo(A, Object.assign({ flare: 1 }, chans), o.t || .09, ease.i), tw(o.t || .09, p => { A.pos.x = p0.x + dir.x * adv * p; A.pos.z = p0.z + dir.z * adv * p; }, ease.i)]);
  }
  // Gothic Noble Duelist (king, bastard sword): blade drawn back high in a two-handed guard, then a great diagonal cleave
  async function duelist(A, V, B) {
    await lockOn(A, V, .5); await closeIn(A, V, 1.5);
    const back = await actionPose(A, V, { R: 'wind', L: 'guard' }, { stance: 1, crouch: .24, lean: -.05, flare: .3, twist: -.18 }, { hold: .45, snd: () => AW.swish(.5) });
    await cut(A, V, { R: 'hit', L: 'balance' }, { lunge: 1, lean: .22, crouch: .1, twist: .35 }, { snd: () => { AW.whoosh(.9, 1.2); AW.swish(.6); } });
    phase(2); slashFx(V, '#fff3c4', 2, -.6, 1.7);
    await connect(A, V, { size: 1.3, hs: 60, dist: .6, snd: () => AW.cut(1.1) }); await aftermath(A, B, back, { hold: .45 });
  }
  // Masked Cape Vigilante (queen, saber): a vanguard salute, then a rising cut and a dagger cross-slash
  async function vigilante(A, V, B) {
    const cols = ['#d9c0ff', '#ffd36a', '#5be7ff', '#ff59d6'];
    await lockOn(A, V, .5); await closeIn(A, V, 1.3);
    const back = await actionPose(A, V, { R: 'low', L: 'guard' }, { stance: 1, crouch: .3, lunge: .3, flare: .4 }, { hold: .45, snd: () => AW.swish(.6) });
    await cut(A, V, { R: 'cutUp' }, { lunge: 1, crouch: .05 }, { rib: '#d9c0ff', snd: () => AW.swish(1) });
    phase(2); slashFx(V, '#d9c0ff', 1, .9); const c1 = body(V, .5); hs(50); SPK.impact(c1, '#d9c0ff', .95, { shake: .35 }); SPK.burst(c1, { n: 26, cols }); AW.cut(1); V.stag = .35; await wait(.06);
    SPK.ribbon(A, 'L', '#ffffff', .35, .5); AW.whoosh(.2, 1); await Promise.all([poseTo(A, { R: 'wind', L: 'cross' }, .1, ease.i), bodyTo(A, { twist: -.6 }, .1, ease.i)]);
    slashFx(V, '#ffffff', 1, -1.2, 1.3); await connect(A, V, { size: 1.25, hs: 55, dist: .55, cols, snd: () => AW.cut(1) }); await aftermath(A, B, back);
  }
  // Bronze Crest Champion (rook, xiphos + hoplite shield): shield braced, sword drawn back, a driving thrust behind the shield
  async function champion(A, V, B) {
    await lockOn(A, V, .5); await closeIn(A, V, 1.45, { speed: .7 });
    const back = await actionPose(A, V, { R: 'wind', L: 'brace' }, { stance: 1, crouch: .3, lean: .08 }, { hold: .5, snd: () => { AW.draw(.6); AW.step(1.2); } });
    await cut(A, V, { R: 'hit', L: 'hit' }, { lunge: 1, crouch: .12, lean: .25 }, { adv: .35, t: .1, rib: '#ffd9a0', snd: () => AW.whoosh(.9, 1.1) });
    phase(2); slashFx(V, '#ffd9a0', 1, 0, 1.4); shake(.4);
    await connect(A, V, { size: 1.5, hs: 65, dist: .6, n: 60, snd: () => AW.thrust(1.1) }); await aftermath(A, B, back, { hold: .45 });
  }
  // Weathered Ronin (bishop, katana): low iaido stance, hand on the hilt, a long held breath, then one explosive draw-and-cut and a slow re-sheath
  async function ronin(A, V, B) {
    A.sheathed = 1; await lockOn(A, V, .5); await closeIn(A, V, 1.4);
    const back = await actionPose(A, V, { R: 'wind', L: 'hip' }, { stance: 1, crouch: .4, lean: .04 }, { snap: .2, hold: .7, after: .35, snd: () => AW.sheath(.3) });
    A.sheathed = 0; AW.shing(1); await poseTo(A, { R: 'draw' }, .05, ease.i);
    await cut(A, V, { R: 'hit', L: 'balance' }, { lunge: .9, crouch: .1, twist: .4 }, { adv: .55, t: .08, snd: () => AW.whoosh(1, 1.2) });
    phase(2); slashFx(V, '#fff1c0', 3, -.35, 1.8);   // the anime finisher: one bright arc and crossing slash lines
    await connect(A, V, { size: 1.55, hs: 65, dist: .7, n: 60, snd: () => AW.cut(1.2), shake: .6 });
    await poseTo(A, { R: 'after' }, .3); await wait(.35); A.sheathed = 1; AW.sheath(1); await aftermath(A, B, back, { hold: .3 });
  }
  // Stealth Shinobi (knight, twin blades): a crouched coil with both blades reversed, then a downward cleave and a cross-slash
  async function shinobi(A, V, B) {
    const cols = ['#9ec4ff', '#ffd36a', '#5be7ff', '#ff59d6'];
    await lockOn(A, V, .4); await closeIn(A, V, 1.2);
    const back = await actionPose(A, V, { R: 'raise', L: 'ready' }, { stance: 1, crouch: .36, lean: .12, flare: .5 }, { hold: .45, snd: () => AW.swish(.4) });
    SPK.afterimage(A, '#7fb2ff', 2, .25);
    await cut(A, V, { R: 'chop', L: 'hit' }, { lunge: .6, lean: .3, crouch: .1 }, { rib: '#9ec4ff', snd: () => AW.swish(1) });
    phase(2); slashFx(V, '#9ec4ff', 1, -.9); const c1 = body(V, .55); hs(50); SPK.impact(c1, '#9ec4ff', 1, { shake: .4 }); SPK.burst(c1, { n: 26, cols }); AW.cut(1); V.stag = .35; await wait(.06);
    SPK.ribbon(A, 'L', '#ffffff', .3, .4); await Promise.all([poseTo(A, { R: 'wind', L: 'cross' }, .1, ease.i), bodyTo(A, { twist: .5 }, .1, ease.i)]);
    slashFx(V, '#ffffff', 1, 1.1, 1.3); await connect(A, V, { size: 1.3, hs: 55, dist: .55, cols, snd: () => AW.cut(1) }); await aftermath(A, B, back);
  }
  // Militia Swordsman / Archer (pawn): a raised guard, then one clean overhead chop
  async function militia(A, V, B) {
    await lockOn(A, V, .45); await closeIn(A, V, 1.05);
    const back = await actionPose(A, V, { R: 'wind' }, { stance: .8, crouch: .16, lean: -.1 }, { hold: .4 });
    await cut(A, V, { R: 'hit' }, { lean: .2, lunge: .4, crouch: .04 }, { adv: .2, rib: '#ffe9a8', snd: () => AW.whoosh(.5, 1) });
    phase(2); slashFx(V, '#ffe9a8', 1, -.4, 1.2);
    await connect(A, V, { size: 1.0, hs: 50, dist: .5, snd: () => AW.cut(1) }); await aftermath(A, B, back);
  }

  const KILL = { 'black:king': gunslinger, 'black:queen': marksman, 'black:rook': enforcer, 'black:bishop': tinker, 'black:knight': wildcard, 'black:pawn': deputy, 'white:king': duelist, 'white:queen': vigilante, 'white:rook': champion, 'white:bishop': ronin, 'white:knight': shinobi, 'white:pawn': militia };
  async function playKill(A, V, B) {
    const fn = KILL[A.team + ':' + A.type]; V.noRun = 1; ensure(A); ensure(V); const cam = { r: orb.rT, x: orb.txT, z: orb.tzT, el: orb.elT };
    try { await fn(A, V, B); } finally { A.hop = 0; A.zx = 0; orb.rT = cam.r; orb.txT = cam.x; orb.tzT = cam.z; orb.elT = cam.el; }   // the camera always returns to the board view
  }

  /* a checkmated king: slumps and dissolves */
  async function defeat(a, o = {}) { ensure(a); const c = body(a, .6); SPK.impact(c, GOLD, 1.3, { shake: .5 }); SPK.burst(c, { n: 60 }); AW.chime(1.2, 0, 6); await SPK.stagger(a, a.pos.clone().add(v3(0, 0, 1)), .3, .3); await SPK.dissolve(a, { dur: 1.2 }); }

  const SEQW = {}; VG.TYPES.forEach(t => { SEQW[t + 'Move'] = playMove; SEQW[t + 'Cap'] = playKill; });
  VG.SEQW = SEQW; VG.WM = { poseTo, walk, fire, connect, defeat, KILL, ensure, reset, camPush, actionPose };
})();
