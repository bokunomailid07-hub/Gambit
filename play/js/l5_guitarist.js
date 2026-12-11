/* Void Gambit - Level 5, Black King: the Metal Guitarist's motion (VG.L5G). NOT wired into the game: it needs VG.L5 (l5_rigs.js) and is driven by the dev page tools/l5_guitarist_preview.html.

   Everything is a PURE FUNCTION of (rig, t): every joint is rewritten from scratch through VG.L5.solve each call (no accumulated state), so any frame can be rendered on its own and the .glb body follows
   because solve() ends in rig.glbSync. The guitar is snapped to the chest strap pin first (L5.snap), the hands follow the guitar's neckGrip / strumGrip anchors.

   States:
     idle(rig, t)               slouched rocker: weight on the left hip, head nodding on a 112 bpm pulse, the right toe tapping the beat, the strum hand idly picking and, every few seconds, a short flurry
     finish(ctx, t)             the kill: ctx = { rig, kind: 1 | 2 | 3, fx? }. 4.6 s at 1x: wind-up, escalating shred, a hit-stop impact beat (info.hit), release, recovery to idle.
                                kind 1 wide power stance (lean in, furious mid-range riff), kind 2 back-arch solo (guitar to the sky, vertical eruption), kind 3 ground drop (one knee down, shredding at floor level)
     info returned by finish:   { stage: 'wind' | 'build' | 'hit' | 'release' | 'recover', hit: 0..1 (the 60 ms impact window), wave: 0..1 (shockwave radius progress per pulse), beats: n (pulses so far) }
   FX (VG.L5G.makeFx / fxAura / fxWaves): an amber-crimson ember aura that follows the root and swells with `k` (0.3 rest, .7 selected, 1 attack), plus shockwave rings; point and ring counts drop on the Low tier. */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI, B = L5.basis;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), mixn = (a, b, u) => a + (b - a) * u;
  const BPM = 112, BEAT = 60 / BPM;
  const hash = (i, k) => { const s = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s); };

  /* ---------- pose tables ---------- */
  const FOLLOW_L = { prop: 'guitar', anchor: 'neckGrip', off: [0, 0, -.03] }, FOLLOW_R = { prop: 'guitar', anchor: 'strumGrip', off: [0, 0, .02] };
  /* a pose = the body table `P` plus the guitar snap { pos (chest space), q (quaternion) } */
  const REST = () => ({
    P: { hip: { p: [.03, -.01, 0], r: [0, 0, .07] }, spine: [.07, 0, -.05], chest: [0, 0, 0], neck: [0, 0, 0], head: [.1, .1, .06], footL: { p: [.15, 0, 0], yaw: -.25, toe: 0 }, footR: { p: [-.14, 0, .02], yaw: .2, toe: 0 },
      handL: { follow: FOLLOW_L, q: [-.2, 0, 1.4], pole: [.4, -.5, .2] }, handR: { follow: FOLLOW_R, q: [-1.1, 0, -.9], pole: [-.5, -.4, -.1] }, curlL: .65, curlR: .45, thumbL: .3, thumbR: .3 },
    G: { pos: [0, -.12, .12], q: B([.93, .3, .1], [0, 0, 1]) } });
  const POWER = () => ({    // 1: legs planted wide, hips low, leaning hard into the riff
    P: { hip: { p: [0, -.16, .02], r: [0, -.15, 0] }, spine: [.34, .1, 0], chest: [.14, .14, 0], neck: [.1, 0, 0], head: [.34, .1, 0], footL: { p: [.4, 0, .14], yaw: -.5, toe: 0 }, footR: { p: [-.36, 0, -.1], yaw: .3, toe: 0 },
      handL: { follow: FOLLOW_L, q: [-.2, 0, 1.4], pole: [.4, -.5, .2] }, handR: { follow: FOLLOW_R, q: [-1.1, 0, -.9], pole: [-.5, -.4, -.1] }, curlL: .7, curlR: .6, thumbL: .3, thumbR: .3 },
    G: { pos: [0, -.1, .14], q: B([.9, .42, .05], [-.05, -.1, 1]) } });
  const ARCH = () => ({     // 2: a deep back-bend, the guitar thrown up toward the sky, head back
    P: { hip: { p: [0, -.07, .1], r: [-.12, 0, 0] }, spine: [-.42, 0, 0], chest: [-.22, 0, 0], neck: [-.22, 0, 0], head: [-.5, 0, 0], footL: { p: [.3, 0, -.04], yaw: -.4, toe: 0 }, footR: { p: [-.28, 0, -.14], yaw: .4, toe: 0 },
      handL: { follow: FOLLOW_L, q: [-.2, 0, 1.4], pole: [.4, .2, -.2] }, handR: { follow: FOLLOW_R, q: [-1.1, 0, -.9], pole: [-1, -.3, -.5] }, curlL: .7, curlR: .6, thumbL: .3, thumbR: .3 },
    G: { pos: [0, -.04, .17], q: B([.34, .92, .12], [0, -.1, 1]) } });
  const DROP = () => ({     // 3: down on one knee, leaning back, shredding at floor level
    P: { hip: { p: [0, -.5, .0], r: [0, .15, 0] }, spine: [-.26, .05, 0], chest: [-.12, .1, 0], neck: [-.1, 0, 0], head: [-.24, .1, 0], footL: { p: [.18, 0, .42], yaw: -.15, toe: 0 }, footR: { p: [-.12, .075, -.36], yaw: .2, toe: 0 },
      handL: { follow: FOLLOW_L, q: [-.2, 0, 1.4], pole: [.5, -.2, .3] }, handR: { follow: FOLLOW_R, q: [-1.1, 0, -.9], pole: [-.5, -.3, -.1] }, curlL: .7, curlR: .6, thumbL: .3, thumbR: .3 },
    G: { pos: [0, -.1, .14], q: B([.85, .5, .1], [0, 0, 1]) } });
  const KINDS = { 1: POWER, 2: ARCH, 3: DROP };

  function lerpAny(a, b, u) {
    if (typeof a === 'number') return a + (b - a) * u; if (Array.isArray(a)) return a.map((x, i) => lerpAny(x, b[i], u));
    if (a && typeof a === 'object' && !a.isQuaternion) { const o = {}; for (const k in a) o[k] = k in b ? lerpAny(a[k], b[k], u) : a[k]; return o; } return u < .5 ? a : b;
  }
  const _q = new T.Quaternion();
  function blend(A, Bp, u) { return { P: lerpAny(A.P, Bp.P, u), G: { pos: lerpAny(A.G.pos, Bp.G.pos, u), q: _q.copy(A.G.q).slerp(Bp.G.q, u).clone() } }; }
  function apply(rig, S) {
    const G = rig.props.guitar; L5.snap(G, 'strapTop', rig.J.chest, S.G.pos, S.G.q); L5.solve(rig, S.P);
  }
  /* hair and jacket sway: the .glb body gets it from L5.update's velocity spring, nothing to do here */

  /* ---------- idle ---------- */
  function idle(rig, t) {
    const S = REST(), P = S.P, ph = t / BEAT, nod = Math.sin(PI * ph), tap = Math.max(0, Math.sin(2 * PI * ph));
    P.head[0] += .05 * nod; P.head[1] += .05 * Math.sin(t * .6); P.spine[0] += .012 * Math.sin(t * 1.9); P.chest[0] += .01 * Math.sin(t * 1.9);
    P.footR.toe = .2 * tap; P.footR.p = [-.14, .012 * tap, .02];                                   // the right toe lifts and taps on every beat
    const cyc = t % 6.4, flurry = sm(seg(cyc, 4.2, 4.35)) * (1 - sm(seg(cyc, 4.9, 5.1)));          // every 6.4 s a short riff of the strum hand
    const idleTap = Math.sin(t * 2 * PI / (BEAT * 2));                                              // otherwise a lazy half-time pick
    const sh = flurry * Math.sin(t * 46) * .03 + (1 - flurry) * .008 * Math.max(0, idleTap);
    P.handR.follow = { prop: 'guitar', anchor: 'strumGrip', off: [0, sh, .02] };
    P.curlL = .65 + .04 * Math.sin(t * .9); P.curlR = .45 + .1 * flurry + .05 * Math.max(0, idleTap);
    apply(rig, S); return S;
  }

  /* ---------- the kill ---------- */
  const TL = { wind: [0, .6], build: [.6, 2.3], hit: 2.3, release: [2.36, 3.4], recover: [3.4, 4.6] };
  const END = TL.recover[1];
  function finish(ctx, t) {
    const rig = ctx.rig, kind = ctx.kind || 1, start = idle(rig, 0), tgt = KINDS[kind]();
    const wind = sm(seg(t, TL.wind[0], TL.wind[1])), up = sm(seg(t, TL.wind[0], TL.build[1])), rel = sm(seg(t, TL.release[0], TL.release[1])), rec = sm(seg(t, TL.recover[0], TL.recover[1]));
    /* anticipation: a small crouch and the guitar drawn back (u < 0); then the full pose */
    let S = blend(start, tgt, up); const P = S.P;
    const antic = Math.sin(PI * wind) * (t < TL.build[0] ? 1 : 0); P.hip.p[1] -= .05 * antic; P.spine[0] += .08 * antic; P.head[0] -= .1 * antic;
    const energy = sm(seg(t, TL.build[0], TL.build[1]));                                            // escalates through the build
    const sh = Math.sin(t * 52) * (.012 + .03 * energy) * (kind === 2 ? .35 : 1) * (t < TL.hit ? 1 : 1 - rel);   // the arch holds the arm nearly straight, so a smaller shake keeps the elbow from snapping                // the strum hand shreds faster and wider as it builds
    P.handR.follow = { prop: 'guitar', anchor: 'strumGrip', off: [0, sh, .02] };
    const bang = Math.sin(t * PI * 2 / BEAT) * .12 * energy * (kind === 2 ? .3 : 1); P.head[0] += bang; P.spine[0] += bang * .35;   // head-banging on the beat
    if (kind === 1) { P.hip.p[1] += Math.sin(t * PI * 2 / BEAT) * .012 * energy; }
    if (kind === 2) { P.spine[0] += -.06 * Math.sin(PI * seg(t, TL.build[0], TL.hit)); }          // the arch keeps deepening toward the hit
    if (kind === 3) { P.spine[1] += Math.sin(t * 9) * .04 * energy; }
    const hitW = t >= TL.hit && t < TL.hit + .06 ? 1 : 0;                                          // the 60 ms impact window (a hit-stop should freeze the clock here)
    const kick = Math.sin(PI * seg(t, TL.hit, TL.hit + .12)); P.hip.p[1] -= .03 * kick; P.spine[0] += (kind === 2 ? -.1 : .1) * kick;   // the impact kick, eased over 120 ms so the arms do not snap
    /* release and recovery: blend back to the idle stance (an idle that keeps time from t) */
    if (t >= TL.release[0]) { const back = idle(rig, t); S = blend(S, back, Math.max(rel * .0, rec)); }
    apply(rig, S);
    const stage = t < TL.wind[1] ? 'wind' : t < TL.hit ? 'build' : t < TL.release[0] ? 'hit' : t < TL.recover[0] ? 'release' : 'recover';
    const pulses = t < TL.build[0] ? 0 : Math.floor((Math.min(t, TL.hit) - TL.build[0]) / (BEAT / 2)) + 1;
    return { stage, hit: hitW, wave: t < TL.build[0] ? 0 : ((Math.min(t, TL.hit + .9) - TL.build[0]) % (BEAT / 2)) / (BEAT / 2), beats: pulses, energy, kind, done: t >= END };
  }

  /* ---------- FX: embers around the boots, shockwave rings on the floor ---------- */
  let _dot = null;   // one soft round sprite shared by all points (square default points read as pixels)
  function dot() { if (_dot) return _dot; const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.4, 'rgba(255,255,255,.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return (_dot = new T.CanvasTexture(c)); }
  function mkPoints(n, size, hex) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const m = new T.PointsMaterial({ color: hex, map: dot(), alphaTest: .01, size, transparent: true, opacity: 1, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true }); const p = new T.Points(g, m); p.frustumCulled = false; p.visible = false; return p;
  }
  /* tier: 'full' | 'low'. Counts are fixed up front, nothing is allocated per frame. */
  function makeFx(scene, tier) {
    const low = tier === 'low' || tier === 'mobile', fx = { low, nE: low ? 14 : 40, nR: low ? 2 : 4 };
    fx.ember = mkPoints(fx.nE, low ? .06 : .05, '#ff7a2a'); fx.glow = mkPoints(low ? 8 : 20, .22, '#7a1018'); scene.add(fx.ember, fx.glow);
    fx.rings = []; for (let i = 0; i < fx.nR; i++) { const m = new T.Mesh(new T.RingGeometry(.92, 1, low ? 24 : 48), new T.MeshBasicMaterial({ color: '#ff5a2a', transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending })); m.rotation.x = -PI / 2; m.position.y = .012; m.visible = false; scene.add(m); fx.rings.push(m); }
    return fx;
  }
  /* k: 0..1 intensity (0.3 resting, .7 selected, 1 attacking). Embers rise off the boots and jacket; a dim crimson glow breathes around the feet. */
  function fxAura(fx, rig, t, k) {
    const root = rig.J.root.position, set = (pts, n, f) => { const a = pts.geometry.attributes.position; for (let i = 0; i < n; i++) { const q = f(i); a.setXYZ(i, q[0], q[1], q[2]); } a.needsUpdate = true; };
    fx.ember.visible = fx.glow.visible = k > 0; fx.ember.material.opacity = clamp(.35 + .65 * k, 0, 1); fx.glow.material.opacity = .12 + .16 * k;
    set(fx.ember, fx.nE, i => { const u = (t * (.3 + hash(i, 1) * .35) * (.6 + k) + hash(i, 2)) % 1, a = hash(i, 3) * PI * 2 + Math.sin(t * .9 + i) * .4, r = .06 + hash(i, 4) * .32 * (.6 + k * .6); return [root.x + Math.cos(a) * r, .03 + u * (.55 + .5 * k), root.z + Math.sin(a) * r * .8]; });
    set(fx.glow, fx.glow.geometry.attributes.position.count, i => { const a = hash(i, 5) * PI * 2 + t * .15, r = .1 + hash(i, 6) * .35; return [root.x + Math.cos(a) * r, .04 + hash(i, 7) * .12, root.z + Math.sin(a) * r]; });
  }
  /* shockwave pulses: pass the info returned by finish(); one ring per half beat, each expands to ~1.6 m and fades. Rings are recycled round-robin. */
  function fxWaves(fx, rig, info, t) {
    const root = rig.J.root.position, half = BEAT / 2;
    fx.rings.forEach((m, i) => {
      let p = info.beats; while (p > 0 && p % fx.nR !== i) p--;                                    // the latest pulse that belongs to this ring
      if (p < 1 || info.stage === 'recover') { m.visible = false; return; }
      const age = (info.beats - p) * half + info.wave * half, u = clamp(age / .9, 0, 1);
      m.visible = u < 1; if (!m.visible) return; m.position.x = root.x; m.position.z = root.z;
      const r = .2 + 1.4 * u * (info.kind === 2 ? .7 : 1); m.scale.set(r, r, r); m.material.opacity = (1 - u) * (.6 + .3 * info.energy);
      m.material.color.set(info.kind === 3 ? '#ffb040' : '#ff4a2a');
    });
  }

  VG.L5G = { BPM, BEAT, TL, END, KINDS, REST, POWER, ARCH, DROP, idle, finish, makeFx, fxAura, fxWaves, lerpAny };
})();
