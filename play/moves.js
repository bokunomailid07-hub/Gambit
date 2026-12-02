/* Void Gambit - choreography for the stone statues: how each piece travels (heavy march / slide / rearing leap / hover) and how it kills
   (glare -> close in -> wind up -> strike -> stone shatters). Channels set here (wind, hit, glare, rear, scan, thr, ...) are read by js/statues.js. */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, v3 = X.v3, AU = VG.audio, SFX = VG.SFX, { tween, wait, ease, lerp } = X, phase = VG.SEQ._phase, face = VG.SEQ._face;
  const body = (a, f = .5) => a.pos.clone().add(v3(0, a.ch.baseY + a.ch.hSq * f, 0));
  const hs = ms => { S.hs = ms / 1000; }, shake = k => { S.shake = Math.max(S.shake, k); };
  const go = (a, B, dur, o = {}) => { const p0 = a.pos.clone(); return tween(dur, (p, raw) => { a.pos.x = lerp(p0.x, B.x, p); a.pos.z = lerp(p0.z, B.z, p); o.tick && o.tick(p, raw); }, o.ease || ease.io); };
  const adj = (A, B, back) => { const d = B.clone().sub(A.pos).setY(0), L = d.length(); return A.pos.clone().addScaledVector(d.normalize(), Math.max(0, L - back)); };
  const dirTo = (A, B) => B.clone().sub(A.pos).setY(0).normalize();
  const stepsTo = (A, B) => Math.max(1, Math.round(Math.max(Math.abs(B.x - A.pos.x), Math.abs(B.z - A.pos.z))));
  const puff = (a, n, size) => SFX.dust(a.pos.clone().setY(.05), { n, size, up: .35, spread: .3, life: .8 });

  /* ---- locomotion ---- */
  const LOCO = { king: 'slide', pawn: 'march', queen: 'slide', bishop: 'slide', knight: 'leap', rook: 'hover' };
  async function march(A, B, o = {}) {   // stone feet: each step lands with a thud and a puff of dust
    const n = stepsTo(A, B); let k0 = -1;
    await go(A, B, (o.per || .52) * n + .3, { ease: ease.io, tick: (p, raw) => { const k = Math.floor(raw * n * 2.4); if (k !== k0) { k0 = k; if (k > 0 && k < n * 2.4 - .5) { AU.boot(o.vol || 1); shake(o.sh || .14); puff(A, 2, .42); } } } });
  }
  async function slide(A, B) {   // robed figures glide with heavy weight, grinding over the slabs
    if (A.type === 'queen') AU.hover(.7, .5); else AU.stoneScrape && AU.stoneScrape(.62 * stepsTo(A, B) + .3); const n = stepsTo(A, B); let acc = 0;
    await go(A, B, .62 * n + .3, { ease: ease.io, tick: (p, raw) => { A.lean = -.04 * Math.sin(raw * Math.PI); acc += .016; if (acc > .12) { acc = 0; puff(A, 1, .3); } } }); A.lean = 0;
  }
  async function hover(A, B) {   // the dome unit glides on its thrusters, tilting into the move
    AU.hover(.9, .9); const n = stepsTo(A, B); let k = 0; A.thr = 1;
    await Promise.all([go(A, B, .25 * n + .45, { ease: ease.io, tick: (p, raw) => { A.lean = .22 * Math.sin(raw * Math.PI); if (raw * 24 > k) { k++; X.sparks(A.pos.clone().add(v3(0, .12, 0)), 2, A.team, .9, .4, .05, { g: 1 }); } } }), tween(.25 * n + .45, p => { A.scan = p * .6; })]); A.lean = 0;
  }
  async function leap(A, B, o = {}) {   // the horse rears on its hind legs, then jumps in an arc and crashes down
    AU.snort(); await tween(.55, p => { A.crouch = .5 * ease.o(p); A.rear = .95 * ease.io(p); A.eye = p; });
    AU.hoof(2, .1); AU.thruster && AU.thruster(.5);
    await Promise.all([go(A, B, .95, { ease: ease.lin }), tween(.95, p => { A.zx = Math.sin(p * Math.PI) * 1.05; A.air = Math.sin(p * Math.PI); A.rear = lerp(.95, .12, Math.min(1, p * 1.5)); A.crouch = .5 * (1 - p) * (1 - p); })]);
    A.zx = 0; A.air = 0; AU.land(); AU.hoof(2, .12); shake(.7); X.ring(B, A.team, .3, 2.2, .6, .1); X.ring(B, A.team, .2, 1.4, .45, .05, true); SFX.dust(B.clone().setY(.05), { n: 12, size: .8, life: 1.2, spread: .5 }); X.sparks(B.clone(), 14, A.team, 3, .6, .08, { g: 8 });
    await tween(.4, p => { A.rear = .12 * (1 - p); A.crouch = 0; });
  }
  const travel = (A, B, o) => ({ march, slide, hover, leap }[LOCO[A.type]])(A, B, o);

  /* ---- plain move ---- */
  async function playMove(A, B) {
    face(A, B); phase(0);
    if (A.type === 'rook') { AU.servo(); await tween(.4, p => { A.thr = p; A.eye = p; }); }
    else if (A.type === 'knight') { AU.snort && AU.snort(); }
    else { if (A.type === 'queen') AU.wand && AU.wand(.6); else if (A.type === 'bishop') AU.stoneScrape && AU.stoneScrape(.4); else AU.growl && AU.growl(); await tween(.4, p => { A.glare = p; A.eye = p; A.crouch = A.type === 'king' ? 0 : .3 * p; }); }
    phase(1); const sett = tween(.35, p => { A.crouch = .3 * (1 - p); }); await Promise.all([sett, travel(A, B)]);
    phase(2); if (A.type === 'rook') { AU.clamp(); shake(.25); X.ring(B, A.team, .2, 1.3, .55); } else if (A.type !== 'knight') { AU.boot(1.4); shake(.35); X.ring(B, A.team, .2, 1.2, .5); SFX.dust(B.clone().setY(.05), { n: 7, size: .6, life: 1 }); }
    phase(3); AU.settle && AU.settle(); await tween(.55, p => { A.glare = 1 - p; A.eye = 1 - p; A.thr = 1 - p; A.scan = (A.scan || 0) * (1 - p); A.crouch = 0; });
  }

  /* ---- capture ---- */
  // per piece: standoff distance, wind-up / strike times, flavour
  const STY = {
    king:   { reach: 1.3, wind: .85, hit: .15, hs: 150, shake: 1.0, crack: true, snd: 'king' },
    queen:  { reach: 1.05, wind: .6, hit: .12, hs: 120, shake: .7, snd: 'queen' },
    bishop: { reach: 1.05, wind: .7, hit: .16, hs: 140, shake: .85, crack: true, snd: 'bishop' },
    knight: { reach: 1.7, wind: .6, hit: .14, hs: 160, shake: 1.0, rear: true, snd: 'knight' },
    rook:   { reach: .85, wind: .75, hit: .2, hs: 130, shake: .9, ram: true, snd: 'rook' },
    pawn:   { reach: .85, wind: .55, hit: .12, hs: 120, shake: .7, snd: 'pawn' }
  };
  async function playKill(A, V, B) {
    if (A.type === 'king') return kingKill(A, V, B); if (A.type === 'rook') return rookKill(A, V, B); if (A.type === 'queen') return queenKill(A, V, B); if (A.type === 'knight') return knightKill(A, V, B);
    const st = STY[A.type], team = A.team; face(A, V.pos); face(V, A.pos);
    /* anticipation: the attacker turns its head and torso to glare at the target */
    phase(0); X.lock(V.pos, team, 1.4); AU.growl && AU.growl(); AU.telekinesis && AU.telekinesis(.5);
    await tween(.7, p => { A.glare = ease.o(p); A.eye = p; A.chg = .4 * p; });
    /* close in */
    const stand = adj(A, V.pos, st.ram ? 2.3 : st.reach);
    if (A.pos.distanceTo(stand) > .15) { if (A.type === 'knight') await leap(A, stand); else await travel(A, stand, { per: .4, vol: 1.1 }); }
    face(A, V.pos);
    /* wind up the articulated arms / weapon */
    phase(1);
    if (A.type === 'rook') {
      AU.charge && AU.charge(.8); await tween(st.wind, p => { A.scan = p * 1.4; A.thr = 1 + p; A.lean = -.18 * p; A.chg = .4 + .6 * p; }, ease.io);
      AU.cannon && AU.cannon(); const rp = A.pos.clone(), tp = adj(A, V.pos, .75); X.flash(rp.clone().add(v3(0, .4, 0)), team, 1.4, .3);
      await go(A, tp, st.hit, { ease: ease.i, tick: (p) => { A.lean = lerp(-.18, .55, p); } });
    } else {
      AU.stoneScrape && AU.stoneScrape(.7);
      await tween(st.wind, p => { const e = ease.io(p); A.wind = e; A.chg = .4 + .5 * p; A.rear = st.rear ? .9 * e : A.rear || 0; A.twist = -.25 * e * (A.type === 'queen' ? 1.4 : 1); });
      await wait(.12); AU.swing(team, A.type, .6);
      await tween(st.hit, p => { const e = ease.i(p); A.hit = e; if (st.rear) A.rear = .9 * (1 - e); A.twist = lerp(-.25, .3, e); }, ease.lin);
    }
    /* impact: spark, dust, camera thud, then the victim bursts into stone */
    phase(2); hs(st.hs); AU.impact('cleave'); shake(st.shake); const c = body(V, .5), dir = c.clone().sub(A.pos).setY(0).normalize().add(v3(0, .3, 0)).normalize();
    SFX.impactSparks(c, team, dir); X.ring(V.pos, team, .2, 2, .55, .1); X.ring(V.pos, team, .1, 1.2, .4, .06, true); X.scorch(V.pos, team, .55, 3);
    if (st.crack) X.crack(V.pos, team, 2.2, 2.4); SFX.dust(V.pos.clone().setY(.05), { n: 10, size: .8, life: 1.3, spread: .5 }); if (A.type === 'knight') AU.land();
    SFX.shatter(V, { team, from: c });
    await wait(.7);
    /* aftermath: lower the weapon, relax, step into the captured square */
    phase(3);
    await Promise.all([tween(.7, p => { A.wind = A.wind * (1 - p); A.hit = A.hit * (1 - p); A.chg = A.chg * (1 - p); A.twist = A.twist * (1 - p); A.rear = (A.rear || 0) * (1 - p); A.scan = (A.scan || 0) * (1 - p * .5); }), travel(A, B, { per: .4 })]);
    A.wind = 0; A.hit = 0; AU.settle && AU.settle(); await tween(.5, p => { A.glare = 1 - p; A.eye = 1 - p; A.thr = (A.thr || 0) * (1 - p); A.lean = 0; });
  }

  /* ---- the King: seated on the throne until the kill. He stands, his eyes blaze, and he melts the target with lasers from his eyes ---- */
  const colFx = (c, fn) => { const o = S.fxCol; S.fxCol = c; try { fn(); } finally { S.fxCol = o; } };
  async function kingKill(A, V, B) {
    const team = A.team, col = team === 'white' ? '#ff7a1c' : '#ff1c10'; face(A, V.pos); face(V, A.pos); A.sit = 1;
    phase(0); X.lock(V.pos, team, 2.4); AU.growl && AU.growl(); AU.telekinesis && AU.telekinesis(.6);
    await tween(.8, p => { A.glare = ease.o(p); A.eye = p; A.chg = .3 * p; });                                   // his eyes begin to burn
    AU.boot(1.3); AU.stoneScrape && AU.stoneScrape(1.0); await tween(1.0, p => { A.sit = 1 - ease.io(p); }); A.sit = 0; shake(.4); puff(A, 5, .7);   // rises from the throne
    phase(1); AU.charge && AU.charge(1.0); let acc = 0; const eL = () => A.ch.anchor('eyeL'), eR = () => A.ch.anchor('eyeR');
    await tween(1.0, p => { A.chg = .3 + .7 * p; A.eye = 1 + p * 1.2; A.look = .12 * p; acc += .016; if (acc > .06) { acc = 0; colFx(col, () => { X.sparks(eL(), 2, team, 1.6, .3, .05, { g: -1 }); X.sparks(eR(), 2, team, 1.6, .3, .05, { g: -1 }); }); } }, ease.lin);
    colFx(col, () => { X.flash(eL(), team, 1.0, .5, true); X.flash(eR(), team, 1.0, .5, true); });
    /* the beams: held for about two seconds, sweeping down the target while it melts */
    AU.meltBeam && AU.meltBeam(2.3); phase(2); hs(120); shake(.5); SFX.melt(V, { team, col, dur: 2.5 }); let ba = 0;
    await tween(2.3, p => { A.look = .12 + .04 * Math.sin(p * 30); shake(.07); ba += .016; if (ba > .06) { ba = 0; const tg = body(V, lerp(.95, .12, Math.min(1, p * 1.2))), a = eL(), b = eR(); colFx(col, () => { X.beam(a, tg, team, .12, .075); X.beam(b, tg, team, .12, .075); X.sparks(tg, 3, team, 2.5, .3, .05, { g: -1, white: true }); X.flash(tg, team, .8, .12); }); } }, ease.lin);
    phase(3);
    await Promise.all([tween(.7, p => { A.chg *= 1 - p; A.look *= 1 - p; A.eye = 1 + (A.eye - 1) * (1 - p); }), wait(.3)]);
    AU.stoneScrape && AU.stoneScrape(1.0); await tween(1.0, p => { A.sit = ease.io(p); A.glare = 1 - p; A.eye = (A.eye || 0) * (1 - p); }); A.sit = 1; AU.boot(1.4); puff(A, 3, .5);   // sits again, then the throne slides onto the captured square
    await slide(A, B); AU.settle && AU.settle();
  }

  /* ---- the Knight: the horse rears and smashes the target under its hooves, twice ---- */
  async function knightKill(A, V, B) {
    const team = A.team; face(A, V.pos); face(V, A.pos);
    phase(0); X.lock(V.pos, team, 1.8); AU.growl && AU.growl(); AU.snort && AU.snort();
    await tween(.7, p => { A.glare = ease.o(p); A.eye = p; A.chg = .3 * p; });
    const stand = adj(A, V.pos, 1.25); if (A.pos.distanceTo(stand) > .15) await leap(A, stand);
    face(A, V.pos);
    const stomp = async (n) => {
      phase(1); AU.snort && AU.snort(); AU.hoof(2, .1);
      await tween(n ? .5 : .75, p => { const e = ease.io(p); A.rear = lerp(n ? .15 : .1, 1.0, e); A.wind = e; A.crouch = .25 * e; A.eye = 1 + .4 * p; });
      await wait(.12);
      const lunge = go(A, adj(A, V.pos, .88), .16, { ease: ease.i });   // the hooves come down on the victim
      await tween(.16, p => { const e = ease.i(p); A.rear = lerp(1.0, .18, e); A.hit = e; });
      lunge; phase(2); hs(n ? 200 : 140); AU.impact('cleave'); AU.land && AU.land(); AU.hoof(3, .16); shake(n ? 1.6 : 1.1);
      const c = body(V, .3); SFX.impactSparks(c, team, v3(0, 1, 0)); X.ring(V.pos, team, .2, 2.6, .6, .1); X.ring(V.pos, team, .1, 1.5, .45, .06, true); SFX.dust(V.pos.clone().setY(.05), { n: 10, size: .9, life: 1.3, spread: .6 }); X.crack(V.pos, team, n ? 2.8 : 1.8, 2.4);
    };
    await stomp(0);
    await tween(.12, p => { V.group.scale.set(1 + .18 * p, 1 - .5 * p, 1 + .18 * p); });   // the first blow crushes it flat
    A.wind = 0; A.hit = 0; await tween(.35, p => { A.rear = .18 * (1 - p); A.crouch = 0; A.hit = 0; }); phase(1);
    await stomp(1);
    V.group.scale.set(1, 1, 1); SFX.shatter(V, { team, from: body(V, .3), power: 1.5 }); await wait(.7);
    phase(3);
    await Promise.all([tween(.7, p => { A.wind *= 1 - p; A.hit *= 1 - p; A.chg *= 1 - p; A.rear *= 1 - p; A.crouch = 0; }), go(A, B, .8, { ease: ease.io })]);
    A.wind = 0; A.hit = 0; A.rear = 0; AU.hoof(2, .14); AU.settle && AU.settle(); await tween(.5, p => { A.glare = 1 - p; A.eye = (A.eye || 0) * (1 - p); });
  }
  /* ---- the Queen: raises her wand, calls a storm, and a thunderbolt from the sky destroys the target ---- */
  async function queenKill(A, V, B) {
    const team = A.team, white = team === 'white', col = white ? '#8fc4ff' : '#ff4a3a', tip = () => A.ch.anchor('tip'); face(A, V.pos); face(V, A.pos);
    phase(0); X.lock(V.pos, team, 2.6); AU.wand && AU.wand(1.0); AU.telekinesis && AU.telekinesis(.5);
    await tween(.75, p => { A.glare = ease.o(p); A.eye = p; A.chg = .3 * p; });
    /* the wand goes up; the storm gathers: static at the tip, rumbling, gathering sparks */
    phase(1); AU.thunderCharge && AU.thunderCharge(1.6); let acc = 0;
    await tween(1.0, p => { const e = ease.io(p); A.wind = e; A.chg = .3 + .7 * p; A.eye = 1 + p; A.twist = -.08 * e; shake(.04 + .08 * p); acc += .016; if (acc > .05) { acc = 0; const t = tip(); X.sparks(t, 3, team, 2.4, .35, .06, { white: true, g: -2, dir: v3(0, 1, 0), spread: .8 }); if (Math.random() < .5) X.arcs(t, t.clone().add(v3(X.rnd(-.4, .4), X.rnd(.2, .6), X.rnd(-.4, .4))), team, .12); } });
    X.flash(tip(), team, 2.2, .6, true); SFX.dust(V.pos.clone().add(v3(0, 6, 0)), { n: 0 });
    await tween(.55, p => { A.chg = 1; if (Math.random() < .6) { const t = tip(); X.arcs(t, t.clone().add(v3(X.rnd(-.6, .6), X.rnd(.3, 1), X.rnd(-.6, .6))), team, .1); X.sparks(t, 2, team, 3, .3, .06, { white: true, g: -2 }); } shake(.12); });
    /* cast: the wand snaps toward the target and the bolt falls */
    await tween(.12, p => { A.hit = ease.i(p); A.twist = lerp(-.08, .15, p); }, ease.lin);
    AU.thunder && AU.thunder(); const tp = body(V, .5), top = V.pos.clone().add(v3(X.rnd(-.4, .4), 13, X.rnd(-.4, .4)));
    X.arcs(tip(), tp, team, .35); SFX.bolt(top, tp.clone().setY(.02), col, .55); X.flash(top.clone().setY(9), team, 9, .35, true); X.flash(tp, team, 5, .4, true);
    await wait(.09);
    phase(2); hs(230); AU.impact('zap'); shake(1.3);
    SFX.impactSparks(tp, team, v3(0, 1, 0)); X.ring(V.pos, team, .2, 3.4, .7, .12); X.ring(V.pos, team, .1, 2, .5, .07, true); X.crack(V.pos, team, 3.2, 2.8); X.scorch(V.pos, team, .9, 3.6); X.sparks(tp, 50, team, 8, .8, .1, { white: true, g: 4 }); X.embers(tp, 30, team, 2.2, .7);
    SFX.dust(V.pos.clone().setY(.05), { n: 12, size: .9, life: 1.5, spread: .6 }); SFX.shatter(V, { team, from: tp, power: 1.7 }); await wait(.8);
    phase(3);
    await Promise.all([tween(.8, p => { A.wind *= 1 - p; A.hit *= 1 - p; A.chg *= 1 - p; A.twist *= 1 - p; }), travel(A, B, { per: .45 })]);
    A.wind = 0; A.hit = 0; AU.settle && AU.settle(); await tween(.5, p => { A.glare = 1 - p; A.eye = (A.eye || 0) * (1 - p); });
  }
  /* ---- the Rook: sweeps its laser eye over the target to scan it, charges, fires, and the target blows up ---- */
  async function rookKill(A, V, B) {
    const team = A.team; face(A, V.pos); face(V, A.pos);
    phase(0); X.lock(V.pos, team, 2.2); AU.servo && AU.servo(); AU.scan && AU.scan(1.7); AU.hover(.7, .8);
    AU.whirr && AU.whirr(1.7); const eye = () => A.ch.anchor('eye'); X.scanFx(A, V, eye, 1.7);
    await tween(1.7, p => { A.thr = .6 + .35 * Math.sin(p * Math.PI * 4); A.eye = .5 + .5 * Math.sin(p * Math.PI); A.glare = 1; A.sweep = Math.sin(p * Math.PI * 3) * .75 * (1 - .5 * p); A.lean = .06 * Math.sin(p * Math.PI * 6); });
    phase(1); AU.charge && AU.charge(1.0);
    await tween(.3, p => { A.sweep *= 1 - p; A.lean *= 1 - p; });
    A.sweep = 0; X.flash(eye(), team, 1.4, 1.0);
    await tween(.95, p => { A.chg = p; A.eye = 1 + p * 1.2; A.thr = 1 + p * .6; A.lean = -.1 * p; if (Math.random() < .5) X.sparks(eye(), 2, team, 1.6, .3, .05, { g: -1 }); }, ease.lin);
    const e = eye(), tp = body(V, .5); AU.cannon && AU.cannon(); X.beam(e, tp, team, .45, .2); X.beam(e, tp, team, .3, .08); X.flash(e, team, 2.4, .3, true); shake(.5); await wait(.22);
    phase(2); hs(200); AU.impact('dissolve'); SFX.explode(tp, team, 1); X.scorch(V.pos, team, 1, 3.6); X.crack(V.pos, team, 2.6, 2.4); SFX.shatter(V, { team, from: tp, power: 2.3 }); await wait(.9);
    phase(3);
    await Promise.all([tween(.7, p => { A.chg *= 1 - p; A.eye *= 1 - .5 * p; A.lean *= 1 - p; }), travel(A, B, { per: .4 })]);
    AU.settle && AU.settle(); await tween(.5, p => { A.glare = 1 - p; A.eye = (A.eye || 0) * (1 - p); A.thr = (A.thr || 0) * (1 - p); });
  }
  const SEQ = VG.SEQ;
  VG.TYPES.forEach(t => { SEQ[t + 'Move'] = playMove; SEQ[t + 'Cap'] = playKill; });
})();
