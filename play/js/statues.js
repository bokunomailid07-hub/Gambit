/* Void Gambit - articulated stone statues (Wizard's-Chess style).
   Every piece is a hierarchy of pivot groups: plinth > hips > legs (hip, knee) / torso > neck > head, shoulders > upper arm > forearm > hand, and a weapon socket.
   The arms are solved with a two-bone IK so both hands stay on the weapon while it swings; the body leans, twists and turns its head to glare.
   Marble (white) and basalt (black) are generated procedurally (grain, veins, dark crevices) and the meshes are chiselled so the forms read as carved stone.
   The engine drives each actor through VG.build(type, team): { group, hSq, update(a,dt,t,cam), anchor(name), mouth(), P, baseY, reach } */
(function () {
  const T = THREE; T.ColorManagement.legacyMode = false;
  const VG = window.VG = window.VG || {};
  const v3 = (x, y, z) => new T.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, TAU = Math.PI * 2;

  const PAL = {
    black: { name: 'Umbra Dominion', glow: '#ff1200', core: '#ff1500', glowRGB: '255,18,0', armor: '#1b1e2a', armorD: '#0c0e15', trim: '#a07f46' },
    white: { name: 'Lumen Vanguard', glow: '#2aa8ff', core: '#a6e6ff', glowRGB: '42,168,255', armor: '#e9ecf3', armorD: '#bcc3d4', trim: '#c4a566' }
  };
  VG.R = { T, v3, clamp, PAL };
  VG.TYPES = ['king', 'queen', 'bishop', 'knight', 'rook', 'pawn'];
  VG.HSQ = { king: 1.62, queen: 1.45, bishop: 1.34, knight: 1.45, rook: 1.1, pawn: .95 };   // King > Queen = Knight > Bishop > Rook > Pawn
  const hdr = (hex, k) => new T.Color(hex).multiplyScalar(k);

  /* ---------- stone: noise, chiselled geometry, procedural marble / basalt ---------- */
  const hs = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let fx = x - xi, fy = y - yi, fz = z - zi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(hs(xi, yi, zi), hs(xi + 1, yi, zi), fx), L(hs(xi, yi + 1, zi), hs(xi + 1, yi + 1, zi), fx), fy), L(L(hs(xi, yi, zi + 1), hs(xi + 1, yi, zi + 1), fx), L(hs(xi, yi + 1, zi + 1), hs(xi + 1, yi + 1, zi + 1), fx), fy), fz);
  };
  // displace every vertex by a noise field that depends only on its position, so shared edges stay closed: blocks become irregular, hand-cut shapes
  function chisel(geo, amp, f = 2.6, s = 0) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + (vn(x * f + s, y * f, z * f) - .5) * amp, y + (vn(x * f, y * f + s + 7.3, z * f) - .5) * amp, z + (vn(x * f, y * f, z * f + s + 3.1) - .5) * amp); }
    geo.computeVertexNormals(); return geo;
  }
  const fbm = (x, y) => vn(x, y, 0) * .5 + vn(x * 2.1, y * 2.1, 3) * .27 + vn(x * 4.3, y * 4.3, 7) * .15 + vn(x * 8.7, y * 8.7, 11) * .08;
  const texCache = {};
  function stoneTex(team) {
    if (texCache[team]) return texCache[team];
    const S = 256, c = document.createElement('canvas'), b = document.createElement('canvas'); c.width = c.height = b.width = b.height = S;
    const x = c.getContext('2d'), xb = b.getContext('2d'), id = x.createImageData(S, S), ib = xb.createImageData(S, S), white = team === 'white';
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const n = .5 + (fbm(i / 110, j / 110) - .5) * .8 + (hs(i, j, 4) - .5) * .06, k = (j * S + i) * 4, ridge = 1 - Math.abs(2 * vn(i / 70 + 3, j / 55 + 1, 5) - 1), vein = Math.pow(Math.max(0, (ridge - .9) / .1), 1.4), crev = n < .3 ? (.3 - n) / .3 : 0;
      let r, g, bl;
      if (white) { const m = .84 + .3 * n; r = 224 * m; g = 218 * m; bl = 204 * m; r -= vein * 38 + crev * 34; g -= vein * 34 + crev * 33; bl -= vein * 20 + crev * 30; }
      else { const m = .6 + .9 * n, fl = hs(i, j, 9) > .993 ? 70 : 0; r = 30 * m + fl + vein * 26; g = 31 * m + fl + vein * 22; bl = 38 * m + fl * 1.1 + vein * 30; r -= crev * 14; g -= crev * 14; bl -= crev * 16; }
      id.data[k] = clamp(r, 0, 255); id.data[k + 1] = clamp(g, 0, 255); id.data[k + 2] = clamp(bl, 0, 255); id.data[k + 3] = 255;
      const hv = clamp((.35 + n * .5 - vein * .2 - crev * .2) * 255, 0, 255); ib.data[k] = ib.data[k + 1] = ib.data[k + 2] = hv; ib.data[k + 3] = 255;
    }
    x.putImageData(id, 0, 0); xb.putImageData(ib, 0, 0);
    const map = new T.CanvasTexture(c), bump = new T.CanvasTexture(b); map.encoding = T.sRGBEncoding; map.wrapS = map.wrapT = bump.wrapS = bump.wrapT = T.RepeatWrapping; map.repeat.set(2, 2); bump.repeat.set(2, 2); map.anisotropy = 4;
    return (texCache[team] = { map, bump });
  }
  const matCache = {};
  function mats(team) {
    if (matCache[team]) return matCache[team]; const white = team === 'white', t = stoneTex(team);
    return (matCache[team] = {
      stone: new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: .07, roughness: white ? .72 : .6, metalness: white ? .02 : .12, color: white ? '#ffffff' : '#d8dae8' }),
      trim: new T.MeshStandardMaterial({ color: white ? '#c9a95e' : '#555b6b', metalness: .85, roughness: white ? .38 : .34 }),
      dark: new T.MeshStandardMaterial({ color: white ? '#4a463f' : '#0b0c10', roughness: .9, metalness: 0 }),
      cloth: new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: 1.2, roughness: .85, color: white ? '#cfd6e4' : '#7a7f94' })
    });
  }
  const EYE = { king: '#ff7a1c', knight: '#ffc35a', pawn: '#ffc35a', queen: '#8fdcff', bishop: '#8fdcff', rook: '#8fdcff' };
  const eyeBase = (type, team) => (team === 'black' ? new T.Color('#ff1a14') : new T.Color(EYE[type]));
  const eyeK = (team, type) => (team === 'black' ? 3.2 : 1.7) * (type === 'king' ? 1.6 : 1);

  /* ---------- small builders ---------- */
  const mesh = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); return m; };
  const box = (w, h, d, mat, amp, seg = 2) => new T.Mesh(chisel(new T.BoxGeometry(w, h, d, seg, seg, seg), amp == null ? Math.min(w, h, d) * .22 : amp), mat);
  const rock = (r, mat, amp, sx = 1, sy = 1, sz = 1) => { const g = new T.IcosahedronGeometry(r, 2); g.scale(sx, sy, sz); return new T.Mesh(chisel(g, amp == null ? r * .3 : amp, 3), mat); };
  const cyl = (r0, r1, len, mat, amp, seg = 10) => new T.Mesh(chisel(new T.CylinderGeometry(r1, r0, len, seg, 2), amp == null ? Math.min(r0, r1) * .22 : amp), mat);   // r0 = bottom, r1 = top
  const cone = (r, len, mat, seg = 6) => new T.Mesh(chisel(new T.ConeGeometry(r, len, seg, 1), r * .12), mat);
  const add = (p, ...c) => { c.forEach(x => p.add(x)); return p; };

  /* ---------- weapons: built along +Y with the grip at the origin ---------- */
  function weapon(kind, team, h, M) {
    const g = new T.Group(); let L = .7 * h, gripAt = .15, tip = 0;
    const shift = s => s - gripAt * L;
    const crystal = new T.MeshBasicMaterial({ color: hdr(team === 'black' ? '#ff2418' : '#9fe6ff', 2.4) });
    if (kind === 'broadsword' || kind === 'greatsword') {
      const big = kind === 'greatsword'; L = (big ? .8 : .72) * h; gripAt = .13; const w = (big ? .13 : .1) * h;
      add(g, cyl(.016 * h, .016 * h, .2 * L, M.dark, 0, 6).translateY(shift(.1 * L)), mesh(new T.SphereGeometry(.03 * h, 8, 8), M.trim, 0, shift(0)), box(.26 * h, .035 * h, .05 * h, M.trim, .004).translateY(shift(.2 * L)));
      const blade = box(w, L * .72, .035 * h, M.stone, .006, 3); blade.position.y = shift(.21 * L + L * .36); g.add(blade); const tp = cone(w * .5, .12 * L, M.stone, 4); tp.rotation.y = Math.PI / 4; tp.scale.set(1, 1, .35); tp.position.y = shift(.93 * L + .06 * L); g.add(tp);
      if (big) for (let i = 0; i < 7; i++) { const s = cone(.016 * h, .05 * h, M.trim, 3); s.position.set(w * .52, shift(.3 * L + i * .09 * L), 0); s.rotation.z = -Math.PI / 2; g.add(s); const s2 = s.clone(); s2.position.x = -w * .52; s2.rotation.z = Math.PI / 2; g.add(s2); }
      else { const fuller = box(.014 * h, L * .55, .045 * h, M.dark, 0); fuller.position.y = shift(.5 * L); g.add(fuller); }
      tip = .93 * L + .12 * L;
    } else if (kind === 'scepter') {
      L = .62 * h; gripAt = .38; add(g, cyl(.014 * h, .018 * h, L, M.stone, .004, 8).translateY(shift(L / 2)), cyl(.03 * h, .02 * h, .06 * h, M.trim, 0, 8).translateY(shift(L * .98)));
      if (team === 'white') { const orb = new T.Mesh(new T.SphereGeometry(.05 * h, 14, 12), new T.MeshStandardMaterial({ color: '#dff4ff', emissive: new T.Color('#7fd0ff'), emissiveIntensity: .9, roughness: .15, metalness: .1 })); orb.position.y = shift(L + .045 * h); g.add(orb); g.userData.orb = orb; add(g, cone(.015 * h, .06 * h, M.trim, 4).translateY(shift(L + .1 * h)), cone(.012 * h, .05 * h, M.trim, 4).translateX(.045 * h).translateY(shift(L + .02 * h)).rotateZ(-1.1)); }
      else { const core = new T.Mesh(new T.SphereGeometry(.036 * h, 12, 10), new T.MeshBasicMaterial({ color: hdr('#ff2a14', 2.6) })); core.position.y = shift(L + .05 * h); g.add(core); g.userData.orb = core; for (let i = 0; i < 3; i++) { const r = new T.Mesh(new T.TorusGeometry(.058 * h, .007 * h, 6, 22), new T.MeshStandardMaterial({ color: '#1b1013', emissive: new T.Color('#ff3a1a'), emissiveIntensity: .8, roughness: .5, metalness: .6 })); r.position.y = shift(L + .05 * h); r.rotation.set(i * 1.05, i * .6, 0); r.userData.spin = .8 + i * .5; g.add(r); (g.userData.rings = g.userData.rings || []).push(r); } }
      tip = L + .1 * h;
    } else if (kind === 'crozier' || kind === 'crystalstaff') {
      L = .95 * h; gripAt = .42; add(g, cyl(.017 * h, .021 * h, L, M.stone, .005, 8).translateY(shift(L / 2)), cyl(.03 * h, .03 * h, .035 * h, M.trim, 0, 8).translateY(shift(L * .55)), cyl(.026 * h, .026 * h, .05 * h, M.trim, 0, 8).translateY(shift(L * .95)));
      if (kind === 'crozier') { const c = new T.Mesh(new T.TorusGeometry(.07 * h, .016 * h, 8, 18, Math.PI * 1.45), M.stone); c.position.set(.0, shift(L + .06 * h), 0); c.rotation.z = Math.PI * .55; g.add(c); const kn = new T.Mesh(new T.SphereGeometry(.026 * h, 8, 8), M.trim); kn.position.set(-.05 * h, shift(L + .045 * h), 0); g.add(kn); }
      else { const cr = new T.Mesh(new T.OctahedronGeometry(.055 * h, 0), crystal); cr.scale.set(.8, 1.6, .8); cr.position.y = shift(L + .09 * h); g.add(cr); g.userData.orb = cr; for (let i = 0; i < 4; i++) { const sp = cone(.012 * h, .08 * h, M.trim, 3); sp.position.set(Math.cos(i * 1.57) * .035 * h, shift(L + .02 * h), Math.sin(i * 1.57) * .035 * h); sp.rotation.set(Math.sin(i * 1.57) * .5, 0, -Math.cos(i * 1.57) * .5); g.add(sp); } }
      tip = L + .14 * h;
    } else if (kind === 'lance') {
      L = 1.05 * h; gripAt = .36; add(g, cyl(.016 * h, .02 * h, L * .86, M.stone, .005, 8).translateY(shift(L * .43)), cyl(.05 * h, .02 * h, .06 * h, M.trim, 0, 10).translateY(shift(L * .36 + .02 * h)));
      const tp = cone(.034 * h, .2 * h, M.trim, 6); tp.position.y = shift(L * .86 + .1 * h); g.add(tp); tip = L * .86 + .2 * h;
    } else {   // gladius / notched blade
      const notch = kind === 'notched'; L = .46 * h; gripAt = .2; const w = .075 * h;
      add(g, cyl(.014 * h, .014 * h, .2 * L, M.dark, 0, 6).translateY(shift(.1 * L)), mesh(new T.SphereGeometry(.024 * h, 8, 8), M.trim, 0, shift(0)), box(.15 * h, .028 * h, .04 * h, M.trim, .003).translateY(shift(.2 * L)));
      const bl = box(w, L * .72, .026 * h, notch ? M.dark : M.stone, .005, 3); bl.position.y = shift(.21 * L + L * .36); g.add(bl); const tp = cone(w * .5, .1 * L, notch ? M.dark : M.stone, 4); tp.rotation.y = Math.PI / 4; tp.scale.set(1, 1, .35); tp.position.y = shift(.93 * L + .05 * L); g.add(tp);
      if (notch) for (let i = 0; i < 4; i++) { const n = box(.022 * h, .03 * h, .04 * h, M.stone, 0); n.position.set(w / 2, shift(.35 * L + i * .13 * L), 0); n.rotation.z = .4; g.add(n); }
      tip = L * 1.04;
    }
    g.userData.tip = shift(tip); g.userData.L = L;
    return g;
  }

  /* ---------- the humanoid skeleton ---------- */
  const DOWN = v3(0, -1, 0), _u = v3(0, 0, 0), _v = v3(0, 0, 0), _e = v3(0, 0, 0), _h = v3(0, 0, 0), _q1 = new T.Quaternion(), _q2 = new T.Quaternion();
  // two-bone IK in the torso's space: shoulder pivot -> elbow (pushed toward `pole`) -> hand at `target` (clamped to reach). Returns the hand position.
  function solveArm(arm, target, pole, out) {
    const S = arm.sh, d = _u.copy(target).sub(S); let dist = d.length(); const maxD = (arm.L1 + arm.L2) * .985;
    if (dist > maxD) { d.multiplyScalar(maxD / dist); dist = maxD; } if (dist < .05) dist = .05;
    const u = _v.copy(d).normalize(), pu = pole.dot(u); const vv = _e.copy(pole).addScaledVector(u, -pu); if (vv.lengthSq() < 1e-6) vv.set(0, -1, 0); vv.normalize();
    const cosA = clamp((arm.L1 * arm.L1 + dist * dist - arm.L2 * arm.L2) / (2 * arm.L1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    const E = v3(0, 0, 0).copy(S).addScaledVector(u, arm.L1 * cosA).addScaledVector(vv, arm.L1 * sinA), H = _h.copy(S).add(d);
    const d1 = E.clone().sub(S).normalize(), d2 = H.clone().sub(E).normalize();
    _q1.setFromUnitVectors(DOWN, d1); arm.up.quaternion.copy(_q1); _q2.setFromUnitVectors(DOWN, d2); arm.fore.quaternion.copy(_q1.clone().invert().multiply(_q2));
    return out.copy(H);
  }

  function humanoid(o) {
    const { h, team, type, M, bulk = 1, legs = true, robe = 0, wide = 1 } = o, R = { h }, root = new T.Group(), hipY = .42 * h, shY = .74 * h; R.root = root; R.eyes = [];
    R.hips = new T.Group(); R.hips.position.y = hipY; root.add(R.hips);
    // legs
    R.legs = [];
    if (legs) for (const s of [1, -1]) {
      const th = new T.Group(); th.position.set(s * .09 * h * bulk, 0, 0); R.hips.add(th); th.add(box(.14 * h * bulk, .22 * h, .15 * h * bulk, M.stone, null).translateY(-.11 * h));
      const kn = new T.Group(); kn.position.y = -.22 * h; th.add(kn); kn.add(box(.12 * h * bulk, .2 * h, .13 * h * bulk, M.stone, null).translateY(-.1 * h), box(.07 * h, .06 * h, .07 * h, M.trim, .005).translateY(.0));
      kn.add(box(.13 * h * bulk, .05 * h, .22 * h, M.stone, null).translateX(0).translateY(-.205 * h).translateZ(.04 * h)); R.legs.push({ th, kn, s });
    }
    if (robe) {
      const pts = []; const n = 9; for (let i = 0; i <= n; i++) { const f = i / n; pts.push(new T.Vector2(lerp(.34 * h * robe, .17 * h * bulk, Math.pow(f, 1.4)) * (1 + .03 * Math.sin(f * 14)), f * (hipY + .12 * h))); }
      R.robe = new T.Mesh(chisel(new T.LatheGeometry(pts, 14), .02 * h, 3), M.cloth); R.robe.position.y = 0; R.robe.scale.z = .8; root.add(R.robe);
      const hem = new T.Mesh(new T.TorusGeometry(.34 * h * robe, .014 * h, 6, 28), M.trim); hem.rotation.x = Math.PI / 2; hem.position.y = .025 * h; hem.scale.y = 1.25; root.add(hem);
    }
    // torso
    R.torso = new T.Group(); R.torso.position.y = hipY; root.add(R.torso);
    const chest = box(.34 * h * bulk * wide, .3 * h, .2 * h * bulk, M.stone, null, 3); chest.position.y = .19 * h; R.torso.add(chest);
    R.torso.add(box(.27 * h * bulk, .13 * h, .17 * h * bulk, M.stone, null).translateY(.04 * h), box(.29 * h * bulk, .035 * h, .2 * h * bulk, M.trim, .004).translateY(.0));
    R.torso.add(box(.1 * h, .05 * h, .02 * h, M.trim, .003).translateY(.2 * h).translateZ(.1 * h * bulk));
    R.neckG = new T.Group(); R.neckG.position.y = .35 * h; R.torso.add(R.neckG); R.neckG.add(cyl(.045 * h, .05 * h, .06 * h, M.stone, 0, 8).translateY(.01 * h));
    // head: hewn block with brow, nose, jaw and eye-slits
    R.head = new T.Group(); R.head.position.y = .04 * h; R.neckG.add(R.head);
    const skull = rock(.085 * h, M.stone, .02 * h, .95, 1.08, 1); skull.position.y = .06 * h; R.head.add(skull);
    R.head.add(box(.15 * h, .035 * h, .09 * h, M.stone, .006).translateY(.085 * h).translateZ(.045 * h).rotateX(.25), box(.03 * h, .06 * h, .04 * h, M.stone, .004).translateY(.055 * h).translateZ(.09 * h), box(.11 * h, .05 * h, .09 * h, M.stone, .008).translateY(.015 * h).translateZ(.035 * h));
    const em = new T.MeshBasicMaterial({ color: eyeBase(type, team).clone().multiplyScalar(eyeK(team, type)) });
    for (const s of [1, -1]) { const e = new T.Mesh(new T.BoxGeometry(.034 * h, .009 * h, .012 * h), em); e.position.set(s * .03 * h, .068 * h, .088 * h); e.rotation.z = s * -.22; R.head.add(e); }
    R.eyes.push(em);
    // arms
    R.arms = [];
    for (const s of [1, -1]) {
      const up = new T.Group(), sh = v3(s * .2 * h * bulk * wide, .31 * h, 0), L1 = .16 * h, L2 = .155 * h; up.position.copy(sh); R.torso.add(up);
      up.add(cyl(.036 * h * bulk, .04 * h * bulk, L1, M.stone, null, 8).translateY(-L1 / 2), rock(.065 * h * bulk, M.stone, .014 * h, 1.15, .8, 1).translateY(.0));
      const fore = new T.Group(); fore.position.y = -L1; up.add(fore); fore.add(cyl(.032 * h, .036 * h, L2, M.stone, null, 8).translateY(-L2 / 2), cyl(.04 * h, .04 * h, .06 * h, M.trim, 0, 8).translateY(-L2 * .45), rock(.04 * h, M.stone, .01 * h).translateY(-L2));
      R.arms.push({ s, up, fore, sh, L1, L2 });
    }
    R.wp = new T.Group(); R.torso.add(R.wp);
    R.hand = v3(0, 0, 0); R.left = v3(0, 0, 0); R.poleR = v3(.7, -.7, -.35); R.poleL = v3(-.7, -.7, -.35);
    return R;
  }

  function detailHuman(R, M, o = {}) {
    const h = R.h;
    R.arms.forEach(a => {
      a.fore.add(box(.05 * h, .026 * h, .046 * h, M.stone, .003).translateY(-a.L2 - .004 * h));
      for (let i = 0; i < 4; i++) { const f = box(.011 * h, .052 * h, .012 * h, M.stone, .002); f.position.set((i - 1.5) * .0125 * h, -a.L2 - .04 * h, .016 * h); f.rotation.x = -.55; a.fore.add(f); }
      const th = box(.012 * h, .042 * h, .013 * h, M.stone, .002); th.position.set(-a.s * .028 * h, -a.L2 - .02 * h, .02 * h); th.rotation.z = a.s * .6; a.fore.add(th);
      a.fore.add(cyl(.045 * h, .041 * h, .075 * h, M.trim, 0, 8).translateY(-a.L2 * .66)); a.up.add(rock(.042 * h, M.trim, .006).translateY(-a.L1));
      for (let i = 0; i < 3; i++) { const pl = box(.105 * h * (1 - i * .1), .018 * h, .105 * h, M.stone, .004); pl.position.set(a.s * .014 * h * i, .04 * h - i * .024 * h, 0); pl.rotation.z = -a.s * (.25 + i * .12); a.up.add(pl); }
    });
    R.torso.add(cyl(.07 * h, .09 * h, .05 * h, M.trim, 0, 10).translateY(.335 * h), box(.022 * h, .26 * h, .03 * h, M.trim, .003).translateY(.19 * h).translateZ(.108 * h), box(.055 * h, .04 * h, .022 * h, M.trim, .003).translateY(.005 * h).translateZ(.105 * h));
    R.legs.forEach(L => { L.kn.add(rock(.047 * h, M.trim, .006).translateZ(.055 * h)); L.th.add(box(.125 * h, .11 * h, .03 * h, M.trim, .004).translateY(-.04 * h).translateZ(.085 * h)); L.kn.add(cyl(.062 * h, .058 * h, .045 * h, M.trim, 0, 8).translateY(-.12 * h)); const sp = cone(.016 * h, .06 * h, M.dark, 4); sp.rotation.x = Math.PI / 2; sp.position.set(0, -.2 * h, .15 * h); L.kn.add(sp); });
    R.head.add(box(.05 * h, .008 * h, .02 * h, M.dark, .002).translateY(.0 * h).translateZ(.09 * h), box(.02 * h, .03 * h, .02 * h, M.stone, .003).translateY(.045 * h).translateZ(.093 * h).translateX(.04 * h), box(.02 * h, .03 * h, .02 * h, M.stone, .003).translateY(.045 * h).translateZ(.093 * h).translateX(-.04 * h));
  }
  // blend rest -> wind-up -> strike; poses are [px,py,pz, dx,dy,dz] in units of the figure height, in torso space
  const _p = v3(0, 0, 0), _d = v3(0, 1, 0);
  function blend(P, w, hit, h) {
    const a = P.rest, b = P.wind, c = P.hit; _p.set(lerp(a[0], b[0], w), lerp(a[1], b[1], w), lerp(a[2], b[2], w)); _d.set(lerp(a[3], b[3], w), lerp(a[4], b[4], w), lerp(a[5], b[5], w));
    _p.set(lerp(_p.x, c[0], hit), lerp(_p.y, c[1], hit), lerp(_p.z, c[2], hit)); _d.set(lerp(_d.x, c[3], hit), lerp(_d.y, c[4], hit), lerp(_d.z, c[5], hit));
    _p.multiplyScalar(h); _d.normalize();
  }
  const _wq = new T.Quaternion(), UP = v3(0, 1, 0), _w = v3(0, 0, 0);

  // drive the skeleton from the channels the choreography sets
    function poseHumanoid(R, c) {
    const h = R.h, sit = c.sit || 0, hipY = (.42 - .16 * sit) * h, sp = c.sp * (1 - sit), sw = Math.sin(c.gait), bobK = Math.min(1, sp);
    R.hips.position.y = hipY + Math.abs(Math.sin(c.gait * .5)) * .014 * h * bobK; R.hips.rotation.y = c.twist * .3;
    R.legs.forEach(L => { const ph = c.gait + (L.s > 0 ? 0 : Math.PI), s = Math.sin(ph); L.th.rotation.x = lerp(s * .5 * bobK - c.crouch * .35, -1.45, sit); L.kn.rotation.x = lerp(Math.max(0, -Math.sin(ph + 1.0)) * .65 * bobK + c.crouch * .5, 1.4, sit); });
    if (R.robe) { R.robe.rotation.z = Math.sin(c.t * 1.3) * .012 + sw * .03 * bobK; R.robe.rotation.x = c.lean * .15; }
    R.torso.position.y = hipY + Math.abs(Math.sin(c.gait * .5)) * .02 * h * bobK - c.crouch * .03 * h;
    R.torso.rotation.set(c.lean - sit * .04 + Math.sin(c.t * 1.4) * .006, c.twist, Math.sin(c.gait * .5) * .02 * bobK, 'YXZ'); R.torso.scale.y = 1 + Math.sin(c.t * 1.6) * .006;
    R.head.rotation.set(c.headPitch, c.headYaw, 0);
    if (c.throne) return poseThrone(R, c);
    // weapon + arms
    blend(c.poses, c.wind, c.hit, h); const arm = R.arms[0], arm2 = R.arms[1];
    solveArm(arm, _p, R.poleR, R.hand);
    R.wp.position.copy(R.hand); _wq.setFromUnitVectors(UP, _d); R.wp.quaternion.copy(_wq);
    if (c.two) { _w.copy(R.hand).addScaledVector(_d, -(c.gap || .1) * h); solveArm(arm2, _w, R.poleL, R.left); }
    else { _w.set(-.23 * h + Math.sin(c.t * 1.1) * .004, .04 * h, .03 * h + sw * .02 * h * bobK); solveArm(arm2, _w, R.poleL, R.left); }
  }
  // The King's throne is his weapon. It sits under him (hands on the armrests) until `lift` carries it up to the weapon socket; the wind-up / strike poses then swing it.
  const _tm = new T.Matrix4(), _tp = v3(0, 0, 0), _tq = new T.Quaternion(), _ts = v3(1, 1, 1), _QI = new T.Quaternion(), _a = v3(0, 0, 0);
  function poseThrone(R, c) {
    const th = c.throne, h = R.h; blend(c.poses, c.wind, c.hit, h); R.wp.position.copy(_p); _wq.setFromUnitVectors(UP, _d); R.wp.quaternion.copy(_wq); R.wp.updateMatrix();
    R.torso.updateWorldMatrix(true, false); R.wp.matrixWorld.multiplyMatrices(R.torso.matrixWorld, R.wp.matrix);
    _tm.copy(th.userData.parentG.matrixWorld).invert().multiply(R.wp.matrixWorld).decompose(_tp, _tq, _ts);
    const k = c.lift; th.position.lerpVectors(th.userData.rest, _tp, k); th.quaternion.copy(_QI).slerp(_tq, k); th.scale.setScalar(lerp(1, .82, k)); th.updateMatrix(); th.matrixWorld.multiplyMatrices(th.userData.parentG.matrixWorld, th.matrix);
    [[R.arms[0], .37, R.poleR, R.hand], [R.arms[1], -.37, R.poleL, R.left]].forEach(([arm, x, pole, out]) => { _a.set(x, 0, .02).applyMatrix4(th.matrixWorld); R.torso.worldToLocal(_a); const sk = c.sit == null ? 1 : c.sit; _a.x = lerp(Math.sign(x) * .25 * h, _a.x, sk); _a.y = lerp(.03 * h, _a.y, sk); _a.z = lerp(.07 * h, _a.z, sk); solveArm(arm, _a, pole, out); });
  }
  /* ---------- plinth + shared piece shell ---------- */
  function shell(team, M, r = .36) {
    const g = new T.Group();
    g.add(mesh(chisel(new T.CylinderGeometry(r, r + .035, .07, 18, 1), .012, 4), M.stone, 0, .035, 0));
    const ring = new T.Mesh(new T.TorusGeometry(r - .005, .008, 6, 40), new T.MeshBasicMaterial({ color: hdr(PAL[team].glow, 1.8) })); ring.rotation.x = Math.PI / 2; ring.position.y = .072; ring.visible = false; g.add(ring); g.userData.ring = ring;   // team-coloured base ring removed (it read as a permanent red/blue circle)
    const shadow = new T.Mesh(new T.CircleGeometry(.55, 28), new T.MeshBasicMaterial({ color: '#000', transparent: true, opacity: .35, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.y = .012; g.add(shadow);
    return g;
  }

  /* ---------- the six piece designs ---------- */
  const ANG = v => v;   // (readability)
  function crownOf(R, team, M, tall, horned) {
    const h = R.h, g = new T.Group(); g.position.y = .125 * h; R.head.add(g); g.add(cyl(.086 * h, .09 * h, .04 * h, M.trim, .002, 14));
    for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, sp = cone(.014 * h, (tall ? .08 : .05) * h, M.trim, 4); sp.position.set(Math.cos(a) * .082 * h, (tall ? .05 : .035) * h, Math.sin(a) * .082 * h); sp.rotation.set(Math.sin(a) * .18, 0, -Math.cos(a) * .18); g.add(sp); }
    if (horned) for (const s of [1, -1]) { const hn = cone(.022 * h, .14 * h, M.dark, 6); hn.position.set(s * .075 * h, .06 * h, -.01 * h); hn.rotation.set(-.15, 0, -s * .75); g.add(hn); const hn2 = cone(.014 * h, .07 * h, M.dark, 6); hn2.position.set(s * .135 * h, .12 * h, -.01 * h); hn2.rotation.set(-.15, 0, -s * .3); g.add(hn2); }
  }
  function spikes(R, M, n, big) { const h = R.h; R.arms.forEach(a => { for (let i = 0; i < n; i++) { const sp = cone(.014 * h * big, .07 * h * big, M.dark, 4); const f = (i - (n - 1) / 2) / Math.max(1, n - 1); sp.position.set(a.s * (.045 + Math.abs(f) * .02) * h, (.05 + (1 - Math.abs(f)) * .035) * h, f * .08 * h); sp.rotation.set(f * .5, 0, -a.s * (.9 - Math.abs(f) * .35)); a.up.add(sp); } }); }
  function hair(R, M, black) { const h = R.h; R.head.add(box(.16 * h, .22 * h, .05 * h, M.stone, .012).translateY(.0).translateZ(-.07 * h)); }

  const POSES = {
    king: { rest: [0, .14, .34, 0, 1, 0], wind: [0, .6, -.02, 0, .8, -.6], hit: [0, .16, .42, 0, -.45, .9] },
    kingB: { rest: [0, .14, .34, 0, 1, 0], wind: [0, .62, -.02, 0, .95, -.3], hit: [0, .14, .44, 0, -.6, .8] },
    queen: { rest: [.25, .11, .15, .04, 1, .1], wind: [.2, .52, .0, .08, 1, -.12], hit: [.08, .2, .28, 0, -.3, .95] },
    queenB: { rest: [.25, .11, .15, .04, 1, .1], wind: [.2, .52, .0, .08, 1, -.12], hit: [.08, .2, .28, 0, -.3, .95] },
    bishop: { rest: [.1, .13, .17, 0, 1, .04], wind: [.06, .5, .02, 0, .8, -.6], hit: [.02, .22, .34, 0, -.8, .6] },
    pawn: { rest: [.12, .15, .2, 0, .55, .83], wind: [.05, .5, .02, 0, .8, -.6], hit: [.04, .2, .3, 0, -.6, .8] },
    knight: { rest: [.26, .12, .12, 0, 1, .15], wind: [.22, .34, -.05, 0, .75, -.65], hit: [.1, .15, .3, 0, -.35, .94] }
  };

  function finishHumanoidPiece(ch, R, wpn, poses, cfg) {
    R.wp.add(wpn);
    return R;
  }

  function buildKing(team) {
    const M = mats(team), black = team === 'black', H = VG.HSQ.king, h = H - .07, R = humanoid({ h, team, type: 'king', M, bulk: 1.16, wide: 1.05 }), g = shell(team, M, .42);
    g.add(R.root); R.root.position.y = .07; crownOf(R, team, M, true, black);
    const cape = box(.4 * h, .52 * h, .028 * h, M.cloth, .02 * h, 3); cape.position.set(0, .15 * h, -.13 * h); R.torso.add(cape); R.cape = cape;
    R.torso.add(box(.4 * h, .05 * h, .22 * h, M.trim, .006).translateY(.33 * h));
    if (black) { spikes(R, M, 4, 1.4); R.head.add(box(.06 * h, .09 * h, .03 * h, M.dark, .004).translateY(-.03 * h).translateZ(.075 * h)); for (let i = 0; i < 3; i++) R.torso.add(cone(.02 * h, .09 * h, M.dark, 4).translateX((i - 1) * .06 * h).translateY(.37 * h).translateZ(.04 * h)); }
    else R.torso.add(box(.16 * h, .1 * h, .02 * h, M.trim, .004).translateY(.2 * h).translateZ(.105 * h));
    // the throne: its origin is the grip point (armrest top), so it can be lifted by its arms
    const gy = .54, th = new T.Group(), inner = new T.Group(); th.add(inner); inner.position.y = -gy;
    const put = (m, x, y, z) => { m.position.set(x, y, z); inner.add(m); return m; };
    put(box(.8, .12, .72, M.stone, .02, 3), 0, .06, 0); put(box(.64, .15, .6, M.stone, .02, 3), 0, .195, 0); put(box(.62, .05, .05, M.trim, .004), 0, .2, .31);
    put(box(.68, 1.18, .13, M.stone, .03, 3), 0, .27 + .59, -.3); const tip = cone(.5, .36, M.stone, 4); tip.rotation.y = Math.PI / 4; tip.scale.z = .3; put(tip, 0, 1.45 + .18, -.3);
    put(box(.72, .06, .15, M.trim, .004), 0, 1.0, -.29);
    for (const s of [1, -1]) { put(box(.13, .17, .54, M.stone, .02, 2), s * .37, .46, .0); put(box(.16, .4, .16, M.stone, .02, 2), s * .37, .27, .22); put(box(.14, .8, .14, M.stone, .02, 2), s * .34, .67, -.3); put(cone(.07, .3, black ? M.dark : M.trim, 4), s * .34, 1.2, -.3);
      if (black) { const hn = cone(.06, .5, M.dark, 5); hn.rotation.z = -s * .45; put(hn, s * .4, 1.62, -.3); } }
    const gem = new T.Mesh(new T.SphereGeometry(.07, 10, 8), new T.MeshBasicMaterial({ color: hdr(black ? '#ff2418' : '#9fe6ff', 2.2) })); put(gem, 0, 1.05, -.22);
    th.userData.rest = v3(0, .07 + gy, 0); th.position.copy(th.userData.rest);
    detailHuman(R, M, { black });
    return { g, R, wpn: null, throne: th, poses: black ? POSES.kingB : POSES.king, two: true, type: 'king', H, reach: 1.35, M };
  }
  function buildQueen(team) {
    const M = mats(team), black = team === 'black', H = VG.HSQ.queen, h = H - .07, R = humanoid({ h, team, type: 'queen', M, bulk: .92, robe: 1.08, legs: false }), g = shell(team, M);
    g.add(R.root); R.root.position.y = .07; crownOf(R, team, M, true, black); hair(R, M);
    const sash = box(.38 * h, .04 * h, .22 * h, M.trim, .005); sash.position.y = .31 * h; R.torso.add(sash); R.torso.add(box(.08 * h, .16 * h, .02 * h, M.trim, .004).translateY(.2 * h).translateZ(.1 * h));
    if (black) { R.arms.forEach(a => { for (let i = 0; i < 2; i++) { const hn = cone(.026 * h, .13 * h, M.dark, 6); hn.position.set(a.s * .05 * h, .07 * h, (i ? -.04 : .04) * h); hn.rotation.set(0, 0, -a.s * (.6 + i * .5)); a.up.add(hn); } }); }
    R.torso.add(box(.34 * h, .045 * h, .21 * h, M.trim, .005).translateY(.31 * h));
    const wpn = weapon('scepter', team, h, M); return { g, R, wpn, poses: black ? POSES.queenB : POSES.queen, two: false, type: 'queen', H, reach: 1.2, M };
  }
  function buildBishop(team) {
    const M = mats(team), black = team === 'black', H = VG.HSQ.bishop, h = H - .07, R = humanoid({ h, team, type: 'bishop', M, bulk: .95, robe: 1.0, legs: false }), g = shell(team, M);
    g.add(R.root); R.root.position.y = .07;
    if (!black) { const m = cone(.085 * h, .24 * h, M.stone, 4); m.position.y = .2 * h; m.scale.z = .75; R.head.add(m); R.head.add(box(.17 * h, .03 * h, .1 * h, M.trim, .004).translateY(.115 * h), box(.025 * h, .15 * h, .02 * h, M.trim, .003).translateY(.2 * h).translateZ(.07 * h)); R.torso.add(box(.36 * h, .12 * h, .22 * h, M.cloth, .012).translateY(.27 * h)); R.torso.add(box(.05 * h, .3 * h, .03 * h, M.trim, .004).translateY(.12 * h).translateZ(.1 * h)); }
    else { const hm = rock(.092 * h, M.dark, .01 * h, 1, .9, 1); hm.position.y = .095 * h; R.head.add(hm); for (let i = 0; i < 5; i++) { const sp = cone(.012 * h, .09 * h, M.dark, 4); const a = (i - 2) * .38; sp.position.set(Math.sin(a) * .07 * h, .15 * h, -Math.cos(a) * .02 * h - .02 * h); sp.rotation.set(-.4, 0, -a * .7); R.head.add(sp); } spikes(R, M, 3, 1.2); R.torso.add(box(.36 * h, .1 * h, .22 * h, M.trim, .008).translateY(.3 * h)); }
    const wpn = weapon(black ? 'crystalstaff' : 'crozier', team, h, M); return { g, R, wpn, poses: POSES.bishop, two: true, type: 'bishop', H, reach: 1.3, M, gap: .16 };
  }
  function buildPawn(team) {
    const M = mats(team), black = team === 'black', H = VG.HSQ.pawn, h = H - .07, R = humanoid({ h, team, type: 'pawn', M, bulk: 1.15, wide: 1.1 }), g = shell(team, M, .33);
    g.add(R.root); R.root.position.y = .07;
    const helm = rock(.098 * h, M.stone, .01 * h, 1, .92, 1.02); helm.position.y = .075 * h; R.head.add(helm);
    if (!black) { const crest = box(.025 * h, .08 * h, .17 * h, M.trim, .004); crest.position.set(0, .17 * h, -.01 * h); R.head.add(crest); R.head.add(box(.17 * h, .03 * h, .04 * h, M.trim, .004).translateY(.115 * h).translateZ(.07 * h)); }
    else { R.head.add(box(.15 * h, .09 * h, .04 * h, M.dark, .006).translateY(.1 * h).translateZ(.075 * h)); for (const s of [1, -1]) { const hn = cone(.012 * h, .08 * h, M.dark, 4); hn.position.set(s * .08 * h, .15 * h, 0); hn.rotation.z = -s * .6; R.head.add(hn); } }
    // shield on the left forearm
    const fl = R.arms[1].fore, shield = new T.Group(); shield.add(new T.Mesh(chisel(new T.CylinderGeometry(.09 * h, .09 * h, .025 * h, 18, 1), .006 * h, 3), M.stone), new T.Mesh(new T.CylinderGeometry(.095 * h, .095 * h, .012 * h, 18, 1), M.trim).translateY(.012 * h), rock(.03 * h, M.trim, .004).translateY(.025 * h).scale.set(1, .5, 1) && new T.Mesh(new T.SphereGeometry(.03 * h, 10, 8), M.trim).translateY(.02 * h));
    shield.rotation.z = -Math.PI / 2; shield.position.set(-.05 * h, -.07 * h, .0); fl.add(shield); R.shield = shield;
    R.torso.add(box(.36 * h, .05 * h, .2 * h, M.trim, .004).translateY(.31 * h));
    const wpn = weapon(black ? 'notched' : 'gladius', team, h, M); return { g, R, wpn, poses: POSES.pawn, two: true, type: 'pawn', H, reach: .95, M, gap: .07 };
  }

  /* ---------- the horse and rider ---------- */
  function buildKnight(team) {
    const M = mats(team), black = team === 'black', mech = black, H = VG.HSQ.knight, g = shell(team, M, .38), horse = new T.Group(); horse.position.y = .07; g.add(horse);
    const piv = new T.Group(); piv.position.set(0, .56, -.24); horse.add(piv);   // rears about the hind quarters
    const bodyM = mech ? M.dark : M.stone;
    // iron hoops: red-hot iron bands on the black horse, stone-coloured bands on the white one
    const hoopM = black ? new T.MeshStandardMaterial({ color: '#40120d', emissive: new T.Color('#ff2a10'), emissiveIntensity: 1.2, metalness: .75, roughness: .4 }) : M.stone;
    const hoop = (parent, r, tube, x, y, z, axisY, sx = 1, sz = 1) => { const t = new T.Mesh(new T.TorusGeometry(r, tube, 6, 22), hoopM); t.position.set(x, y, z); if (axisY) t.rotation.x = Math.PI / 2; t.scale.set(sx, sz, 1); parent.add(t); return t; };
    piv.add(rock(.2, bodyM, .05, 1, .96, 2.0).translateZ(.26).translateY(.03), rock(.21, bodyM, .05).translateY(.0), rock(.2, bodyM, .05).translateZ(.52).translateY(.05));
    for (const s of [1, -1]) piv.add(rock(.13, bodyM, .03, .9, 1.2, 1.4).translateX(s * .16).translateY(-.02).translateZ(.48), rock(.15, bodyM, .035, .8, 1.1, 1.2).translateX(s * .15).translateY(-.03).translateZ(-.02));
    [.02, .16, .3, .44].forEach(z => { const d = (z - .26) / .4; hoop(piv, .2 * Math.sqrt(Math.max(.1, 1 - d * d)) + .016, .017, 0, .03, z, false, 1, .96); });
    if (mech) { piv.add(box(.34, .06, .5, M.trim, .01).translateY(.17).translateZ(.26), box(.3, .22, .06, M.trim, .01).translateY(.07).translateZ(.62)); for (let i = 0; i < 3; i++) piv.add(box(.045, .05, .1, M.stone, .006).translateY(.2).translateZ(.1 + i * .17)); }
    else piv.add(box(.36, .05, .5, M.trim, .008).translateY(.18).translateZ(.26), box(.3, .18, .05, M.trim, .008).translateY(.08).translateZ(.62));
    const neck = new T.Group(); neck.position.set(0, .14, .56); neck.rotation.x = .6; piv.add(neck); neck.add(box(.15, .42, .17, bodyM, .03, 3).translateY(.19));
    hoop(neck, .1, .015, 0, .08, 0, true, 1, 1.08); hoop(neck, .095, .015, 0, .27, 0, true, 1, 1.08);
    for (let i = 0; i < 6; i++) neck.add(box(.04, .09, .05, M.dark, .006).translateY(.04 + i * .07).translateZ(-.1));
    if (mech) neck.add(box(.16, .12, .19, M.trim, .008).translateY(.1), box(.17, .1, .19, M.trim, .008).translateY(.28));
    const hd = new T.Group(); hd.position.y = .4; hd.rotation.x = .4; neck.add(hd); hd.add(box(.13, .13, .36, bodyM, .025, 3).translateZ(.14), box(.1, .09, .1, bodyM, .015).translateZ(.34).translateY(-.02), box(.1, .04, .22, bodyM, .01).translateY(-.085).translateZ(.2).rotateX(.12));
    hd.add(box(.14, .03, .05, M.trim, .003).translateZ(.27), box(.14, .022, .03, M.trim, .003).translateZ(.07).translateY(.07)); for (const s of [1, -1]) hd.add(box(.022, .022, .02, M.dark, 0).translateX(s * .03).translateY(-.02).translateZ(.395));
    const em = new T.MeshBasicMaterial({ color: eyeBase('knight', team).clone().multiplyScalar(eyeK(team, 'knight') * (mech ? 1.2 : 1)) }); const eyes = [em];
    for (const s of [1, -1]) { const e = new T.Mesh(new T.BoxGeometry(.03, .016, .03), em); e.position.set(s * .068, .045, .2); e.rotation.y = s * .3; hd.add(e); const ear = cone(.03, .1, bodyM, 4); ear.position.set(s * .05, .13, .02); ear.rotation.z = -s * .2; hd.add(ear); if (mech) { const hn = cone(.026, .26, M.trim, 5); hn.position.set(s * .06, .12, .04); hn.rotation.set(-.5, 0, -s * .55); hd.add(hn); } }
    const legs = [], leg = (x, z, front) => {
      const up = new T.Group(); up.position.set(x, front ? -.02 : 0, z); piv.add(up); up.add(cyl(.05, .07, .3, bodyM, .015, 8).translateY(-.15)); hoop(up, .062, .014, 0, -.2, 0, true);
      const kn = new T.Group(); kn.position.y = -.3; up.add(kn); kn.add(cyl(.036, .05, .26, bodyM, .01, 8).translateY(-.13), rock(.04, bodyM, .008).translateY(-.22), box(.1, .06, .12, M.dark, .008).translateY(-.27).translateZ(.02)); hoop(kn, .046, .013, 0, -.1, 0, true); hoop(kn, .062, .017, 0, -.262, .02, true, 1.05, 1.25);
      if (mech) kn.add(new T.Mesh(new T.TorusGeometry(.05, .012, 6, 14), new T.MeshBasicMaterial({ color: hdr('#ff2a14', 2.2) })).rotateY(Math.PI / 2)); legs.push({ up, kn, front, x }); };
    leg(.12, .52, true); leg(-.12, .52, true); leg(.12, -.02, false); leg(-.12, -.02, false);
    for (let i = 0; i < 3; i++) piv.add(cyl(.008 + i * .002, .035, .38 - i * .04, M.dark, .01, 6).translateY(-.1 - i * .01).translateZ(-.28 - i * .02).translateX((i - 1) * .03).rotateX(-.5 - i * .1));
    // rider
    const rh = .66, R = humanoid({ h: rh, team, type: 'knight', M, bulk: 1.1, legs: false }); R.root.position.set(0, .2, .26); piv.add(R.root);
    const hm = rock(.098 * rh, M.stone, .01 * rh, 1, 1, 1.02); hm.position.y = .07 * rh; R.head.add(hm); R.head.add(box(.16 * rh, .04 * rh, .06 * rh, mech ? M.dark : M.trim, .004).translateY(.1 * rh).translateZ(.06 * rh));
    if (!black) R.head.add(box(.02 * rh, .1 * rh, .2 * rh, M.trim, .004).translateY(.16 * rh)); else for (const s of [1, -1]) { const hn = cone(.016 * rh, .1 * rh, M.dark, 5); hn.position.set(s * .08 * rh, .15 * rh, 0); hn.rotation.z = -s * .6; R.head.add(hn); }
    for (const s of [1, -1]) { const th = box(.1, .26, .14, M.stone, .01); th.position.set(s * .17, .18 * rh, .03); th.rotation.set(1.1, 0, s * .25); R.root.add(th); }
    R.torso.add(box(.34 * rh, .5 * rh, .03 * rh, M.cloth, .012, 3).translateY(.1 * rh).translateZ(-.12 * rh));
    detailHuman(R, M, { black });
    R.torso.position.y = .0; R.hips.position.y = 0;
    const wpn = weapon('lance', team, rh * 1.25, M); return { g, R, wpn, poses: POSES.knight, two: false, type: 'knight', H, reach: 1.55, M, horse: { piv, neck, hd, legs }, eyes, rider: R, rh };
  }
  /* ---------- the hovering dome rook ---------- */
  function buildRook(team) {
    const M = mats(team), black = team === 'black', H = VG.HSQ.rook, g = shell(team, M, .33), unit = new T.Group(); g.add(unit);
    const body = new T.Group(); body.position.y = .24; unit.add(body);
    body.add(cyl(.3, .27, .36, M.stone, .02, 18).translateY(.15), cyl(.31, .31, .05, M.trim, .004, 18).translateY(.0), cyl(.31, .31, .045, M.trim, .004, 18).translateY(.33), cyl(.22, .26, .1, M.dark, .01, 14).translateY(-.08));
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + .4, pl = box(.12, .2, .035, M.dark, .004); pl.position.set(Math.cos(a) * .295, .16, Math.sin(a) * .295); pl.rotation.y = -a + Math.PI / 2; body.add(pl); }
    const dome = new T.Group(); dome.position.y = .355; body.add(dome);
    dome.add(new T.Mesh(chisel(new T.SphereGeometry(.31, 20, 12, 0, TAU, 0, Math.PI / 2), .014, 3), M.stone));
    for (let i = 0; i < 5; i++) { const band = new T.Mesh(new T.TorusGeometry(.31 * Math.cos(i * .3), .006, 5, 28), M.trim); band.rotation.x = Math.PI / 2; band.position.y = .31 * Math.sin(i * .3); dome.add(band); }
    for (let i = 0; i < 3; i++) { const p = box(.1, .08, .02, M.dark, .003); const a = 2.2 + i * .45; p.position.set(Math.cos(a) * .27, .14, Math.sin(a) * .27); p.rotation.y = -a + Math.PI / 2; dome.add(p); }
    const eyeCol = black ? hdr('#ff1a14', 3.4) : hdr('#8fdcff', 1.3), em = new T.MeshBasicMaterial({ color: eyeCol });
    const lens = new T.Mesh(new T.CylinderGeometry(.075, .075, .05, 20), M.trim); lens.rotation.x = Math.PI / 2; lens.position.set(0, .13, .285); dome.add(lens); const iris = new T.Mesh(new T.CircleGeometry(.055, 20), em); iris.position.set(0, .13, .312); dome.add(iris);
    const th = new T.Group(); th.position.y = .16; unit.add(th); th.add(new T.Mesh(new T.TorusGeometry(.26, .03, 8, 28), M.trim).rotateX(Math.PI / 2));
    const noz = []; for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, n = new T.Mesh(new T.ConeGeometry(.05, .12, 8, 1, true), new T.MeshBasicMaterial({ color: hdr(black ? '#ff3a1a' : '#6fd8ff', 2.4), transparent: true, opacity: .85, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })); n.position.set(Math.cos(a) * .26, -.06, Math.sin(a) * .26); n.rotation.x = Math.PI; th.add(n); noz.push(n); }
    const under = new T.Mesh(new T.CircleGeometry(.45, 28), new T.MeshBasicMaterial({ color: hdr(black ? '#ff3a1a' : '#5fd0ff', 2), transparent: true, opacity: .4, blending: T.AdditiveBlending, depthWrite: false })); under.rotation.x = -Math.PI / 2; under.position.y = .08; under.visible = false; g.add(under);
    return { g, type: 'rook', H, reach: 1.1, M, rook: { unit, body, dome, noz, under, em }, eyes: [em] };
  }

  /* ---------- assemble an actor ---------- */
  VG.build = (type, team) => {
    const build = { king: buildKing, queen: buildQueen, bishop: buildBishop, knight: buildKnight, rook: buildRook, pawn: buildPawn }[type](team), { g, R } = build, P = PAL[team];
    const pose = () => ({ p: v3(0, 0, 0), d: v3(0, 1, 0), twist: 0, lean: 0 });
    const group = new T.Group(); group.add(g); if (R && build.wpn) R.wp.add(build.wpn); if (build.throne) { group.add(build.throne); build.throne.userData.parentG = group; }
    const baseY = type === 'rook' ? .24 : 0, eyes = build.eyes || R.eyes, eb = eyeBase(type, team), ek = eyeK(team, type), W = build.wpn;
    const ch = {
      group, hSq: build.H, isSprite: false, M: build.M, mode: type === 'rook' ? 'hover' : 'ground', baseY, reach: build.reach, type, team, P: { guard: pose(), back: pose(), raise: pose(), slash: pose(), grip: pose() },
      anchor(name) {
        group.updateWorldMatrix(true, true);
        if ((name === 'eyeL' || name === 'eyeR') && R) { const sd = name === 'eyeL' ? 1 : -1; return R.head.localToWorld(v3(sd * .03 * R.h, .068 * R.h, .1 * R.h)); }
        if (name === 'hand' && R) return R.wp.getWorldPosition(v3(0, 0, 0));
        if ((name === 'tip' || name === 'muzzle') && W) return R.wp.localToWorld(v3(0, W.userData.tip, 0));
        if (name === 'eye' || name === 'mouth') { const hd = type === 'rook' ? build.rook.dome : (type === 'knight' ? build.horse.hd : R.head); const f = type === 'rook' ? v3(0, .13, .31) : (type === 'knight' ? v3(0, -.02, .4) : v3(0, .06 * R.h, .1 * R.h)); return hd.localToWorld(f); }
        return group.localToWorld(v3(0, build.H * .5, 0));
      },
      mouth() { return ch.anchor('mouth'); },
      update(a, dt, t, camArg) {
        a = a || {}; const gk = k => a[k] || 0, n = gk('bob'), sp = clamp(gk('speed'), 0, 1.4), glare = gk('glare'), gz = clamp(gk('gazeYaw'), -1.2, 1.2);
        // eyes glow up with `eye`, a slow pulse and the charge
        const k = (.85 + .15 * Math.sin(t * 2.1 + n) + gk('eye') * 1.1 + gk('chg') * .8) * ek; eyes.forEach(m => m.color.copy(eb).multiplyScalar(k));
        if (g.userData.ring) g.userData.ring.material.color.copy(hdr(P.glow, 1.5 + .5 * Math.sin(t * 2.4 + n) + gk('chg') * 2));
        if (type === 'rook') {
          const rk = build.rook, thr = .5 + gk('thr') * .8, hov = Math.sin(t * 4.5 + n) * .018 + gk('air') * .0;
          rk.body.position.y = .24 + hov + gk('rear') * .05; rk.body.rotation.set(gk('lean') * .9, 0, -gk('lean') * .1 + Math.sin(t * 1.3 + n) * .01);
          rk.dome.rotation.y = gk('scan') * TAU * 1.5 + gk('sweep') + Math.sin(t * .7 + n) * .08 + gz * .5 * (.4 + glare); rk.noz.forEach((nz, i) => { nz.scale.set(1, thr * (.9 + .25 * Math.sin(t * 24 + i * 2)), 1); nz.material.opacity = clamp(.4 + thr * .5, 0, 1); });
          rk.under.material.opacity = clamp(.22 + thr * .25 + gk('chg') * .3, 0, 1); rk.under.scale.setScalar(1 + (.2 + gk('thr')) * .2); return;
        }
        const gait = gk('gait'), c = { t, sp, gait, lean: gk('lean') + sp * .06 + gk('hit') * .22 - gk('wind') * .12, twist: gk('twist') + glare * gz * .35, headYaw: gz * (.45 + .55 * glare), headPitch: gk('hit') * .15 + gk('look') - glare * .02, crouch: gk('crouch'), sit: type === 'king' ? (a.sit == null ? 1 : a.sit) : 0, lift: gk('lift'), throne: build.throne, wind: gk('wind'), hit: gk('hit'), poses: build.poses, two: build.two, gap: build.gap };
        if (type === 'knight') {
          const hz = build.horse, rear = gk('rear'), rk = build.rider; hz.piv.rotation.x = -rear * .62 - gk('air') * .0; hz.piv.position.y = .56 + Math.abs(Math.sin(gait * .5)) * .018 * Math.min(1, sp) - gk('crouch') * .05 + rear * .06;
          hz.neck.rotation.x = .6 + rear * .35 - gk('crouch') * .3 + Math.sin(gait) * .04 * sp; hz.hd.rotation.x = .4 - rear * .2 + gz * 0 + gk('hit') * .25;
          hz.legs.forEach((L, i) => { const ph = gait + (i % 2 ? Math.PI : 0) + (L.front ? 0 : Math.PI * .5); const s = Math.sin(ph) * .5 * Math.min(1, sp), air = gk('air');
            if (L.front) { L.up.rotation.x = s - rear * 1.2 - air * .5; L.kn.rotation.x = Math.max(0, -Math.sin(ph + 1)) * .7 * Math.min(1, sp) + rear * 1.5 + air * .8; }
            else { L.up.rotation.x = s + rear * .62 - air * .4 + gk('crouch') * .3; L.kn.rotation.x = Math.max(0, -Math.sin(ph + 1)) * .6 * Math.min(1, sp) - rear * .4 + air * .7; } });
          c.lean = gk('lean') * .6 + gk('hit') * .2 - gk('wind') * .1 + rear * .5; c.gait = 0; c.sp = 0; poseHumanoid(rk, c); return;
        }
        if (type === 'king') R.root.position.z = (1 - c.sit) * .36;   // he steps forward off the seat when he stands
        poseHumanoid(R, c);
        if (eyeGlow) eyeGlow.forEach(sp => { sp.material.opacity = clamp(.4 + gk('eye') * .45 + gk('chg') * .5, 0, 1.2); sp.scale.setScalar(R.h * .085 * (1 + gk('chg') * .9)); });
        if (R.cape) R.cape.rotation.x = .08 + Math.sin(t * 1.5 + n) * .03 + sp * .25 + gk('hit') * .2;
        if (W && W.userData.rings) W.userData.rings.forEach(r => { r.rotation.x += dt * r.userData.spin; r.rotation.y += dt * r.userData.spin * .7; });
        if (W && W.userData.orb) { const s = 1 + gk('chg') * .5 + Math.sin(t * 5 + n) * .04; W.userData.orb.scale.setScalar(s); }
      }
    };
    // king: glowing eyes (sprites) so the red-gold / red glare reads at range; knight and king are drawn a little larger so they are prominent
    let eyeGlow = null; if (type === 'king') { const tx = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.3, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t; })(); eyeGlow = [1, -1].map(sd => { const sp = new T.Sprite(new T.SpriteMaterial({ map: tx, color: hdr(team === 'black' ? '#ff2a14' : '#ff8a2a', 2.4), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); sp.position.set(sd * .03 * R.h, .068 * R.h, .1 * R.h); R.head.add(sp); return sp; }); }
    const SC = { king: 1.12, knight: 1.2 }[type] || 1; group.scale.setScalar(SC); ch.hSq = build.H * SC;
    group.traverse(m => { if (m.isMesh) m.userData.part = true; });
    ch.update({}, 0, 0);
    return ch;
  };
  VG.pieces = { preload: () => Promise.resolve([]), status: () => ({}) };
})();
