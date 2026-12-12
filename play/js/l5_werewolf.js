/* Void Gambit - Level 5, White Queen: the Werewolf's motion (VG.L5W). NOT wired into the game: it needs VG.L5 (l5_rigs.js) and is driven by the dev page tools/l5_werewolf_preview.html.

   The White Queen is a dual-form character: a calm bearded man (rig 'white_queen_human') who walks to the target, halts, tears himself apart into the Werewolf (rig 'white_queen_werewolf'), howls, and kills.
   Everything is a PURE FUNCTION of (state, t): the pose of every joint is written from scratch through VG.L5.solve (plus the extra joints the beast carries: jaw, tail_a..d, ears), so any frame can be rendered on its own
   and the .glb bodies follow because solve() ends in rig.glbSync. The effects (cloth shreds, frost, saliva) are Points / a ring and are deterministic in t too.

   States (1x pace):
     human idle / walk        grounded breathing, a steady walk (HUMAN.walk)
     transform(ctx, t)        8.0 s: halt, hunch, arch back in agony (the shirt is torn off at info.shirtT: cloth strips fly), the human fades out while the beast surges in at info.swapT, rises, throws its head
                              back and HOWLS at info.howlT (frost breath + a shockwave ring), then drops into the lunge crouch
     beast idle / walk        hunched, heavy breathing, tail sway, a slow prowl
     kill(ctx, t)             8.4 s, 3 stages. 1: lunge, pin the shoulders with both hands, clamp the jaws on the head (info.biteT). 2: grip both wrists and rip them apart (info.ripT, both hands at the same instant).
                              3: step back, the body drops (info.dropT), the beast shakes and howls low. The victim's head / hands are NOT detached here: info.headOff / info.handsOff tell the cloud session when to hide them.
     after(ctx, t)            the beast straightens and breathes down; info.revertT (3.0 s) is when the game should swap back to the human form
   info.anchors holds the world positions of head_bite, drool, hand_grabL/R and rip_L/R for the frame (the file's empties when a sculpt is attached, the proxy's otherwise). */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), mixn = (a, b, u) => a + (b - a) * u;
  const _v = new T.Vector3(), _w = new T.Vector3(), _tg = new T.Vector3(), _d = new T.Vector3(), _q = new T.Quaternion(), _m = new T.Matrix4();

  /* ---------- pose tables ---------- */
  function lerpPose(a, b, u) {
    if (typeof a === 'number') return a + (b - a) * u; if (Array.isArray(a)) return a.map((x, i) => lerpPose(x, b[i], u));
    if (a && typeof a === 'object') { const o = {}; for (const k in a) o[k] = k in b ? lerpPose(a[k], b[k], u) : a[k]; for (const k in b) if (!(k in a)) o[k] = b[k]; return o; } return u < .5 ? a : b;
  }
  /* beast: the proxy's legs and arms are straight at rest (the file's Z-shaped legs and forward-hanging arms are the file's own rest pose, the retarget only adds the proxy's rotation) */
  const WOLF = () => ({ hip: { p: [0, -.02, 0], r: [0, 0, 0] }, spine: [.03, 0, 0], chest: [.02, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], footL: { p: [.27, 0, 0], yaw: 0, toe: 0 }, footR: { p: [-.27, 0, 0], yaw: 0, toe: 0 },
    handL: { p: [.56, -.78, .1], q: [0, 0, 0], pole: [.8, -.3, -.5] }, handR: { p: [-.56, -.78, .1], q: [0, 0, 0], pole: [-.8, -.3, -.5] }, curlL: .45, curlR: .45, thumbL: .3, thumbR: .3,
    jaw: [.06, 0, 0], tail: [0, 0, 0, 0, 0, 0, 0, 0], ear: [0, 0] });          // tail: [pitch_a, yaw_a, pitch_b, yaw_b, ...]
  const MAN = () => ({ hip: { p: [0, 0, 0], r: [0, 0, 0] }, spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0], footL: { p: [.1, 0, 0], yaw: -.05, toe: 0 }, footR: { p: [-.1, 0, 0], yaw: .05, toe: 0 },
    handL: { p: [.25, -.46, .03], q: [0, 0, 0], pole: [.6, -.3, -.5] }, handR: { p: [-.25, -.46, .03], q: [0, 0, 0], pole: [-.6, -.3, -.5] }, curlL: .3, curlR: .3, thumbL: .25, thumbR: .25 });
  /* the extra joints the file carries and solve() does not touch: written BEFORE solve so its glbSync carries them to the bones */
  function extras(rig, P) {
    const J = rig.J; if (!J.jaw) return; const j = P.jaw || [0, 0, 0]; J.jaw.rotation.set(j[0], j[1], j[2]); const t = P.tail || [];
    ['a', 'b', 'c', 'd'].forEach((n, i) => J['tail_' + n].rotation.set(t[i * 2] || 0, t[i * 2 + 1] || 0, 0)); const e = P.ear || [0, 0];
    ['L', 'R'].forEach((s, i) => { const sd = i ? -1 : 1; J['ear' + s + '_a'].rotation.set(e[0], 0, sd * e[1]); J['ear' + s + '_b'].rotation.set(e[0] * .6, 0, sd * e[1] * .6); });
  }
  /* the pose tables are authored for the first 2.30 m werewolf; the sculpt and the proxy are now WS = .85 of that (1.955 m). rig.pscale = WS scales every pose-space POSITION (hips, feet, hands) by WS at solve time,
     so the authored numbers stay valid; closed-loop corrections (place / reach) are measured in world metres and divided by it. */
  const WS = .85;
  function scaled(P, k) { const o = Object.assign({}, P), sc = a => a.map(v => v * k); if (P.hip) o.hip = Object.assign({}, P.hip, { p: sc(P.hip.p) }); ['footL', 'footR', 'handL', 'handR'].forEach(n => { if (P[n] && P[n].p) o[n] = Object.assign({}, P[n], { p: sc(P[n].p) }); }); return o; }
  function solve(rig, P) { extras(rig, P); L5.solve(rig, rig.pscale && rig.pscale !== 1 ? scaled(P, rig.pscale) : P); }

  /* ---------- helpers: anchors, closed-loop placement ---------- */
  function anchorPos(rig, name, out) {
    const G = rig.glb; out = out || new T.Vector3(); if (G && G.byName[name]) { G.byName[name].updateWorldMatrix(true, false); return out.setFromMatrixPosition(G.byName[name].matrixWorld); }
    const a = rig.anchors && rig.anchors[name]; if (a) { a.updateWorldMatrix(true, false); return out.setFromMatrixPosition(a.matrixWorld); } return out.set(0, 0, 0);
  }
  /* move a hand so that its anchor (hand_grabL / rip_L ...) meets a world target: two closed-loop passes (the sculpt's rest arms are not the proxy's straight ones, so the proxy's own target is corrected by the measured error) */
  function place(rig, P, side, anchor, target) {
    const key = 'hand' + side, h = P[key], tg = _tg.copy(target); for (let i = 0; i < 3; i++) {   // the target is copied first: callers pass _v, which is scratch here too
      solve(rig, P); const cur = anchorPos(rig, anchor, _w); const d = _d.copy(tg).sub(cur); rig.J.chest.getWorldQuaternion(_q).invert(); d.applyQuaternion(_q); const sc = 1 / ((rig.scale || 1) * (rig.pscale || 1));
      h.p = [h.p[0] + d.x * sc, h.p[1] + d.y * sc, h.p[2] + d.z * sc];
    } return P;
  }
  /* move the hips (feet stay planted: foot targets are root-space) so that an anchor meets a world target */
  function reach(rig, P, anchor, target, k) {
    const tg = _tg.copy(target); for (let i = 0; i < 2; i++) { solve(rig, P); const d = _d.copy(tg).sub(anchorPos(rig, anchor, _w)).multiplyScalar((k == null ? 1 : k) / (rig.pscale || 1)).applyQuaternion(rig.J.root.getWorldQuaternion(_q).invert()); P.hip.p = [P.hip.p[0] + d.x, P.hip.p[1] + d.y, P.hip.p[2] + d.z]; } return P;
  }
  function anchorsInfo(rig, names) { const o = {}; names.forEach(n => { const p = anchorPos(rig, n, new T.Vector3()); o[n] = [p.x, p.y, p.z]; }); return o; }
  const WANCH = ['head_bite', 'drool', 'hand_grabL', 'hand_grabR', 'rip_L', 'rip_R'];
  function fade(rig, a) { (rig.glb ? rig.glb.root : rig.J.root).traverse(o => { if (o.isMesh && !o.userData.ink && o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; ms.forEach(m => { m.transparent = a < 1; m.opacity = a; }); o.visible = a > .01; } }); }

  /* ---------- the beast ---------- */
  const WALK_T = 2.2, STRIDE = .34, WALK_V = 4 * STRIDE * WS / WALK_T;   // the stride is authored at the old size: world speed scales with WS
  function beastIdle(rig, t) {
    const P = WOLF(), b = Math.sin(t * 2.3), p = Math.sin(t * 1.15);
    P.chest[0] += .05 * b; P.spine[0] += .03 * b; P.hip.p[1] += .008 * b; P.head[0] += .05 * p; P.head[1] += .12 * Math.sin(t * .5); P.neck[0] += .03 * b;
    P.jaw = [.1 + .07 * Math.max(0, Math.sin(t * 2.3 - .6)), 0, 0]; P.curlL = .5 + .1 * Math.sin(t * 1.3); P.curlR = .5 + .1 * Math.sin(t * 1.3 + 1.5);
    P.handL.p[2] += .03 * b; P.handR.p[2] += .03 * b; P.tail = [.1 * Math.sin(t * .9), .35 * Math.sin(t * 1.1), .1 * Math.sin(t * .9 - .5), .4 * Math.sin(t * 1.1 - .5), .12 * Math.sin(t * .9 - 1), .45 * Math.sin(t * 1.1 - 1), .1 * Math.sin(t * .9 - 1.5), .5 * Math.sin(t * 1.1 - 1.5)];
    P.ear = [.1 * Math.max(0, Math.sin(t * .6)), .2 * Math.sin(t * .35)]; solve(rig, P); return P;
  }
  function beastWalk(rig, t) {
    const P = WOLF(), ph = (t / WALK_T) % 1, ph2 = (ph + .5) % 1, cyc = 2 * PI * ph;
    const foot = u => { const s = u < .5 ? mixn(STRIDE, -STRIDE, u / .5) : mixn(-STRIDE, STRIDE, sm((u - .5) / .5)), lift = u < .5 ? 0 : Math.sin(PI * (u - .5) / .5) * .16; return { z: s, y: lift, toe: u < .5 ? clamp((u - .35) * 2, 0, .4) : .3 * (1 - sm((u - .5) / .5)) - .3 * Math.sin(PI * (u - .5) / .5) }; };
    const fl = foot(ph), fr = foot(ph2); P.footL = { p: [.27, fl.y, fl.z], yaw: 0, toe: fl.toe }; P.footR = { p: [-.27, fr.y, fr.z], yaw: 0, toe: fr.toe };
    P.hip = { p: [0, -.04 - .02 * Math.cos(2 * cyc), 0], r: [0, .1 * Math.sin(cyc), .04 * Math.sin(cyc)] }; P.spine = [.05, -.08 * Math.sin(cyc), -.03 * Math.sin(cyc)]; P.chest = [.03, -.07 * Math.sin(cyc), .02 * Math.sin(cyc * 2)]; P.head = [.0, .06 * Math.sin(cyc), .04 * Math.sin(2 * cyc)];
    P.handL.p = [.56, -.76, .1 - .2 * Math.sin(cyc)]; P.handR.p = [-.56, -.76, .1 + .2 * Math.sin(cyc)]; P.jaw = [.1, 0, 0];
    P.tail = [.1, -.3 * Math.sin(cyc), .1, -.35 * Math.sin(cyc - .6), .1, -.4 * Math.sin(cyc - 1.2), .1, -.45 * Math.sin(cyc - 1.8)]; solve(rig, P); return P;
  }
  function manIdle(rig, t) { const P = MAN(), b = Math.sin(t * 1.9); P.chest[0] += .012 * b; P.spine[0] += .008 * b; P.head[1] += .06 * Math.sin(t * .45); solve(rig, P); return P; }
  function manWalk(rig, t) {
    const P = MAN(), T0 = 1.7, S = .27, ph = (t / T0) % 1, ph2 = (ph + .5) % 1, cyc = 2 * PI * ph;
    const foot = u => { const s = u < .5 ? mixn(S, -S, u / .5) : mixn(-S, S, sm((u - .5) / .5)), lift = u < .5 ? 0 : Math.sin(PI * (u - .5) / .5) * .1; return { z: s, y: lift, toe: u < .5 ? clamp((u - .35) * 2, 0, .4) : .3 * (1 - sm((u - .5) / .5)) - .3 * Math.sin(PI * (u - .5) / .5) }; };
    const fl = foot(ph), fr = foot(ph2); P.footL = { p: [.1, fl.y, fl.z], yaw: -.05, toe: fl.toe }; P.footR = { p: [-.1, fr.y, fr.z], yaw: .05, toe: fr.toe };
    P.hip = { p: [0, -.012 * Math.cos(2 * cyc) - .03, 0], r: [0, .08 * Math.sin(cyc), .03 * Math.sin(cyc)] }; P.spine = [.03, -.06 * Math.sin(cyc), 0]; P.chest = [.02, -.05 * Math.sin(cyc), 0];
    P.handL.p = [.25, -.46, .03 - .07 * Math.sin(cyc)]; P.handR.p = [-.25, -.46, .03 + .07 * Math.sin(cyc)]; solve(rig, P); return P;
  }
  const MAN_WALK_V = 4 * .27 / 1.7;

  /* ---------- effects ---------- */
  function mkPoints(n, size, color, blend) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3).fill(-50), 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const m = new T.PointsMaterial({ size, color, map: new T.CanvasTexture(c), transparent: true, depthWrite: false, blending: blend || T.AdditiveBlending, sizeAttenuation: true }); const p = new T.Points(g, m); p.frustumCulled = false; return p;
  }
  const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
  function makeFx(scene) {
    const ring = new T.Mesh(new T.RingGeometry(.92, 1, 48), new T.MeshBasicMaterial({ color: '#bfe4ff', transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })); ring.rotation.x = -PI / 2; ring.visible = false;
    const ring2 = ring.clone(); ring2.material = ring.material.clone(); ring2.visible = false;
    const fx = { mist: mkPoints(60, .26, '#9fd0ff'), motes: mkPoints(28, .05, '#e6f4ff'), cloth: mkPoints(96, .11, '#b4332d', T.NormalBlending), plaid: mkPoints(48, .08, '#1c1210', T.NormalBlending), tufts: mkPoints(64, .075, '#e9eef6', T.NormalBlending), burst: mkPoints(56, .5, '#cfe6ff'), frost: mkPoints(90, .18, '#dff2ff'), drool: mkPoints(18, .035, '#e8f6ff'), ring, ring2 }; Object.values(fx).forEach(p => scene.add(p)); return fx;
  }
  const setP = (pts, n, f) => { const a = pts.geometry.attributes.position; for (let i = 0; i < n; i++) { const q = f(i); a.setXYZ(i, q[0], q[1], q[2]); } a.needsUpdate = true; };
  /* the human form's cold silver-blue mist and lunar-frost motes around the boots; `on` 0..1 */
  function fxAura(fx, root, t, on) {
    fx.mist.visible = fx.motes.visible = on > 0; fx.mist.material.opacity = .2 * on; fx.motes.material.opacity = .9 * on; if (on <= 0) return; const p = root.position;
    setP(fx.mist, 60, i => { const a = hash(i, 1) * PI * 2 + t * (.12 + hash(i, 2) * .18), r = .12 + hash(i, 3) * .42, u = ((t * .1 + hash(i, 4)) % 1); return [p.x + Math.cos(a) * r, .02 + u * .22, p.z + Math.sin(a) * r * .8]; });
    setP(fx.motes, 28, i => { const u = ((t * (.25 + hash(i, 5) * .2) + hash(i, 6)) % 1), a = hash(i, 7) * PI * 2 + Math.sin(t * .8 + i) * .5; return [p.x + Math.cos(a) * (.1 + hash(i, 8) * .35), .04 + u * .8, p.z + Math.sin(a) * (.1 + hash(i, 9) * .35)]; });
  }
  function fxOff(fx) { Object.values(fx).forEach(o => { o.visible = false; }); }

  /* ---------- transform (the human crumples, the shirt rips, the beast rises and howls) ---------- */
  const TF = { halt: 1.0, hunch: [1.0, 2.2], arch: [2.2, 3.4], shirt: 3.4, swap: [3.4, 4.5], rise: [4.5, 6.0], howl: [6.0, 7.5], end: 8.0 };
  function transform(ctx, t) {
    const H = ctx.human, W = ctx.wolf, fx = ctx.fx, info = { shirtT: TF.shirt, swapT: .5 * (TF.swap[0] + TF.swap[1]), howlT: TF.howl[0] + .6, end: TF.end, stage: t < TF.swap[0] ? 1 : t < TF.howl[0] ? 2 : 3 };
    const shake = (a, f) => Math.sin(t * f) * a + Math.sin(t * f * 1.7 + 1) * a * .6;
    // human: halts, hunches forward in pain, arches back, the shirt tears at TF.shirt, then fades as the beast surges in
    const hu = sm(seg(t, TF.hunch[0], TF.hunch[1])), ar = sm(seg(t, TF.arch[0], TF.arch[1])), ag = seg(t, TF.hunch[0], TF.swap[1]) * (1 - sm(seg(t, TF.swap[0], TF.swap[1])) * .5), P = MAN();
    P.spine = [.5 * hu - .95 * ar, 0, shake(.03, 23) * ag]; P.chest = [.35 * hu - .6 * ar, shake(.03, 19) * ag, 0]; P.neck = [.2 * hu - .4 * ar, 0, 0]; P.head = [.3 * hu - .55 * ar, shake(.05, 29) * ag, shake(.04, 31) * ag]; P.hip = { p: [0, -.12 * hu + .02 * ar, -.04 * hu], r: [.1 * hu - .1 * ar, 0, 0] };
    P.handL = { p: [mixn(.25, .35, hu) + mixn(0, .2, ar), mixn(-.46, -.25, hu) + mixn(0, .35, ar), mixn(.03, .22, hu) + mixn(0, -.15, ar)], q: [-.4 * ar, 0, 0], pole: [.6, -.3, -.5] }; P.handR = { p: [-mixn(.25, .35, hu) - mixn(0, .2, ar), mixn(-.46, -.25, hu) + mixn(0, .35, ar), mixn(.03, .22, hu) + mixn(0, -.15, ar)], q: [-.4 * ar, 0, 0], pole: [-.6, -.3, -.5] }; P.curlL = P.curlR = mixn(.3, .95, hu);
    P.footL = { p: [.1, 0, mixn(0, .1, hu)], yaw: -.05, toe: 0 }; P.footR = { p: [-.1, 0, mixn(0, -.08, hu)], yaw: .05, toe: 0 }; L5.solve(H, P);
    const sw = sm(seg(t, TF.swap[0], TF.swap[1])); H.J.root.scale.setScalar(mixn(1, 1.18, sw)); fade(H, 1 - sw); H.J.root.visible = sw < .99;
    // beast: scales and fades in, crouched, writhing; rises; then the howl
    const rs = sm(seg(t, TF.rise[0], TF.rise[1])), how = sm(seg(t, TF.howl[0], TF.howl[0] + .6)) * (1 - sm(seg(t, TF.howl[1] - .4, TF.howl[1] + .3))), wob = t > TF.swap[0] ? 1 : 0, Q = WOLF();
    W.J.root.visible = sw > .01; W.J.root.scale.setScalar(mixn(.65, 1, sm(seg(t, TF.swap[0], TF.rise[1])))); fade(W, sw);
    const cr = 1 - rs; Q.hip = { p: [0, -.42 * cr - .02, .08 * cr], r: [.25 * cr, 0, 0] }; Q.spine = [.35 * cr + .03 - .2 * how, shake(.04, 21) * cr, 0]; Q.chest = [.25 * cr + .02 - .3 * how, 0, 0]; Q.neck = [.2 * cr - .35 * how, 0, 0]; Q.head = [.25 * cr - .7 * how, shake(.06, 17) * cr * wob, 0];
    Q.footL = { p: [.3, 0, .12 * cr], yaw: 0, toe: 0 }; Q.footR = { p: [-.3, 0, -.1 * cr], yaw: 0, toe: 0 };
    const spread = how * .35 + cr * .25; Q.handL.p = [.56 + spread + .2 * cr, -.78 + cr * .55 + how * .25, .1 + .3 * cr + how * .1]; Q.handR.p = [-.56 - spread - .2 * cr, -.78 + cr * .55 + how * .25, .1 + .3 * cr + how * .1]; Q.curlL = Q.curlR = .85 - .5 * rs + .1 * how;
    Q.jaw = [.12 + .95 * how + .1 * Math.sin(t * 40) * cr * wob, 0, 0]; Q.ear = [-.25 * how, .1]; Q.tail = [.3 * how, .2 * Math.sin(t * 2), .2 * how, .25 * Math.sin(t * 2 - .5), .1, .3 * Math.sin(t * 2 - 1), .1, .3 * Math.sin(t * 2 - 1.5)];
    if (sw > .01) solve(W, Q);
    /* the swap is hidden inside a dense burst (all deterministic in t): torn red-plaid scraps and dark check flecks from the chest at TF.shirt, silver fur tufts from the moment the beast scales in, a cold-mist cloud that
       swells over the crossfade (TF.swap), a lunar-mist ring at the swap, then the howl: frost breath and a second, bigger ring */
    const chp = H.J.chest.getWorldPosition(new T.Vector3()); if (sw > .5) W.J.root.getWorldPosition(_w).setY(chp.y), chp.copy(_w);   // after the swap the burst follows the beast's chest height
    const burst = (pts, n, t0, dur, f) => { if (!pts) return; const a = pts.geometry.attributes.position, age0 = t - t0; pts.visible = age0 >= 0 && age0 < dur; for (let i = 0; i < n; i++) { if (age0 < 0 || age0 > dur) { a.setXYZ(i, 0, -50, 0); continue; } const q = f(i, age0); a.setXYZ(i, q[0], q[1], q[2]); } a.needsUpdate = true; };
    const cx = chp.x, cy = chp.y, cz = chp.z;
    burst(fx.cloth, 96, TF.shirt, 2.4, (i, age) => { const a = hash(i, 1) * PI * 2, sp = .9 + hash(i, 2) * 2.0, up = .5 + hash(i, 3) * 1.5; return [cx + Math.cos(a) * sp * age * .7 * (1 - .3 * age), Math.max(.03, cy + up * age - 2.2 * age * age + .15 * Math.sin(age * 9 + i)), cz + Math.sin(a) * sp * age * .7 * (1 - .3 * age)]; });
    burst(fx.plaid, 48, TF.shirt + .05, 2.2, (i, age) => { const a = hash(i, 11) * PI * 2, sp = 1.0 + hash(i, 12) * 1.8, up = .3 + hash(i, 13) * 1.2; return [cx + Math.cos(a) * sp * age * .75, Math.max(.03, cy + up * age - 2.4 * age * age), cz + Math.sin(a) * sp * age * .75]; });
    burst(fx.tufts, 64, TF.swap[0] + .1, 2.0, (i, age) => { const a = hash(i, 21) * PI * 2, sp = .6 + hash(i, 22) * 1.6, up = .2 + hash(i, 23) * 1.0; return [cx + Math.cos(a) * sp * age * .8, Math.max(.05, cy + .3 + up * age - 1.2 * age * age + .08 * Math.sin(age * 7 + i)), cz + Math.sin(a) * sp * age * .8]; });
    burst(fx.burst, 56, TF.swap[0] - .15, 1.7, (i, age) => { const a = hash(i, 31) * PI * 2, r = (.12 + hash(i, 32) * .5) * (.4 + 1.6 * clamp(age / .8, 0, 1)), h = cy - .5 + hash(i, 33) * 1.1 + age * .25; fx.burst.material.opacity = .55 * Math.sin(PI * clamp(age / 1.7, 0, 1)); return [cx + Math.cos(a + age * 1.5) * r, h, cz + Math.sin(a + age * 1.5) * r]; });
    const r1 = clamp((t - TF.swap[0] - .15) / 1.2, 0, 1); fx.ring.visible = t > TF.swap[0] + .15 && r1 < 1; fx.ring.position.set(cx, .05, cz); fx.ring.scale.setScalar(.3 + r1 * 2.6); fx.ring.material.opacity = .45 * (1 - r1);
    const hb = anchorPos(W, 'head_bite', new T.Vector3()), ht = t - TF.howl[0] - .4; fx.frost.visible = ht > 0 && ht < 1.6 && sw > .5;
    setP(fx.frost, 90, i => { const age = ht - hash(i, 4) * .8; if (age < 0 || age > 1.2) return [0, -50, 0]; const sp = .6 + hash(i, 5) * 1.4; return [hb.x + (hash(i, 6) - .5) * .35 * age, hb.y + .25 * age + (hash(i, 7) - .5) * .25 * age - .1 * age * age, hb.z + sp * age * .9]; });
    const r2 = clamp(ht / 1.4, 0, 1); fx.ring2.visible = ht > 0 && ht < 1.4 && sw > .5; fx.ring2.position.set(W.J.root.position.x, .04, W.J.root.position.z); fx.ring2.scale.setScalar(.3 + r2 * 3.6); fx.ring2.material.opacity = .5 * (1 - r2) * (ht > 0 ? 1 : 0);
    info.howl = how; info.sw = sw; info.anchors = anchorsInfo(W, WANCH); return info;
  }

  /* ---------- the kill ---------- */
  const K = { wx: -.45, wzk: 1.6, approach: [0, 1.0], lunge: [1.0, 1.6], pin: [1.6, 2.2], biteT: 2.6, bite: [2.2, 3.3], grip: [3.3, 3.9], ripT: 4.3, rip: [3.9, 4.6], back: [5.0, 5.8], dropT: 5.4, thudT: 6.1, howl: [6.1, 7.4], end: 8.4 };
  const VICT = { z: 1.75 };
  function victimPose(t) {
    const P = MAN(), pinned = t >= K.lunge[1], bit = t >= K.biteT, torn = t >= K.ripT; const tw = pinned && t < K.dropT ? Math.sin(t * 37) * .5 + Math.sin(t * 23 + 1) * .3 : 0;
    P.curlL = pinned ? .6 + .3 * Math.sin(t * 17) : .3; P.curlR = pinned ? .6 + .3 * Math.sin(t * 19 + 2) : .3;
    if (pinned && t < K.dropT) { const lim = bit ? .6 : 0; P.head = [-.2 - .25 * lim, tw * .03, tw * .05]; P.handL = { p: [.3, -.3, .2], q: [0, 0, 0], pole: [.6, -.3, -.5] }; P.handR = { p: [-.3, -.3, .2], q: [0, 0, 0], pole: [-.6, -.3, -.5] }; P.hip.p = [tw * .01, 0, 0]; }
    return P;
  }
  /* ctx: { wolf, victim, fx, victimHeight }. Leaves both rigs in the state of time t and returns { P, info }. info: biteT, ripT, dropT, thudT, thud, headOff, handsOff, shake, stage, anchors */
  function kill(ctx, t) {
    const W = ctx.wolf, X = ctx.victim, info = { stage: t < K.bite[0] ? 1 : t < K.back[0] ? 2 : 3, biteT: K.biteT, ripT: K.ripT, dropT: K.dropT, thudT: K.thudT, thud: false, shake: 0, headOff: t >= K.biteT, handsOff: t >= K.ripT, end: K.end };
    const vh = ctx.victimHeight || 1.66, vs = vh / 1.66, drop = t >= K.dropT, fall = drop ? t - K.dropT : 0;
    // victim: stands facing the beast, is pinned (twitching), bitten, torn, dropped (tips over backward, thud)
    /* the beast's grip targets are read from the victim's PRE-DROP pose (frozen at dropT): once the body is dropped the victim's joints teleport, and the beast's torn-off grip must not follow them */
    const tt = Math.min(t, K.dropT - .001); X.J.root.position.set(0, 0, VICT.z); X.J.root.rotation.set(0, PI, 0); X.J.root.scale.setScalar(vs); L5.solve(X, victimPose(tt)); X.J.root.updateMatrixWorld(true);
    const REF = {}; ['uAL', 'uAR', 'handL', 'handR'].forEach(n => { REF[n] = X.J[n].getWorldPosition(new T.Vector3()); });
    let vy = 0, vz = VICT.z, tip = 0; if (drop) { tip = sm(seg(fall, 0, .7)); vy = Math.max(0, .2 * (1 - tip)); }
    X.J.root.position.set(0, vy, vz - .55 * sm(seg(t, K.lunge[0], K.pin[0])) * 0 + .2 * sm(seg(t, K.dropT, K.dropT + .7))); X.J.root.rotation.set(-tip * (PI / 2 - .1), PI, 0); X.J.root.scale.setScalar(vs); const XP = victimPose(t); if (drop) { XP.handL.p = [.28, -.4, -.12]; XP.handR.p = [-.28, -.4, -.12]; XP.head = [.1, 0, .3]; }
    L5.solve(X, XP); X.J.root.updateMatrixWorld(true);
    if (drop && fall > .7) { const a = fall - .7; info.thud = a < .16; info.shake = Math.exp(-a * 7); }
    // beast
    const ap = sm(seg(t, K.approach[0], K.approach[1])), lg = sm(seg(t, K.lunge[0], K.lunge[1])), P = WOLF(), prowl = (1 - ap) * 0 + 0;
    const stepBack = sm(seg(t, K.back[0], K.back[1]));
    // the beast takes the victim from its front-left at about 32 degrees (a camera from the front or the side sees the bite AND both wrist grips; the beast's back no longer covers the victim)
    const WX = K.wx, WZ = VICT.z - Math.abs(K.wx) * K.wzk, yaw = Math.atan2(-WX, VICT.z - WZ) * lg, back = .75 * stepBack; W.J.root.position.set(mixn(0, WX, lg) - Math.sin(yaw) * back, 0, mixn(0, WZ, lg) - Math.cos(yaw) * back); W.J.root.rotation.set(0, yaw, 0);
    const pulse = T_ => t < T_ ? 0 : Math.exp(-(t - T_) * 12) * (1 - Math.exp(-(t - T_) * 70)), impact = clamp(pulse(K.biteT) + pulse(K.ripT), 0, 1); info.impact = impact; info.hitStops = [{ t: K.biteT, ms: 80 }, { t: K.ripT, ms: 80 }];   // hit-stop beats for the game (freeze ~80 ms at each), impact = 0..1 decaying kick for a micro camera shake

    P.footL = { p: [.27, 0, mixn(0, .42, lg) - .4 * stepBack], yaw: 0, toe: 0 }; P.footR = { p: [-.27, 0, mixn(0, -.3, lg) + .3 * stepBack], yaw: 0, toe: 0 };
    const crouch = .1 * ap + .22 * lg * (1 - stepBack); P.hip = { p: [0, -.02 - crouch, .1 * lg * (1 - stepBack)], r: [.12 * lg * (1 - stepBack), 0, 0] }; P.spine = [.03 + .35 * lg * (1 - stepBack) + .1 * ap, 0, 0]; P.chest = [.02 + .2 * lg * (1 - stepBack), 0, 0];
    P.jaw = [.1, 0, 0]; P.tail = [.15, .3 * Math.sin(t * 1.4), .15, .3 * Math.sin(t * 1.4 - .5), .1, .3 * Math.sin(t * 1.4 - 1), .1, .3 * Math.sin(t * 1.4 - 1.5)]; P.curlL = P.curlR = mixn(.45, .9, sm(seg(t, K.lunge[0], K.pin[0])));
    const sh = (n, dx, dy, dz) => REF[n].clone().add(new T.Vector3(dx, dy, dz));
    const tgtL = () => sh('uAR', .0, .02, -.05), tgtR = () => sh('uAL', .0, .02, -.05);   // the beast faces +Z and the victim -Z, so the beast's left (+x) meets the victim's right: no crossed arms
    const doHands = () => {                                       // ONE path for stages 1 and 2 (a branch switch used to pop the arm): shoulders -> wrists, blended by gw; the rip pulls both wrists outward at ripT
      const g = sm(seg(t, K.approach[0] + .3, K.pin[0])), gw = sm(seg(t, K.grip[0] - .3, K.rip[0])), pull = sm(seg(t, K.ripT - .12, K.ripT + .08)), free = sd => [sd * (.56 + .35 * ap), -.78 + .9 * ap, .1 + .6 * ap];
      const wl = REF.handR.clone(), wr = REF.handL.clone(); wl.x += .65 * pull; wr.x -= .65 * pull; wl.y += .1 * pull; wr.y += .1 * pull; wl.z -= .25 * pull; wr.z -= .25 * pull;   // the beast's left (+x) takes the victim's right wrist
      const fl = free(1), fr = free(-1); P.handL.p = fl; P.handR.p = fr; P.handL.pole = [.9, .5, -.1]; P.handR.pole = [-.9, .5, -.1];   // elbows out and up through the whole grip: the default pole (down and back) flips the arm when the target swings round at 45 degrees
      if (g > 0) { solve(W, P); const aL = mixn3(tgtL(), wl, gw), aR = mixn3(tgtR(), wr, gw); place(W, P, 'L', 'hand_grabL', aL); const hL = P.handL.p.slice(); place(W, P, 'R', 'hand_grabR', aR); const hR = P.handR.p.slice(); P.handL.p = lerp3(fl, hL, g); P.handR.p = lerp3(fr, hR, g); }
    };   // hands are placed AFTER the head reach moves the hips, so the grip lands on the victim's shoulders / wrists
    P.chest[0] += .14 * impact; P.spine[0] += .08 * impact; P.head[0] += .1 * impact;   // the snap forward at the bite and at the rip
    // head: the jaws go to the victim's head (the bite), clamp at biteT; then the head lifts away
    const hh = X.J.head.getWorldPosition(new T.Vector3()), bite = sm(seg(t, K.pin[0], K.pin[1] + .3)), open = sm(seg(t, K.pin[0] + .1, K.biteT - .15)), clamp1 = sm(seg(t, K.biteT - .15, K.biteT + .05)), rel = sm(seg(t, K.rip[1] - .2, K.back[0] + .4));
    P.jaw = [mixn(.1, .85, open) * (1 - clamp1) + .08 * clamp1 + .6 * rel, 0, 0]; P.neck = [-.1 * bite * (1 - rel), 0, 0]; P.head = [.25 * bite * (1 - rel), 0, 0];
    if (t >= K.pin[0] && t < K.back[0] + .2) { const tgt = hh.clone(); tgt.y += .02; tgt.z += .06; reach(W, P, 'head_bite', tgt, .8 * bite * (1 - rel)); }
    doHands();
    // stage 3: the beast steps back, rises and shakes, then a low howl
    const rs = sm(seg(t, K.back[0], K.back[1])), hw = sm(seg(t, K.howl[0], K.howl[0] + .5)) * (1 - sm(seg(t, K.howl[1] - .4, K.howl[1] + .2)));
    if (t >= K.back[0]) { P.handL.p = lerp3(P.handL.p, [.56, -.78, .15], rs); P.handR.p = lerp3(P.handR.p, [-.56, -.78, .15], rs); P.spine[0] = mixn(P.spine[0], .03 - .1 * hw, rs); P.chest[0] = mixn(P.chest[0], .02 - .25 * hw, rs); P.head[0] = mixn(P.head[0], -.45 * hw, rs); P.jaw[0] += .6 * hw; }
    solve(W, P); W.J.root.updateMatrixWorld(true);
    // saliva from the jaw, deterministic in t
    const fx = ctx.fx; if (fx) { const dp = anchorPos(W, 'drool', new T.Vector3()); fx.drool.visible = true; setP(fx.drool, 18, i => { const age = ((t * .8 + hash(i, 1)) % 1); return [dp.x + (hash(i, 2) - .5) * .06, dp.y - age * age * .6, dp.z + (hash(i, 3) - .5) * .04]; }); }
    info.anchors = anchorsInfo(W, WANCH); return { P, info };
  }
  const lerp3 = (a, b, u) => [mixn(a[0], b[0], u), mixn(a[1], b[1], u), mixn(a[2], b[2], u)];
  function mixn3(a, b, u) { return new T.Vector3(mixn(a.x, b.x, u), mixn(a.y, b.y, u), mixn(a.z, b.z, u)); }

  function after(ctx, t) {                                         // t = seconds since the kill ended: the beast straightens and breathes down
    const W = ctx.wolf, P = WOLF(), up = sm(seg(t, 0, 1.2)), b = Math.sin(t * 3.1) * (1 - sm(seg(t, 0, 3)) * .6), a = 1 - up;
    W.J.root.position.set(0, 0, .1); W.J.root.rotation.set(0, 0, 0); P.footL = { p: [.27, 0, .12], yaw: 0, toe: 0 }; P.footR = { p: [-.27, 0, -.1], yaw: 0, toe: 0 }; P.hip = { p: [0, -.02 - .2 * a, .06 * a], r: [.1 * a, 0, 0] }; P.spine = [.03 + .25 * a + .04 * b, 0, 0]; P.chest = [.02 + .12 * a + .05 * b, 0, 0]; P.head = [.1 * a + .06 * Math.sin(t * 1.2), .25 * Math.sin(t * .7) * up, 0];
    P.jaw = [.12 + .1 * Math.max(0, b), 0, 0]; P.handL.p = [.56, -.78 + .1 * a, .12]; P.handR.p = [-.56, -.78 + .1 * a, .12]; P.curlL = P.curlR = .6 - .2 * up; P.tail = [.1, .3 * Math.sin(t * 1.4), .1, .3 * Math.sin(t * 1.4 - .5), .1, .3 * Math.sin(t * 1.4 - 1), .1, .3 * Math.sin(t * 1.4 - 1.5)];
    solve(W, P); return { P, info: { revertT: 3.0, anchors: anchorsInfo(W, WANCH) } };
  }

  /* the revert after the kill (replaces the 1-frame pop): over REVERT_T = .45 s the beast shrinks to .6 and fades inside a swirl of cooling silver mist while the man fades in at the same spot, calm, in his resting stance.
     ctx: { wolf, human, fx }; t = seconds since the revert began (the beast starts from its aftermath pose). The game should call this instead of swapping the two rigs at once. */
  const REVERT_T = .45;
  function revert(ctx, t) {
    const Wf = ctx.wolf, H = ctx.human, fx = ctx.fx, u = sm(seg(t, 0, REVERT_T)); after(ctx, 3.0); Wf.J.root.visible = u < .995; Wf.J.root.scale.setScalar(mixn(1, .6, u)); fade(Wf, 1 - u);
    H.J.root.position.copy(Wf.J.root.position); H.J.root.rotation.copy(Wf.J.root.rotation); H.J.root.visible = u > .01; H.J.root.scale.setScalar(mixn(.9, 1, u)); manIdle(H, 0); fade(H, u);
    if (fx && fx.burst) { const a = fx.burst.geometry.attributes.position, p = Wf.J.root.position, k = clamp(t / REVERT_T, 0, 1); fx.burst.visible = k < 1; fx.burst.material.opacity = .5 * Math.sin(PI * k);
      for (let i = 0; i < 56; i++) { if (k >= 1) { a.setXYZ(i, 0, -50, 0); continue; } const ang = hash(i, 41) * PI * 2 + k * 5, r = (.15 + hash(i, 42) * .45) * (1 - .3 * k); a.setXYZ(i, p.x + Math.cos(ang) * r, .1 + hash(i, 43) * 1.5 * (.5 + .5 * k), p.z + Math.sin(ang) * r); } a.needsUpdate = true; }
    return { done: t >= REVERT_T, dur: REVERT_T };
  }

  VG.L5W = { REVERT_T, revert, WS, WALK_T, WALK_V, STRIDE, MAN_WALK_V, TF, K, VICT, WOLF, MAN, lerpPose, extras, solve, beastIdle, beastWalk, manIdle, manWalk, transform, kill, after, makeFx, fxAura, fxOff, anchorPos, place, reach, fade };
})();
