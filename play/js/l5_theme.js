/* Void Gambit - Theme 4 "Level 5" (VG.L5T, theme id 'level5'): the Amber Canyon sunset arena with the first Level 5 characters in the Black army.
   Working roster (final mapping comes when the whole cast exists): Black King = the Metal Guitarist, Black Bishop = the Violinist, Black Pawn = the Vampire.
   Every other piece (all White, Black Queen / Rook / Knight) is still its Theme 2 piece, so a game is playable from the first Level 5 cut.
   - build(type, team): VG.build for this theme. A Level 5 piece is a sculpted .glb (procedural fallback) wrapped in the same `ch` contract the scene expects: { group, hSq, update, getPose, anchor, ... }.
   - SEQL5: the choreography table. A Level 5 attacker plays its own finisher (random pose per capture, as designed) and the victim reacts through VG.L5X; every other piece falls through to VG.SEQW.
     A Level 5 victim of a Theme 2 attacker only needs the `ch` contract (getPose / anchor), the Theme 2 kill dissolves its meshes like any other piece.
   - Registration: VG.theme (js/themes.js) treats 'level5' as the 'western' runtime container (same arena), so mounting, pooling, audio ambience and cleanup are Theme 2's.
   Scene time is 1x (S.ts = 1). Pure motion code lives in l5_guitarist.js / l5_violinist.js / l5_vampire.js / l5_victim.js; this file only connects it to actors, tweens and the camera. */
(function () {
  'use strict';
  const VG = window.VG, T = window.THREE, X = VG.S3, S = X.S, { tween, wait, ease, lerp } = X, PI = Math.PI;
  const L5 = VG.L5, G = VG.L5G, I = VG.L5I, V5 = VG.L5V, XR = VG.L5X;
  const WHO = { 'black:king': 'guitarist', 'black:bishop': 'violinist', 'black:pawn': 'vampire' }, IDS = ['guitarist', 'violinist', 'vampire'];
  const MOD = { guitarist: G, violinist: I, vampire: V5 };
  const tier = () => ((VG.ThemeRuntime && VG.ThemeRuntime.profile && VG.ThemeRuntime.profile.mobile) || (window.matchMedia && matchMedia('(pointer:coarse)').matches) ? 'mobile' : 'full');
  const phase = () => VG.SEQ._phase, face = (a, b) => VG.SEQ._face(a, b);
  const v3 = X.v3, hash = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
  let nextId = 1, lastKind = {};

  /* ---------- builder ---------- */
  const preload = () => L5.preloadGLB(IDS, tier());
  function build(type, team) {
    const id = WHO[team + ':' + type];
    if (!id) return VG.W.build(type, team);
    const rig = L5.buildSync(id, tier()), W0 = VG.W.build('pawn', 'white'), holder = new T.Group(), low = tier() === 'mobile';   // (a Theme 2 pawn only for its scale: the board is built for that height)
    const k = W0.hSq / 1.2 * 1; rig.J.root.scale.setScalar(rig.scale = id === 'vampire' ? 1.0 : 1.0);   // 1 rig unit = 1 board unit (see FIT below)
    const mod = MOD[id], fx = id === 'guitarist' ? G.makeFx(holder, low ? 'low' : 'full') : id === 'violinist' ? I.makeFx(holder, low ? 'low' : 'full') : V5.makeFx(holder);
    const vfx = XR.makeFx(holder, low), g = new T.Group(); g.add(rig.J.root, holder);
    const ch = {
      group: g, hSq: id === 'vampire' ? 1.75 : 1.66, l5: { id, rig, mod, fx, vfx, holder, t: 0, busy: false, uid: nextId++ }, type, team, def: { gait: {} }, reach: .9,
      getPose() { return { p: new T.Vector3(), d: new T.Vector3(0, 1, 0), r: 0, two: 0 }; }, anchor() { return new T.Vector3(); }, mouth() { return new T.Vector3(); },
      update(a, dt, t) {
        const L = ch.l5; if (L.busy) return; L.t += dt; const rg = L.rig;
        if (id === 'vampire') {   // rests on one knee; rises (0.6 s) before a move and sinks back (0.75 s) after it
          const up = a.speed > .12 || (L.upT || 0) > 0; L.kn = Math.max(0, Math.min(1, (L.kn || 0) + (up ? dt / .6 : -dt / .75)));
          if (L.kn >= 1 && a.speed > .12) { V5.walk(rg, a.gait / (6.2 * V5.WALK_V)); if (L.fx && mod.fxAura) mod.fxAura(L.fx, rg, L.t, 0); }
          else { if (L.kn <= 0) V5.idle(rg, L.t); else if (L.kn >= 1) V5.stand(rg, L.t); else V5.rise(rg, L.kn); if (L.fx && mod.fxAura) mod.fxAura(L.fx, rg, L.t, .35); }
        }
        else if (a.speed > .12) { V5.walk(rg, a.gait / (6.2 * V5.WALK_V)); if (L.fx && mod.fxAura) mod.fxAura(L.fx, rg, L.t, .3); }
        else { mod.idle(rg, L.t); if (L.fx && mod.fxAura) mod.fxAura(L.fx, rg, L.t, id === 'vampire' ? .35 : (mod === G ? .3 : .3)); if (mod.fxWaves && L.fx) mod.fxWaves(L.fx, rg, { wave: 0, hit: 0, beats: 0, energy: 0 }, L.t); }
        if (L5.update) L5.update(rg, dt);
      }
    };
    if (id === 'guitarist' || id === 'violinist') ch.l5.k = k;
    return ch;
  }

  /* ---------- helpers ---------- */
  const go = (a, B, dur, e) => { const p0 = a.pos.clone(); return tween(dur, p => { a.pos.x = lerp(p0.x, B.x, p); a.pos.z = lerp(p0.z, B.z, p); }, e || ease.io); };
  const adj = (A, P, back) => { const d = P.clone().sub(A.pos).setY(0), L = d.length(); return A.pos.clone().addScaledVector(d.normalize(), Math.max(0, L - back)); };
  const stepsTo = (A, B) => Math.max(1, Math.round(Math.max(Math.abs(B.x - A.pos.x), Math.abs(B.z - A.pos.z))));
  const pick = (id, n) => { let k = 1 + Math.floor(Math.random() * n); if (n > 1 && k === lastKind[id]) k = (k % n) + 1; lastKind[id] = k; return k; };
  const hs = ms => { S.hs = Math.max(45, Math.min(65, ms || 55)) / 1000; };
  const shake = k => { S.shake = Math.max(S.shake, k); };
  const _lf = new T.Vector3(), _lt = new T.Vector3();
  /* camera lens effects (js/l5_lens.js): fisheye pulse + smear along the attacker -> victim line + a small punch-in */
  const lens = (A, V, k, smear, fov) => { if (VG.L5LENS) VG.L5LENS.impact({ k, smear, fov, from: _lf.copy(A.pos).setY(.9), to: _lt.copy(V.pos).setY(.9) }); };
  const reactCtx = (V, kind, dir) => ({ victim: { root: V.ch.group.children[0] && V.ch.l5 ? V.ch.group : V.ch.group, height: V.ch.hSq }, kind, fx: V.__vfx, base: { pos: new T.Vector3(), rotY: 0 } });

  /* a victim that is not a Level 5 piece has no fx holder yet: give it one for the reaction, remove it afterwards */
  function victimFx(V, low) { if (V.ch.l5) return V.ch.l5.vfx; const h = new T.Group(); V.group.add(h); const fx = XR.makeFx(h, low); fx._holder = h; return fx; }
  function dropVictimFx(V, fx) { if (fx._holder) { XR.fxDispose(fx); V.group.remove(fx._holder); } }

  /* ---------- plain move ---------- */
  async function l5Move(A, B) {
    const SP = { king: .72, bishop: .8, pawn: .8 }[A.type] || .8, n = stepsTo(A, B);
    const vp = A.ch.l5 && A.ch.l5.id === 'vampire'; if (vp) { A.ch.l5.upT = 1; }
    face(A, B); await wait(vp ? .62 : .12); try { await go(A, B, (.9 / SP) * n + .3); } finally { if (vp) A.ch.l5.upT = 0; }
    X.ring(B, 'white', .15, 1.0, .45, .06); await wait(.18);
  }

  /* ---------- captures ---------- */
  async function stageTimeline(dur, fn) { await tween(dur, (p, raw) => fn(raw * dur), ease.lin); }
  async function capSonic(A, V, B, kind, who) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, END = mod.END, low = tier() === 'mobile', vlow = low, rk = who === 'guitarist' ? 'sonic' : 'slice', vfx = victimFx(V, vlow);
    face(A, V.pos); face(V, A.pos); L.busy = true; const stand = adj(A, V.pos, 2.6); await go(A, stand, .9 + .12 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos);
    const base = { pos: new T.Vector3(), rotY: 0 }, vroot = V.ch.l5 ? V.ch.l5.rig.J.root : V.ch.group, vpose = V.ch.l5 && V.ch.l5.id ? XR.rigPose(V.ch.l5.rig) : null, vh = V.ch.hSq || 1.66; let hit = false, hitDone = false;
    V.ch.l5 && (V.ch.l5.busy = true);
    try {
      await stageTimeline(END + XR.TL[rk].end - 2.0, t => {
        const info = mod.finish({ rig: rg, kind }, Math.min(t, END)); if (L.fx) { mod.fxAura(L.fx, rg, t, 1); if (mod.fxWaves) mod.fxWaves(L.fx, rg, info, t); if (mod.fxFinish) mod.fxFinish(L.fx, rg, info, t); }
        if (L5.update) L5.update(rg, .016);
        if (t >= XR.HIT_T && !hit) { hit = true; hs(60); shake(.45); lens(A, V, 1, .8, 1); try { VG.SFX && VG.SFX.dust && VG.SFX.dust(V.pos.clone().setY(.05), { n: 6, size: .4, life: .8, spread: .3, up: .2 }); } catch (e) {} }
        const ri = XR.at({ victim: { root: vroot, height: vh, pose: vpose }, kind: rk, fx: vfx, base }, t);
        if (ri.thud && !hitDone) { hitDone = true; shake(.3); } if (!ri.thud) hitDone = false;
      });
    } finally {
      XR.reset({ root: vroot }); V.group.visible = false; V.dead = true; dropVictimFx(V, vfx); if (V.ch.l5) V.ch.l5.busy = false;
      L.busy = false; mod.idle(rg, 0);
    }
    await go(A, B, .8, ease.io); X.ring(B, 'white', .15, 1.0, .45, .06); await wait(.15);
  }
  async function capVampire(A, V, B) {
    const L = A.ch.l5, rg = L.rig, low = tier() === 'mobile', K = V5.K, vh = (V.ch.hSq || 1.66);
    face(A, V.pos); face(V, A.pos); const stand = adj(A, V.pos, V5.VICT.z + .15); L.upT = 1; await wait(.62); await go(A, stand, .9 + .1 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos); L.busy = true;
    const proxy = L5.build('violinist'); proxy.J.root.traverse(o => { if (o.isMesh) o.visible = false; }); proxy.J.root.scale.setScalar(vh / 1.66); A.group.add(proxy.J.root);   // an invisible stand-in for the victim: the kill drives its neck, the real piece copies its motion
    const ctx = { vamp: rg, victim: proxy, fx: L.fx, victimHeight: vh }, v0 = V.pos.clone(), vroot = V.ch.group, vfx0 = vroot.position.clone(); let thud = false, sawHit = false, fxG = false, fxB = false;
    try {
      await tween(K.end, (p, raw) => {
        const t = raw * K.end, r = V5.kill(ctx, t), info = r.info; if (L5.update) L5.update(rg, .016);
        const cs = Math.cos(A.yaw || 0), sn = Math.sin(A.yaw || 0), lz = info.vz != null ? info.vz : V5.VICT.z, st = stand;   // proxy root in the Vampire's frame -> world
        V.pos.x = stand.x + sn * lz; V.pos.z = stand.z + cs * lz; V.zx = info.lift || 0; vroot.rotation.order = 'YXZ'; vroot.rotation.x = info.tip || 0;
        if (info.tintHex) XR.tint(vroot, info.tintHex, info.tintK); if (info.alpha != null) XR.fade(vroot, info.alpha);
        if (t >= K.grab[0] && !fxG) { fxG = true; lens(A, V, .4, .35, .5); }   // the grab: a light pulse
        if (t >= K.bite[0] && !fxB) { fxB = true; lens(A, V, .75, .5, .8); }   // the fangs go in
        if (info.thud && !thud) { thud = true; shake(.5); hs(60); lens(A, V, .85, .6, .9); } if (!info.thud) thud = false;
      }, ease.lin);
    } finally {
      XR.reset({ root: vroot }); vroot.rotation.set(0, 0, 0); V.zx = 0; V.group.visible = false; V.dead = true; A.group.remove(proxy.J.root);
      if (V5.after) { try { V5.after(ctx, 0); } catch (e) {} } L.busy = false; L.kn = 1; V5.stand(rg, 0);
    }
    try { await go(A, B, .9, ease.io); } finally { L.upT = 0; }
    X.ring(B, 'white', .15, 1.0, .45, .06); await wait(.15);
  }
  async function l5Cap(A, V, B) {
    const id = A.ch.l5.id, cam = VG.WM && VG.WM.camPush ? VG.WM.camPush(A, V, .6) : null;
    try {
      if (id === 'guitarist') await capSonic(A, V, B, pick(id, 3), id);
      else if (id === 'violinist') await capSonic(A, V, B, pick(id, 2), id);
      else await capVampire(A, V, B);
    } finally { if (cam) cam(); }
  }

  /* ---------- table: a Level 5 attacker plays its own, everything else is Theme 2's ---------- */
  const SEQL5 = {};
  VG.TYPES.forEach(t => {
    SEQL5[t + 'Move'] = (A, B) => (A.ch && A.ch.l5 ? l5Move(A, B) : VG.SEQW[t + 'Move'](A, B));
    SEQL5[t + 'Cap'] = (A, V, B) => (A.ch && A.ch.l5 ? l5Cap(A, V, B) : VG.SEQW[t + 'Cap'](A, V, B));
  });
  VG.SEQL5 = SEQL5; VG.L5T = { WHO, build, preload, SEQL5, tier };
})();
