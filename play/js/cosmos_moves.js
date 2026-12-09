/* Void Gambit - Theme 3 choreography (VG.SEQC): data-driven, one beat table per archetype.
   Every capture runs the same four phases, timed by the archetype's row in BEATS:
     ANTICIPATION       face-off, lock-on reticle, camera push, the attacker sinks into its ready stance then coils (wind), cores charging      (antic s)
     DASH_STRIKE        closes to striking range with a neon smear (melee) or holds and fires (ranged), then snaps through the strike pose           (dash s)
     HIT_STOP           a freeze frame on contact (hs ms: every tween, effect and rig slows to 4 %), impact flash + ring + sparks, the callout badge   (hs ms)
     FINISHER_DISSOLVE  the victim staggers and dissolves in noise with rising motes while the attacker settles, the camera eases back, and it takes the square (diss s)
   A plain move uses the archetype's travel style (walk / glide / hover / leap / prowl / skitter / stomp).
   Frame loop work is allocation-free: tween callbacks use scratch vectors and preallocated particle options; one smear ribbon and one callout badge are created when the theme mounts.
   Callouts never block: the badge is shown on impact and fades on its own timer while the sequence continues. */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, T = X.T, v3 = X.v3, { tween, wait, ease, lerp } = X, orb = X.orb, RT = VG.ThemeRuntime;
  const phase = VG.SEQ._phase, face = VG.SEQ._face, PI = Math.PI, TAU = Math.PI * 2;
  const AC = () => VG.audioC || null, snd = (n, g, d) => { const a = AC(); if (a) a.sfx(n, g, d); };
  const COL = { white: ['#1a6bff', '#5aa2ff'], black: ['#ff1a53', '#e6004c'] };   // Astral Symbionts: deep sapphire blue (cores read through bolt / flash white); Abyssal Parasites: crimson-red magenta

  /* ================================ the beat table (seconds; hs = hit-stop in ms) ================================
     travel : how it moves (plain moves and the final step onto the square)      kind : what the strike is (see STRIKE)
     reach  : striking distance in squares (melee ~1, ranged 2-3: a ranged piece only closes in when the target is further than that) */
  const BEATS = {
    'white:pawn':   { travel: 'sprint',  kind: 'snare',       reach: 2.6, antic: .55, dash: .26, hs: 80,  diss: .95, call: ['Spore-locked.', 'Pulse delivered.', 'Seeded.'] },
    'white:knight': { travel: 'dash',    kind: 'twin',        reach: .9,  antic: .45, dash: .26, hs: 95,  diss: 1.0, call: ['Phase cut.', 'Already behind you.', 'Too slow.'] },
    'white:bishop': { travel: 'hover',   kind: 'vortex',      reach: 3.4, antic: .65, dash: .42, hs: 90,  diss: 1.3, call: ['Return to the mycelium.', 'Rooted.', 'The spores remember.'] },
    'white:rook':   { travel: 'stomp',   kind: 'rocket',      reach: 9,   antic: .7,  dash: .3,  hs: 110, diss: 1.0, call: ['Gravity wins.', 'Hold the line.', 'Crushed to stardust.'] },
    'white:queen':  { travel: 'glide',   kind: 'ribbon',      reach: 1.05, antic: .6, dash: .3,  hs: 100, diss: 1.25, call: ['By the light of a new star.', 'Supernova.', 'Kneel to the dawn.'] },
    'white:king':   { travel: 'hover',   kind: 'crush',       reach: 3.0, antic: .8,  dash: .36, hs: 120, diss: 1.0, call: ['Time folds.', 'Crushed to a moment.', 'The clock stops.'] },
    'black:pawn':   { travel: 'skitter', kind: 'swarm',       reach: .75, antic: .4,  dash: .2,  hs: 75,  diss: 1.0, call: ['Skrrrk!', 'Consumed.', 'Feed.'] },
    'black:knight': { travel: 'sprint',  kind: 'shred',      reach: .9,  antic: .45, dash: .3,  hs: 95,  diss: 1.0, call: ['Torn through the rift.', 'Prey.', 'No shadow is safe.'] },
    'black:bishop': { travel: 'hover',   kind: 'orbs',        reach: 3.0, antic: .65, dash: .45, hs: 85,  diss: 1.2, call: ['Unravel.', 'Entropy always wins.', 'Come apart.'] },
    'black:rook':   { travel: 'stomp',   kind: 'rocket',      reach: 9,   antic: .7,  dash: .32, hs: 110, diss: 1.1, call: ['Collapse.', 'Event horizon.', 'Nothing escapes.'] },
    'black:queen':  { travel: 'glide',   kind: 'rift',        reach: 1.25, antic: .65, dash: .34, hs: 100, diss: 1.3, call: ['Eclipsed.', 'Bow to the dark.', 'Six hands, one end.'] },
    'black:king':   { travel: 'hover',   kind: 'crush',       reach: 3.0, antic: .8,  dash: .36, hs: 120, diss: 1.0, call: ['Oblivion takes you.', 'Compressed.', 'Unmade.'] }
  };
  const SPEED = { walk: .62, glide: .5, hover: .55, leap: .5, prowl: .38, skitter: .3, sprint: .24, dash: .2, stomp: .8 };   // seconds per square
  const beat = A => BEATS[A.team + ':' + A.type] || BEATS['white:pawn'];

  /* ================================ motion curves ================================
     Cubic-bezier easing (CSS-style, Newton + bisection fallback, closures made once) for the anime snap: slow wind-up, violent burst, soft arrival. A damped-spring settle
     (sin(wd t) e^(-zeta w t) along the travel direction) gives the landing its overshoot-and-rebound without ever leaving the target square for long. */
  function bez(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by, X = t => ((ax * t + bx) * t + cx) * t, Y = t => ((ay * t + by) * t + cy) * t, dX = t => (3 * ax * t + 2 * bx) * t + cx;
    return x => { if (x <= 0) return 0; if (x >= 1) return 1; let t = x; for (let i = 0; i < 6; i++) { const e = X(t) - x; if (Math.abs(e) < 1e-5) return Y(t); const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= e / d; } let lo = 0, hi = 1; t = x; for (let i = 0; i < 24; i++) { const e = X(t); if (Math.abs(e - x) < 1e-5) break; if (e < x) lo = t; else hi = t; t = (lo + hi) / 2; } return Y(t); };
  }
  const EZ = { dash: bez(.7, 0, .15, 1), travel: bez(.42, 0, .18, 1), anticip: bez(.2, .9, .3, 1) };
  const HIT_STOP = .05;   // seconds of frozen impact (the engine runs at 4 % speed for this long)
  const SPR = { zeta: .5, w: 18, amp: .075, dur: .34 };
  async function settle(A, bx, bz, dx, dz) {   // dx, dz = travel direction (any length)
    const L = Math.hypot(dx, dz); if (L < 1e-4 || A.dead) return; dx /= L; dz /= L; const wd = SPR.w * Math.sqrt(1 - SPR.zeta * SPR.zeta);
    await tween(SPR.dur, (p, raw) => { const t = raw * SPR.dur, o = SPR.amp * Math.sin(wd * t) * Math.exp(-SPR.zeta * SPR.w * t); A.pos.x = bx + dx * o; A.pos.z = bz + dz * o; }); A.pos.x = bx; A.pos.z = bz;
  }

  /* ================================ helpers ================================ */
  const _a = new T.Vector3(), _b = new T.Vector3(), _c = new T.Vector3();
  const colFx = (c, fn) => { const o = S.fxCol; S.fxCol = c; try { return fn(); } finally { S.fxCol = o; } };
  const body = (V, f = .56) => V.pos.clone().add(v3(0, V.ch.hSq * f, 0));
  const adj = (A, P, back) => { const d = P.clone().sub(A.pos).setY(0), L = d.length(); return L < 1e-4 ? A.pos.clone() : A.pos.clone().addScaledVector(d.normalize(), Math.max(0, L - back)); };
  const CH = ['cReady', 'cWind', 'cStrike', 'cCast', 'cHit', 'cAlt', 'glowK', 'hover', 'cOrb', 'orbSwirl', 'orbRad', 'cThr'];
  const reset = A => { CH.forEach(k => { A[k] = 0; }); A.zx = 0; if (FXO.ball) FXO.ball.visible = false; if (FXO.hole) FXO.hole.visible = false; if (FXO.rift) FXO.rift.visible = false; if (FXO.ribbon) FXO.ribbon.visible = false; if (A.ch && A.ch.group) { A.ch.group.rotation.order = 'XYZ'; A.ch.group.rotation.set(0, 0, 0); } };
  // tween several actor channels from their current values to targets (keys resolved once, nothing allocated per frame)
  function chan(A, tgt, dur, e) { const ks = Object.keys(tgt), f = ks.map(k => A[k] || 0), to = ks.map(k => tgt[k]); return tween(dur, p => { for (let i = 0; i < ks.length; i++) A[ks[i]] = f[i] + (to[i] - f[i]) * p; }, e || ease.io); }
  function go(A, B, dur, e, tick) { const x0 = A.pos.x, z0 = A.pos.z, x1 = B.x, z1 = B.z; return tween(dur, (p, raw) => { A.pos.x = x0 + (x1 - x0) * p; A.pos.z = z0 + (z1 - z0) * p; if (tick) tick(p, raw); }, e || ease.io); }
  const squares = (A, B) => Math.max(1, Math.max(Math.abs(B.x - A.pos.x), Math.abs(B.z - A.pos.z)));
  function camPush(A, V, k, high) {      // high: the victim is lifted well above the board (the Kings' crush), so keep the elevation and stay wider to hold the whole lift in frame
    const o = { r: orb.rT, x: orb.txT, z: orb.tzT, el: orb.elT }; orb.txT = lerp(A.pos.x, V.pos.x, .55); orb.tzT = lerp(A.pos.z, V.pos.z, .55); orb.rT = high ? Math.max(4.6, o.r * 1.2) : Math.max(3.4, o.r * k); orb.elT = high ? Math.max(.62, o.el) : Math.max(.42, o.el - .14);
    let done = false; return () => { if (done) return; done = true; orb.txT = o.x; orb.tzT = o.z; orb.rT = o.r; orb.elT = o.el; };
  }
  // pooled particles (one Points object for the whole theme): preallocated option objects per team, so emitting allocates nothing
  const EMO = { white: { n: 3, cols: COL.white, spread: .5, up: 1.4, life: 1.1, size: .09, g: -.6, r: .25 }, black: { n: 3, cols: COL.black, spread: .5, up: 1.4, life: 1.1, size: .09, g: -.6, r: .25 } };
  const BURST = { white: { n: 46, cols: ['#ffffff', COL.white[0], COL.white[1]], spread: 3.2, up: 2.6, life: .9, size: .11 }, black: { n: 46, cols: ['#ffffff', COL.black[0], COL.black[1]], spread: 3.2, up: 2.6, life: .9, size: .11 } };
  const pool = () => RT && RT.fx.sparkle;

  /* ================================ smear ribbon + callout badge (made once per mount) ================================ */
  const FXO = { smear: null, ball: null, hole: null, rift: null, ribbon: null, call: null, callT: 0, callIdx: {} };
  function mount(ctx, c) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 16; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 128, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(.75, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,1)'); x.fillStyle = g; x.fillRect(0, 0, 128, 16);
    const tex = new T.CanvasTexture(cv);
    const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tex, color: '#ffffff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    m.visible = false; m.frustumCulled = false; m.renderOrder = 7; ctx.scene.add(m); c.own(m); FXO.smear = m;
    // the King's crush: one energy shell (a soft additive sphere with a wire lattice) that wraps the victim while it is squeezed; made once, recoloured per team
    const bg = new T.IcosahedronGeometry(1, 2), bm = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }), bw = new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, wireframe: true });
    const ball = new T.Mesh(bg, bm); ball.add(new T.Mesh(bg, bw)); ball.userData.wire = bw; ball.visible = false; ball.frustumCulled = false; ball.renderOrder = 8; ctx.scene.add(ball); c.own(ball); FXO.ball = ball;
    // the Black Bishop's black hole: an opaque black sphere, a billboarded additive spiral disc and a thin photon ring; one group, made once, scaled / recoloured by holeFx()
    const sc = document.createElement('canvas'); sc.width = sc.height = 256; const sx = sc.getContext('2d'); sx.translate(128, 128); sx.lineCap = 'round';
    for (let arm = 0; arm < 6; arm++) { sx.beginPath(); for (let i = 0; i <= 90; i++) { const t = i / 90, r = 30 + t * 96, an = arm * TAU / 6 + t * 3.4; i ? sx.lineTo(Math.cos(an) * r, Math.sin(an) * r) : sx.moveTo(Math.cos(an) * r, Math.sin(an) * r); } sx.strokeStyle = 'rgba(255,255,255,.5)'; sx.lineWidth = 5 + arm % 2 * 3; sx.stroke(); }
    sx.setTransform(1, 0, 0, 1, 0, 0); sx.globalCompositeOperation = 'destination-in'; const sg = sx.createRadialGradient(128, 128, 36, 128, 128, 128); sg.addColorStop(0, 'rgba(0,0,0,1)'); sg.addColorStop(.55, 'rgba(0,0,0,.8)'); sg.addColorStop(1, 'rgba(0,0,0,0)'); sx.fillStyle = sg; sx.fillRect(0, 0, 256, 256);
    const hole = new T.Group(), hCore = new T.Mesh(new T.SphereGeometry(1, 24, 16), new T.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 1 })), hSpin = new T.Mesh(new T.PlaneGeometry(4.6, 4.6), new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), color: '#ffffff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })), hRing = new T.Mesh(new T.TorusGeometry(1.14, .05, 8, 64), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
    hCore.renderOrder = 8; hSpin.renderOrder = 9; hRing.renderOrder = 9; hole.add(hCore, hSpin, hRing); hole.userData = { core: hCore, spin: hSpin, ring: hRing }; hole.visible = false; hole.frustumCulled = false; ctx.scene.add(hole); c.own(hole); FXO.hole = hole;
    // the Black Queen's dimensional rift: one tall additive gash (a vertical gradient strip, bright core), opened and closed by riftCleave(); the White Queen's solar ribbon: one additive arc swept through the victim
    const rc = document.createElement('canvas'); rc.width = 64; rc.height = 8; const rx = rc.getContext('2d'), rg = rx.createLinearGradient(0, 0, 64, 0); rg.addColorStop(0, 'rgba(255,255,255,0)'); rg.addColorStop(.38, 'rgba(255,255,255,.35)'); rg.addColorStop(.5, 'rgba(255,255,255,1)'); rg.addColorStop(.62, 'rgba(255,255,255,.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); rx.fillStyle = rg; rx.fillRect(0, 0, 64, 8);
    const rift = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(rc), color: '#ffffff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); rift.visible = false; rift.frustumCulled = false; rift.renderOrder = 8; ctx.scene.add(rift); c.own(rift); FXO.rift = rift;
    const rib = new T.Mesh(new T.TorusGeometry(1, .05, 6, 56, PI * 1.15), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false })); rib.visible = false; rib.frustumCulled = false; rib.renderOrder = 8; ctx.scene.add(rib); c.own(rib); FXO.ribbon = rib;
    const host = document.getElementById('stageBox') || document.body, el = document.createElement('div'); el.className = 'cx-call'; el.setAttribute('aria-live', 'polite'); host.appendChild(el); FXO.call = el;
    c.restore(() => { el.remove(); FXO.call = null; FXO.smear = null; FXO.ball = null; FXO.hole = null; FXO.rift = null; FXO.ribbon = null; clearTimeout(FXO.callT); });
  }
  function smear(A, from, k) {
    const m = FXO.smear; if (!m) return; const dx = A.pos.x - from.x, dz = A.pos.z - from.z, L = Math.hypot(dx, dz); if (L < .05 || k <= 0) { m.visible = false; return; }
    m.visible = true; m.position.set((A.pos.x + from.x) / 2, A.ch.hSq * .5 + (A.zx || 0), (A.pos.z + from.z) / 2); m.rotation.set(0, -Math.atan2(dz, dx), 0); m.scale.set(L, A.ch.hSq * .55, 1); m.material.opacity = k * .75; m.material.color.set(COL[A.team][0]).multiplyScalar(2.2);
  }
  function callout(A) {
    const el = FXO.call, D = beat(A); if (!el || !D.call) return; const key = A.team + A.type, i = (FXO.callIdx[key] = ((FXO.callIdx[key] == null ? Math.floor(Math.random() * D.call.length) : FXO.callIdx[key] + 1)) % D.call.length);
    el.textContent = D.call[i]; el.dataset.team = A.team; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); snd('callout', .5);
    clearTimeout(FXO.callT); FXO.callT = setTimeout(() => el.classList.remove('on'), 1500);
  }

  /* ================================ travel styles ================================ */
  async function travel(A, B, style) {
    const n = squares(A, B), per = SPEED[style] || .6, x0 = A.pos.x, z0 = A.pos.z; let lastStep = Math.floor((A.gait || 0) / PI);
    const steps = (gain, nm) => () => { const s = Math.floor((A.gait || 0) / PI); if (s !== lastStep) { lastStep = s; snd(nm || 'step', gain); if (style === 'stomp') { S.shake = Math.max(S.shake, .12); colFx(COL[A.team][0], () => X.ring(A.pos, A.team, .1, .7, .4, .05)); } } };
    if (style === 'glide' || style === 'hover') {
      snd('hover', .7); await chan(A, { hover: style === 'glide' ? 1 : .6, cReady: .25 }, .25);
      await go(A, B, per * n + .35, EZ.travel, () => { if (pool() && Math.random() < .35) { _a.set(A.pos.x, A.ch.hSq * .1 + .05, A.pos.z); pool().emit(_a, EMO[A.team]); } });
      await chan(A, { hover: 0, cReady: 0 }, .25);
    } else if (style === 'leap') {
      await chan(A, { cReady: .7 }, .16); snd('blink', .8); flashAt(A, .4);
      const h = .75 + .12 * n; await go(A, B, .38 + .1 * n, EZ.travel, p => { A.zx = Math.sin(p * PI) * h; A.cCast = Math.sin(p * PI) * .7; A.cReady = .7 * (1 - Math.sin(p * PI)); });
      A.zx = 0; A.cCast = 0; snd('land', .8); flashAt(A, .3); VG.SFX.dust(A.pos.clone().setY(.05), { n: 5, size: .4, life: .7, spread: .3, up: .2 }); await chan(A, { cReady: 0 }, .2);
    } else if (style === 'prowl') {
      await chan(A, { cReady: .6 }, .18); const h = .25 + .05 * n, st = steps(.5);
      await go(A, B, per * n + .2, EZ.travel, (p) => { A.zx = Math.abs(Math.sin(p * PI * (n + 1))) * h * .4 + Math.sin(p * PI) * h; st(); }); A.zx = 0; snd('land', .6); await chan(A, { cReady: 0 }, .22);
    } else if (style === 'sprint' || style === 'dash') {      // forward-leaning run (Pawn, Black Knight) or blink-dash (White Knight): the body pitches into the run, a neon smear and the faction motes trail behind
      const g = A.ch.group, from = A.pos.clone(), lean = style === 'dash' ? .42 : .34, st = steps(.5); let last = -1; g.rotation.order = 'YXZ';
      await chan(A, { cReady: .55 }, .1); if (style === 'dash') { snd('blink', .8); flashAt(A, .45); } else snd('dash', .5);
      await go(A, B, per * n + .12, style === 'dash' ? EZ.dash : EZ.travel, (p, raw) => {
        g.rotation.x = lean * Math.min(1, raw * 7) * (1 - ease.i(Math.max(0, (raw - .78) / .22))); smear(A, from, (style === 'dash' ? .8 : .5) * (1 - p * .5)); st();
        const k = Math.floor(raw * 16); if (k !== last && pool()) { last = k; _a.set(A.pos.x, A.ch.hSq * (.15 + Math.random() * .5), A.pos.z); pool().emit(_a, EMO[A.team]); }
      }); fadeSmear(A, from); g.rotation.x = 0; g.rotation.order = 'XYZ';
    } else {
      let last = -1; const from = A.pos.clone(), st = steps(style === 'skitter' ? .45 : style === 'stomp' ? 1 : .6, style === 'skitter' ? 'chitter' : style === 'stomp' ? 'stomp' : 'step');
      await go(A, B, per * n + .3, EZ.travel, (p, raw) => {
        st(); if (style === 'skitter') { smear(A, from, .4 * (1 - p * .6)); const k = Math.floor(raw * 18); if (k !== last && pool()) { last = k; _a.set(A.pos.x, A.ch.hSq * (.1 + Math.random() * .3), A.pos.z); pool().emit(_a, EMO[A.team]); } }
      }); if (style === 'skitter') fadeSmear(A, from);
    }
    if (style !== 'leap') await settle(A, B.x, B.z, B.x - x0, B.z - z0);   // spring rebound on arrival (the leap lands with its own squash)
  }
  function flashAt(A, s) { colFx(COL[A.team][1], () => { X.flash(body(A, .5), A.team, s * 2.2, .25); X.ring(A.pos, A.team, .1, .8 * s * 2, .35, .06); }); }

  async function playMove(A, B) {
    const D = beat(A); face(A, B); phase(0); await chan(A, { cReady: .35, glowK: .4 }, .22);
    phase(1); await travel(A, B, D.travel);
    phase(2); colFx(COL[A.team][0], () => X.ring(B, A.team, .15, 1.0, .45, .06)); snd('settle', .6);
    phase(3); await chan(A, { cReady: 0, glowK: 0 }, .3); reset(A);
  }

  /* ================================ strikes: each resolves at the moment of contact ================================ */
  const tipOf = A => A.ch.anchor('tip');
  function bolt(p0, p1, team, dur, w) { return new Promise(r => colFx(COL[team][0], () => X.bolt(p0, p1, team, dur, w, r))); }
  const STRIKE = {
    async glaive(A, V) { snd('slash', 1); const s = chan(A, { cWind: 0, cStrike: 1 }, .12, ease.i); await wait(.08); colFx(COL[A.team][0], () => X.slash(body(V, .6), A.team, 1.5, -.6, .3)); await s; },
    async twin(A, V) { snd('slash', .9); await chan(A, { cWind: 0, cStrike: 1 }, .1, ease.i); colFx(COL[A.team][0], () => X.slash(body(V, .6), A.team, 1.2, -.5, .25)); snd('slash', .8, .08); await chan(A, { cStrike: 0, cAlt: 1 }, .1, ease.i); colFx(COL[A.team][1], () => X.slash(body(V, .55), A.team, 1.2, 2.3, .25)); },
    async slam(A, V) { await chan(A, { cWind: 1 }, .1); const z = tween(.22, p => { A.zx = Math.sin(p * PI) * .35; }); await chan(A, { cWind: 0, cStrike: 1 }, .14, ease.i); await z; A.zx = 0; snd('heavy', 1); colFx(COL[A.team][0], () => { X.ring(V.pos, A.team, .2, 2.2, .6, .1); X.crack(V.pos, A.team, 1.3, 1.2); }); },
    // White Pawn, Spore-Net Snare: the glowing spore orb in the hand is thrown, bursts into a bioluminescent web that binds the victim and hoists it into the air, then the pulse-dart hits the net and it implodes
    // (the 'snare' finisher collapses the web with the victim inside and dissolves it into spores). The web is the shared energy shell (FXO.ball), a wire lattice with vines of arcs down to the board.
    async snare(A, V) {
      const team = A.team, c0 = COL[team][0], c1 = COL[team][1], ball = FXO.ball, H = V.ch.hSq, tip = tipOf(A), q0 = body(V, .5), vyaw = V.yaw || 0; let last = -1;
      const web = (x, y, z, r, o) => { if (!ball) return; ball.visible = true; ball.position.set(x, y, z); ball.scale.setScalar(r); ball.material.color.set(c1).multiplyScalar(1.5); ball.material.opacity = o * .22; ball.userData.wire.color.set(c0).multiplyScalar(2.2); ball.userData.wire.opacity = o * .9; ball.rotation.y += .06; ball.rotation.x += .03; };
      snd('charge', .8); await chan(A, { cWind: 0, cCast: 1, cReady: 0 }, .16, ease.o); snd('bolt', .9);
      colFx(c1, () => X.flash(tip, team, .8, .2)); _c.copy(tip); const ox = _c.x, oy = _c.y, oz = _c.z;
      await tween(.24, p => { const e = ease.i(p); web(lerp(ox, q0.x, e), lerp(oy, q0.y, e) + Math.sin(p * PI) * .12, lerp(oz, q0.z, e), .08 + .06 * e, 1); if (pool() && ((p * 14) | 0) !== last) { last = (p * 14) | 0; _c.set(lerp(ox, q0.x, e), lerp(oy, q0.y, e), lerp(oz, q0.z, e)); pool().emit(_c, EMO[team]); } }, ease.lin);
      snd('chrono', .9); S.shake = Math.max(S.shake, .15);
      colFx(c0, () => { X.flash(q0, team, 1.4, .3); X.ring(V.pos, team, .2, 1.6, .5, .07); for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; X.arcs(q0, _a.set(V.pos.x + Math.cos(a) * .7, .03, V.pos.z + Math.sin(a) * .7), team, .55); } });
      last = -1; const LIFT = .5 + H * .2;
      await tween(.6, (p, raw) => { const e = ease.o(p); V.zx = LIFT * e; V.cHit = .8 * e; V.yaw = vyaw + e * 1.2; V.yawT = V.yaw; web(V.pos.x, V.zx + H * .5, V.pos.z, H * (.14 + .5 * e), 1);
        const k = Math.floor(raw * 8); if (k !== last) { last = k; _c.set(V.pos.x, V.zx + H * .5, V.pos.z); colFx(COL[team][k % 2], () => X.ring(_c, team, .9 - .3 * e, .1, .35, .05)); if (pool()) pool().emit(_c, EMO[team]); } }, ease.lin);
      await wait(.12); snd('bolt', 1); const q1 = body(V, .5); q1.y += V.zx; face(A, V.pos); await chan(A, { cCast: 1, cStrike: 0 }, .05);
      await bolt(tipOf(A), q1, team, .14, .06); web(V.pos.x, V.zx + H * .5, V.pos.z, H * .64, 1);
    },
    // Black Pawn, Corrosive Swarm Burst: it leaps onto the target, jaws open, and injects hot-magenta corrosive plasma that eats into it (the victim shudders and sheds sparks); the finisher fractures it into dark dust
    async swarm(A, V) {
      const team = A.team, c0 = COL[team][0], c1 = COL[team][1], p0 = A.pos.clone(), t = adj(A, V.pos, .34), g = A.ch.group, vx = V.pos.x, vz = V.pos.z; let last = -1; g.rotation.order = 'YXZ'; snd('chitter', 1);
      await tween(.2, p => { A.pos.x = lerp(p0.x, t.x, p); A.pos.z = lerp(p0.z, t.z, p); A.zx = Math.sin(p * PI) * .3; A.cWind = 1 - p; A.cStrike = p; g.rotation.x = .45 * Math.sin(p * PI); }, ease.io); A.zx = 0; g.rotation.x = 0;
      snd('beam', .9); const tip = tipOf(A), q = body(V, .45); colFx(c0, () => { X.beam(tip, q, team, .5, .09); X.arcs(tip, q, team, .5); X.flash(tip, team, .8, .22); X.scorch(V.pos, team, .6, 1.3); });
      await tween(.42, (p, raw) => { const sh = Math.sin(raw * 90) * .03 * (.4 + p); V.pos.x = vx + sh; V.pos.z = vz - sh * .6; V.cHit = .9 * p; const k = Math.floor(raw * 10); if (k !== last) { last = k; if (pool()) { pool().emit(q, EMO[team]); pool().emit(q, EMO[team]); } colFx(COL[team][k % 2], () => X.sparks(q, 4, team, 2.2, .35, .05, { g: 2 })); } }, ease.lin);
      V.pos.x = vx; V.pos.z = vz; g.rotation.order = 'XYZ';
    },
    // Black Queen, Dimensional Rift Cleave: a three-cut combo at speed; the rift itself opens in the finisher (riftCleave) and swallows the victim
    async rift(A, V) {
      snd('slash', 1); await chan(A, { cWind: 0, cStrike: 1 }, .09, ease.i); colFx(COL[A.team][0], () => X.slash(body(V, .6), A.team, 1.4, -.6, .22));
      snd('slash', .9, .05); await chan(A, { cStrike: 0, cAlt: 1 }, .09, ease.i); colFx(COL[A.team][1], () => X.slash(body(V, .55), A.team, 1.4, 2.3, .22));
      snd('slash', .9, .05); await chan(A, { cAlt: 0, cStrike: 1 }, .09, ease.i); colFx(COL[A.team][0], () => X.slash(body(V, .5), A.team, 1.6, .9, .25)); await wait(.04);
    },
    // White Queen, Solar-Ribbon Cleave: the glaive sweeps; a gold-and-mint ribbon of light arcs through the victim (ribbonSweep) and a second crescent follows
    async ribbon(A, V) {
      snd('slash', 1); const s = chan(A, { cWind: 0, cStrike: 1 }, .14, ease.i); await wait(.06); ribbonSweep(A, V, -.7); colFx(COL[A.team][0], () => X.slash(body(V, .6), A.team, 1.7, -.6, .3)); await s;
      snd('slash', .8, .03); colFx('#ffe9a0', () => X.slash(body(V, .5), A.team, 1.4, 1.1, .28));
    },
    async bite(A, V) { snd('chitter', .8); await chan(A, { cWind: 0, cStrike: 1 }, .1, ease.i); colFx(COL[A.team][0], () => X.slash(body(V, .4), A.team, .9, .2, .22)); },
    // Black Knight, Rift Shred: the sprint ends on top of the victim and every limb goes to work: the claws and the scythe-limbs cut in rapid alternation (eight cuts, each with its own crescent, sparks and a flinch of the victim), then both blade pairs cross in one wide X
    async shred(A, V) {
      const team = A.team, ang = [-.7, 2.3, .9, -1.4, 1.9, .3, -2.1, 1.2]; A.zx = 0;
      for (let i = 0; i < 8; i++) {
        const c = chan(A, i % 2 ? { cStrike: 0, cAlt: 1, cWind: 0 } : { cStrike: 1, cAlt: 0, cWind: 0 }, .075, ease.i); snd('slash', .7 + .03 * i);
        await wait(.04); const q = body(V, .3 + Math.random() * .3); q.x += (Math.random() - .5) * .25; q.z += (Math.random() - .5) * .25;
        colFx(COL[team][i % 2], () => { X.slash(q, team, .72 + .05 * i, ang[i], .2); X.sparks(q, 4, team, 2.2, .35, .05, { white: true, g: 3 }); }); chan(V, { cHit: .45 + .3 * (i % 2) }, .05, ease.o); await c;
      }
      snd('slash', 1.1); await chan(A, { cStrike: 1, cAlt: 1 }, .09, ease.i);
      colFx(COL[team][0], () => { X.slash(body(V, .6), team, 1.35, -.75, .3); X.slash(body(V, .55), team, 1.35, .75 + PI / 2, .3); X.sparks(body(V, .5), 10, team, 3.5, .5, .06, { white: true, g: 3 }); });
    },
    async pounce(A, V) { const p0 = A.pos.clone(), t = adj(A, V.pos, .55); snd('dash', .9); await tween(.22, p => { A.pos.x = lerp(p0.x, t.x, p); A.pos.z = lerp(p0.z, t.z, p); A.zx = Math.sin(p * PI) * .55; A.cWind = 1 - p; A.cStrike = p; }, ease.io); A.zx = 0; colFx(COL[A.team][0], () => { X.slash(body(V, .6), A.team, 1.3, -.7, .28); X.slash(body(V, .5), A.team, 1.1, .9, .28); }); },
    async bolt(A, V) { await chan(A, { cWind: 0, cStrike: 1 }, .08, ease.i); snd('bolt', .9); const p = tipOf(A); colFx(COL[A.team][1], () => X.flash(p, A.team, .8, .15)); await bolt(p, body(V, .55), A.team, .16, .07); },
    async beam(A, V) { await chan(A, { cWind: 0, cStrike: 1 }, .14, ease.i); snd('beam', 1); const p = tipOf(A), q = body(V, .55); colFx(COL[A.team][0], () => { X.beam(p, q, A.team, .45, .12); X.arcs(p, q, A.team, .4); }); await wait(.16); },
    async tendril(A, V) { await chan(A, { cWind: 0, cStrike: 1 }, .14, ease.i); snd('beam', .9); const q = body(V, .55); const L = A.ch.anchor('chest'); colFx(COL[A.team][1], () => X.arcs(L, q, A.team, .5)); colFx(COL[A.team][0], () => X.beam(tipOf(A), q, A.team, .4, .08)); await wait(.18); },
    // BISHOPS: one hand points and the orbs leave their orbit, fly to the victim and revolve around it (cOrb flies them out, orbSwirl whirls them about the point orbReach / orbY, orbRad is the circle's radius).
    // The two factions then part ways: the White Bishop's four spore-prisms close in and the victim is ground to fine dust (finisher 'vortex'); the Black Bishop's two void orbs open a black hole on the
    // victim and pull it in on a tightening spiral (finisher 'orbs' collapses the hole).
    async orbs(A, V) {
      const team = A.team, q = body(V, .55), cx = V.pos.x, cz = V.pos.z, r0 = .66, y0 = V.yaw || 0, g = V.ch.group, H = V.ch.hSq; A.orbReach = Math.max(.6, A.pos.distanceTo(V.pos)); A.orbY = q.y; A.orbRad = r0; snd('charge', .6);
      await chan(A, { cWind: 0, cCast: 1 }, .22, ease.o); snd('beam', .8); colFx(COL[team][1], () => X.flash(A.ch.anchor('hand'), team, .6, .14));
      await Promise.all([chan(A, { cOrb: 1, orbSwirl: 1 }, .55, ease.io), chan(V, { cReady: .6 }, .4)]);      // the orbs circle the victim
      snd('chrono', .9); const hole = FXO.hole; _c.copy(q); let lastR = -1;
      colFx(COL[team][1], () => { X.flash(_c, team, 1.0, .25); X.ring(_c, team, 1.2, .1, .5, .07); });
      if (hole) { hole.visible = true; hole.position.copy(_c); hole.userData.core.material.opacity = 1; hole.userData.spin.material.color.set(COL[team][0]).multiplyScalar(2.6); hole.userData.ring.material.color.set(COL[team][1]).multiplyScalar(2.4); }
      const hFx = (e, f) => { if (!hole) return; holeAt(hole, cx, q.y, cz); hole.scale.setScalar(Math.max(.001, f)); hole.userData.spin.material.opacity = .85 * Math.min(1, e * 3); hole.userData.ring.material.opacity = .9 * Math.min(1, e * 3); hole.userData.spin.rotation.z -= .09; };
      // the hole grows behind the victim while it is dragged round and in
      await tween(1.25, (p, raw) => {
        const e = ease.io(p), r = .62 * (1 - .93 * e), th = e * PI * 3.4; A.orbRad = r0 * (1 - .8 * e); hFx(Math.min(1, p * 1.6), .1 + .38 * ease.o(Math.min(1, p * 1.4)));
        V.pos.x = cx + Math.cos(th) * r * (1 - e); V.pos.z = cz + Math.sin(th) * r * (1 - e); V.zx = .18 * Math.sin(Math.min(1, p * 1.5) * PI * .5); V.yaw = y0 + e * PI * 8; V.yawT = V.yaw; V.cHit = .6 * e; if (g) g.scale.setScalar(1 - .88 * e * e);
        const k = Math.floor(raw * 8); if (k !== lastR) { lastR = k; _a.set(V.pos.x, q.y, V.pos.z); colFx(COL[team][k % 2], () => X.ring(_c, team, 1.0 - .8 * e, .05, .3, .05)); if (pool()) pool().emit(_a, EMO[team]); }
      }, ease.lin);
      if (g) g.scale.setScalar(.12); V.pos.x = cx; V.pos.z = cz;
    },
    async vortex(A, V) {
      const team = A.team, q = body(V, .55), r0 = .62, H = V.ch.hSq, y0 = V.yaw || 0; A.orbReach = Math.max(.6, A.pos.distanceTo(V.pos)); A.orbY = q.y; A.orbRad = r0; snd('charge', .7);
      await chan(A, { cWind: 0, cCast: 1 }, .22, ease.o); snd('chrono', .8);
      await Promise.all([chan(A, { cOrb: 1, orbSwirl: 1 }, .55, ease.io), chan(V, { cReady: .5 }, .4)]);      // the four prisms circle the victim
      colFx(COL[team][1], () => { X.flash(q, team, .8, .22); X.ring(V.pos, team, 1.3, .1, .6, .08); }); let lastR = -1;
      // they tighten and speed up; the victim is held in the air, trembling, as its surface starts to crack with light
      await tween(1.1, (p, raw) => {
        const e = ease.io(p); A.orbRad = r0 * (1 - .7 * e); V.zx = .22 * Math.sin(Math.min(1, p * 1.4) * PI * .5); V.cHit = .55 * e; V.yaw = y0 + Math.sin(raw * 38) * .05 * e; V.yawT = V.yaw; if (V.ch.dissolve && p > .55) V.ch.dissolve((p - .55) / .45 * .22, AFT[V.team].base);
        const k = Math.floor(raw * 8); if (k !== lastR) { lastR = k; _c.set(V.pos.x, q.y, V.pos.z); colFx(COL[team][k % 2], () => X.ring(_c, team, 1.0 - .7 * e, .05, .3, .05)); if (pool()) pool().emit(_c, EMO[team]); }
      }, ease.lin);
    },
    // Rooks, "Iron Man" kill: boots and back vents ignite and lift the body, it pitches forward and flies at the target along an angled line with both open palms thrust ahead, then both palms fire
    // faction-coloured heat rays into the victim (the impact / dissolve that follows scatters it as dust). playCap then calls rocketLand() to bring the attacker down on the victim's square.
    async rocket(A, V) {
      const team = A.team, g = A.ch.group, sx = A.pos.x, sz = A.pos.z, dx = V.pos.x - sx, dz = V.pos.z - sz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, fly = Math.max(0, d - 2.1), q = body(V, .6);
      g.rotation.order = 'YXZ'; snd('charge', .9);
      colFx(COL[team][1], () => { X.ring(A.pos, team, .15, 1.2, .45, .08); X.flash(A.pos, team, 1.2, .25); });
      await Promise.all([chan(A, { cWind: 0, cThr: 1, cReady: .2 }, .3, ease.o), tween(.34, p => { A.zx = .4 * ease.o(p); })]);      // ignition + lift-off
      S.shake = Math.max(S.shake, .22); snd('dash', 1); VG.SFX.dust(A.pos.clone().setY(.05), { n: 7, size: .45, life: .7, spread: .45, up: .2 });
      const cast = chan(A, { cCast: 1, cReady: 0 }, .3, ease.o), T = .3 + fly * .12; let last = -1;
      await tween(T, (p, raw) => {      // angled flight: pitched forward about the feet, climbing a little, trailing a flame wash
        const e = ease.io(p); A.pos.x = sx + ux * fly * e; A.pos.z = sz + uz * fly * e; A.zx = .4 + .22 * Math.sin(Math.min(1, p * 1.4) * PI * .5); g.rotation.x = .85 * ease.o(Math.min(1, raw * 2.5));
        const k = Math.floor(raw * 14); if (k !== last && pool()) { last = k; _a.set(A.pos.x - ux * .5, A.zx + .15, A.pos.z - uz * .5); pool().emit(_a, EMO[team]); }
      }, ease.lin); await cast;
      face(A, V.pos); snd('beam', 1.1); S.shake = Math.max(S.shake, .3);
      const pL = A.ch.anchor('palmL'), pR = A.ch.anchor('palmR'), qL = q.clone().add(v3(-.07, .04, 0)), qR = q.clone().add(v3(.07, -.04, 0));
      colFx(COL[team][0], () => { X.beam(pL, qL, team, .55, .13); X.beam(pR, qR, team, .55, .13); X.arcs(pL, qL, team, .35); X.arcs(pR, qR, team, .35); X.flash(pL, team, .7, .18); X.flash(pR, team, .7, .18); });
      await wait(.2);
    },
    // Kings: telekinetic crush. The scepter locks on and lifts the victim into the air, the King bends over it and squeezes it into a tight spinning ball inside an energy shell, then lets it fall;
    // it hits the board and playCap's finisher (the 'crush' variant) implodes it. Every channel the victim's rig reads is restored by removeActor, so nothing else needs cleaning up.
    async crush(A, V) {
      const team = A.team, g = V.ch.group, H = V.ch.hSq, y0 = V.yaw || 0, ball = FXO.ball, LIFT = 1.1 + H * .25, c0 = COL[team][0], c1 = COL[team][1]; let last = -1;
      // the scepter moves ~1.3 m while the cast pose blends in, so every effect reads the live tip (a fresh world position per call) instead of a snapshot; aimed at the victim's current centre, which rises during the lift
      const tipNow = () => tipOf(A), vc = f => V.pos.clone().add(v3(0, V.zx + H * f, 0));
      const shell = (cy, r, o) => { if (!ball) return; ball.visible = true; ball.position.set(V.pos.x, cy, V.pos.z); ball.scale.setScalar(r); ball.material.color.set(c1).multiplyScalar(1.4); ball.material.opacity = o * .35; ball.userData.wire.color.set(c0).multiplyScalar(2); ball.userData.wire.opacity = o * .8; ball.rotation.y += .12; ball.rotation.x += .07; };
      snd('charge', .8); await chan(A, { cWind: 0, cCast: 1, cReady: 0 }, .32, ease.o); snd('chrono', 1);
      { const t0 = tipNow(), q0 = vc(.5); snd('bolt', .9); colFx(c0, () => { X.beam(t0, q0, team, .45, .1); X.arcs(t0, q0, team, .45); X.flash(t0, team, .9, .2); X.ring(V.pos, team, 1.3, .2, .5, .07); }); bolt(t0, q0, team, .22, .08); }
      // 1. LIFT: the victim rises off the board, turning slowly, wrapped in rings that climb with it
      await tween(.85, (p, raw) => {
        const e = ease.io(p); V.zx = LIFT * e; V.yaw = y0 + e * PI * 1.6; V.yawT = V.yaw; V.cHit = .7 * e; if (g) g.rotation.x = -.35 * Math.sin(p * PI);
        const k = Math.floor(raw * 7); if (k !== last) { last = k; _c.set(V.pos.x, V.zx + H * .1, V.pos.z); colFx(COL[team][k % 2], () => X.ring(_c, team, 1.0 - .3 * e, .15, .42, .05)); if (pool()) pool().emit(_c, EMO[team]); if (k % 2 === 0) { const t1 = tipNow(), q1 = vc(.5); snd('bolt', .35); bolt(t1, q1, team, .16, .05); colFx(c0, () => X.flash(t1, team, .45, .1)); } }
      }, ease.lin);
      // 2. SQUEEZE: the King bends over it, both hands closing; the victim is compressed into a ball, spinning faster, inside the shell
      snd('heavy', .9); S.shake = Math.max(S.shake, .22); const sq = chan(A, { cCast: .35, cStrike: 1 }, .9, ease.io), cy0 = LIFT + H * .5; last = -1;
      await tween(1.0, (p, raw) => {
        const e = ease.io(p), s = 1 - .7 * e, sp = e * e * PI * 11; V.yaw = y0 + PI * 1.6 + sp; V.yawT = V.yaw; if (g) { g.scale.set(s * (1 + .12 * e), s * (1 - .1 * e), s * (1 + .12 * e)); g.rotation.x = -.35 * (1 - e); } V.zx = LIFT + H * .5 * (1 - s) + .06 * Math.sin(raw * 30) * e;
        shell(V.zx + H * .5 * s, H * (.62 - .3 * e), .3 + .7 * e);
        const k = Math.floor(raw * 9); if (k !== last) { last = k; _c.set(V.pos.x, V.zx + H * .5 * s, V.pos.z); colFx(COL[team][k % 2], () => X.ring(_c, team, 1.0 - .8 * e, .05, .3, .05)); if (pool()) pool().emit(_c, EMO[team]); if (k % 3 === 0) { const t2 = tipNow(), q2 = _c.clone(); colFx(c0, () => X.arcs(t2, q2, team, .22)); bolt(t2, q2, team, .14, .05); } }
      }, ease.lin); await sq; snd('boom', .7);
      colFx(c1, () => { X.flash(_c, team, 1.2, .25); X.sparks(_c, 10, team, 3, .4, .05, { white: true, g: 1 }); });
      // 3. DROP: the ball falls (gravity), hits the board and bounces once; the shell flares and holds its shape for the finisher
      await wait(.12); const z0 = V.zx, s1 = g ? g.scale.y : .3; await tween(.4, p => { V.zx = z0 * (1 - p * p); shell(V.zx + H * .5 * s1, H * .32, 1); }, ease.lin);
      V.zx = 0; snd('land', 1); snd('stomp', .9); S.shake = Math.max(S.shake, .55);
      colFx(c0, () => { X.ring(V.pos, team, .2, 2.4, .6, .1); X.ring(V.pos, team, .1, 1.5, .45, .06, true); X.crack(V.pos, team, 1.2, 1.0); }); VG.SFX.dust(V.pos.clone().setY(.05), { n: 9, size: .5, life: .8, spread: .5, up: .25 });
      await tween(.22, p => { V.zx = Math.sin(p * PI) * .18; shell(V.zx + H * .5 * s1, H * .32, 1); }, ease.lin); V.zx = 0; shell(H * .5 * s1, H * .32, 1);
    },
    async chrono(A, V) { await chan(A, { cWind: 0, cStrike: 1, cCast: .5 }, .16, ease.i); snd('chrono', 1); const q = body(V, .5); colFx(COL[A.team][1], () => { X.ring(V.pos, A.team, 1.4, .2, .45, .08); X.ring(V.pos, A.team, 1.8, .3, .5, .05, true); }); await wait(.2); colFx(COL[A.team][0], () => X.beam(tipOf(A), q, A.team, .35, .1)); },
    async singularity(A, V) { snd('heavy', .6); const q = body(V, .5), p0 = V.pos.clone(), c = A.ch.anchor('tip'); colFx(COL[A.team][1], () => X.arcs(c, q, A.team, .4)); await Promise.all([chan(A, { cWind: 0, cStrike: 1 }, .2, ease.i), tween(.2, p => { V.pos.x = lerp(p0.x, (p0.x + A.pos.x) / 2, p * .25); V.pos.z = lerp(p0.z, (p0.z + A.pos.z) / 2, p * .25); })]); snd('heavy', 1); colFx(COL[A.team][0], () => X.ring(V.pos, A.team, .2, 2.0, .6, .12)); },
    async rings(A, V) { await chan(A, { cWind: 0, cStrike: 1 }, .12, ease.i); const q = body(V, .55), p = tipOf(A); snd('bolt', .8); const a = bolt(p, q, A.team, .2, .06); await wait(.06); snd('bolt', .7); bolt(A.ch.anchor('hand'), q, A.team, .18, .05); await wait(.05); snd('bolt', .7); bolt(A.ch.anchor('head'), q, A.team, .16, .05); await a; },
    async void(A, V) { await chan(A, { cWind: 0, cStrike: 1 }, .14, ease.i); snd('beam', 1.1); const q = body(V, .55); colFx(COL[A.team][0], () => { X.beam(tipOf(A), q, A.team, .5, .14); X.scorch(V.pos, A.team, .8, 1.4); }); await wait(.18); }
  };

  // the rift: a tall gash (vertical strip, tilted) at the victim, opened in .18 s, held while the victim is swallowed, then closed. One mesh, no allocation per frame.
  // the black hole sits just BEHIND the victim (along the camera ray) and faces the camera, so the victim stays visible while it is dragged into it
  function holeAt(h, x, y, z) { _b.set(x, y, z).sub(X.camera.position).normalize(); h.position.set(x + _b.x * .55, y + _b.y * .55, z + _b.z * .55); h.quaternion.copy(X.camera.quaternion); }
  function riftCleave(V, A, dur) {
    const m = FXO.rift; if (!m) return; const team = A.team, H = V.ch.hSq, cam = X.camera, x = V.pos.x, z = V.pos.z, tilt = -.55; m.visible = true; m.material.color.set(COL[team][0]).multiplyScalar(2.4);
    snd('chrono', .9); colFx(COL[team][1], () => X.ring(V.pos, team, 1.2, .1, .5, .06));
    return tween(dur, (p, raw) => { const op = Math.min(1, raw * dur / .15), cl = 1 - ease.i(Math.max(0, (p - .72) / .28)); m.position.set(x, H * .55, z); m.quaternion.copy(cam.quaternion); m.rotateZ(tilt); m.scale.set(.14 + .5 * ease.o(Math.min(1, raw * dur / .3)) * cl, H * 2.4 * ease.o(Math.min(1, raw * dur / .18)) * cl + .001, 1); m.material.opacity = op * cl; }, ease.lin).then(() => { m.visible = false; });
  }
  function ribbonSweep(A, V, ang) {
    const m = FXO.ribbon; if (!m) return; const q = body(V, .55), cam = X.camera, c0 = COL[A.team][0]; m.visible = true; m.material.color.set('#ffe9a0').lerp(_b.set(c0), .45).multiplyScalar(2.6);
    tween(.34, (p, raw) => { m.position.copy(q); m.quaternion.copy(cam.quaternion); m.rotateZ(ang - 1.1 + 2.4 * ease.o(Math.min(1, raw * 1.4))); m.scale.setScalar(.9 + .8 * ease.o(p)); m.material.opacity = Math.min(1, raw * 6) * (1 - ease.i(Math.max(0, (p - .5) / .5))); }, ease.lin).then(() => { m.visible = false; });
  }
  function backOff(A, V) {      // the Pawn recoils from the victim while it fractures
    const d = _b.copy(A.pos).sub(V.pos).setY(0); if (d.lengthSq() < 1e-6) return Promise.resolve(); d.normalize(); const x0 = A.pos.x, z0 = A.pos.z, dx = d.x * .5, dz = d.z * .5;
    snd('chitter', .6); return tween(.4, p => { A.pos.x = x0 + dx * ease.o(p); A.pos.z = z0 + dz * ease.o(p); A.zx = Math.sin(p * PI) * .08; }, ease.lin).then(() => { A.zx = 0; });
  }

  /* ================================ the capture ================================ */
  const PRE = {}, TOT = {   // per capture kind: seconds the dash + strike took last time (the voice hold is timed from it); TOT: seconds from the cue to the hit, which a line shorter than it waits out
    vortex: 7.4, orbs: 7.8, crush: 9.3, snare: 4.7, ribbon: 2.6 };   // seeded with measured values (one square, showcase distance) so even the FIRST capture of these kinds lands the line on the hit; every capture then replaces its own
  async function playCap(A, V, B) {
    const D = beat(A), team = A.team, col = COL[team][0];
    // VOICE: the piece's recorded one-liner starts with the anticipation (audio_cosmos.js voice.cue); its strike beat sets how long the wind-up is held so the last word lands on the hit-stop
    const VO = VG.audioC && VG.audioC.voice, tCue = performance.now(), cueP = VO ? VO.cue(A, 2, TOT[D.kind] || 0) : null, sinceCue = () => (performance.now() - tCue) / 1000;
    // ANTICIPATION
    phase(0); face(A, V.pos); face(V, A.pos); const back = camPush(A, V, D.kind === 'rocket' || D.kind === 'crush' || D.kind === 'snare' ? .95 : .62, D.kind === 'crush' || D.kind === 'snare'); snd('charge', .9);
    colFx(col, () => X.lock(V.pos, team, D.antic + D.dash + .2));
    await chan(A, { cReady: 1, glowK: .7 }, D.antic * .45, EZ.anticip);
    await Promise.all([chan(A, { cWind: 1, glowK: 1.3 }, D.antic * .55, ease.io), chan(V, { cReady: .5 }, D.antic * .5)]);
    const strikeIn = cueP ? await Promise.race([cueP, new Promise(r => setTimeout(() => r(0), 2500))]).catch(() => 0) : 0;                       // seconds from the cue to the strike beat of the line (0 = no voice for this piece)
    const tH0 = performance.now(); for (let i = 0; i < 90 && strikeIn - sinceCue() > (PRE[D.kind] || (TOT[D.kind] ? Math.max(.5, TOT[D.kind] - D.antic / (S.ts || 1)) : 1.5 / (S.ts || 1))) + .05; i++) await wait(.04); const heldS = (performance.now() - tH0) / 1000;   // hold the wind-up (glow breathing, camera pushed in) until the dash + strike (PRE: how long that took last time, 1.5 s the first time) will land on the last word
    // DASH_STRIKE
    phase(1); const tDash = performance.now(); const dist = A.pos.distanceTo(V.pos);
    if (dist > D.reach + .15) {
      const stand = adj(A, V.pos, D.reach), from = A.pos.clone(), g = A.ch.group, lean = D.kind === 'swarm' ? .5 : (D.travel === 'hover' || D.travel === 'glide') ? .05 : .38, blink = D.travel === 'dash' || D.travel === 'sprint' && A.type === 'knight'; snd('dash', 1); g.rotation.order = 'YXZ'; if (blink) flashAt(A, .5);
      await go(A, stand, D.dash, EZ.dash, (p, raw) => { g.rotation.x = lean * Math.min(1, raw * 6); smear(A, from, 1 - p * .3); if (pool() && p > .1) { _a.set(A.pos.x, A.ch.hSq * .45, A.pos.z); pool().emit(_a, EMO[team]); } if (D.kind === 'snare') orbAt(A); });
      fadeSmear(A, from); face(A, V.pos); if (D.kind !== 'swarm') { g.rotation.x = 0; g.rotation.order = 'XYZ'; }
    }
    try { await STRIKE[D.kind](A, V); } catch (e) { console.error('[cosmos] strike failed, finishing anyway', e); }      // a failed strike must not stall the sequence: the hit, the dissolve and the settle still run
    PRE[D.kind] = (performance.now() - tDash) / 1000; TOT[D.kind] = sinceCue() - heldS;   // TOT: cue -> hit without any hold; a line shorter than that is delayed next time so its last word lands on the hit
    { const left = strikeIn - sinceCue(); if (left > .05 && left < 2.6) await wait(left * (S.ts || 1)); }   // (the strike was a touch early: top up so the last word lands ON the hit)
    // HIT_STOP: the freeze frame on contact
    if (D.kind === 'swarm') { A.ch.group.rotation.x = 0; A.ch.group.rotation.order = 'XYZ'; }
    phase(2); S.hs = HIT_STOP; if (VG.audioC) VG.audioC.hit(D.hs > 100 ? 1.15 : .8); S.shake = Math.max(S.shake, D.hs > 100 ? .5 : .35); const c = body(V, .55); snd('impact', 1); snd(D.hs > 100 ? 'boom' : 'zap', .8, .02);
    colFx(col, () => { X.flash(c, team, 2.2, .3, true); X.ring(V.pos, team, .2, 1.6, .5, .1); X.sparks(c, 14, team, 4, .5, .07, { white: true, g: 3 }); }); if (pool()) pool().emit(c, BURST[team]);
    if (!(VO && VO.impact(A))) callout(A); A.glowK = 2;   // a voiced finisher shows its caption card instead of the callout badge
    // FINISHER_DISSOLVE: the victim reels and dissolves; the attacker settles and takes the square
    phase(3);
    const fall = finisher(V, A, D.diss); if (D.kind === 'rift') riftCleave(V, A, D.diss * .9);
    await Promise.all([chan(A, { cStrike: 0, cAlt: 0, cWind: 0, cCast: 0, cReady: .4, glowK: .3, cOrb: 0, orbSwirl: 0 }, D.kind === 'orbs' || D.kind === 'vortex' ? .9 : .45), wait(.3), D.kind === 'swarm' ? backOff(A, V) : null]);
    back(); if (D.kind === 'rocket') await rocketLand(A, B); else await travel(A, B, D.travel === 'leap' || D.travel === 'prowl' || D.travel === 'dash' ? 'sprint' : D.travel);
    await chan(A, { cReady: 0, glowK: 0 }, .25); await fall; reset(A);
  }
  async function rocketLand(A, B) {      // the Rook comes down on the victim's square: a heavy touchdown, then the thrusters cut
    const g = A.ch.group, z0 = A.zx || 0, r0 = g.rotation.x, team = A.team; snd('dash', .8);
    await Promise.all([go(A, B, .55, EZ.travel, p => { A.zx = z0 * (1 - p * p); g.rotation.x = r0 * (1 - ease.io(p)); }), chan(A, { cCast: 0, cReady: .3, cThr: .6 }, .5, ease.io)]);
    A.zx = 0; g.rotation.x = 0; snd('land', 1); snd('stomp', .8); S.shake = Math.max(S.shake, .4);
    colFx(COL[team][0], () => { X.ring(A.pos, team, .2, 2.0, .55, .09); X.crack(A.pos, team, 1.1, 1.0); }); VG.SFX.dust(A.pos.clone().setY(.05), { n: 9, size: .55, life: .9, spread: .55, up: .25 });
    await chan(A, { cThr: 0, cReady: 0 }, .3); g.rotation.order = 'XYZ';
  }
  function orbAt(A) { const b = FXO.ball; if (!b) return; const t = tipOf(A); b.visible = true; b.position.copy(t); b.scale.setScalar(.09); b.material.color.set(COL[A.team][1]).multiplyScalar(1.6); b.material.opacity = .5; b.userData.wire.color.set(COL[A.team][0]).multiplyScalar(2.2); b.userData.wire.opacity = .9; b.rotation.y += .2; }      // the Scout's spore orb in the sprinting hand
  function fadeSmear(A, from) { const m = FXO.smear; if (!m) return; const o0 = m.material.opacity; tween(.18, p => { m.material.opacity = o0 * (1 - p); }).then(() => { m.visible = false; }); }

  // Aftermath: the victim burns away in smooth noise (cosmos_rigs DISS_*) while fine embers rise off the burn front, faction-tinted wisps drift up and a few thin streaks climb;
  // a soft ground shockwave and a scorch mark open under it. White = cyan-sapphire (#5aa2ff), Black = crimson-magenta (#ff1a53).
  const AFT = { white: { base: '#5aa2ff', hot: '#d6ecff', deep: '#1a6bff' }, black: { base: '#ff1a53', hot: '#ffd3df', deep: '#b0003a' } }, ASH = {};
  ['white', 'black'].forEach(t => { const a = AFT[t]; ASH[t] = { n: 3, cols: [a.hot, a.base, '#ffffff', a.deep], spread: .5, up: .5, life: 2.0, size: .03, g: -.3, r: .28, k: 1.7 }; });
  function ashAt(V, team, H, p, st) {
    if (!pool()) return; const y = Math.max(.05, H * (1 - p) * (.55 + Math.random() * .5) + .05); _c.set(V.pos.x + (Math.random() - .5) * .38, y, V.pos.z + (Math.random() - .5) * .38); pool().emit(_c, ASH[team]);
    if (!(st.n++ % 3)) VG.SFX.dust(_c, { n: 1, size: .55, life: 2.0, spread: .22, up: .45, col: AFT[team].base });
    if (!(st.n % 5)) colFx(AFT[team].base, () => X.sparks(_c, 2, team, 1.3, .9, .045, { g: -.8 }));
  }
  // White Bishop aftermath: fine cosmic dust, many tiny pale motes that drift outward and settle slowly (no embers, no wisps)
  const DUSTA = {}; ['white', 'black'].forEach(t => { DUSTA[t] = { n: 6, cols: ['#ffffff', '#dbe8fb', AFT[t].base, '#9fb4cf'], spread: 1.4, up: .3, life: 2.8, size: .016, g: .1, r: .3, k: 1.2 }; });
  function dustAt(V, team, H, p, st) {
    if (!pool()) return; const y = Math.max(.05, H * (1 - p) * (.3 + Math.random() * .7) + .05); _c.set(V.pos.x + (Math.random() - .5) * .4, y, V.pos.z + (Math.random() - .5) * .4); pool().emit(_c, DUSTA[team]);
    if (!(st.n++ % 2)) VG.SFX.dust(_c, { n: 1, size: .5, life: 2.4, spread: .55, up: .12, col: '#cfdcf0' });
  }
  function shock(V, team) { colFx(AFT[team].base, () => { X.ring(V.pos, team, .15, 2.0, .9, .05); X.ring(V.pos, team, .1, 1.3, .7, .03, true); X.scorch(V.pos, team, 1.0, 2.2); }); }
  // the victim: snaps back (cHit), slides, tilts, then dissolves in noise with motes rising; removed when gone
  const DUST = { white: { n: 9, cols: ['#ffffff', COL.white[0], COL.white[1]], spread: 2.4, up: .9, life: 1.4, size: .075, g: -.25, r: .3 }, black: { n: 9, cols: ['#ffffff', COL.black[0], COL.black[1]], spread: 2.4, up: .9, life: 1.4, size: .075, g: -.25, r: .3 } };
  async function finisher(V, A, dur) {
    if (!V || V.dead) return; const kind = beat(A).kind, heavy = kind === 'rocket' || kind === 'swarm' || kind === 'rift' || kind === 'ribbon' || kind === 'shred', crush = kind === 'crush' || kind === 'snare', dark = kind === 'swarm' || kind === 'rift' || kind === 'shred'; const d = _b.copy(V.pos).sub(A.pos).setY(0); if (d.lengthSq() < 1e-6) d.set(0, 0, 1); d.normalize(); const dx = d.x, dz = d.z, p0x = V.pos.x, p0z = V.pos.z, team = V.team, H = V.ch.hSq, rid = S.runId;
    snd('dissolve', .9, .05); let last = -1; const ST = { n: 0 }; shock(V, team);
    if (kind === 'orbs') {      // the black hole swallows what is left of the victim and closes with a pulse; dark dust falls back
      const hole = FXO.hole, g = V.ch.group, s0 = hole ? hole.scale.x : .4, q = body(V, .55); colFx(COL[A.team][1], () => { X.flash(q, A.team, 1.4, .3, true); X.sparks(q, 18, A.team, 3, .8, .06, { g: 1 }); }); VG.SFX.dust(q, { n: 10, size: .5, life: 1.4, spread: .7, up: .2, col: '#1d0d2b' });
      await tween(Math.max(.5, dur * .5), p => { if (g) g.scale.setScalar(Math.max(.001, .12 * (1 - p))); if (hole) { holeAt(hole, q.x, q.y, q.z); hole.scale.setScalar(Math.max(.001, s0 * (1 + .25 * Math.sin(p * PI)) * (1 - ease.i(p)))); hole.userData.spin.rotation.z -= .12; hole.userData.spin.material.opacity = .85 * (1 - p); hole.userData.ring.material.opacity = .9 * (1 - p); } }, ease.lin);
      if (hole) hole.visible = false; if (rid === S.runId && !V.dead) X.removeActor(V); return;
    }
    if (kind === 'ribbon') { const q = body(V, .55); colFx(COL[A.team][0], () => X.sparks(q, 30, A.team, 5, 1.1, .14, { g: 2 })); colFx('#ffe9a0', () => X.sparks(q, 14, A.team, 3.5, 1.0, .12, { g: 1.5, white: false })); if (pool()) { pool().emit(q, BURST[A.team]); pool().emit(q, BURST[A.team]); } }
    if (kind === 'shred') { const q = body(V, .5); colFx(COL[A.team][0], () => { for (let i = 0; i < 5; i++) X.slash(body(V, .25 + i * .1), A.team, .9 + .1 * i, i * 1.26 - .6, .35); X.sparks(q, 30, A.team, 5, 1, .08, { white: true, g: 4 }); }); VG.SFX.dust(q, { n: 8, size: .5, life: 1, spread: .5, up: .3, col: '#1d0d2b' }); }
    if (kind === 'swarm') { const q = body(V, .5); colFx(COL[A.team][0], () => X.sparks(q, 26, A.team, 4.5, .9, .1, { g: 5 })); VG.SFX.dust(q, { n: 10, size: .5, life: 1, spread: .5, up: .3, col: '#1d0d2b' }); }
    if (crush) {      // the crushed ball implodes: the shell collapses with it, the victim shrinks to nothing and sheds motes, then it is gone
      const g = V.ch.group, s0 = g ? g.scale.x : .3, ball = FXO.ball, c0 = COL[A.team][0], r0 = kind === 'snare' ? H * .64 : H * .32; let l2 = -1;
      await tween(Math.max(.5, dur * .7), (p, raw) => {
        if (g) g.scale.setScalar(s0 * (1 - ease.i(p))); if (V.ch.dissolve) V.ch.dissolve(Math.min(1, p * 1.1), AFT[team].base); V.yaw = (V.yaw || 0) + .5; V.yawT = V.yaw;
        if (ball) { ball.scale.setScalar(Math.max(.001, r0 * (1 - .9 * ease.i(p)))); ball.material.opacity = .35 * (1 - p); ball.userData.wire.opacity = .8 * (1 - p); ball.rotation.y += .2; }
        const k = Math.floor(raw * 14); if (pool() && k !== l2) { l2 = k; _c.set(V.pos.x + (Math.random() - .5) * .3, H * .15 + Math.random() * .25, V.pos.z + (Math.random() - .5) * .3); ashAt(V, team, H, p, ST); pool().emit(_c, DUST[A.team]); }
      }, ease.lin);
      colFx(c0, () => { X.flash(_c, A.team, 1.6, .3, true); X.ring(V.pos, A.team, .8, .05, .4, .08); }); if (ball) ball.visible = false;
      if (rid === S.runId && !V.dead) X.removeActor(V); return;
    }
    const still = kind === 'vortex';      // held in the air by the orbs: no knock-back, it just comes apart
    await tween(.25, p => { if (still) { V.cReady = 0; return; } V.cHit = p; V.cReady = 0; V.pos.x = p0x + dx * (heavy ? .6 : .25) * p; V.pos.z = p0z + dz * (heavy ? .6 : .25) * p; if (V.ch.group) V.ch.group.rotation.x = -.35 * p; }, ease.o);
    await tween(dur, (p, raw) => {
      if (V.ch.dissolve) V.ch.dissolve(Math.min(1, p * 1.05), AFT[team].base); if (V.ch.group && !still) V.ch.group.rotation.x = -.35 - .25 * p; if (still) V.zx = Math.max(0, (V.zx || 0) - .004);
      const k = Math.floor(p * dur * 24); if (pool() && k !== last) { last = k; _c.set(V.pos.x + (Math.random() - .5) * .35, H * (1 - p) * (.3 + Math.random() * .7), V.pos.z + (Math.random() - .5) * .35); (still ? dustAt : ashAt)(V, team, H, p, ST); if (heavy) { _c.y += .1; pool().emit(_c, DUST[A.team]); if (dark) VG.SFX.dust(_c, { n: 2, size: .45, life: 1, spread: .3, up: .3, col: '#1d0d2b' }); } }
    }, ease.lin);
    if (rid === S.runId && !V.dead) X.removeActor(V);
  }

  // a checkmated king: a heavier impact, kneels / tips, then the long dissolve
  async function defeat(a, o = {}) {
    if (!a || a.dead) return; const team = (o.team === 'white' || o.team === 'black') ? o.team : (a.team === 'white' ? 'black' : 'white'), c = body(a, .6);
    S.hs = .12; if (VG.audioC) VG.audioC.hit(1.4); S.shake = Math.max(S.shake, .6); snd('boom', 1.2); snd('impact', 1);
    colFx(COL[team][0], () => { X.flash(c, team, 3.4, .45, true); X.ring(a.pos, team, .2, 2.8, .8, .12); X.ring(a.pos, team, .1, 1.8, .6, .06, true); }); if (pool()) { pool().emit(c, BURST[team]); pool().emit(c, BURST[team]); }
    await chan(a, { cHit: 1, cReady: 0, glowK: 0 }, .3, ease.o); await tween(.5, p => { if (a.ch.group) a.ch.group.rotation.x = -.6 * ease.io(p); });
    const H = a.ch.hSq, ST = { n: 0 }; let last = -1; snd('dissolve', 1.1); shock(a, a.team);
    await tween(1.6, p => { if (a.ch.dissolve) a.ch.dissolve(p, AFT[a.team].base); const k = Math.floor(p * 48); if (k !== last) { last = k; ashAt(a, a.team, H, p, ST); } }, ease.lin);
    if (!a.dead) X.removeActor(a);
  }

  // rehearsal for the pre-warm: the smear ribbon's material is compiled with the scene (it is already in it); nothing else is cosmos-specific
  function rehearse() { if (FXO.smear) { FXO.smear.visible = true; FXO.smear.position.set(0, -40, 0); } if (FXO.ball) { FXO.ball.visible = true; FXO.ball.position.set(0, -40, 0); FXO.ball.material.opacity = .01; FXO.ball.userData.wire.opacity = .01; } return () => { if (FXO.smear) FXO.smear.visible = false; if (FXO.ball) FXO.ball.visible = false; }; }

  const SEQC = {}; ['king', 'queen', 'bishop', 'knight', 'rook', 'pawn'].forEach(t => { SEQC[t + 'Move'] = playMove; SEQC[t + 'Cap'] = playCap; });
  VG.SEQC = SEQC; VG.CM = { BEATS, STRIKE, playMove, playCap, defeat, mount, rehearse, callout, reset };
})();
