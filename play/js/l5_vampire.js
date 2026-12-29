/* Void Gambit - Level 5, Black Pawn Set 1: the Vampire's motion (VG.L5V). NOT wired into the game: it needs VG.L5 (l5_rigs.js) and is driven by the dev page tools/l5_vampire_preview.html.

   Everything is a PURE FUNCTION of (state, t): L5V.pose(rig, 'idle' | 'rise' | 'walk' | 'aftermath', t) and L5V.kill(ctx, t) write every joint from scratch through VG.L5.solve (no accumulated state, so any frame can be rendered
   on its own, and the .glb body follows because solve() ends in rig.glbSync). The kill needs a victim rig and the particle effects; L5V.makeFx / L5V.kill take them in a context object { vamp, victim, fx }.

   States:
     idle       one knee down (right), left foot flat in front, the LEFT glove resting on the raised left knee, the right arm loose; breathing, a slight grin tilt of the head
     rise(u)    kneeling -> standing, one smooth blend (u 0..1)
     walk       a slow, unhurried stride (period WALK_T); the coat panels trail back with speed
     kill(t)    3 stages, 8.6 s: (1) lunge, two-handed neck grab, lift;  (2) pull in as if for a kiss, feint, fangs in the side of the neck;  (3) the victim goes cold light blue at the grab and stays locked
                (only the fingers twitch), blue blood runs from the bite, then the victim goes stark white, is dropped with a thud (info.thud) and dissolves
     aftermath  the Vampire straightens, wipes his mouth with the back of a glove, grins; the stand pose */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), mixn = (a, b, u) => a + (b - a) * u;
  const WALK_T = 1.8, STRIDE = .27, WALK_V = 4 * STRIDE / WALK_T;                  // a full stride pair takes WALK_T s and the root advances 4 * STRIDE per pair: .6 m/s

  /* ---------- pose tables and blending ---------- */
  function lerpPose(a, b, u) {
    if (typeof a === 'number') return a + (b - a) * u; if (Array.isArray(a)) return a.map((x, i) => lerpPose(x, b[i], u));
    if (a && typeof a === 'object') { const o = {}; for (const k in a) o[k] = k in b ? lerpPose(a[k], b[k], u) : a[k]; for (const k in b) if (!(k in a)) o[k] = b[k]; return o; } return u < .5 ? a : b;
  }
  const STAND = () => ({ hip: { p: [0, 0, 0], r: [0, 0, 0] }, spine: [0, 0, 0], chest: [0, 0, 0], neck: [0, 0, 0], head: [-.03, 0, .06], footL: { p: [.11, 0, 0], yaw: -.06, toe: 0 }, footR: { p: [-.11, 0, 0], yaw: .06, toe: 0 },
    handL: { p: [.25, -.46, .03], q: [0, 0, 0], pole: [.6, -.3, -.5] }, handR: { p: [-.25, -.46, .03], q: [0, 0, 0], pole: [-.6, -.3, -.5] }, curlL: .3, curlR: .3, thumbL: .25, thumbR: .25 });
  /* one knee down (hips -.39 and the back instep .115, were -.46 and .075: the knee and shin sank 7 cm into the tile): the down (right) knee under the hip, the shin lying back with the instep on the ground; the left foot flat 44 cm ahead. The left hand target is fixed up per frame (kneeHand) from the real knee. */
  const KNEEL = () => ({ hip: { p: [0, -.39, .03], r: [0, .12, 0] }, spine: [.1, -.1, 0], chest: [.05, -.06, 0], neck: [.04, .02, 0], head: [.12, -.1, .16], footL: { p: [.15, 0, .44], yaw: -.12, toe: 0 }, footR: { p: [-.12, .115, -.36], yaw: 0, toe: PI },
    handL: { p: [.24, -.34, .3], q: [-.9, 0, 0], pole: [.7, .1, -.4] }, handR: { p: [-.25, -.4, .06], q: [0, 0, 0], pole: [-.6, -.3, -.5] }, curlL: .55, curlR: .4, thumbL: .3, thumbR: .3 });
  const _v = new T.Vector3(), _w = new T.Vector3(), _m = new T.Matrix4();

  /* world point -> chest space of a rig (call after a first solve of the same torso) */
  function toChest(rig, w, out) { rig.J.root.updateMatrixWorld(true); _m.copy(rig.J.chest.matrixWorld).invert(); return out.copy(w).applyMatrix4(_m); }
  /* the left hand rests on the raised left knee: put the target 7 cm above the knee, in chest space, from a first solve */
  function kneeHand(rig, P, k) {
    L5.solve(rig, P); const kn = rig.J.shL.getWorldPosition(_w); _w.y += .075 + .0; toChest(rig, _w, _v); const h = P.handL; h.p = [mixn(h.p[0], _v.x, k), mixn(h.p[1], _v.y, k), mixn(h.p[2], _v.z, k)]; return P;
  }
  /* closed-loop: move the hips (feet stay planted: foot targets are root-space) so that a point of the rig (a world position) meets a world target; two passes */
  function reach(rig, P, getPoint, target, k) {
    for (let i = 0; i < 2; i++) { L5.solve(rig, P); const p = getPoint(); const d = _v.copy(target).sub(p).multiplyScalar(k == null ? 1 : k); P.hip.p = [P.hip.p[0] + d.x, P.hip.p[1] + d.y, P.hip.p[2] + d.z]; }
    return P;
  }

  /* ---------- the states ---------- */
  /* the breathing kneel and the breathing stand, as poses (no solve) */
  function kneelB(t) { const P = KNEEL(), b = Math.sin(t * 1.9), g = Math.sin(t * .7); P.chest[0] += .012 * b; P.spine[0] += .01 * b; P.head[2] += .035 * g; P.head[1] += .05 * Math.sin(t * .45); P.curlR = .4 + .08 * Math.sin(t * 1.3); return P; }
  function standB(t) { const P = STAND(), b = Math.sin(t * 1.9); P.chest[0] += .01 * b; P.head[2] += .03 * Math.sin(t * .7); return P; }
  /* kneel (u 0) -> stand (u 1) at time t: u = 0 is exactly the idle and u = 1 exactly the stand, so neither end pops; the hips dip a little mid-rise, the hand leaves the knee early */
  function riseP(rig, u, t) { const e = sm(u), P = lerpPose(kneelB(t), standB(t), e); P.hip.p[1] -= Math.sin(PI * e) * .03; kneeHand(rig, P, 1 - sm(u * 1.7)); return P; }
  function idle(rig, t) { const P = riseP(rig, 0, t); L5.solve(rig, P); sway(rig, t, 0, 0, 1); return P; }
  function rise(rig, u, t) { t = t == null ? 0 : t; const e = sm(u), P = riseP(rig, u, t); L5.solve(rig, P); sway(rig, t, 0, .2 * Math.sin(PI * e), 1 - e); return P; }
  function stand(rig, t) { const P = standB(t); L5.solve(rig, P); sway(rig, t, 0, 0); return P; }
  /* the game's one blended state: kn 0..1 kneel -> stand, wk 0..1 the stride faded in on top (both eased by the caller), gt the stride clock */
  function move(rig, t, kn, wk, gt) {
    const e = sm(kn); let P = riseP(rig, kn, t); if (wk > 0) P = lerpPose(P, walkP(gt), sm(wk));
    L5.solve(rig, P); sway(rig, t, WALK_V * wk, .2 * Math.sin(PI * e) * (1 - wk), 1 - e); return P;
  }
  function walk(rig, t) { const P = walkP(t); L5.solve(rig, P); sway(rig, t, WALK_V, 0); return P; }
  function walkP(t) {
    const P = STAND(), ph = (t / WALK_T) % 1, ph2 = (ph + .5) % 1, cyc = 2 * PI * ph;
    const foot = (u) => { const s = u < .5 ? mixn(STRIDE, -STRIDE, u / .5) : mixn(-STRIDE, STRIDE, sm((u - .5) / .5)), lift = u < .5 ? 0 : Math.sin(PI * (u - .5) / .5) * .1; return { z: s, y: lift, toe: u < .5 ? clamp((u - .35) * 2, 0, .4) : .3 * (1 - sm((u - .5) / .5)) - .3 * Math.sin(PI * (u - .5) / .5) }; };
    const fl = foot(ph), fr = foot(ph2); P.footL = { p: [.1, fl.y, fl.z], yaw: -.05, toe: fl.toe }; P.footR = { p: [-.1, fr.y, fr.z], yaw: .05, toe: fr.toe };
    P.hip = { p: [0, -.012 * Math.cos(2 * cyc) - .045, 0], r: [0, .08 * Math.sin(cyc), .03 * Math.sin(cyc)] }; P.spine = [.04, -.06 * Math.sin(cyc), -.02 * Math.sin(cyc)]; P.chest = [.02, -.05 * Math.sin(cyc), 0]; P.head = [-.02, .04 * Math.sin(cyc), .07];
    P.handL = { p: [.25, -.46, .03 - .07 * Math.sin(cyc)], q: [0, 0, 0], pole: [.6, -.3, -.5] }; P.handR = { p: [-.25, -.46, .03 + .07 * Math.sin(cyc)], q: [0, 0, 0], pole: [-.6, -.3, -.5] };
    return P;
  }
  /* the proxy coat: panels trail back with speed (the .glb body gets the same from L5.update's velocity sway), and breathe a little */
  function sway(rig, t, speed, open, kn) {
    const p = rig.parts; if (!p || !p.skirtFL) return; kn = kn || 0; open = open || 0; const lag = clamp(speed * .55, 0, .5), br = .03 * Math.sin(t * 1.9 + 1), tr = a => -a;   // negative rotation.x = the hem trails BACK
    ['skirtFL', 'skirtFR'].forEach(n => { p[n].rotation.x = tr(lag * .8) + br + kn * .0; });
    ['skirtSL', 'skirtSR'].forEach(n => { p[n].rotation.x = tr(lag * 1.0) + br; }); ['skirtBL', 'skirtBR'].forEach(n => { p[n].rotation.x = tr(lag * 1.5 + kn * .95) + br * 1.4 * (1 - kn) + Math.sin(t * 2.3) * .02 * (.3 + speed); });
    p.skirtFL.rotation.z = -.04 - lag * .1 + (open * .55 + kn * .3); p.skirtFR.rotation.z = .04 + lag * .1 - (open * .55 + kn * .1); p.skirtSL.rotation.z = kn * .42; p.skirtSR.rotation.z = -kn * .2; p.skirtSL.rotation.x += kn * .1; p.skirtSR.rotation.x -= kn * .2;
    ['skirtFL', 'skirtFR', 'skirtSL', 'skirtSR'].forEach(n => { p[n].scale.y = 1 - .38 * kn; }); ['skirtBL', 'skirtBR'].forEach(n => { p[n].scale.y = 1 - .12 * kn; });
  }

  /* ---------- effects: faint crimson mist + ember motes around the boots, the blue blood stream, ash ---------- */
  function mkPoints(n, size, color, blend) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3).fill(-50), 3));
    const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
    const m = new T.PointsMaterial({ size, color, map: new T.CanvasTexture(c), transparent: true, depthWrite: false, blending: blend || T.AdditiveBlending, sizeAttenuation: true }); const p = new T.Points(g, m); p.frustumCulled = false; return p;
  }
  const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };
  function makeFx(scene) {
    const fx = { mist: mkPoints(70, .3, '#7a0c1c'), ember: mkPoints(26, .05, '#ff5a2a'), blood: mkPoints(60, .03, '#3d8bff'), ash: mkPoints(80, .06, '#dbe9ff') }; Object.values(fx).forEach(p => scene.add(p)); fx.mist.material.opacity = .22; fx.ember.material.opacity = .9; return fx;
  }
  /* mist and embers circle the boots: deterministic in t; `on` 0..1 fades the whole thing */
  function fxAura(fx, rig, t, on) {
    const root = rig.J.root.position, set = (pts, n, f) => { const a = pts.geometry.attributes.position; for (let i = 0; i < n; i++) { const q = f(i); a.setXYZ(i, q[0], q[1], q[2]); } a.needsUpdate = true; };
    fx.mist.visible = fx.ember.visible = on > 0; fx.mist.material.opacity = .22 * on; fx.ember.material.opacity = .9 * on;
    set(fx.mist, 70, i => { const a = hash(i, 1) * PI * 2 + t * (.12 + hash(i, 2) * .2), r = .12 + hash(i, 3) * .42, u = ((t * .1 + hash(i, 4)) % 1); return [root.x + Math.cos(a) * r, .02 + u * .22, root.z + Math.sin(a) * r * .8]; });
    set(fx.ember, 26, i => { const u = ((t * (.28 + hash(i, 5) * .2) + hash(i, 6)) % 1), a = hash(i, 7) * PI * 2 + Math.sin(t * .8 + i) * .5; return [root.x + Math.cos(a) * (.1 + hash(i, 8) * .35), .04 + u * .75, root.z + Math.sin(a) * (.1 + hash(i, 9) * .35)]; });
  }

  /* tint a rig toward a colour (clones each material once, remembers the original colour) */
  function tint(rig, hex, k) {
    const c = new T.Color(hex);
    rig.J.root.traverse(o => { if (!o.isMesh || o.userData.ink) return; if (!o.userData.tm) { o.material = o.material.clone(); o.userData.tm = o.material.color.clone(); o.userData.tm0 = o.material; } o.material.color.copy(o.userData.tm).lerp(c, k); });
  }
  function fade(rig, a) { rig.J.root.traverse(o => { if (o.isMesh && !o.userData.ink && o.material) { o.material.transparent = a < 1; o.material.opacity = a; o.visible = a > .01; } }); }

  /* ---------- the kill ---------- */
  const K = { approach: [0, .9], grab: [.9, 1.15], lift: [1.15, 2.3], pull: [2.3, 3.3], feint: [3.3, 4.1], bite: [4.1, 6.1], white: [5.5, 6.1], drop: 6.1, dissolve: [6.75, 7.9], end: 8.6 };
  const VICT = { z: 1.4, lift: .14 };   // 1.4 (was 1.3): hips 0.58 m apart in the lift instead of 0.48, so the victim hangs clear of the coat; hands still reach the neck (error 0.047 m; 1.5 drifts to 0.10)
  function victimPose(t) {
    const P = STAND(), hold = t >= K.grab[0]; const tw = hold ? Math.sin(t * 41) * .5 + Math.sin(t * 27 + 1) * .3 : 0;
    P.curlL = hold ? .5 + .45 * Math.sin(t * 17) * Math.sin(t * 3.1) : .25; P.curlR = hold ? .55 + .4 * Math.sin(t * 19 + 2) * Math.sin(t * 2.7) : .25; P.thumbL = P.thumbR = hold ? .5 + .4 * Math.sin(t * 23) : .2;
    if (hold) { P.head = [-.32, 0, 0]; P.neck = [-.1, 0, 0]; P.handL = { p: [.3, -.34, .1], q: [0, 0, 0], pole: [.6, -.3, -.5] }; P.handR = { p: [-.3, -.34, .1], q: [0, 0, 0], pole: [-.6, -.3, -.5] }; P.footL.toe = P.footR.toe = -.5; }
    return P;
  }
  /* ctx: { vamp, victim, fx }. Returns { P, info } and leaves both rigs, the particles and the tints in the state of time t. info: stage (1..3), thud (true on the impact frame window), shake (0..1), drained (0..1) */
  function kill(ctx, t) {
    const V = ctx.vamp, X = ctx.victim, info = { stage: t < K.lift[1] ? 1 : t < K.bite[0] ? 2 : 3, thud: false, shake: 0 };
    const hold = t >= K.grab[0], released = t >= K.drop, fall = released ? t - K.drop : 0;
    // ---- victim: stands, is grabbed (cold blue at once), lifted, pulled in, drained (white), dropped, dissolves
    /* height rule: a victim shorter than the Vampire is lifted by the neck (VICT.lift). A victim as tall or taller is NOT lifted: the Vampire levitates up to the victim's neck level and does the same grab and bite there.
       ctx.victimHeight (m, default 1.66) is the victim's standing height; the Vampire is V.height or 1.75. */
    const vh = ctx.victimHeight || 1.66, hv = V.height || 1.75, tall = vh >= hv, rise = tall ? (vh - hv + .14) : 0;
    const lift = tall ? 0 : VICT.lift * sm(seg(t, K.lift[0], K.lift[1])) * (released ? 0 : 1);
    const pull = sm(seg(t, K.pull[0], K.pull[1]));
    let vy = lift, vz = VICT.z - .44 * pull, tip = 0, bounce = 0;
    if (released) { const g = 9.8 * 1.6, tf = Math.sqrt(2 * VICT.lift / g); vy = VICT.lift - .5 * g * Math.min(fall, tf) ** 2; tip = sm(seg(fall, 0, .55)); vy = Math.max(0, vy); if (fall > tf) { const a = fall - tf; bounce = Math.exp(-a * 9) * Math.abs(Math.sin(a * 16)) * .035; info.thud = a < .16; info.shake = Math.exp(-a * 7); vy += bounce; } }
    X.J.root.position.set(0, vy, vz); X.J.root.rotation.set(tip * (PI / 2 - .12), PI, 0); const XP = victimPose(t); if (released) { XP.handL.p = [.28, -.4, -.12]; XP.handR.p = [-.28, -.4, -.12]; XP.head = [.1, 0, .3]; XP.neck = [0, 0, 0]; XP.curlL = XP.curlR = .3; }
    L5.solve(X, XP); X.J.root.updateMatrixWorld(true);
    const blue = hold ? sm(seg(t, K.grab[0] + .02, K.grab[0] + .2)) : 0, white = sm(seg(t, K.white[0], K.white[1])); tint(X, '#8fcaff', blue * (1 - white)); if (white > 0) tint(X, '#f4f8ff', Math.max(blue * (1 - white), white));
    info.tintHex = white > 0 ? '#f4f8ff' : '#8fcaff'; info.tintK = white > 0 ? Math.max(blue * (1 - white), white) : blue * (1 - white);   // what a real victim piece should show (game.js copies it onto the piece)
    const dis = sm(seg(t, K.dissolve[0], K.dissolve[1])); fade(X, 1 - dis); info.drained = white; info.alpha = 1 - dis; info.lift = vy; info.tip = tip; info.vz = vz;
    // ---- vampire
    if (released) { if (rise) V.J.root.position.y = rise * (1 - sm(seg(fall, 0, .5))); const Pa = after(ctx, fall); fxBite(ctx, t, V, X, true, true); return { P: Pa, info }; }
    const P = STAND(); const ap = sm(seg(t, K.approach[0], K.approach[1])), lean = sm(seg(t, K.pull[0], K.feint[0]));
    const vz0 = mixn(0, .8, ap); V.J.root.position.set(0, rise * sm(seg(t, K.lift[0], K.lift[1])), vz0 - .1 * sm(seg(t, K.pull[0], K.pull[1])));
    P.footL = { p: [.12, 0, mixn(0, .34, ap)], yaw: -.05, toe: 0 }; P.footR = { p: [-.12, 0, mixn(0, -.24, ap)], yaw: .05, toe: 0 };   // shorter lunge: the sculpt's flat-shaded coat folds stretch on a deep thigh / shin split
    P.hip = { p: [0, -.035 * ap, .02 * ap], r: [0, 0, 0] }; P.spine = [.10 * ap + .12 * lean, 0, 0]; P.chest = [.04 * ap + .08 * lean, 0, 0]; P.neck = [0, 0, 0]; P.head = [-.12 * ap - .1 * lean, 0, .06];
    P.curlL = P.curlR = mixn(.3, .98, sm(seg(t, K.grab[0], K.grab[1]))); P.thumbL = P.thumbR = mixn(.3, .85, sm(seg(t, K.grab[0], K.grab[1])));
    const gripLocal = (sd) => _v.set(sd * .05, .02, .0).applyMatrix4(X.J.neck.matrixWorld);                       // the victim's neck, a little behind the throat on each side
    const hq = [-1.25, 0, 0];
    // feint then bite: the mouth goes to the victim's mouth (the near-kiss), tilts away at the last second and lands on the side of the neck
    const fe = sm(seg(t, K.feint[0], K.feint[0] + .55)), turn = sm(seg(t, K.feint[0] + .5, K.feint[1])), bt = t >= K.bite[0];
    const headSide = mixn(0, .62, turn); P.head[1] = headSide; P.head[2] += mixn(0, .42, turn); P.neck[2] = mixn(0, .2, turn);
    const mouthP = () => V.anchors.mouth.getWorldPosition(_w).clone();
    const mouthT = new T.Vector3(); const nk = X.J.neck.getWorldPosition(new T.Vector3()), hd = X.J.head.getWorldPosition(new T.Vector3());
    const faceMouth = hd.clone().add(new T.Vector3(0, -.012, .0)); faceMouth.z += .07 * (1);   // the victim faces -Z; its mouth is in front of its head centre toward the Vampire (+Z of the world is the victim's back, -Z its face): see below
    faceMouth.copy(hd); faceMouth.y -= .012; faceMouth.z -= .085;                                                       // the victim's face looks toward -Z, so its mouth is 8 cm toward -Z of the head centre
    const neckSide = nk.clone(); neckSide.y += -.02; neckSide.x += .09 + clamp((1.66 - vh) * .06, 0, .03); neckSide.z += -.04;
    mouthT.copy(faceMouth).lerp(neckSide, turn); if (t >= K.feint[0]) { mouthT.z += .06 * (1 - fe) }
    if (t >= K.lift[1]) { V.J.root.updateMatrixWorld(true); reach(V, P, mouthP, mouthT.clone().add(new T.Vector3(0, 0, .0)), 1); }
    // both hands on the victim's neck
    if (t >= K.approach[0]) { L5.solve(V, P); const l = gripLocal(1).clone(), r = gripLocal(-1).clone(); const gr = sm(seg(t, K.approach[0] + .35, K.grab[0])); const hl = toChest(V, l, new T.Vector3()), hr = toChest(V, r, new T.Vector3());
      const free = (sd) => [sd * .25, -.46 + .55 * ap, .03 + .22 * ap]; P.handL = { p: [mixn(free(1)[0], hl.x, gr), mixn(free(1)[1], hl.y, gr), mixn(free(1)[2], hl.z, gr)], q: [mixn(0, hq[0], gr), 0, 0], pole: [.8, -.7, -.15] }; P.handR = { p: [mixn(free(-1)[0], hr.x, gr), mixn(free(-1)[1], hr.y, gr), mixn(free(-1)[2], hr.z, gr)], q: [mixn(0, hq[0], gr), 0, 0], pole: [-.8, -.7, -.15] }; }
    L5.solve(V, P); sway(V, t, ap < 1 ? .5 : 0, ap * (1 - lean));
    // after the drop the Vampire lets go: the hands and head relax (handled by the aftermath blend in L5V.after); the kill frame itself stops at the drop
    // ---- particles: the blue stream from the bite (deterministic in t), ash after the dissolve starts
    const bp = fxBite(ctx, t, V, X, bt, released); info.bite = bp; V.J.root.updateMatrixWorld(true);
    return { P, info };
  }
  function fxBite(ctx, t, V, X, bt, released) {
    const fx = ctx.fx; if (!fx) return null; const a = fx.blood.geometry.attributes.position, n = 60, bp = X.J.neck.getWorldPosition(new T.Vector3()); bp.y += .04; bp.x += .06;
    for (let i = 0; i < n; i++) {
      const tb = K.bite[0] + .15 + i * .042, age = t - tb; if (!bt || age < 0 || age > 1.3) { a.setXYZ(i, 0, -50, 0); continue; }
      const side = (hash(i, 11) - .5) * .02, fy = Math.max(0, bp.y - .5 * 4.5 * age * age - 0.22 * age), y = fy; const flow = Math.min(age, .35); a.setXYZ(i, bp.x + side + .02 * flow + (t > K.drop ? 0 : 0), Math.max(.01, y), bp.z + .02 + (hash(i, 12) - .5) * .015);
    }
    a.needsUpdate = true; fx.blood.visible = true;
    const b = fx.ash.geometry.attributes.position, dp = sm(seg(t, K.dissolve[0], K.dissolve[1])); fx.ash.visible = dp > 0 && dp < 1.01;
    for (let i = 0; i < 80; i++) { if (dp <= 0) { b.setXYZ(i, 0, -50, 0); continue; } const u = hash(i, 21), age = Math.max(0, t - K.dissolve[0] - u * .5); b.setXYZ(i, (hash(i, 22) - .5) * .5, .1 + hash(i, 23) * 1.0 + age * .45, X.J.root.position.z + (hash(i, 24) - .5) * .45 + .2); }
    b.needsUpdate = true; return bp;
  }
  function after(ctx, t, tk) {                                    // t = seconds since the drop; the Vampire straightens, wipes his mouth with the back of the right glove, grins
    const V = ctx.vamp, P = STAND(), up = sm(seg(t, 0, .9)), wipe = Math.sin(PI * clamp(seg(t, 1.1, 2.3), 0, 1)) * (t < 2.3 ? 1 : 0);
    V.J.root.position.set(0, 0, .7); P.footL = { p: [.12, 0, .34], yaw: -.05, toe: 0 }; P.footR = { p: [-.12, 0, -.24], yaw: .05, toe: 0 }; const a = 1 - up; P.hip = { p: [0, -.035 * a, .02 * a], r: [0, 0, 0] }; P.spine = [.12 * a, 0, 0]; P.chest = [.05 * a, 0, 0]; P.head = [-.02 - .12 * wipe, .3 * wipe, .06 + .1 * wipe];
    P.handR = { p: [mixn(-.25, -.1, wipe), mixn(-.46, .02, wipe), mixn(.03, .24, wipe)], q: [-1.3 * wipe, 0, .6 * wipe], pole: [-.7, .1, -.3] }; P.curlR = .45; L5.solve(V, P); sway(V, t, 0, 0); return P;
  }

  VG.L5V = { WALK_T, WALK_V, STRIDE, K, VICT, KNEEL, STAND, lerpPose, idle, rise, stand, walk, move, kill, after, makeFx, fxAura, tint, fade, sway, reach };
})();
