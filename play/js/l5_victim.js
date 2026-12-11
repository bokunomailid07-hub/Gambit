/* Level 5 victim reactions (VG.L5X). Pure functions of the time since the hit: react(ctx, t) sets the victim's root transform, tint and opacity and the particle FX
   from the base pose every call, so it is frame-rate independent and can be scrubbed. Generic: the victim is any Object3D piece { root, height } (an L5 rig's J.root, or a
   piece from another theme); nothing here needs its bones. react() sets root.rotation.order to 'YXZ' (yaw first, then the pitch of a bang) - the pieces only turn about Y.
     ctx = { victim: { root, height }, kind: 'sonic' | 'slice', fx, base: { pos: Vector3, rotY } , low?: bool }
   kind 'sonic'  (Guitarist): shudder, knees buckle, cloth strips tear away, head bangs on the floor four times (info.thud on each), dissolve to amber ash
   kind 'slice'  (Violinist): three razor cuts flash across the body, it fractures into shards, dissolve to emerald ash
   returns { phase, thud, bang, done, shake }. makeFx(scene, low) builds the shards / ash / cut planes / floor ring once; fxDispose(fx) frees them. Low tier: about a third of the particles. */
(function () {
  'use strict';
  const T = THREE, PI = Math.PI, VG = window.VG = window.VG || {};
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1), sm = x => x * x * (3 - 2 * x);
  const hash = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

  const TL = {
    sonic: { shudder: [0, .3], kneel: [.25, .9], tear: [.5, 1.7], bang0: 1.0, bangP: .5, bangs: 4, dissolve: [3.0, 4.0], end: 4.2 },
    slice: { cuts: [.02, .12, .22], shatter: .35, split: [.35, .9], dissolve: [.9, 2.1], end: 2.4 }
  };
  const COL = { sonic: { tint: '#ff6a3a', ash: '#ff9a4a', strip: '#c8452a' }, slice: { tint: '#7dffd0', ash: '#7dffd0', strip: '#d8fff2' } };

  let _dot = null;
  function dot() { if (_dot) return _dot; const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.5, 'rgba(255,255,255,.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); return (_dot = new T.CanvasTexture(c)); }
  function points(n, size) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); const m = new T.PointsMaterial({ size, map: dot(), transparent: true, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true }); const p = new T.Points(g, m); p.frustumCulled = false; p.visible = false; return p; }

  function makeFx(scene, low) {
    const nS = low ? 30 : 90, nA = low ? 36 : 110, g = new T.Group(); g.name = 'l5x';
    const shards = points(nS, .06), ash = points(nA, .045);
    const cuts = [0, 1, 2].map(() => { const m = new T.Mesh(new T.PlaneGeometry(2.0, .035), new T.MeshBasicMaterial({ color: '#c8fff0', transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })); m.visible = false; g.add(m); return m; });
    const ring = new T.Mesh(new T.RingGeometry(.25, .3, 40), new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })); ring.rotation.x = -PI / 2; ring.visible = false;
    g.add(shards, ash, ring); scene.add(g);
    return { group: g, shards, ash, cuts, ring, nS, nA };
  }
  function fxDispose(fx) { fx.group.parent && fx.group.parent.remove(fx.group); fx.group.traverse(o => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); }

  /* tint / fade by root (same keys as L5V.tint / L5V.fade, so the two can share a piece) */
  /* (a piece may carry one material or an array of them: Theme 2 bodies use both) */
  const mats = o => (Array.isArray(o.material) ? o.material : [o.material]);
  /* the colour is multiplied by the vertex colours / texture of a body, so a dark part of a piece only goes a little blue: the tint is also added as light (emissive), which colours every part alike */
  function tint(root, hex, k) { const c = new T.Color(hex); root.traverse(o => { if (!o.isMesh || o.userData.ink || !o.material) return; if (!o.userData.tm) { o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone(); o.userData.tm = mats(o).map(m => (m.color ? m.color.clone() : null)); o.userData.te = mats(o).map(m => (m.emissive ? m.emissive.clone() : null)); }
    mats(o).forEach((m, i) => { const c0 = o.userData.tm[i], e0 = o.userData.te[i]; if (m.color && c0) m.color.copy(c0).lerp(c, k); if (m.emissive && e0) m.emissive.copy(e0).lerp(c, k * .55); }); }); }
  function fade(root, a) {
    root.traverse(o => {
      if (o.isMesh && (o.userData.ink || /^ink/.test(o.name || ''))) {   // the black outline hull does not fade with the body: left on it showed as a solid black silhouette at the end of every dissolve
        if (o.userData.iv === undefined) o.userData.iv = o.visible; o.visible = o.userData.iv && a >= .98; return; }
      if (!o.isMesh || !o.material) return;
      mats(o).forEach(m => { m.transparent = a < 1; m.depthWrite = a >= 1; m.opacity = a; });
      /* a faded mesh still casts a full-strength shadow (the shadow pass ignores opacity), which
         showed as a black silhouette on the floor and on the attacker's coat. Cast only while solid. */
      if (o.userData.cs === undefined) o.userData.cs = o.castShadow;
      o.castShadow = o.userData.cs && a >= .98;
      o.visible = a > .01;
    });
  }

  function burst(pts, n, t, t0, life, c, h, spd, up, grav, spread) {   // deterministic particle burst from c; t0 = start time
    const b = pts.geometry.attributes.position; const age = t - t0; pts.visible = age > 0 && age < life + 1.5;
    if (!pts.visible) return; pts.material.opacity = 1 - sm(seg(age, life * .6, life + 1.2));
    for (let i = 0; i < n; i++) { const a = hash(i, 1) * PI * 2, r = (.2 + hash(i, 2) * .8) * spread, s = spd * (.5 + hash(i, 3)), u = Math.max(0, age - hash(i, 4) * .25);
      b.setXYZ(i, c.x + Math.cos(a) * r * (1 + u * s * 1.4), Math.max(.01, c.y + (hash(i, 5) - .3) * h * .6 + up * u * s - grav * u * u), c.z + Math.sin(a) * r * (1 + u * s * 1.4)); }
    b.needsUpdate = true;
  }

  function react(ctx, t) {
    const V = ctx.victim, root = V.root, h = V.height || 1.66, kind = ctx.kind === 'slice' ? 'slice' : 'sonic', K = TL[kind], fx = ctx.fx, base = ctx.base, col = COL[kind], low = !!ctx.low;
    const info = { phase: 'idle', thud: false, bang: 0, done: t >= K.end, shake: 0 };
    root.rotation.order = 'YXZ'; root.position.copy(base.pos); root.rotation.set(0, base.rotY, 0); root.scale.set(1, 1, 1);
    const centre = new T.Vector3(base.pos.x, base.pos.y + h * .55, base.pos.z);
    fx.ring.visible = false; fx.cuts.forEach(c => c.visible = false);
    if (t <= 0) { tint(root, '#ffffff', 0); fade(root, 1); fx.shards.visible = fx.ash.visible = false; return info; }
    let pulse = 0, alpha = 1, kneel = 0, pitch = 0, drop = 0;
    if (kind === 'sonic') {
      const shud = 1 - sm(seg(t, K.shudder[0], K.shudder[1]) * .0 + seg(t, 0, K.kneel[1])); info.shake = (.022 * shud);
      root.position.x += Math.sin(t * 61) * info.shake; root.position.z += Math.cos(t * 53) * info.shake * .6;
      kneel = sm(seg(t, K.kneel[0], K.kneel[1])); drop = .3 * h * kneel; pitch = .12 * kneel;
      const bt = t - K.bang0, bu = bt / K.bangP, k = Math.floor(bu), ph = bu - k;
      if (bt >= 0 && k < K.bangs) { const down = Math.sin(PI * ph); pitch += .95 * down * down; drop += .04 * h * down; info.bang = k + 1; if (ph > .46 && ph < .56) info.thud = true;
        const ringT = (ph - .5 + (ph < .5 ? 1 : 0)) * K.bangP; if (ringT < .4 && (ph >= .5 || k > 0)) { fx.ring.visible = true; fx.ring.position.set(base.pos.x, .01, base.pos.z + .25); fx.ring.scale.setScalar(.4 + ringT * 3.5); fx.ring.material.opacity = .5 * (1 - ringT / .4); fx.ring.material.color.set(col.ash); } }
      else if (bt >= K.bangs * K.bangP) { pitch += .85; drop += .03 * h; }   // stays slumped forward on its knees until it dissolves
      pulse = .42 * kneel * (1 - seg(t, K.dissolve[0], K.dissolve[1]) * .3); info.phase = t < K.kneel[1] ? 'buckle' : t < K.dissolve[0] ? 'bang' : 'dissolve';
      const dp = sm(seg(t, K.dissolve[0], K.dissolve[1])); alpha = 1 - dp; if (dp > 0) tint(root, '#ffd9b0', Math.max(pulse, dp)); else tint(root, col.tint, pulse);
      burst(fx.shards, fx.nS, t, K.tear[0], 1.1, centre, h, 1.6, .5, 3.2, .18);                                    // torn cloth strips
      fx.shards.material.color.set(col.strip); fx.shards.material.size = .07;
      burst(fx.ash, fx.nA, t, K.dissolve[0], 1.0, centre, h, .5, .6, -.3, .3); fx.ash.material.color.set(col.ash);
      if (t < K.dissolve[0]) fx.ash.visible = false;
    } else {
      K.cuts.forEach((tc, i) => { const age = t - tc, c = fx.cuts[i]; if (age > 0 && age < .14) { c.visible = true; c.position.copy(centre); c.position.z += .05; c.rotation.set(0, base.rotY, (i === 0 ? .55 : i === 1 ? -.6 : 1.57)); const k = 1 - age / .14; c.scale.set(.6 + (1 - k) * .8, 1 + k * 2, 1); c.material.opacity = k; } });
      const sp = sm(seg(t, K.split[0], K.split[1])), flash = t > K.shatter ? Math.max(0, 1 - (t - K.shatter) / .5) : 0;
      info.shake = .012 * (1 - sp) * (t > .2 ? 1 : 0); root.position.x += Math.sin(t * 70) * info.shake;
      root.scale.set(1 + .18 * sp, 1 - .05 * sp, 1 + .18 * sp); pulse = clamp(seg(t, 0, .3) * .5 + flash * .4, 0, .9);
      info.phase = t < K.shatter ? 'cut' : t < K.dissolve[0] ? 'shatter' : 'dissolve';
      const dp = sm(seg(t, K.dissolve[0], K.dissolve[1])); alpha = (1 - dp) * (1 - .35 * sp); tint(root, dp > 0 ? '#e8fff6' : col.tint, Math.max(pulse, dp));
      burst(fx.shards, fx.nS, t, K.shatter, .9, centre, h, 2.3, .2, 2.4, .12); fx.shards.material.color.set(col.strip); fx.shards.material.size = .08;
      burst(fx.ash, fx.nA, t, K.dissolve[0], 1.0, centre, h, .5, .6, -.3, .3); fx.ash.material.color.set(col.ash); if (t < K.dissolve[0]) fx.ash.visible = false;
    }
    if (V.pose) { V.pose({ kneel: kind === 'sonic' ? sm(seg(t, K.kneel[0], K.kneel[1])) : 0, bow: kind === 'sonic' ? clamp(pitch / .95, 0, 1) : 0 }); pitch = 0; drop = 0; }   // an L5 rig kneels and bows with its own joints
    /* the bow pivots about the hips (kneeling height), not the feet: keep that point fixed, then yaw the offset into world space */
    const pv = Math.max(.1, .5 * h - drop), c = Math.cos(pitch), sn = Math.sin(pitch), oy = pv - pv * c, oz = -pv * sn, cy = Math.cos(base.rotY), sy = Math.sin(base.rotY);
    root.position.x += oz * sy; root.position.z += oz * cy; root.position.y += oy - drop; root.rotation.x = pitch; fade(root, alpha);
    return info;
  }
  function reset(V) { tint(V.root, '#ffffff', 0); fade(V.root, 1); V.root.scale.set(1, 1, 1); }

  /* optional pose callback for a victim that is an L5 rig: both knees down and the torso bowing forward. k = { kneel 0..1, bow 0..1 }. Pass it as victim.pose; pieces without it use the root-only motion. */
  function rigPose(rig) {
    const L5 = VG.L5, V = VG.L5V, lp = V.lerpPose;
    return function (k) {
      const P = V.STAND(), n = k.kneel, b = k.bow;
      P.hip = { p: [0, -.46 * n, .03 * n], r: [0, 0, 0] }; P.footL = { p: [.12, .075 * n, -.36 * n], yaw: 0, toe: PI * n }; P.footR = { p: [-.12, .075 * n, -.36 * n], yaw: 0, toe: PI * n };
      P.spine = [.1 * n + .75 * b, 0, 0]; P.chest = [.05 * n + .5 * b, 0, 0]; P.neck = [.04 * n + .35 * b, 0, 0]; P.head = [.12 * n + .4 * b, 0, .06 * (1 - b)];
      P.handL = { p: [.3, -.42 + .1 * b, .1 + .2 * b], q: [0, 0, 0], pole: [.6, -.3, -.5] }; P.handR = { p: [-.3, -.42 + .1 * b, .1 + .2 * b], q: [0, 0, 0], pole: [-.6, -.3, -.5] };
      L5.solve(rig, P); return P;
    };
  }
  /* hook for a finisher: the attacker's hit lands at HIT_T (2.3 s, the Guitarist's and Violinist's TL.hit); the reaction runs on t - HIT_T. at(ctx, t) takes the finisher's own clock. */
  const HIT_T = 2.3;
  function at(ctx, t) { return react(ctx, t - HIT_T); }

  VG.L5X = { HIT_T, rigPose, at, TL, COL, makeFx, fxDispose, react, reset, tint, fade };
})();
