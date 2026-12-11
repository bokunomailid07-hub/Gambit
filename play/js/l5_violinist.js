/* Void Gambit - Level 5, Black Bishop: the Violinist's motion (VG.L5I). NOT wired into the game: it needs VG.L5 (l5_rigs.js) and is driven by the dev page tools/l5_violinist_preview.html.

   Everything is a PURE FUNCTION of (rig, t): every joint is rewritten from scratch through VG.L5.solve each call (no accumulated state), so any frame can be rendered on its own and the .glb body follows
   because solve() ends in rig.glbSync. The violin is always parented to the head (chin anchor) and the bow to the violin (contact anchor), so nothing is re-parented between states; the hands follow the
   violin's neckGrip and the bow's frogGrip anchors.

   States:
     idle(rig, t)               elegant, analytical: upright, the violin poised just off the chinrest, the bow resting lightly on the strings; slow breathing and a slow head tilt; the right fingers tap
                                the bow in a short pattern every few seconds
     finish(ctx, t)             the kill: ctx = { rig, kind: 1 | 2 }. 4.6 s at 1x (wind-up .6, build to 2.3, hit, release, recovery) like the Guitarist
                                kind 1 violent down-bowing: hunched forward, short hard strokes that speed up, razor-sharp emerald arcs thrown forward
                                kind 2 deep absorption: eyes closed, head tilted, long strokes and blurring left fingers, swirling emerald halos around the body
     info returned by finish:   { stage, hit, wave, beats, energy, kind, done }
   FX (makeFx / fxAura / fxFinish): a slow silver-emerald ripple on the floor with a few motes; the finishers add forward arcs (1) or rotating halos (2). Counts drop on the Low tier; nothing is allocated per frame. */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI, B = L5.basis;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
  const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

  /* ---------- pose tables: P = the body table for L5.solve, V = the violin on the head (chin anchor), W = the bow on the violin (contact anchor) ---------- */
  const FL = { prop: 'violin', anchor: 'neckGrip', off: [0, 0, -.015] }, FR = { prop: 'bow', anchor: 'frogGrip' };
  const IDLE = () => ({
    P: { hip: { p: [0, 0, 0], r: [0, -.07, 0] }, spine: [.02, .05, 0], chest: [0, .06, 0], neck: [.02, -.08, .02], head: [.05, -.12, .06], footL: { p: [.12, 0, .04], yaw: -.2, toe: 0 }, footR: { p: [-.11, 0, -.04], yaw: .2, toe: 0 },
      handL: { follow: FL, q: [-1.2, 0, 1.5], pole: [.2, -.5, .4] }, handR: { follow: FR, q: [-.6, 0, 0], pole: [-.4, -.4, -.5] }, curlL: .5, curlR: .55, thumbL: .3, thumbR: .3 },
    V: { pos: [.06, -.12, .07], q: B([.2, -.42, .88], [-.05, 1, .12]) }, W: { pos: [0, -.012, .045], q: B([-1, .05, 0], [0, 0, -1]) } });
  const BOW1 = () => ({   // 1: hunched, aggressive down-bow
    P: { hip: { p: [0, -.07, .03], r: [0, -.12, 0] }, spine: [.4, .1, 0], chest: [.16, .12, 0], neck: [.16, -.1, .05], head: [.2, -.2, .16], footL: { p: [.17, 0, .08], yaw: -.35, toe: 0 }, footR: { p: [-.15, 0, -.13], yaw: .3, toe: 0 },
      handL: { follow: FL, q: [-1.2, 0, 1.5], pole: [.2, -.5, .4] }, handR: { follow: FR, q: [-.6, 0, 0], pole: [-.4, -.4, -.5] }, curlL: .65, curlR: .85, thumbL: .3, thumbR: .3 },
    V: { pos: [.05, -.05, .035], q: B([.22, -.16, .96], [-.05, 1, .12]) }, W: { pos: [0, -.012, .045], q: B([-1, .05, 0], [0, 0, -1]) } });
  const BOW2 = () => ({   // 2: lost in the music: the head tilted, a slight back-arch, the weight swaying
    P: { hip: { p: [0, -.02, 0], r: [0, -.1, .0] }, spine: [-.08, .08, 0], chest: [-.04, .12, 0], neck: [.02, -.12, .1], head: [.02, -.18, .36], footL: { p: [.13, 0, .06], yaw: -.3, toe: 0 }, footR: { p: [-.12, 0, -.1], yaw: .3, toe: 0 },
      handL: { follow: FL, q: [-1.2, 0, 1.5], pole: [.2, -.5, .4] }, handR: { follow: FR, q: [-.6, 0, 0], pole: [-.4, -.4, -.5] }, curlL: .55, curlR: .8, thumbL: .3, thumbR: .3 },
    V: { pos: [.05, -.05, .035], q: B([.22, -.16, .96], [-.05, 1, .12]) }, W: { pos: [0, -.012, .045], q: B([-1, .05, 0], [0, 0, -1]) } });
  const KINDS = { 1: BOW1, 2: BOW2 };

  function lerpAny(a, b, u) {
    if (typeof a === 'number') return a + (b - a) * u; if (Array.isArray(a)) return a.map((x, i) => lerpAny(x, b[i], u));
    if (a && typeof a === 'object' && !a.isQuaternion) { const o = {}; for (const k in a) o[k] = k in b ? lerpAny(a[k], b[k], u) : a[k]; return o; } return u < .5 ? a : b;
  }
  const _q = new T.Quaternion();
  const mixq = (a, b, u) => _q.copy(a).slerp(b, u).clone();
  function blend(A, Bp, u) { return { P: lerpAny(A.P, Bp.P, u), V: { pos: lerpAny(A.V.pos, Bp.V.pos, u), q: mixq(A.V.q, Bp.V.q, u) }, W: { pos: lerpAny(A.W.pos, Bp.W.pos, u), q: mixq(A.W.q, Bp.W.q, u) } }; }
  function apply(rig, S, close) {
    L5.snap(rig.props.violin, 'chin', rig.J.head, S.V.pos, S.V.q); L5.snap(rig.props.bow, 'contact', rig.props.violin.group, S.W.pos, S.W.q); L5.solve(rig, S.P);
    if (close != null) eyes(rig, close);
  }
  /* eyes closed (kind 2): the .glb carries the eyes as small emissive decal meshes whose name contains 'eye'; flatten them. The proxy has none. */
  function eyes(rig, c) {
    if (!rig._eyes) { rig._eyes = []; rig.J.root.traverse(o => { if (o.isMesh && /eye/i.test(o.name || '')) rig._eyes.push(o); }); }
    rig._eyes.forEach(o => { o.scale.y = 1 - .9 * c; });
  }

  /* ---------- idle ---------- */
  function idle(rig, t) {
    const S = IDLE(), P = S.P, br = Math.sin(t * 1.6), cyc = t % 5.5, tap = sm(seg(cyc, 3.2, 3.3)) * (1 - sm(seg(cyc, 4.6, 4.7)));
    P.chest[0] += .012 * br; P.spine[0] += .008 * br; P.head[2] += .035 * Math.sin(t * .5); P.head[1] += .04 * Math.sin(t * .31);
    P.curlR = .55 + tap * (.1 + .1 * Math.max(0, Math.sin(t * 9.5)));          // four or five light taps of the right fingers on the bow, every 5.5 s
    S.W.pos = [.004 * Math.sin(t * .8), -.012, .045];                          // the bow barely drifts on the strings
    apply(rig, S, 0); return S;
  }

  /* ---------- the kill ---------- */
  const TL = { wind: [0, .6], build: [.6, 2.3], hit: 2.3, release: [2.36, 3.4], recover: [3.4, 4.6] }, END = TL.recover[1];
  function finish(ctx, t) {
    const rig = ctx.rig, kind = ctx.kind === 2 ? 2 : 1, start = IDLE(), tgt = KINDS[kind]();
    const wind = sm(seg(t, TL.wind[0], TL.wind[1])), up = sm(seg(t, TL.wind[0], TL.build[1])), rec = sm(seg(t, TL.recover[0], TL.recover[1])), rel = sm(seg(t, TL.release[0], TL.release[1]));
    let S = blend(start, tgt, up); const P = S.P, energy = sm(seg(t, TL.build[0], TL.build[1])), tau = Math.max(0, t - TL.build[0]);
    const antic = Math.sin(PI * wind) * (t < TL.build[0] ? 1 : 0); P.hip.p[1] -= .03 * antic; P.spine[0] += .06 * antic;
    const live = (t < TL.hit ? 1 : 1 - rel);
    let stroke, close = 0;
    if (kind === 1) {    // short hard strokes that speed up: phase = 2pi (1.3 tau + .3 tau^2), about 2.3 Hz at the hit, then steady
      const tp = Math.min(tau, TL.hit - TL.build[0]), ph = 2 * PI * (1.3 * tp + .3 * tp * tp + 1.9 * Math.max(0, tau - tp)), x = .13 * Math.sin(ph) * energy * live;
      S.W.pos = [x, -.012, .045]; stroke = Math.cos(ph) * energy * live; P.head[0] += .08 * stroke; P.spine[0] += .06 * stroke; P.hip.p[1] += .012 * Math.abs(stroke) * -1;
    } else {            // long, slow, sweeping strokes; the left fingers blur; the whole body sways
      const ph = 2 * PI * .85 * tau, x = .15 * Math.sin(ph) * energy * live;
      S.W.pos = [x, -.012, .045]; stroke = Math.cos(ph) * energy * live; P.hip.r[2] += .05 * Math.sin(t * 1.3) * energy * live; P.spine[2] += .05 * Math.sin(t * 1.3 + .5) * energy * live;
      P.curlL = .45 + .3 * (.5 + .5 * Math.sin(t * 15)) * energy * live; close = sm(seg(t, .3, 1)) * (1 - rec);
    }
    const kick = Math.sin(PI * seg(t, TL.hit, TL.hit + .12)); P.hip.p[1] -= .025 * kick; P.spine[0] += (kind === 1 ? .1 : -.06) * kick;   // the impact kick, eased over 120 ms
    if (t >= TL.release[0]) S = blend(S, IDLE(), rec);
    apply(rig, S, close);
    const hitW = t >= TL.hit && t < TL.hit + .06 ? 1 : 0, period = kind === 1 ? .25 : .55;
    const stage = t < TL.wind[1] ? 'wind' : t < TL.hit ? 'build' : t < TL.release[0] ? 'hit' : t < TL.recover[0] ? 'release' : 'recover';
    const pulses = t < TL.build[0] ? 0 : Math.floor((Math.min(t, TL.hit) - TL.build[0]) / period) + 1;
    return { stage, hit: hitW, wave: t < TL.build[0] ? 0 : ((Math.min(t, TL.hit + .9) - TL.build[0]) % period) / period, beats: pulses, period, energy, kind, done: t >= END };
  }

  /* ---------- FX ---------- */
  let _dot = null;
  function dot() { if (_dot) return _dot; const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return (_dot = new T.CanvasTexture(c)); }
  function mkPoints(n, size, hex) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new T.PointsMaterial({ color: hex, map: dot(), alphaTest: .01, size, transparent: true, opacity: 1, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true }); const p = new T.Points(g, m); p.frustumCulled = false; p.visible = false; return p;
  }
  const addMat = hex => new T.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
  function makeFx(scene, tier) {
    const low = tier === 'low' || tier === 'mobile', fx = { low, nM: low ? 10 : 28, nA: low ? 3 : 5 };
    fx.mote = mkPoints(fx.nM, .05, '#7dffcf'); scene.add(fx.mote);
    fx.ripple = [0, 1].map(() => { const m = new T.Mesh(new T.RingGeometry(.92, 1, low ? 24 : 48), addMat('#9fffe0')); m.rotation.x = -PI / 2; m.position.y = .012; m.visible = false; scene.add(m); return m; });
    fx.arcs = []; for (let i = 0; i < fx.nA; i++) { const m = new T.Mesh(new T.RingGeometry(.9, 1, low ? 16 : 32, 1, -.9, 1.8), addMat('#38ffb0')); m.visible = false; scene.add(m); fx.arcs.push(m); }
    fx.halos = []; for (let i = 0; i < (low ? 2 : 3); i++) { const m = new T.Mesh(new T.TorusGeometry(1, .012, 6, low ? 28 : 56), addMat('#6dffd0')); m.rotation.x = PI / 2; m.visible = false; scene.add(m); fx.halos.push(m); }
    return fx;
  }
  /* silver-emerald harmonic ripple: two floor rings expanding in turn every 2.6 s, a few motes drifting up; k 0..1 (0.3 resting) */
  function fxAura(fx, rig, t, k) {
    const root = rig.J.root.position;
    fx.ripple.forEach((m, i) => { const u = ((t / 2.6) + i * .5) % 1; m.visible = k > 0; m.position.x = root.x; m.position.z = root.z; const r = .15 + .75 * u; m.scale.set(r, r, r); m.material.opacity = (1 - u) * (.1 + .35 * k) * Math.min(1, u * 6); });
    const a = fx.mote.geometry.attributes.position; fx.mote.visible = k > 0; fx.mote.material.opacity = clamp(.3 + .6 * k, 0, 1);
    for (let i = 0; i < fx.nM; i++) { const u = (t * (.12 + hash(i, 1) * .2) * (.6 + k) + hash(i, 2)) % 1, an = hash(i, 3) * PI * 2 + t * .3, r = .15 + hash(i, 4) * .3; a.setXYZ(i, root.x + Math.cos(an) * r, .1 + u * (.9 + .5 * k), root.z + Math.sin(an) * r * .8); } a.needsUpdate = true;
  }
  /* finishers: kind 1 throws a razor emerald arc forward on every stroke pulse; kind 2 raises three rotating halos around the body */
  function fxFinish(fx, rig, info, t) {
    const root = rig.J.root.position, n = fx.arcs.length;
    fx.arcs.forEach((m, i) => {
      let p = info.beats; while (p > 0 && p % n !== i) p--;
      if (info.kind !== 1 || p < 1 || info.stage === 'recover') { m.visible = false; return; }
      const age = (info.beats - p) * info.period + info.wave * info.period, u = clamp(age / .8, 0, 1);
      m.visible = u < 1; if (!m.visible) return; const s = .25 + .9 * u; m.scale.set(s, s * .8, s); m.position.set(root.x, 1.0 + .12 * Math.sin(p * 2.3), root.z + .35 + 1.5 * u); m.rotation.set(0, 0, p % 2 ? .35 : -.35); m.material.opacity = (1 - u) * (.55 + .35 * info.energy);
    });
    fx.halos.forEach((m, i) => {
      const on = info.kind === 2 && info.stage !== 'recover' && t >= TL.wind[1] - .2; m.visible = on; if (!on) return;
      const e = info.energy, r = .5 + .22 * i + .06 * Math.sin(t * 2 + i); m.scale.set(r, r, r); m.position.set(root.x, .35 + i * .5 + .05 * Math.sin(t * 1.7 + i), root.z); m.rotation.set(PI / 2 + .35 * Math.sin(t * .9 + i * 2), t * (.8 + .5 * i), 0); m.material.opacity = (.15 + .6 * e) * (info.stage === 'release' ? .5 : 1);
    });
  }

  VG.L5I = { TL, END, KINDS, IDLE, BOW1, BOW2, idle, finish, makeFx, fxAura, fxFinish, lerpAny };
})();
