/* Void Gambit - Level 5 character kit (VG.L5), Stage 1: architecture of the first two centerpiece characters, the Violinist and the Metal Guitarist.
   NOT wired into the game yet (no theme registers it): it only exposes VG.L5.build(id) so the previews and the later stages can use it.

   Design rules (so the later stages cannot reintroduce the Theme 2 / 3 bugs):
   - One pivot hierarchy per character, realistic-anime proportions (about 7.5 heads, 1.63 m before hair). Left = +X, right = -X, facing +Z, feet on y = 0.
   - Every pose is a PURE FUNCTION of a pose table: VG.L5.solve(rig, pose) writes every joint rotation / position from scratch, so nothing accumulates between frames (no idle pop,
     no pelvis drift). Arms and legs are solved by two-bone IK from hand / foot targets; fingers curl per hand; the hips, spine, chest, neck and head take plain Euler angles.
   - Props are real objects with named anchors (violin: neckGrip, chin, bridge; bow: frogGrip, contact; guitar: neckGrip, strumGrip, strapTop, strapTail). A hand can FOLLOW a
     prop anchor ('follow'), and a prop can be re-parented (hand / chin / strap) without moving: the grip is snapped, never nudged.
   - Hair strands, coat panels and the guitar strap are separate pivots / a fixed-topology ribbon, ready for the Stage 2 spring cloth without rebuilding anything.
   - Geometry is plain three.js r147 (lathe / capsule / extrude), toon shaded with a 3-step ramp and an optional inverted-hull ink outline (Stage 4 replaces it with the final
     hand-drawn ink). */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {});
  const PI = Math.PI, v3 = (x, y, z) => new T.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- materials ---------- */
  const RAMP = (() => { const t = new T.DataTexture(new Uint8Array([70, 70, 80, 255, 160, 160, 170, 255, 255, 255, 255, 255]), 3, 1, T.RGBAFormat); t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
  const _mc = {};
  const toon = (hex, o) => { const k = hex + (o ? JSON.stringify(o) : ''); return _mc[k] || (_mc[k] = new T.MeshToonMaterial(Object.assign({ color: hex, gradientMap: RAMP }, o || {}))); };
  const glow = (hex, k) => { const key = 'g' + hex + k; return _mc[key] || (_mc[key] = new T.MeshBasicMaterial({ color: new T.Color(hex).multiplyScalar(k || 1) })); };
  const INK = new T.ShaderMaterial({ side: T.BackSide, uniforms: { uW: { value: .0032 }, uC: { value: new T.Color('#0b0a0e') } },
    vertexShader: 'uniform float uW; void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position + normalize(normal) * uW, 1.0); }', fragmentShader: 'uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 1.0); }' });

  /* ---------- geometry helpers (every factory returns a fresh geometry; limb pieces hang DOWN from their joint) ---------- */
  const hang = g => { g.translate(0, -g.parameters.height / 2, 0); return g; };
  const cyl = (rt, rb, h, seg) => hang(new T.CylinderGeometry(rt, rb, h, seg || 14));
  const sph = (r, ws, hs) => new T.SphereGeometry(r, ws || 14, hs || 10);
  /* a surface of revolution from (radius, y) points: torsos get a real waist / chest / shoulder slope instead of a flat-topped cylinder */
  const loft = (pts, seg) => new T.LatheGeometry(pts.map(q => new T.Vector2(q[0], q[1])), seg || 20);
  const TORSO = [[.001, -.23], [.14, -.22], [.15, -.12], [.168, -.02], [.176, .06], [.168, .12], [.138, .16], [.085, .182], [.05, .19], [.001, .19]];
  const caps = (r, len) => new T.CapsuleGeometry(r, len, 4, 10);
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  function ext(pts, depth, bev) { const s = new T.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]))); const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 10 }); g.translate(0, 0, -depth / 2); return g; }
  function smooth(pts, n) { return new T.SplineCurve(pts.map(p => new T.Vector2(p[0], p[1]))).getPoints(n).map(p => [p.x, p.y]); }
  function put(parent, geo, mat, o) {
    o = o || {}; const m = new T.Mesh(geo, mat); if (o.p) m.position.set(o.p[0], o.p[1], o.p[2]); if (o.r) m.rotation.set(o.r[0], o.r[1], o.r[2]); if (o.s) m.scale.set(o.s[0], o.s[1], o.s[2]);
    m.castShadow = true; if (o.name) m.name = o.name; parent.add(m);
    if (!o.noInk) { const k = new T.Mesh(geo, INK); k.userData.ink = 1; m.add(k); } return m;
  }
  const grp = (parent, name, x, y, z) => { const g = new T.Group(); g.name = name || ''; g.position.set(x || 0, y || 0, z || 0); parent.add(g); return g; };

  /* ---------- skeleton ---------- */
  const DIM = { hips: .93, spine: .08, chest: .22, neck: .16, head: .07, shW: .205, shY: .11, upper: .29, fore: .27, hipW: .09, hipY: -.035, thigh: .42, shin: .40, ankle: .075 };
  function skeleton(k, over) {   // k: uniform scale of every DIM length (the Vampire is 1.75 m, the others 1.66 m); over: a complete dimension table of its own (the werewolf); the rig's dims travel with the root so solve() uses the same numbers
    const D = over ? over : k ? Object.fromEntries(Object.entries(DIM).map(([n, v]) => [n, v * k])) : DIM; const root = new T.Group(); root.name = 'L5root'; root.userData.D = D; const J = { root };
    const j = (n, parent, x, y, z) => { const g = grp(parent, n, x, y, z); J[n] = g; return g; };
    j('hips', root, 0, D.hips, 0); j('spine', J.hips, 0, D.spine, 0); j('chest', J.spine, 0, D.chest, 0); j('neck', J.chest, 0, D.neck, 0); j('head', J.neck, 0, D.head, 0);
    [['L', 1], ['R', -1]].forEach(([s, sd]) => {
      j('uA' + s, J.chest, sd * D.shW, D.shY, 0); j('fA' + s, J['uA' + s], 0, -D.upper, 0); j('hand' + s, J['fA' + s], 0, -D.fore, 0);
      j('th' + s, J.hips, sd * D.hipW, D.hipY, 0); j('sh' + s, J['th' + s], 0, -D.thigh, 0); j('ft' + s, J['sh' + s], 0, -D.shin, 0);
    });
    return J;
  }
  /* a hand: palm + 4 two-segment fingers + a thumb, every finger its own pivot so grips are posed by curl values (clean finger weights for the later skinned version) */
  function hand(J, s, sd, skin, glove, fingerless) {
    const h = J['hand' + s], F = [], gm = glove ? toon(glove) : toon(skin), sk = toon(skin);
    put(h, box(.082, .09, .034), gm, { p: [0, -.047, 0], name: 'palm' + s }); put(h, sph(.036, 10, 8), gm, { p: [0, 0, 0] });
    [[-.030, .040, .032], [-.010, .046, .035], [.010, .043, .034], [.030, .034, .028]].forEach((f, i) => {
      const fa = grp(h, 'fg' + s + i, sd * f[0], -.092, 0), fb = grp(fa, 'fgb' + s + i, 0, -f[1], 0), fc = grp(fb, 'fgc' + s + i, 0, -f[2], 0);
      const open = fingerless && i < 3 ? sk : gm; put(fa, cyl(.0125, .0115, f[1], 8), gm, { noInk: 1 }); put(fb, cyl(.0115, .0105, f[2], 8), open, { noInk: 1 }); put(fc, cyl(.0105, .008, .026, 8), open, { noInk: 1 }); F.push([fa, fb, fc]);
    });
    const ta = grp(h, 'th' + s + 'x', sd * .042, -.02, .01), tb = grp(ta, 'thb' + s, 0, -.04, 0); ta.rotation.set(-.5, 0, sd * -.25); put(ta, cyl(.014, .012, .04, 8), gm, { noInk: 1 }); put(tb, cyl(.012, .009, .036, 8), gm, { noInk: 1 });
    return { fingers: F, thumb: [ta, tb] };
  }
  /* shared body: boots / trousers / sleeves are chosen per character */
  function face(J, o) {
    const hd = J.head, skin = toon(o.skin), anchors = {};
    put(hd, sph(.088, 18, 14), skin, { p: [0, .065, 0], s: [1, 1.1, 1.02], name: 'skull' }); put(hd, sph(.066, 14, 10), skin, { p: [0, .012, .022], s: [1, .86, .96], name: 'jaw' });
    put(hd, cyl(.047, .052, .09, 12), skin, { p: [0, .005, -.01], noInk: 1 });   // neck root
    [-1, 1].forEach(sd => {
      put(hd, sph(.022, 8, 6), skin, { p: [sd * .088, .06, -.005], s: [.5, 1, .8] });   // ear
      put(hd, box(.05, .009, .012), toon(o.brow || o.hair), { p: [sd * .036, .098, .083], r: [0, 0, sd * (o.browTilt || .16)], noInk: 1 });   // brow (tilt = mood)
      put(hd, sph(.021, 10, 8), toon('#f4f1ea'), { p: [sd * .036, .075, .078], s: [1, .8, .35], noInk: 1 });   // eye white
      put(hd, sph(.0135, 10, 8), o.eyeGlow ? glow(o.eye, o.eyeGlow) : toon(o.eye), { p: [sd * .036, .075, .083], s: [1, 1, .4], noInk: 1, name: 'iris' + (sd > 0 ? 'L' : 'R') });
    });
    put(hd, cyl(.013, .018, .036, 8), skin, { p: [0, .062, .092], r: [-.25, 0, 0], noInk: 1 }); put(hd, box(.034, .006, .008), toon(o.lip || '#a8706a'), { p: [0, -.012, .082], noInk: 1 });
    anchors.mouth = grp(hd, 'mouthAnchor', o.mouthX || 0, -.012, .09); anchors.chinTip = grp(hd, 'chinTip', 0, -.055, .06);
    return anchors;
  }

  /* ---------- the Violinist ---------- */
  function violin() {
    const g = new T.Group(); g.name = 'violin'; const wood = toon('#8a3f1c'), dark = toon('#17110d'), maple = toon('#b9783a'), L = {};
    const half = [[0, .178], [.04, .176], [.062, .165], [.066, .135], [.052, .1], [.034, .082], [.036, .06], [.056, .035], [.082, .0], [.093, -.045], [.088, -.1], [.064, -.14], [.03, -.158], [0, -.16]];
    const R = smooth(half, 40), shp = R.concat(R.slice(0, -1).reverse().map(p => [-p[0], p[1]]));
    put(g, ext(shp, .036, .006), wood, { p: [0, 0, 0], name: 'body' });
    put(g, ext(shp.map(p => [p[0] * .86, p[1] * .9 + .005]), .002, 0), maple, { p: [0, 0, .0215], noInk: 1 });   // top plate highlight
    put(g, box(.036, .3, .012), dark, { p: [0, .26, .022], r: [-.06, 0, 0], name: 'fingerboard' }); put(g, box(.028, .3, .012), wood, { p: [0, .26, .0, ], r: [-.06, 0, 0], noInk: 1 });
    put(g, box(.03, .06, .02), wood, { p: [0, .44, .012] }); put(g, sph(.024, 10, 8), wood, { p: [0, .475, .008], s: [.9, 1.15, 1] });   // pegbox + scroll
    [-1, 1].forEach(sd => { put(g, cyl(.006, .006, .034, 6), dark, { p: [sd * .02, .44, .012], r: [0, 0, PI / 2], noInk: 1 }); put(g, cyl(.006, .006, .034, 6), dark, { p: [sd * .02, .41, .012], r: [0, 0, PI / 2], noInk: 1 }); });
    [-.012, -.004, .004, .012].forEach(x => put(g, cyl(.0012, .0012, .5, 4), toon('#cfc9b8'), { p: [x, .24, .03], noInk: 1 }));   // strings
    put(g, box(.05, .03, .012), maple, { p: [0, -.02, .04], noInk: 1 }); put(g, box(.05, .005, .016), maple, { p: [0, -.062, .036], noInk: 1 });   // bridge + tailpiece
    put(g, ext([[-.012, .045], [-.008, .075], [-.012, .1], [-.016, .075]], .003, 0), dark, { p: [-.045, -.02, .0225], noInk: 1 }); put(g, ext([[.012, .045], [.008, .075], [.012, .1], [.016, .075]], .003, 0), dark, { p: [.045, -.02, .0225], noInk: 1 });   // f-holes
    put(g, ext([[-.04, 0], [.04, 0], [.052, -.05], [-.052, -.05]], .012, .004), dark, { p: [-.07, -.1, -.026], noInk: 1, name: 'chinrest' });
    ['neckGrip', 'chin', 'bridge', 'scroll', 'tail'].forEach(n => { L[n] = grp(g, n, 0, 0, 0); });
    L.neckGrip.position.set(0, .30, .0); L.chin.position.set(-.07, -.11, -.02); L.bridge.position.set(0, -.02, .05); L.scroll.position.set(0, .49, 0); L.tail.position.set(0, -.17, 0);
    return { group: g, anchors: L };
  }
  function bow() {
    const g = new T.Group(); g.name = 'bow'; const stick = toon('#5a2c1a'), A = {};   // the stick runs along +Y from the frog (y = 0) to the tip (y = .72)
    put(g, cyl(.0075, .0052, .72, 8), stick, { p: [0, .72, 0], noInk: 1 }); put(g, box(.016, .05, .022), toon('#0d0b0b'), { p: [0, .022, 0] }); put(g, box(.02, .02, .02), toon('#c9c3b2'), { p: [0, .06, 0], noInk: 1 });
    put(g, box(.0035, .66, .02), toon('#efe9d8'), { p: [0, .38, .012], r: [0, 0, 0], noInk: 1, name: 'hair' }); put(g, sph(.011, 8, 6), stick, { p: [0, .725, 0], s: [1, 1.6, 1], noInk: 1 });
    ['frogGrip', 'contact', 'tip'].forEach(n => { A[n] = grp(g, n, 0, 0, 0); }); A.frogGrip.position.set(0, .05, 0); A.contact.position.set(0, .34, .012); A.tip.position.set(0, .72, 0);
    return { group: g, anchors: A };
  }
  function buildViolinist() {
    const J = skeleton(), hairC = toon('#e4e7ee'), coat = toon('#26262d'), coatD = toon('#15151a'), vest = toon('#3c3529'), shirt = toon('#2b2a31'), trou = toon('#17171b'), boot = toon('#0d0d10', {}), metal = toon('#8c919b'), skin = '#d9b79d';
    const H = hand(J, 'L', 1, skin, '#101013', true), H2 = hand(J, 'R', -1, skin, '#101013', false); const rig = { id: 'violinist', J, fingers: { L: H.fingers, R: H2.fingers }, thumbs: { L: H.thumb, R: H2.thumb }, props: {}, parts: {} };
    const A = face(J, { skin, eye: '#25e07c', eyeGlow: 1.15, hair: '#cfd3dc', browTilt: .2, mouthX: 0 }); rig.anchors = A;
    // torso
    put(J.hips, cyl(.15, .16, .15, 18), trou, { p: [0, .04, 0], s: [1, 1, .72], name: 'pelvis' }); put(J.spine, cyl(.138, .15, .16, 18), vest, { p: [0, .06, 0], s: [1, 1, .72] });
    put(J.chest, loft(TORSO), coat, { s: [1, 1, .72], name: 'coatChest' }); put(J.chest, box(.15, .3, .012), vest, { p: [0, .06, .118], noInk: 1 });
    [-1, 1].forEach(sd => { put(J.chest, ext([[0, .13], [sd * .1, .2], [sd * .125, .1], [sd * .09, -.05], [sd * .01, -.07]], .014, .004), coat, { p: [0, .06, .122], name: 'lapel' }); });
    [[.045, .17], [.045, .1], [.045, .03], [-.045, .17], [-.045, .1], [-.045, .03], [.045, -.04], [-.045, -.04]].forEach(b => put(J.chest, sph(.0075, 8, 6), metal, { p: [b[0], b[1] + .02, .135], s: [1, 1, .6], noInk: 1 }));   // double-breasted buttons
    put(J.neck, cyl(.044, .05, .1, 12), skin === '' ? shirt : toon(skin), { p: [0, .02, 0], noInk: 1 }); put(J.neck, new T.TorusGeometry(.062, .02, 8, 16), shirt, { p: [0, -.01, 0], r: [PI / 2, 0, 0], s: [1, 1, 1.2] }); put(J.neck, sph(.024, 8, 6), shirt, { p: [0, -.035, .06] });   // cravat
    // popped structured collar: two side wings and a back panel around the neck
    const col = grp(J.chest, 'collar', 0, .15, 0); [-1, 1].forEach(sd => { put(col, ext([[0, 0], [sd * .075, .0], [sd * .08, .075], [sd * .03, .055]], .012, .003), coat, { p: [0, 0, .06], r: [-.12, 0, 0], name: 'collarWing' }); });
    put(col, box(.19, .11, .014), coat, { p: [0, .055, -.075], r: [.3, 0, 0], name: 'collarBack' });
    // belt + buckle
    put(J.spine, cyl(.15, .15, .03, 18), toon('#0b0b0d'), { p: [0, .04, 0], s: [1.03, 1, .75] }); put(J.spine, box(.03, .028, .012), metal, { p: [0, .025, .115], noInk: 1 });
    // coat skirt: 5 panels hinged at the hips so the legs never poke through and the Stage 3 gait can swing them; hem at mid-calf
    const SK = [['skirtF', -PI / 4, PI / 2], ['skirtL', PI / 4, PI / 2], ['skirtBL', 3 * PI / 4, PI / 4 - .03], ['skirtBR', PI + .03, PI / 4 - .03], ['skirtR', 5 * PI / 4, PI / 2]];
    SK.forEach(a => { const p = grp(J.hips, a[0], 0, .0, 0); rig.parts[a[0]] = p; put(p, hang(new T.CylinderGeometry(.168, .262, .6, 14, 1, true, a[1], a[2])), toon('#26262d', { side: T.DoubleSide }), { s: [1, 1, .8], name: a[0] + 'Mesh' }); });
    put(J.hips, box(.025, .6, .004), coatD, { p: [0, -.3, .21], noInk: 1 });   // centre-front seam
    // arms: leather sleeves with strap cuffs; the right glove is a full glove, the left leaves the finger tips bare (violin hand)
    [['L', 1], ['R', -1]].forEach(([s, sd]) => {
      const ua = J['uA' + s], fa = J['fA' + s]; put(ua, sph(.054, 12, 10), coat, { noInk: 1 }); put(ua, cyl(.048, .042, DIM.upper, 14), coat, { name: 'sleeveU' + s }); put(fa, sph(.05, 12, 8), coat, { noInk: 1 });
      put(fa, cyl(.05, .042, DIM.fore, 14), coat, { name: 'sleeveF' + s }); put(fa, new T.TorusGeometry(.047, .009, 6, 16), toon('#0b0b0d'), { p: [0, -.2, 0], r: [PI / 2, 0, 0] }); put(fa, box(.02, .02, .012), metal, { p: [sd * .0, -.2, .049], noInk: 1 });
      const th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s]; put(th, cyl(.082, .062, DIM.thigh, 14), trou, { name: 'thigh' + s }); put(th, sph(.082, 12, 10), trou, { noInk: 1 }); put(sh, cyl(.06, .045, DIM.shin, 14), trou, { name: 'shin' + s }); put(sh, sph(.055, 10, 8), trou, { noInk: 1 });
      put(ft, cyl(.05, .058, .13, 12), boot, { p: [0, .05, 0] }); put(ft, caps(.05, .13), boot, { p: [0, -.03, .06], r: [PI / 2, 0, 0], s: [1, 1.15, .78] }); put(ft, box(.1, .022, .27), toon('#080809'), { p: [0, -.07, .06], noInk: 1 });
    });
    // hair: silver swept back, a messy bun with a tie, short side locks (3-segment pivots, hair0..2) and a beard + moustache
    const hd = J.head; put(hd, new T.SphereGeometry(.101, 20, 14, 0, PI * 2, 0, 1.62), hairC, { p: [0, .07, -.014], r: [-.75, 0, 0], s: [1.03, 1.06, 1.06], name: 'hairCap' });
    [[-1, 0], [1, 0]].forEach(([sd]) => { const a = grp(hd, 'hairSide' + (sd > 0 ? 'L' : 'R'), sd * .09, .12, .0); put(a, caps(.018, .08), hairC, { p: [0, -.04, -.01], r: [.1, 0, sd * .1], noInk: 1 }); const b = grp(a, 'hairSideB' + (sd > 0 ? 'L' : 'R'), 0, -.09, -.01); put(b, caps(.014, .07), hairC, { p: [0, -.035, -.005], r: [.15, 0, 0], noInk: 1 }); });
    const bun = grp(hd, 'bun', 0, .17, -.09); put(bun, sph(.05, 12, 9), hairC, { name: 'bunBall' }); put(bun, new T.TorusGeometry(.04, .006, 6, 14), toon('#1a1a1e'), { r: [PI / 2, 0, 0], noInk: 1, p: [0, -.03, 0] });
    rig.parts.bun = bun; for (let i = 0; i < 3; i++) { const st = grp(hd, 'hairBack' + i, (i - 1) * .035, .12, -.085); put(st, caps(.014, .16), hairC, { p: [0, -.09, -.02], r: [.25, 0, (i - 1) * .1], noInk: 1 }); }
    const beard = toon('#dde0e8'); put(hd, sph(.064, 14, 10), beard, { p: [0, -.025, .035], s: [1, .78, .85], name: 'beard' }); put(hd, sph(.045, 10, 8), beard, { p: [0, -.075, .04], s: [.9, .8, .8], noInk: 1 });
    [-1, 1].forEach(sd => put(hd, caps(.011, .05), beard, { p: [sd * .028, .004, .088], r: [0, 0, PI / 2 + sd * -.25], noInk: 1 }));
    // props
    const V = violin(), B = bow(); rig.props.violin = V; rig.props.bow = B; return rig;
  }

  /* ---------- the Metal Guitarist ---------- */
  function guitar() {
    const g = new T.Group(); g.name = 'guitar'; const body = toon('#26272d'), red = glow('#ff2438', 1.6), metal = toon('#a7adb7'), dark = toon('#0d0d10'), L = {};
    const R = [[0, .13], [.05, .15], [.095, .3], [.115, .17], [.16, .1], [.225, .07], [.185, .0], [.215, -.1], [.14, -.095], [.11, -.17], [.07, -.38], [.025, -.3], [0, -.29]];
    const full = R.concat(R.slice(1, -1).reverse().map(p => [-p[0], p[1]])); put(g, ext(full, .045, .008), body, { name: 'body' });
    put(g, ext(full.map(p => [p[0] * .8, p[1] * .78 - .01]), .003, 0), toon('#3b1117'), { p: [0, 0, .0235], noInk: 1 });   // darker red-stained inset
    put(g, box(.05, .6, .028), toon('#2a1a14'), { p: [0, .38, -.002], name: 'neck' }); put(g, box(.042, .6, .008), dark, { p: [0, .38, .016], noInk: 1, name: 'fretboard' });
    for (let i = 0; i < 10; i++) put(g, box(.043, .0022, .004), metal, { p: [0, .12 + i * .05, .0205], noInk: 1 });   // frets
    for (let i = 0; i < 5; i++) put(g, box(.007, .018, .004), toon('#d6d0c4'), { p: [0, .16 + i * .1, .0205], noInk: 1 });   // inlays
    put(g, ext([[-.03, 0], [.03, 0], [.05, .09], [.03, .12], [.045, .17], [0, .15], [-.045, .17], [-.03, .12], [-.05, .09]], .03, .005), body, { p: [0, .66, 0], name: 'headstock' });
    [-1, 1].forEach(sd => [0, 1, 2].forEach(i => put(g, cyl(.005, .005, .024, 6), metal, { p: [sd * .042, .68 + i * .035, 0], r: [0, 0, PI / 2], noInk: 1 })));
    [.07, -.06].forEach(y => put(g, box(.06, .03, .012), red, { p: [0, y, .0265], noInk: 1, name: 'pickup' })); put(g, box(.07, .02, .012), metal, { p: [0, -.16, .0265], noInk: 1 });
    [-.13, -.09].forEach((y, i) => put(g, cyl(.012, .012, .014, 8), dark, { p: [.1 - i * .04, y, .03], r: [PI / 2, 0, 0], noInk: 1 }));
    for (let i = 0; i < 6; i++) put(g, cyl(.0011, .0011, .75, 4), toon('#d9dbe0'), { p: [-.0125 + i * .005, .36, .0245], noInk: 1 });   // strings
    put(g, cyl(.012, .012, .012, 8), metal, { p: [.0, .295, .0], r: [PI / 2, 0, 0], noInk: 1 });
    ['neckGrip', 'strumGrip', 'strapTop', 'strapTail', 'jack'].forEach(n => { L[n] = grp(g, n, 0, 0, 0); });
    L.neckGrip.position.set(0, .3, -.002); L.strumGrip.position.set(0, -.035, .03); L.strapTop.position.set(-.07, .28, -.01); L.strapTail.position.set(.04, -.36, -.01); L.jack.position.set(.18, -.12, .0);
    return { group: g, anchors: L };
  }
  function buildGuitarist() {
    const J = skeleton(), hairC = toon('#dfe2e9'), jack = toon('#1f1f24'), jackD = toon('#0c0c0e'), tee = toon('#3a2a2c'), jean = toon('#2d3544'), skinHex = '#e7c6ad', boot = toon('#2f2a25'), metal = toon('#aab0ba');
    /* palm-in hands like the sculpt (handV, no claws): the .glb's finger bones curl about Z; twistY turns the hand frame a quarter turn about the finger axis, so the palm keeps the orientation the pose tables were authored for */
    const HL = handV(J, 'L', 1, skinHex, '#171518', false), HR = handV(J, 'R', -1, skinHex, '#171518', false); const rig = { id: 'guitarist', curlZ: true, twistY: true, J, fingers: { L: HL.fingers, R: HR.fingers }, thumbs: { L: HL.thumb, R: HR.thumb }, props: {}, parts: {} };
    rig.anchors = face(J, { skin: skinHex, eye: '#222', hair: '#cfd3dc', browTilt: -.1, lip: '#b07a70' });
    // torso: short spiked leather jacket over a torn tee
    put(J.hips, cyl(.15, .16, .15, 18), jean, { p: [0, .04, 0], s: [1, 1, .7] }); put(J.spine, cyl(.135, .148, .16, 18), tee, { p: [0, .06, 0], s: [1, 1, .7] }); put(J.chest, loft(TORSO), jack, { s: [1, 1, .74], name: 'jacketChest' });
    put(J.chest, box(.12, .28, .01), tee, { p: [0, .08, .118], noInk: 1 }); [-1, 1].forEach(sd => put(J.chest, ext([[0, .13], [sd * .07, .17], [sd * .095, .06], [sd * .075, -.1], [sd * .01, -.06]], .016, .004), jack, { p: [0, .06, .124], name: 'lapel' }));
    [-1, 1].forEach(sd => { const col = grp(J.chest, 'collar' + (sd > 0 ? 'L' : 'R'), sd * .06, .16, .05); put(col, ext([[0, 0], [sd * .06, .01], [sd * .06, .055], [sd * .015, .04]], .012, .003), jack, { r: [-.1, 0, 0] }); });
    put(J.neck, cyl(.044, .05, .1, 12), toon(skinHex), { p: [0, .02, 0], noInk: 1 });
    // chain across the chest, studded belt with a hanging wallet chain
    for (let i = 0; i < 9; i++) { const a = -.9 + i * .22; put(J.chest, new T.TorusGeometry(.011, .003, 5, 8), metal, { p: [Math.sin(a) * .15, .1 - Math.cos(a) * .035 + (i % 2) * .004, Math.cos(a) * .12 + .02], r: [i % 2 ? 0 : PI / 2, a, 0], noInk: 1 }); }
    put(J.spine, cyl(.15, .15, .035, 18), toon('#0b0b0d'), { p: [0, .04, 0], s: [1.04, 1, .74] }); for (let i = 0; i < 10; i++) { const a = -PI * .45 + i * PI * .1; put(J.spine, cone(.007, .016), metal, { p: [Math.sin(a) * .157, .02, Math.cos(a) * .116], r: [PI / 2, 0, -a], noInk: 1 }); }
    const chain = grp(J.hips, 'wallet', -.12, -.02, .1); for (let i = 0; i < 6; i++) put(chain, new T.TorusGeometry(.011, .003, 5, 8), metal, { p: [-.01 * i * .4, -.022 * i, .02 + Math.sin(i * .5) * .01], r: [i % 2 ? 0 : PI / 2, 0, 0], noInk: 1 });
    // jacket skirt (short, to the hip) as two hinged panels, and ripped jeans
    [['jackF', -PI / 2.2, PI / 1.1], ['jackB', PI - PI / 2.6, PI / 1.3]].forEach(a => { const p = grp(J.hips, a[0], 0, .02, 0); rig.parts[a[0]] = p; put(p, hang(new T.CylinderGeometry(.165, .19, .2, 14, 1, true, a[1], a[2])), toon('#141417', { side: T.DoubleSide }), { s: [1, 1, .78] }); });
    [['L', 1], ['R', -1]].forEach(([s, sd]) => {
      const ua = J['uA' + s], fa = J['fA' + s]; put(ua, sph(.056, 12, 10), jack, { noInk: 1 }); put(ua, cyl(.05, .043, DIM.upper, 14), jack); put(fa, sph(.05, 12, 8), jack, { noInk: 1 }); put(fa, cyl(.05, .042, DIM.fore, 14), jack);
      for (let i = 0; i < 4; i++) { const a = i * PI / 2 + .4; put(ua, cone(.012, .05), metal, { p: [Math.cos(a) * .052, .0, Math.sin(a) * .052 + 0], r: [Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1], noInk: 1 }); }   // shoulder spikes
      put(fa, cyl(.052, .052, .06, 12), toon('#0c0c0e'), { p: [0, -.19, 0] }); for (let i = 0; i < 6; i++) { const a = i * PI / 3; put(fa, cone(.007, .02), metal, { p: [Math.cos(a) * .054, -.215, Math.sin(a) * .054], r: [Math.sin(a) * 1.5, 0, -Math.cos(a) * 1.5], noInk: 1 }); }   // wrist cuff studs
      const th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s]; put(th, cyl(.08, .058, DIM.thigh, 14), jean); put(th, sph(.08, 12, 10), jean, { noInk: 1 }); put(sh, cyl(.057, .043, DIM.shin, 14), jean); put(sh, sph(.054, 10, 8), jean, { noInk: 1 });
      put(sh, box(.06, .05, .018), toon(skinHex), { p: [0, -.04, .052], r: [-.15, 0, 0], noInk: 1 });   // torn knee
      put(ft, cyl(.056, .064, .14, 12), boot, { p: [0, .06, 0] }); put(ft, caps(.055, .13), boot, { p: [0, -.03, .06], r: [PI / 2, 0, 0], s: [1, 1.15, .8] }); put(ft, box(.11, .03, .28), toon('#0b0a09'), { p: [0, -.068, .06], noInk: 1 });
    });
    // head: long silver hair as pivot strands (3 per side, 2 segments each, for the Stage 2 sway), round red shades, a cigarette in the mouth corner
    const hd = J.head; put(hd, new T.SphereGeometry(.102, 20, 14, 0, PI * 2, 0, 1.62), hairC, { p: [0, .07, -.016], r: [-.75, 0, 0], s: [1.05, 1.07, 1.08], name: 'hairCap' });
    [-1, 1].forEach(sd => [0, 1, 2].forEach(i => { const a = grp(hd, 'hair' + (sd > 0 ? 'L' : 'R') + i, sd * (.075 + i * .012), .125 - i * .02, -.02 - i * .016); put(a, caps(.021, .13), hairC, { p: [0, -.075, 0], r: [.05, 0, sd * .06], name: 'hairA' }); const b = grp(a, 'hairB' + (sd > 0 ? 'L' : 'R') + i, 0, -.15, 0); put(b, caps(.017, .16 - i * .02), hairC, { p: [0, -.085, 0], r: [.1, 0, sd * .05], noInk: 1 }); }));
    for (let i = 0; i < 4; i++) { const a = grp(hd, 'hairBack' + i, (i - 1.5) * .045, .13, -.09); put(a, caps(.025, .2), hairC, { p: [0, -.12, -.01], r: [.2, 0, (i - 1.5) * .08], noInk: 1 }); }
    put(hd, new T.SphereGeometry(.05, 12, 8), hairC, { p: [0, .16, .06], r: [.55, 0, 0], s: [1.5, .7, .45], noInk: 1 });   // fringe
    [-1, 1].forEach(sd => { put(hd, new T.TorusGeometry(.027, .0045, 6, 18), toon('#b01822'), { p: [sd * .037, .076, .098], noInk: 1 }); put(hd, new T.CircleGeometry(.025, 18), new T.MeshBasicMaterial({ color: '#d4222e', transparent: true, opacity: .8 }), { p: [sd * .037, .076, .097], noInk: 1 }); });
    put(hd, box(.026, .005, .005), toon('#b01822'), { p: [0, .078, .099], noInk: 1 }); put(hd, ext([[-.02, 0], [.02, 0], [.014, -.022], [-.014, -.022]], .004, 0), toon('#6b5a4c'), { p: [0, -.026, .088], noInk: 1 });   // bridge + stubble
    const cig = grp(hd, 'cigarette', .03, -.014, .09); put(cig, cyl(.0045, .0045, .075, 6), toon('#efe9dc'), { r: [PI / 2 - .25, .3, 0], p: [0, 0, 0], noInk: 1 }); put(cig, sph(.006, 6, 5), glow('#ff6a2a', 1.8), { p: [.024, -.016, .071], noInk: 1, name: 'ember' }); rig.anchors.cigTip = grp(cig, 'cigTip', .024, -.016, .074);
    rig.props.guitar = guitar(); return rig;
  }
  function cone(r, h) { return new T.ConeGeometry(r, h, 6); }

  /* ---------- Black Pawn Set 1: the Vampire (1.75 m, 7.8 heads: taller and slimmer than the others) ----------
     Palm-in hands: at q = [0,0,0] the gloves hang with the palms facing the thighs, like the sculpt, and the fingers curl medially about Z (solve(): rig.curlZ). Finger index 0 = little finger (behind) .. 3 = index (in front),
     thumb in front; the .glb carries bones with the same names (fgL0_a / _b / _c, thumbL_a / _b), so the retarget is one to one. Long pointed claws. No prop. */
  function handV(J, s, sd, skin, glove, claws) {
    claws = claws !== false;
    const h = J['hand' + s], F = [], gm = toon(glove); put(h, box(.034, .092, .082), gm, { p: [0, -.047, 0], name: 'palm' + s }); put(h, sph(.036, 10, 8), gm, { p: [0, 0, 0] });
    [[-.030, .046, .040], [-.010, .052, .044], [.010, .050, .043], [.030, .042, .036]].forEach((f, i) => {
      const fa = grp(h, 'fg' + s + i + '_a', 0, -.092, f[0]), fb = grp(fa, 'fg' + s + i + '_b', 0, -f[1], 0), fc = grp(fb, 'fg' + s + i + '_c', 0, -f[2], 0);
      put(fa, cyl(.0115, .0105, f[1], 8), gm, { noInk: 1 }); put(fb, cyl(.0105, .0095, f[2], 8), gm, { noInk: 1 }); put(fc, cyl(.0095, .0075, .03, 8), gm, { noInk: 1 }); if (claws) put(fc, cone(.0075, .042), toon('#07070a'), { p: [0, -.047, 0], r: [PI, 0, 0], noInk: 1, name: 'claw' }); F.push([fa, fb, fc]);
    });
    const ta = grp(h, 'thumb' + s + '_a', -sd * .012, -.022, .042), tb = grp(ta, 'thumb' + s + '_b', 0, -.044, 0); ta.rotation.set(-.35, 0, -sd * .1); put(ta, cyl(.0135, .0115, .044, 8), gm, { noInk: 1 }); put(tb, cyl(.0115, .009, .04, 8), gm, { noInk: 1 }); if (claws) put(tb, cone(.0075, .036), toon('#07070a'), { p: [0, -.04, 0], r: [PI, 0, 0], noInk: 1, name: 'claw' });
    return { fingers: F, thumb: [ta, tb] };
  }
  function buildVampire() {
    const K = 1.75 / 1.66, J = skeleton(K), D = J.root.userData.D, hairC = toon('#eef0f6'), coat = toon('#8c1520'), coatD = toon('#5a0d15', { side: T.DoubleSide }), lining = toon('#3a0911', { side: T.DoubleSide }), blk = toon('#0e0e12'), boot = toon('#0a0a0c'), metal = toon('#b9bec8'), skinHex = '#eddcd2';
    const HL = handV(J, 'L', 1, skinHex, '#0b0b0e'), HR = handV(J, 'R', -1, skinHex, '#0b0b0e');
    const rig = { id: 'vampire', J, curlZ: true, fingers: { L: HL.fingers, R: HR.fingers }, thumbs: { L: HL.thumb, R: HR.thumb }, props: {}, parts: {} };
    rig.anchors = face(J, { skin: skinHex, eye: '#7a1218', hair: '#dfe2ea', browTilt: -.12, lip: '#a5605f' });
    // torso: black turtleneck under an open blood-red leather trench coat with big lapels, a popped collar and shoulder harness straps
    put(J.hips, cyl(.145, .155, .15, 18), blk, { p: [0, .04, 0], s: [1, 1, .68] }); put(J.spine, cyl(.128, .14, .16, 18), blk, { p: [0, .06, 0], s: [1, 1, .68] });
    put(J.chest, loft(TORSO), coat, { s: [.97, 1, .7], name: 'coatChest' }); put(J.chest, box(.17, .34, .012), blk, { p: [0, .05, .125], noInk: 1 });
    [-1, 1].forEach(sd => { put(J.chest, ext([[sd * .09, .14], [sd * .125, .2], [sd * .15, .09], [sd * .11, -.07], [sd * .075, -.1]], .016, .004), coat, { p: [0, .05, .12], name: 'lapel' }); put(J.chest, box(.03, .02, .012), metal, { p: [sd * .085, .04, .142], noInk: 1 }); put(J.chest, box(.03, .02, .012), metal, { p: [sd * .085, -.03, .142], noInk: 1 });   // lapel buckles
      put(J.chest, box(.03, .02, .15), toon('#3a0b11'), { p: [sd * .085, .205, -.02], r: [-.1, 0, 0], noInk: 1 }); put(J.chest, box(.034, .024, .014), metal, { p: [sd * .085, .21, .06], noInk: 1 }); });   // harness straps over the shoulders + buckles
    put(J.neck, cyl(.046, .052, .1, 12), blk, { p: [0, .02, 0], noInk: 1 });   // turtleneck
    const col = grp(J.chest, 'collar', 0, .12, 0); [-1, 1].forEach(sd => put(col, ext([[sd * .06, 0], [sd * .1, .0], [sd * .105, .06], [sd * .07, .05]], .013, .003), coat, { p: [0, 0, .045], r: [-.14, 0, 0], name: 'collarWing' })); put(col, box(.2, .09, .014), coat, { p: [0, .045, -.08], r: [.3, 0, 0], name: 'collarBack' });
    put(J.spine, cyl(.15, .15, .028, 18), toon('#050506'), { p: [0, .04, 0], s: [1.02, 1, .72] }); put(J.spine, box(.034, .03, .012), metal, { p: [0, .025, .112], noInk: 1 });   // belt + buckle
    // the coat skirt (hem at the ankles): six panels hinged at the hips so the legs never poke through; sway() / the Stage 3 gait swing them. Open at the front, a dark lining inside.
    [['skirtFL', .14, 1.05], ['skirtSL', 1.19, 1.05], ['skirtBL', 2.24, PI - 2.24], ['skirtBR', PI, PI - 2.24], ['skirtSR', 4.04, 1.05], ['skirtFR', 5.09, 1.05]].forEach(a => { const p = grp(J.hips, a[0], 0, .0, 0); rig.parts[a[0]] = p;
      put(p, hang(new T.CylinderGeometry(.168 * K, .32 * K, .8, 14, 1, true, a[1], a[2])), toon('#8c1520', { side: T.DoubleSide }), { s: [1, 1, .78], name: a[0] + 'Mesh' }); });
    put(J.hips, box(.2, .78, .006), lining, { p: [0, -.4, .09], noInk: 1 });
    // arms: red leather sleeves with two buckled cuff straps and an upper-arm strap; black clawed gloves
    [['L', 1], ['R', -1]].forEach(([s, sd]) => {
      const ua = J['uA' + s], fa = J['fA' + s]; put(ua, sph(.054, 12, 10), coat, { noInk: 1 }); put(ua, cyl(.047, .042, D.upper, 14), coat, { name: 'sleeveU' + s }); put(ua, new T.TorusGeometry(.046, .007, 6, 16), toon('#3a0b11'), { p: [0, -.1, 0], r: [PI / 2, 0, 0], noInk: 1 }); put(fa, sph(.05, 12, 8), coat, { noInk: 1 });
      put(fa, cyl(.048, .043, D.fore, 14), coat, { name: 'sleeveF' + s }); [-.2, -.235].forEach(y => { put(fa, new T.TorusGeometry(.046, .008, 6, 16), toon('#3a0b11'), { p: [0, y, 0], r: [PI / 2, 0, 0] }); put(fa, box(.018, .016, .01), metal, { p: [sd * .0, y, .048], noInk: 1 }); });
      const th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s]; put(th, cyl(.078, .058, D.thigh, 14), blk, { name: 'thigh' + s }); put(th, sph(.078, 12, 10), blk, { noInk: 1 }); put(sh, cyl(.056, .043, D.shin, 14), blk, { name: 'shin' + s }); put(sh, sph(.052, 10, 8), blk, { noInk: 1 });
      put(th, new T.TorusGeometry(.073, .007, 6, 16), toon('#050506'), { p: [0, -.16, 0], r: [PI / 2, 0, 0], noInk: 1 });   // thigh strap
      put(ft, cyl(.054, .062, .26, 12), boot, { p: [0, .16, 0] }); put(ft, caps(.055, .13), boot, { p: [0, -.03, .06], r: [PI / 2, 0, 0], s: [1, 1.15, .8] }); put(ft, box(.11, .03, .29), toon('#050506'), { p: [0, -.068, .06], noInk: 1 });   // knee-high boot
      [.1, .2].forEach(y => { put(ft, new T.TorusGeometry(.058, .007, 6, 16), toon('#1d1d22'), { p: [0, y, 0], r: [PI / 2, 0, 0], noInk: 1 }); put(ft, box(.016, .014, .01), metal, { p: [0, y, .06], noInk: 1 }); });
    });
    // head: messy shoulder-length white hair (pivot strands for the sway), round shiny red shades, a grin with two fangs
    const hd = J.head; put(hd, new T.SphereGeometry(.104, 20, 14, 0, PI * 2, 0, 1.66), hairC, { p: [0, .07, -.014], r: [-.7, 0, 0], s: [1.06, 1.08, 1.1], name: 'hairCap' });
    [-1, 1].forEach(sd => [0, 1, 2].forEach(i => { const a = grp(hd, 'hair' + (sd > 0 ? 'L' : 'R') + i, sd * (.08 + i * .012), .12 - i * .018, -.02 - i * .016); put(a, caps(.022, .14), hairC, { p: [0, -.08, 0], r: [.05, 0, sd * .08], name: 'hairA' }); const b = grp(a, 'hairB' + (sd > 0 ? 'L' : 'R') + i, 0, -.16, 0); put(b, caps(.017, .15 - i * .02), hairC, { p: [0, -.08, 0], r: [.1, 0, sd * .05], noInk: 1 }); }));
    for (let i = 0; i < 4; i++) { const a = grp(hd, 'hairBack' + i, (i - 1.5) * .045, .13, -.09); put(a, caps(.026, .22), hairC, { p: [0, -.13, -.01], r: [.2, 0, (i - 1.5) * .08], noInk: 1 }); }
    put(hd, new T.SphereGeometry(.052, 12, 8), hairC, { p: [-.01, .165, .06], r: [.55, 0, .25], s: [1.6, .7, .45], noInk: 1 });   // swept fringe
    [-1, 1].forEach(sd => { put(hd, new T.TorusGeometry(.028, .0045, 6, 20), toon('#b9bec8'), { p: [sd * .038, .076, .1], noInk: 1 }); put(hd, new T.CircleGeometry(.0265, 20), new T.MeshBasicMaterial({ color: '#e4202e' }), { p: [sd * .038, .076, .099], noInk: 1, name: 'lens' }); });
    put(hd, box(.026, .005, .005), toon('#b9bec8'), { p: [0, .08, .101], noInk: 1 });
    put(hd, new T.TorusGeometry(.03, .0042, 5, 14, PI), toon('#3a1014'), { p: [0, -.002, .088], r: [0, 0, PI], noInk: 1, name: 'grin' });   // the grin: an arc curving up at the corners
    [-1, 1].forEach(sd => put(hd, cone(.0042, .016), toon('#fbf8f0'), { p: [sd * .012, -.026, .088], r: [PI, 0, 0], noInk: 1, name: 'fang' + (sd > 0 ? 'L' : 'R') }));
    J.root.updateMatrixWorld(true); return rig;
  }

  /* ---------- props: snapping, attaching and the guitar strap ---------- */
  const _vy = new T.Vector3(0, 1, 0), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _v = v3(0, 0, 0), _m = new T.Matrix4(), _m2 = new T.Matrix4();
  /* parent `prop.group` to `parent` so that its anchor sits at (pos, rotation) in the parent's frame; the group's own transform is overwritten, never accumulated */
  function snap(prop, anchor, parent, pos, rot) {
    parent.add(prop.group); const a = prop.anchors[anchor]; if (rot.isQuaternion) _q.copy(rot); else _q.setFromEuler(new T.Euler(rot[0], rot[1], rot[2]));
    prop.group.quaternion.copy(_q).multiply(_q2.copy(a.quaternion).invert()); prop.group.position.copy(v3(pos[0], pos[1], pos[2]).sub(_v.copy(a.position).applyQuaternion(prop.group.quaternion)));
    prop.group.scale.setScalar(1);
  }

  /* a rotation from two wanted directions: where the prop's +Y (its long axis) and its +Z (its face / top plate normal) should point in the parent's frame */
  function basis(yDir, zDir) { const y = v3(yDir[0], yDir[1], yDir[2]).normalize(), z = v3(zDir[0], zDir[1], zDir[2]); z.addScaledVector(y, -z.dot(y)).normalize(); const x = new T.Vector3().crossVectors(y, z); return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z)); }

  /* ---------- the solver ---------- */
  const DOWN = v3(0, -1, 0), _d = v3(0, 0, 0), _dn = v3(0, 0, 0), _pp = v3(0, 0, 0), _el = v3(0, 0, 0), _en = v3(0, 0, 0), _t = v3(0, 0, 0), _tg = v3(0, 0, 0);
  function ik2(up, lo, tgt, pole, L1, L2) {   // tgt and pole in the frame of up's parent; up hangs along -Y from its own origin, lo along -Y from up
    const s = up.position, d = _d.copy(tgt).sub(s); let r = d.length(); const rm = (L1 + L2) * .997; if (r > rm) { d.multiplyScalar(rm / r); r = rm; } if (r < .03) { r = .03; if (d.lengthSq() < 1e-8) d.set(0, -1, 0); d.setLength(r); }
    const dn = _dn.copy(d).normalize(), a = (L1 * L1 - L2 * L2 + r * r) / (2 * r), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)), pp = _pp.copy(pole); pp.addScaledVector(dn, -pp.dot(dn)); if (pp.lengthSq() < 1e-6) pp.set(0, 0, 1); pp.normalize();
    const el = _el.copy(s).addScaledVector(dn, a).addScaledVector(pp, h), end = _en.copy(s).add(d);
    up.quaternion.setFromUnitVectors(DOWN, _t.copy(el).sub(s).normalize()); lo.quaternion.setFromUnitVectors(DOWN, _t.copy(end).sub(el).normalize().applyQuaternion(_q.copy(up.quaternion).invert()));
  }
  const E = a => new T.Euler(a[0], a[1], a[2]);
  /* pose table (all optional; every omitted value falls back to the neutral stand, so a pose never inherits last frame's):
     hip {p:[x,y,z], r:[rx,ry,rz]}  spine / chest / neck / head [rx,ry,rz]  footL / footR {p:[x,y,z] (root space, y = sole height), yaw, toe}
     handL / handR {p:[x,y,z] (chest space) | follow:{prop, anchor, off:[x,y,z]}, q:[rx,ry,rz] (chest space), pole:[x,y,z]}  curlL / curlR 0..1 (4 fingers)  thumbL / thumbR 0..1 */
  function solve(rig, P) {
    P = P || {}; const J = rig.J, hp = P.hip || {}, D = J.root.userData.D || DIM;
    J.hips.position.set((hp.p ? hp.p[0] : 0), D.hips + (hp.p ? hp.p[1] : 0), (hp.p ? hp.p[2] : 0)); J.hips.rotation.copy(E(hp.r || [0, 0, 0]));
    J.spine.rotation.copy(E(P.spine || [0, 0, 0])); J.chest.rotation.copy(E(P.chest || [0, 0, 0])); J.neck.rotation.copy(E(P.neck || [0, 0, 0])); J.head.rotation.copy(E(P.head || [0, 0, 0]));
    J.root.updateMatrixWorld(true);
    const inv = _m.copy(J.hips.matrixWorld).invert(), rw = J.root.matrixWorld;   // feet: root-space targets -> hips frame -> two-bone IK
    [['L', 1], ['R', -1]].forEach(([s, sd]) => {
      const f = P['foot' + s] || {}, fp = f.p || [sd * .11, 0, 0]; _tg.set(fp[0], fp[1] + D.ankle, fp[2]).applyMatrix4(rw).applyMatrix4(inv); const th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s];
      ik2(th, sh, _tg, _t.set(sd * .12, 0, 1), D.thigh, D.shin); _q.copy(J.hips.quaternion).multiply(th.quaternion).multiply(sh.quaternion).invert(); ft.quaternion.copy(_q).multiply(_q2.setFromEuler(new T.Euler(f.toe || 0, f.yaw || 0, 0)));
    });
    J.root.updateMatrixWorld(true); const cinv = _m2.copy(J.chest.matrixWorld).invert();   // hands: chest-space targets (or a prop anchor) -> arm IK; the hand takes the requested chest-space orientation
    [['L', 1], ['R', -1]].forEach(([s, sd]) => {
      const h = P['hand' + s] || {}, ua = J['uA' + s], fa = J['fA' + s], hd = J['hand' + s];
      if (h.follow) { const pr = rig.props[h.follow.prop], an = pr.anchors[h.follow.anchor]; pr.group.updateMatrixWorld(true); an.updateWorldMatrix(true, false); _tg.set(0, 0, 0); if (h.follow.off) _tg.set(h.follow.off[0], h.follow.off[1], h.follow.off[2]); _tg.applyMatrix4(an.matrixWorld).applyMatrix4(cinv); }
      else { const p = h.p || [sd * .22, -.5, .02]; _tg.set(p[0], p[1], p[2]); }
      const pl = h.pole || [sd * .7, -.45, -.25]; ik2(ua, fa, _tg, _t.set(pl[0], pl[1], pl[2]), D.upper, D.fore);
      _q.copy(ua.quaternion).multiply(fa.quaternion).invert(); hd.quaternion.copy(_q).multiply(_q2.setFromEuler(E(h.q || [0, 0, 0]))); if (rig.twistY) hd.quaternion.multiply(_q2.setFromAxisAngle(_vy, sd * PI / 2));
      const c = P['curl' + s] == null ? .22 : P['curl' + s], tb = P['thumb' + s] == null ? .2 : P['thumb' + s];
      if (rig.curlZ) {   // palm-in hands (the Vampire): the fingers curl medially, about Z, toward the palm; the thumb tucks across the front of it
        rig.fingers[s].forEach((f, i) => { const k = c * (1 - i * .04), spread = (P['spread' + s] || 0) * (i - 1.5) * .12; f[0].rotation.set(0, 0, -sd * k * 1.25); f[0].rotation.x = spread; f[1].rotation.set(0, 0, -sd * k * 1.5); f[2].rotation.set(0, 0, -sd * k * 1.0); });
        rig.thumbs[s][0].rotation.set(-.35 - tb * .25, 0, -sd * (.1 + tb * .8)); rig.thumbs[s][1].rotation.set(0, 0, -sd * tb * .9);
      } else {
      rig.fingers[s].forEach((f, i) => { const k = c * (1 - i * .04); f[0].rotation.x = -k * 1.25; f[1].rotation.x = -k * 1.5; f[2].rotation.x = -k * 1.0; f[0].rotation.z = 0; });
      rig.thumbs[s][0].rotation.set(-.5 - tb * .5, 0, sd * (-.25 + tb * .35)); rig.thumbs[s][1].rotation.x = -tb * .8; }
    });
    J.root.updateMatrixWorld(true);
    if (rig.strap) updateStrap(rig);
    if (rig.glbSync) rig.glbSync();
  }

  /* guitar strap: a fixed-topology ribbon (N segments, vertex buffer rewritten in place, no allocation) from the guitar's upper pin over the left shoulder and across the back to its tail pin */
  function makeStrap(rig, N) {
    N = N || 16; const geo = new T.BufferGeometry(), pos = new Float32Array((N + 1) * 2 * 3), idx = []; for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setIndex(idx); const m = new T.Mesh(geo, toon('#16161a', { side: T.DoubleSide })); m.frustumCulled = false; rig.J.root.add(m); rig.strap = { mesh: m, N, pts: [v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0)] };
    const sp = rig.strap.pts; rig.strap.curve = new T.CatmullRomCurve3(sp); return rig.strap;
  }
  const _sp = v3(0, 0, 0), _nx = v3(0, 0, 0);
  function updateStrap(rig) {
    const S = rig.strap, g = rig.props.guitar, J = rig.J, rinv = _m.copy(J.root.matrixWorld).invert(), pts = S.pts;
    g.anchors.strapTop.getWorldPosition(pts[0]); J.chest.localToWorld(pts[1].copy(rig.strapPts ? rig.strapPts[0] : _sp.set(.15, .2, .0))); J.chest.localToWorld(pts[2].copy(rig.strapPts ? rig.strapPts[1] : _sp.set(-.02, .2, -.14))); g.anchors.strapTail.getWorldPosition(pts[3]);   // pin, over the shoulder, across the back, tail pin
    for (let i = 0; i < 4; i++) pts[i].applyMatrix4(rinv); const pa = S.mesh.geometry.attributes.position, w = .013;
    for (let i = 0; i <= S.N; i++) { S.curve.getPoint(i / S.N, _sp); S.curve.getTangent(i / S.N, _nx); _nx.cross(v3(0, 0, 1)).normalize().multiplyScalar(w); if (_nx.lengthSq() < 1e-8) _nx.set(w, 0, 0); pa.setXYZ(i * 2, _sp.x - _nx.x, _sp.y - _nx.y, _sp.z - _nx.z); pa.setXYZ(i * 2 + 1, _sp.x + _nx.x, _sp.y + _nx.y, _sp.z + _nx.z); }
    pa.needsUpdate = true;
  }
  function setInk(rig, on) { rig.J.root.traverse(o => { if (o.userData && o.userData.ink) o.visible = !!on; }); }

  /* ---------- sculpted .glb slot-in (Full / Mobile tiers) ----------
     play/assets/l5/<id>_<tier>.glb: a skinned body on a 17-joint armature (the joint names of skeleton() above, but with the arm joints fitted to the sculpt, so the file's bone axes and arm
     rests differ from ours), the props as separate meshes with anchor empties (<prop>_<anchor>), the cigarette, face decals, and _SKIRT / _HAIR vertex masks.
     The procedural rig stays as an INVISIBLE proxy: solve() does the IK and the pose tables exactly as before, and glbSync() retargets every solved joint onto the file's bones
     (q_bone = restWorld(parent)^-1 * q_joint * restWorld(bone), so the file's bone orientations do not matter), moves the file's props to the proxy props, and the proxy props take their
     anchors from the file's empties. Still a pure function of the pose: the only state is the cosmetic sway (L5.update). */
  const SWAY_F = `
      vec3 transformed = vec3( position );
      float sk = _skirt * uK.x, hr = _hair * uK.y;
      float wob = sin(uT * 2.1 + position.y * 9.0) * .5 + sin(uT * 3.7 + position.x * 13.0) * .25;
      transformed += uSwing * (sk + hr * 1.4);
      transformed.x += wob * (sk * .010 + hr * .016); transformed.z += wob * (sk * .012 + hr * .010); transformed.y -= (sk + hr) * length(uSwing) * .35;`;
  /* Surface layer (Werewolf pilot): a file that carries a normal map and a packed ORM map (R = ambient occlusion, G = roughness, B = metal; tools/blender/l5_surface.py + tools/l5_pack_surface.py) keeps the toon ramp
     and gets (1) the normal map through the stock toon normalMap path, (2) a Blinn specular lobe whose exponent and strength come from the roughness map (matte fur .72-.88 gives almost nothing, skin .48-.62 a soft sheen,
     claws and teeth .18-.32 a crisp glint; the same lobe as the apparel satin in l5_theme.js), and (3) the baked AO on the lit result (half strength, so the crevices darken but the form is not muddied).
     Only materials whose file has the maps take this path; every other rig keeps the plain toon material. */
  const SURF_F = `
    #if NUM_DIR_LIGHTS > 0
    { vec3 orm = texture2D(uOrm, vUv).rgb; float rr = clamp(orm.g, .08, 1.); float shin = max(4., 2. / pow(rr, 4.) - 2.); float ks = clamp((.70 - rr) * 2.5, 0., 1.);
      vec3 vv = normalize(vViewPosition), sp = vec3(0.);
      for (int i = 0; i < NUM_DIR_LIGHTS; i++) { vec3 L = directionalLights[i].direction; vec3 H = normalize(L + vv); sp += directionalLights[i].color * pow(max(dot(normal, H), 0.), shin) * max(dot(normal, L), 0.); }
      outgoingLight += sp * ks * .55; outgoingLight *= mix(1., orm.r, .5); }
    #endif
    `;
  function swayMaterial(U, map, ex) {   // toon + vertex colours (or a baked colour map, when the file carries one) + the masked skirt / hair sway (r147 lower-cases custom glTF attributes: _skirt, _hair); ex = { nrm, ns, orm }: the surface maps
    const P = map ? { map, gradientMap: RAMP, side: T.DoubleSide } : { vertexColors: true, gradientMap: RAMP, side: T.DoubleSide };
    if (ex && ex.nrm) { P.normalMap = ex.nrm; P.normalScale = ex.ns; }
    const t = new T.MeshToonMaterial(P);
    t.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = 'attribute float _skirt; attribute float _hair; uniform float uT; uniform vec3 uSwing; uniform vec2 uK;\n' + s.vertexShader.replace('#include <begin_vertex>', SWAY_F);
      if (ex && ex.orm) { s.uniforms.uOrm = { value: ex.orm }; s.fragmentShader = 'uniform sampler2D uOrm;\n' + s.fragmentShader.replace('#include <output_fragment>', SURF_F + '#include <output_fragment>'); } };
    if (ex && ex.orm) t.userData.l5surf = 1;   // the roughness map drives the sheen (SURF_F): the generic apparel satin lobe (l5_theme.js satin()) stays off this material
    t.customProgramCacheKey = () => (map ? 'l5swaymap' : 'l5sway') + (ex ? '|surf' + (ex.nrm ? 'n' : '') + (ex.orm ? 'o' : '') : ''); return t;
  }
  /* the White King's chain lightning: the file's `lightning_strips` ribbon (UV u along the strip, v across) drawn additively with a bright head that runs along it, a hash-driven crackle that re-rolls 20 times a second and a soft edge.
     uT advances in update(); uI (L5.setLightning) is the surge: 1 = idle crackle, up to ~2.5 while he electrocutes a victim. A pure function of (uT, uI): nothing accumulates. */
  function lightningMaterial() {
    const white = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1, T.RGBAFormat); white.needsUpdate = true; const U = { uT: { value: 0 }, uI: { value: 1 } };
    const m = new T.MeshBasicMaterial({ color: '#cfe8ff', map: white, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
    m.onBeforeCompile = sh => { Object.assign(sh.uniforms, U); sh.fragmentShader = 'uniform float uT; uniform float uI;\n' + sh.fragmentShader.replace('#include <output_fragment>', `
      float sx = vUv.x * 3.2 - uT * 6.5; float bolt = pow(1.0 - fract(sx), 3.0);
      float cr = fract(sin(floor(uT * 20.0 + vUv.x * 5.0) * 12.9898 + floor(vUv.x * 9.0) * 78.233) * 43758.5453);
      float edge = pow(max(1.0 - abs(vUv.y - .5) * 2.0, 0.0), .55);
      float k = (.22 + .78 * bolt) * (.55 + .9 * step(.45, cr)) * edge * uI;
      outgoingLight = vec3(.50, .78, 1.0) * k * 2.4 + vec3(1.0) * pow(bolt, 6.0) * edge * uI;
      diffuseColor.a = clamp(k * 1.2, 0.0, 1.0);
      #include <output_fragment>`); };
    m.customProgramCacheKey = () => 'l5light'; m.userData.U = U; return m;
  }
  function setLightning(rig, k) { const G = rig.glb; if (G && G.light) G.light.userData.U.uI.value = k; rig.lightK = k; }
  function inkSkinned(mesh, w) {   // w: hull offset in metres (the Devil and the Angel use a thicker, darker line: the Solo Leveling look)
    w = w || .0035; const m = new T.MeshBasicMaterial({ color: w > .004 ? '#050408' : '#0b0a0e', side: T.BackSide });
    m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\n transformed += normalize(objectNormal) * ' + w.toFixed(4) + ';'); };
    m.customProgramCacheKey = () => 'l5inkskin' + w;
    const k = new T.SkinnedMesh(mesh.geometry, m); k.bind(mesh.skeleton, mesh.bindMatrix); k.userData.ink = 1; k.frustumCulled = false; return k;
  }
  /* the GLB URLs carry a version, so a browser (or the service worker) that cached an older file fetches the new one: bump GLB_V whenever a .glb in play/assets/l5 changes (v2: the Werewolf's surface maps, v3: its repainted colour atlas, v4: the Vampire's and the King's surface maps and repainted colour atlases; v9: the White Pawn's legs trimmed out from under the cloak, tools/l5_trim_legs.js) */
  const GLB_V = 10, glbUrl = (base, id, tier) => base + id + '_' + tier + '.glb?v=' + GLB_V;
  const glbCache = {}, _gm = new T.Matrix4(), _gq = new T.Quaternion(), _gv = new T.Vector3();
  function attachGLB(rig, gltf, tier) {
    const J = rig.J, root = gltf.scene, byName = {}, bones = {}; root.traverse(o => { byName[o.name] = o; if (o.isBone) bones[o.name] = o; });
    J.root.traverse(o => { if (o.isMesh && !(rig.strap && o === rig.strap.mesh)) o.visible = false; });   // the procedural body is only a pose proxy now
    J.root.add(root); J.root.updateMatrixWorld(true);
    const U = { uT: { value: 0 }, uSwing: { value: new T.Vector3() }, uK: { value: new T.Vector2(1, 1) } }, sway = swayMaterial(U), plain = toon('#ffffff', { vertexColors: true, side: T.DoubleSide });
    let body = null; const KING = rig.id === 'white_king';
    root.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = true;
      if (rig.daX && o.material && /^im_(eye|pulse)/.test(o.material.name) && !o.material.userData.l5p) { const m = o.material; m.emissiveIntensity = /eye_devil/.test(m.name) ? 2.2 : 2.0; m.userData.l5p = m.emissiveIntensity; m.userData.l5ph = (rig.glbPulse || []).length; (rig.glbPulse = rig.glbPulse || []).push(m); }   // Devil / Angel: the glow pulses (update)
      if (KING && o.name === 'lightning_strips') { rig.glbLight = rig.glbLight || lightningMaterial(); o.material = rig.glbLight; o.renderOrder = 5; return; }   // the chain's lightning: a scrolling, crackling additive ribbon (uT / uI)
      if (o.material && ((KING && o.material.metalness > .5) || (/^(vm_|vs_|im_|metal_)/.test(o.material.name) && o.material.metalness > .3)) && !o.material.userData.l5k) { const m = o.material.clone(); m.metalness = .35; m.roughness = Math.max(.4, m.roughness); if (m.emissive && !m.emissive.getHex()) { m.emissive.copy(m.color).multiplyScalar(.30); m.emissiveIntensity = 1; } if (rig.id === 'angel' && m.name === 'vm_wing_carbon') { m.emissive.copy(m.color).multiplyScalar(.5); m.emissiveIntensity = 1; } if (/^metal_/.test(m.name)) { m.color.multiplyScalar(.58); m.emissive.copy(m.color).multiplyScalar(.12); m.emissiveIntensity = 1; }   // silver hardware (metal_silver) blew out to white ribbons under the moon (the hardware of the Vampire, Violinist and Guitarist: all three use metal_silver)
        m.userData.l5k = 1; o.material = m; }   // no environment map in the game: full metal reads black, so metal parts keep a lit base colour
      const map = o.material && o.material.map;   // a baked colour texture (projected from the turnaround sheet) replaces the vertex colours; files without one keep working
      const ex = o.material && (o.material.normalMap || o.material.roughnessMap) ? { nrm: o.material.normalMap, ns: o.material.normalScale ? o.material.normalScale.clone() : new T.Vector2(1, 1), orm: o.material.roughnessMap } : null;   // the surface maps (normal, packed ORM) when the file carries them: the loader already flipped normalScale.y for a mesh without tangents
      if (o.geometry.attributes.color || (map && o.geometry.attributes.uv)) { const sw = o.isSkinnedMesh && o.geometry.attributes._skirt; o.material = sw ? (map || ex ? swayMaterial(U, map, ex) : sway) : (map ? new T.MeshToonMaterial({ map, gradientMap: RAMP, side: T.DoubleSide }) : plain); if (sw) body = o; }
      else if (o.material && o.material.emissive) { o.material.emissiveIntensity = Math.max(o.material.emissiveIntensity, 1.4); if (/^im_flame/.test(o.material.name) && !o.material.userData.l5f) { o.material.userData.l5f = o.material.emissiveIntensity; (rig.glbFlames = rig.glbFlames || []).push(o.material); } } });   // the Violinist's green flame eyes: update() flickers them
    if (body && !rig.noInk) body.add(inkSkinned(body, rig.inkW));
    if (rig.daX) root.traverse(o => { if (o.isSkinnedMesh && !o.userData.ink && o !== body && o.material && !/^im_/.test(o.material.name)) o.add(inkSkinned(o, (rig.id === 'angel' && /wing/.test(o.name + ':' + o.material.name)) ? Math.min(rig.inkW, .0024) : rig.inkW)); });   // wings, halo, sword: the same bold outline as the body   // (the werewolf has no outline hull: where its sleeve / coat seam opens, the hull showed through as black cracks)
    const rq = new T.Quaternion().copy(J.root.getWorldQuaternion(new T.Quaternion())).invert(), restW = {}, parW = {};
    Object.keys(bones).forEach(n => { restW[n] = bones[n].getWorldQuaternion(new T.Quaternion()).premultiply(rq); parW[n] = bones[n].parent.getWorldQuaternion(new T.Quaternion()).premultiply(rq); });
    /* props: the proxy prop keeps its group; its anchors take the position / rotation of the file's empties (measured on the sculpt by the pipeline), expressed in the prop mesh's frame */
    const nodes = {};
    Object.keys(rig.props).forEach(k => {
      const node = byName[k + '_' + tier]; if (!node) return; node.updateMatrixWorld(true); const inv = new T.Matrix4().copy(node.matrixWorld).invert(), pr = rig.props[k];
      Object.keys(pr.anchors).forEach(n => { const e = byName[k + '_' + n]; if (!e) return; e.updateMatrixWorld(true); _gm.multiplyMatrices(inv, e.matrixWorld).decompose(pr.anchors[n].position, pr.anchors[n].quaternion, _gv); });
      nodes[k] = node;
    });
    if (byName.cigarette && bones.head) bones.head.attach(byName.cigarette);   // the cigarette rides the head bone; cigarette_lip / cigarette_ember stay as its children
    if (rig.strap && byName.strap_shoulder && byName.strap_back) { rig.strapPts = ['strap_shoulder', 'strap_back'].map(n => J.chest.worldToLocal(byName[n].getWorldPosition(new T.Vector3()))); }
    const fb = [];   // finger bones (fgL0_a .. fgR3_c, thumbL_a, thumbL_b, ...): the same retarget, from the proxy's finger pivots. The Vampire's file has them, the Violinist's and Guitarist's do not.
    ['L', 'R'].forEach(s => { if (rig.fingers && rig.fingers[s]) rig.fingers[s].forEach((f, i) => f.forEach((p, j) => { const n = 'fg' + s + i + '_' + 'abc'[j]; if (bones[n]) fb.push([bones[n], p, n]); })); if (rig.thumbs && rig.thumbs[s]) rig.thumbs[s].forEach((p, j) => { const n = 'thumb' + s + '_' + 'ab'[j]; if (bones[n]) fb.push([bones[n], p, n]); }); });
    const restPos = bones.hips.position.clone(), hq = parW.hips.clone().invert(), haloB = bones.halo, haloRest = haloB ? haloB.position.clone() : null, hq2 = haloB ? parW.halo.clone().invert() : null;   // haloB: the Angel's halo bone (a child of head): the pose module bobs it through J.halo.position
    if (rig.glbAnchors) rig.glbAnchors.forEach(n => { const e = byName[n], a = rig.anchors[n]; if (!e || !a || !a.parent) return; e.updateMatrixWorld(true); a.position.copy(a.parent.worldToLocal(e.getWorldPosition(_gv).clone())); });   // the sculpt's measured chest anchors (chain_x, chain_shoulderL/R, lightning_core) replace the proxy's guesses
    rig.glb = { tier, root, bones, byName, U, light: rig.glbLight || null };
    if (rig.wiz) { rig.wizRest = {}; Object.keys(bones).forEach(n => { rig.wizRest[n] = J.root.worldToLocal(bones[n].getWorldPosition(new T.Vector3())); }); }   // the wizards' arms are driven by FK from the file's rest (chest-held) pose: l5_wiz.js reads these root-space rest positions
    rig.glbSync = () => {
      J.root.updateMatrixWorld(true);
      for (const n in J) { const b = bones[n]; if (b) b.quaternion.copy(parW[n]).invert().multiply(J[n].quaternion).multiply(restW[n]); }
      fb.forEach(f => f[0].quaternion.copy(parW[f[2]]).invert().multiply(f[1].quaternion).multiply(restW[f[2]]));
      if (haloB && J.halo) { _gv.copy(J.halo.position).applyQuaternion(hq2); haloB.position.copy(haloRest).add(_gv); }
      _gv.copy(J.hips.position); _gv.y -= (J.root.userData.D || DIM).hips; bones.hips.position.copy(restPos).add(_gv.applyQuaternion(hq));
      root.updateMatrixWorld(true);
      Object.keys(nodes).forEach(k => { const n = nodes[k], g = rig.props[k].group; g.updateMatrixWorld(true); _gm.copy(n.parent.matrixWorld).invert().multiply(g.matrixWorld).decompose(n.position, n.quaternion, n.scale); n.updateMatrixWorld(true); });
    };
    rig.glbSync(); return rig;
  }
  /* cosmetic secondary motion for the masked skirt / hair: call once per frame after solve, with the frame dt. Swing opposes the hips' velocity (damped spring), plus a slow wobble. Cheap: three uniforms. */
  function update(rig, dt) {
    const G = rig.glb; if (!G) return; const hp = rig.J.hips.getWorldPosition(_gv); dt = Math.max(1e-3, Math.min(dt || .016, .05));
    if (!G.prev) { G.prev = hp.clone(); G.sw = new T.Vector3(); } const vel = hp.clone().sub(G.prev).divideScalar(dt); G.prev.copy(hp);
    const tgt = vel.multiplyScalar(-.05); tgt.x = clamp(tgt.x, -.1, .1); tgt.y = 0; tgt.z = clamp(tgt.z, -.1, .1); if (rig.wind) tgt.add(rig.wind); G.sw.lerp(tgt, 1 - Math.exp(-dt * 7));
    if (rig.glbFlames) { G.ft = (G.ft || 0) + dt; rig.glbFlames.forEach((m, i) => { const t = G.ft * (i ? 9.1 : 6.3) + i * 1.9; m.emissiveIntensity = m.userData.l5f * (.84 + .12 * Math.sin(t) + .07 * Math.sin(t * 2.7 + 1) + .05 * Math.sin(t * 5.3 + i)); }); }   // flame shimmer: two layers out of phase, +-15 %
    if (rig.glbPulse) { G.pt = (G.pt || 0) + dt; rig.glbPulse.forEach(m => { const t = G.pt * (1 + .18 * (m.userData.l5ph || 0)); m.emissiveIntensity = m.userData.l5p * (1 + .20 * Math.sin(t * 2.4) + .08 * Math.sin(t * 6.1 + 1)); }); }   // Devil / Angel: the eye slits, seam lights, blade core and wing tips breathe (+-28 %)
    G.U.uT.value += dt; if (G.light) G.light.userData.U.uT.value += dt; G.U.uSwing.value.copy(G.sw); const k = G.tier === 'mobile' ? .8 : 1; G.U.uK.value.set(k, k);
  }
  /* async: builds the proxy rig and swaps in the sculpt. Falls back to the procedural body if the file is missing or the loader is absent. */
  function loadGLB(id, tier, base) {
    tier = tier || (matchMedia('(pointer:coarse)').matches ? 'mobile' : 'full'); base = base || '../play/assets/l5/';
    const rig = VG.L5.build(id), url = glbUrl(base, id, tier);
    if (!T.GLTFLoader) return Promise.resolve(rig);
    const P = glbCache[url] || (glbCache[url] = new Promise((res, rej) => new T.GLTFLoader().load(url, res, null, rej)));
    return P.then(g => attachGLB(rig, cloneGLB(g), tier)).catch(e => { console.warn('[VG.L5] glb failed, procedural body for', id, e); return rig; });
  }
  /* several instances of one character (the Vampire is eight Black Pawns): every attach gets its own clone of the cached glTF scene (SkeletonUtils keeps the skinning bound to the clone's bones) */
  function cloneGLB(g) { return { scene: T.SkeletonUtils ? T.SkeletonUtils.clone(g.scene) : g.scene, animations: g.animations }; }
  const glbReady = {};
  /* preload the files of some characters (the theme's prepare step); after that buildSync() attaches a sculpt with no await, which VG.build needs */
  function preloadGLB(ids, tier, base) {
    tier = tier || (matchMedia('(pointer:coarse)').matches ? 'mobile' : 'full'); base = base || 'assets/l5/';
    return Promise.all(ids.map(id => { const url = glbUrl(base, id, tier); if (!T.GLTFLoader) return null;
      const P = glbCache[url] || (glbCache[url] = new Promise((res, rej) => new T.GLTFLoader().load(url, res, null, rej))); return P.then(g => { glbReady[url] = g; }).catch(e => { console.warn('[VG.L5] preload failed', url, e); }); }));
  }
  function buildSync(id, tier, base) {
    tier = tier || (matchMedia('(pointer:coarse)').matches ? 'mobile' : 'full'); base = base || 'assets/l5/'; const rig = VG.L5.build(id), g = glbReady[glbUrl(base, id, tier)];
    if (g) { try { attachGLB(rig, cloneGLB(g), tier); } catch (e) { console.warn('[VG.L5] attach failed, procedural body for', id, e); } } return rig;
  }

  /* ---------- White Queen: the human form and the Werewolf (a dual-form character; the game swaps between the two rigs) ----------
     Human: 1.80 m, the standard 17-joint skeleton scaled (k = 1.80 / 1.66), no props; the .glb has no finger bones.
     Werewolf: 2.3 m with the ears, hunched and digitigrade. The proxy keeps the SAME solve() contract as every other character (a vertical joint stack, two-bone legs and arms along -Y from their joint), with
     the beast's own dimensions (DIM override: long arms, wide shoulders, a high hip), plus the extra joints the file carries and that solve() does not touch: jaw, tail_a..d, earL/R_a/b. The file's lean, its Z-shaped legs
     and its forward-hanging arms are REST pose (the retarget is a delta from rest), so the proxy only has to rotate. The file's `hock` bones are not driven (they follow the shin rigidly).
     Anchors (file empties, same names on the proxy): head_bite, drool, mouth_dir, hand_grabL/R, rip_L/R. */
  const WW_K = .85, WW_DIM = Object.fromEntries(Object.entries({ hips: 1.02, spine: .22, chest: .23, neck: .27, head: .16, shW: .50, shY: .09, upper: .54, fore: .37, hipW: .24, hipY: -.02, thigh: .47, shin: .50, ankle: .07 }).map(([n, v]) => [n, v * WW_K]));   // the sculpt was first built at 2.30 m; the files are now WW_K = .85 of that (1.955 m) and so are the proxy's dimensions (the pose tables in l5_werewolf.js are authored at the old size and scaled by rig.pscale)
  function buildWhiteQueenHuman() {
    const K = 1.80 / 1.66, J = skeleton(K), D = J.root.userData.D, skin = '#e6c2a6', hairC = toon('#d8dbe0'), flan = toon('#a8312d'), tee = toon('#2e2c2a'), jean = toon('#3a5578'), boot = toon('#5a3a26'), sk = toon(skin);
    const H = hand(J, 'L', 1, skin, null, false), H2 = hand(J, 'R', -1, skin, null, false); const rig = { id: 'white_queen_human', height: 1.80, J, fingers: { L: H.fingers, R: H2.fingers }, thumbs: { L: H.thumb, R: H2.thumb }, props: {}, parts: {} };
    rig.anchors = face(J, { skin, eye: '#38b6ff', hair: '#d8dbe0', browTilt: -.1, lip: '#b07a70' });
    put(J.hips, cyl(.15, .16, .15, 16), jean, { p: [0, .04, 0], s: [1, 1, .72] }); put(J.spine, cyl(.13, .14, .16, 16), tee, { p: [0, .06, 0], s: [1, 1, .72] }); put(J.chest, loft(TORSO), flan, { s: [1.04, 1, .76], name: 'flannel' });
    put(J.neck, cyl(.046, .05, .1, 12), sk, { p: [0, .02, 0], noInk: 1 });
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { const ua = J['uA' + s], fa = J['fA' + s], th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s];
      put(ua, sph(.056, 12, 10), flan, { noInk: 1 }); put(ua, cyl(.05, .044, D.upper, 14), flan); put(fa, sph(.05, 12, 8), flan, { noInk: 1 }); put(fa, cyl(.048, .04, D.fore, 14), sk);
      put(th, cyl(.086, .064, D.thigh, 14), jean); put(th, sph(.086, 12, 10), jean, { noInk: 1 }); put(sh, cyl(.062, .048, D.shin, 14), jean); put(sh, sph(.056, 10, 8), jean, { noInk: 1 });
      put(ft, caps(.052, .13), boot, { p: [0, -.03, .06], r: [PI / 2, 0, 0], s: [1, 1.15, .8] }); put(ft, box(.1, .022, .28), toon('#2a1a10'), { p: [0, -.07, .06], noInk: 1 }); });
    put(J.head, new T.SphereGeometry(.101, 18, 12, 0, PI * 2, 0, 1.6), hairC, { p: [0, .07, -.01], r: [-.5, 0, 0], s: [1.04, 1.06, 1.06], name: 'hairCap' }); put(J.head, sph(.06, 12, 8), toon('#d8dbe0'), { p: [0, -.03, .045], s: [1, .8, .8], name: 'beard' });
    J.root.updateMatrixWorld(true); return rig;
  }
  function handW(J, s, sd) {   // the beast's hand: a broad palm, four heavy fingers and a thumb ending in long black claws; same pivot names as the Vampire's (fgL0_a .. thumbL_b) so the file's finger bones retarget one to one
    const h = J['hand' + s], F = [], fur = toon('#cfd6e0'), claw = toon('#07070a'); put(h, box(.13, .16, .06), fur, { p: [0, -.08, 0], name: 'palm' + s }); put(h, sph(.06, 10, 8), fur, { p: [0, 0, 0] });
    [[-.045, .075, .06], [-.015, .085, .065], [.015, .08, .064], [.045, .07, .055]].forEach((f, i) => {
      const fa = grp(h, 'fg' + s + i + '_a', f[0] * sd, -.16, 0), fb = grp(fa, 'fg' + s + i + '_b', 0, -f[1], 0), fc = grp(fb, 'fg' + s + i + '_c', 0, -f[2], 0);
      put(fa, cyl(.02, .018, f[1], 8), fur, { noInk: 1 }); put(fb, cyl(.018, .016, f[2], 8), fur, { noInk: 1 }); put(fc, cyl(.016, .012, .05, 8), fur, { noInk: 1 }); put(fc, cone(.013, .075), claw, { p: [0, -.085, 0], r: [PI, 0, 0], noInk: 1, name: 'claw' }); F.push([fa, fb, fc]);
    });
    const ta = grp(h, 'thumb' + s + '_a', -sd * .07, -.05, .02), tb = grp(ta, 'thumb' + s + '_b', 0, -.07, 0); ta.rotation.set(-.2, 0, -sd * .35); put(ta, cyl(.022, .019, .07, 8), fur, { noInk: 1 }); put(tb, cyl(.019, .014, .06, 8), fur, { noInk: 1 }); put(tb, cone(.013, .07), claw, { p: [0, -.07, 0], r: [PI, 0, 0], noInk: 1, name: 'claw' });
    return { fingers: F, thumb: [ta, tb] };
  }
  function buildWerewolf() {
    const J = skeleton(0, WW_DIM), D = J.root.userData.D, fur = toon('#dfe4ec'), furD = toon('#9aa3b3'), dark = toon('#1b1b22'), gum = toon('#a8707a'), fang = toon('#f6f2e6');
    const HL = handW(J, 'L', 1), HR = handW(J, 'R', -1); const rig = { id: 'white_queen_werewolf', height: 2.3 * WW_K, pscale: WW_K, noInk: true, J, fingers: { L: HL.fingers, R: HR.fingers }, thumbs: { L: HL.thumb, R: HR.thumb }, props: {}, parts: {}, anchors: {} };
    // torso: a heavy barrel chest, narrow waist, big pelvis, a mane around the neck and shoulders
    put(J.hips, cyl(.22, .2, .22, 16), furD, { p: [0, .06, 0], s: [1.1, 1, .8] }); put(J.spine, cyl(.2, .24, .26, 16), fur, { p: [0, .08, 0], s: [1.1, 1, .8] }); put(J.chest, loft(TORSO), fur, { s: [2.5, 1.3, 1.9], p: [0, .05, 0], name: 'chestBarrel' });
    const mane = grp(J.chest, 'mane', 0, .2, 0); put(mane, new T.SphereGeometry(.36, 14, 10), fur, { s: [1.1, .6, 1], noInk: 1, name: 'maneBall' }); put(J.neck, cyl(.17, .21, .3, 12), fur, { p: [0, .06, 0], noInk: 1 });
    // head: a long snout, a hinged lower jaw with fangs and a tongue, two ears with two joints each, amber eyes
    const hd = J.head; put(hd, sph(.2, 16, 12), fur, { p: [0, .12, .02], s: [1, .9, 1], name: 'skull' }); put(hd, new T.CylinderGeometry(.05, .12, .3, 10), fur, { p: [0, .08, .26], r: [PI / 2, 0, 0], name: 'snout' }); put(hd, sph(.035, 8, 6), dark, { p: [0, .12, .42], noInk: 1 });
    const jaw = grp(hd, 'jaw', 0, .02, .04); put(jaw, box(.12, .04, .3), gum, { p: [0, -.01, .16], name: 'lowerJaw' }); [-1, 1].forEach(sd => put(jaw, cone(.012, .05), fang, { p: [sd * .04, .03, .28], noInk: 1, name: 'fang' }));
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { const ea = grp(hd, 'ear' + s + '_a', sd * .12, .26, -.02), eb = grp(ea, 'ear' + s + '_b', 0, .1, 0); put(ea, cone(.06, .1), fur, { p: [0, .05, 0], noInk: 1 }); put(eb, cone(.04, .1), fur, { p: [0, .05, 0], noInk: 1 });
      put(hd, sph(.018, 8, 6), glow('#ffaa1d', 2), { p: [sd * .1, .13, .17], s: [1.5, .6, .6], noInk: 1, name: 'eye' + s }); });
    // tail: four joints back and down (identity rest, joints are points; the capsules are aimed along the offsets)
    const tp = [[0, -.06, -.36], [0, -.12, -.3], [0, -.18, -.22], [.0, -.1, -.14]]; let par = J.hips; ['a', 'b', 'c', 'd'].forEach((n, i) => { const g = grp(par, 'tail_' + n, tp[i][0], tp[i][1], tp[i][2]); const len = Math.hypot(tp[i][1], tp[i][2]); const m = put(par, caps(.07 - i * .01, len * .9), fur, { p: [tp[i][0] / 2, tp[i][1] / 2, tp[i][2] / 2], noInk: 1 }); m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(tp[i][0], tp[i][1], tp[i][2]).normalize()); par = g; });
    // arms and legs
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { const ua = J['uA' + s], fa = J['fA' + s], th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s];
      put(ua, sph(.17, 12, 10), fur, { noInk: 1 }); put(ua, cyl(.15, .12, D.upper, 12), fur, { name: 'armU' + s }); put(fa, sph(.12, 10, 8), fur, { noInk: 1 }); put(fa, cyl(.115, .09, D.fore, 12), fur, { name: 'armF' + s });
      put(th, cyl(.17, .12, D.thigh, 12), fur, { name: 'thigh' + s }); put(th, sph(.17, 12, 10), fur, { noInk: 1 }); put(sh, cyl(.11, .08, D.shin, 12), furD, { name: 'shin' + s }); put(sh, sph(.1, 10, 8), furD, { noInk: 1 });
      put(ft, caps(.07, .16), fur, { p: [0, -.02, .08], r: [PI / 2, 0, 0], s: [1, 1.2, .7] }); [-1, 0, 1].forEach(k => put(ft, cone(.014, .05), dark, { p: [k * .045, -.04, .22], r: [PI / 2, 0, 0], noInk: 1 })); });
    // anchors (proxy side): the file's empties take over when the sculpt is attached
    const A = rig.anchors; A.head_bite = grp(jaw, 'head_bite', 0, .02, .26); A.drool = grp(jaw, 'drool', 0, -.02, .3); A.mouth_dir = grp(hd, 'mouth_dir', 0, .1, .6); A.mouth = A.head_bite;
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { A['hand_grab' + s] = grp(J['hand' + s], 'hand_grab' + s, 0, -.1, .02); A['rip_' + s] = grp(J['hand' + s], 'rip_' + s, 0, -.03, 0); });
    J.root.updateMatrixWorld(true); return rig;
  }

  /* ---------- White King: the Alucard-inspired royal (1.90 m with the hair, the hat on top) ----------
     Standard 17-joint skeleton scaled by K = 1.90 / 1.66; the file (white_king_<tier>.glb) has no finger bones, the sculpt's hands are mittens, so the proxy's fingers are only visible in proxy mode.
     Props in the file (not joints): hat (on head), king_hw (spiked pauldrons, plate bands, the silver chain), king_mask (the 3D half-mask), lightning_strips (the chain's lightning, see lightningMaterial), the lens decals.
     Anchors (proxy groups; chain_x / chain_shoulderL/R / lightning_core take the sculpt's measured positions when the file is attached): hand_grabL/R (palm centre), chain_x (where the chain crosses the chest), chain_shoulderL/R,
     lightning_core, slam_L/R (the pauldron spike tips, for the shoulder slam), chain_tip (the end of the chain he throws: a free group on the root that the motion module moves). */
  const KING_K = 1.90 / 1.66;
  function buildWhiteKing() {
    const K = KING_K, J = skeleton(K), D = J.root.userData.D, silver = toon('#d8dee9', { side: T.DoubleSide }), silverD = toon('#9aa3b2', { side: T.DoubleSide }), blk = toon('#101114'), boot = toon('#0b0b0e'), gun = toon('#4a4f58'), chain = toon('#b0b8c4'), hairC = toon('#eef2f7'), bone = toon('#eef2f7'), lensM = new T.MeshBasicMaterial({ color: '#0a0b0e' });
    const HL = hand(J, 'L', 1, '#e8d8cc', '#0b0b0e', false), HR = hand(J, 'R', -1, '#e8d8cc', '#0b0b0e', false);
    const rig = { id: 'white_king', height: 1.90, J, fingers: { L: HL.fingers, R: HR.fingers }, thumbs: { L: HL.thumb, R: HR.thumb }, props: {}, parts: {}, anchors: {}, glbAnchors: ['chain_x', 'chain_shoulderL', 'chain_shoulderR', 'lightning_core'] };
    // torso: dark charcoal waistcoat under the long open silver coat with a popped collar
    put(J.hips, cyl(.15 * K, .16 * K, .15 * K, 18), blk, { p: [0, .04, 0], s: [1, 1, .72] }); put(J.spine, cyl(.134 * K, .145 * K, .16 * K, 18), toon('#23252b'), { p: [0, .06, 0], s: [1, 1, .72] });
    put(J.chest, loft(TORSO), silver, { s: [1.12, 1.05, .78], name: 'coatChest' }); put(J.chest, box(.15, .32, .012), toon('#23252b'), { p: [0, .05, .14], noInk: 1 }); put(J.neck, cyl(.046, .052, .1, 12), blk, { p: [0, .02, 0], noInk: 1 });
    const col = grp(J.chest, 'collar', 0, .15, 0); [-1, 1].forEach(sd => put(col, ext([[sd * .06, 0], [sd * .11, .0], [sd * .115, .075], [sd * .07, .06]], .013, .003), silver, { p: [0, 0, .05], r: [-.14, 0, 0], name: 'collarWing' })); put(col, box(.22, .1, .014), silver, { p: [0, .05, -.09], r: [.3, 0, 0], name: 'collarBack' });
    put(J.spine, box(.04, .035, .012), chain, { p: [0, .03, .122], noInk: 1 });   // the ornate belt buckle
    // the coat tails: six panels hinged at the hips (the sway), hem at the ankles
    [['skirtFL', .14, 1.05], ['skirtSL', 1.19, 1.05], ['skirtBL', 2.24, PI - 2.24], ['skirtBR', PI, PI - 2.24], ['skirtSR', 4.04, 1.05], ['skirtFR', 5.09, 1.05]].forEach(a => { const g = grp(J.hips, a[0], 0, 0, 0); rig.parts[a[0]] = g;
      put(g, hang(new T.CylinderGeometry(.17 * K, .34 * K, .84 * K, 14, 1, true, a[1], a[2])), silver, { s: [1, 1, .8], name: a[0] + 'Mesh' }); });
    // arms: silver sleeves, plate bands and the spiked gunmetal pauldrons; black gloves
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { const ua = J['uA' + s], fa = J['fA' + s], th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s];
      put(ua, sph(.06 * K, 12, 10), gun, { noInk: 1 }); put(ua, cyl(.05 * K, .045 * K, D.upper, 14), silver, { name: 'sleeveU' + s }); [.1, .2, .3].forEach(y => put(ua, new T.TorusGeometry(.049 * K, .007, 6, 16), gun, { p: [0, -y * K, 0], r: [PI / 2, 0, 0], noInk: 1 }));
      for (let i = 0; i < 5; i++) put(ua, cone(.012, .06), gun, { p: [sd * (.03 + i * .014) * K, .06 * K, (i % 2 ? .03 : -.03)], r: [0, 0, -sd * (.5 + i * .12)], noInk: 1 });
      put(fa, sph(.05 * K, 12, 8), silver, { noInk: 1 }); put(fa, cyl(.048 * K, .042 * K, D.fore, 14), silver, { name: 'sleeveF' + s });
      put(th, cyl(.08 * K, .06 * K, D.thigh, 14), blk, { name: 'thigh' + s }); put(th, sph(.08 * K, 12, 10), blk, { noInk: 1 }); put(sh, cyl(.058 * K, .045 * K, D.shin, 14), blk, { name: 'shin' + s }); put(sh, sph(.054 * K, 10, 8), blk, { noInk: 1 });
      put(ft, cyl(.056, .064, .28, 12), boot, { p: [0, .17, 0] }); put(ft, caps(.057, .13), boot, { p: [0, -.03, .06], r: [PI / 2, 0, 0], s: [1, 1.15, .8] }); put(ft, box(.115, .03, .3), toon('#050506'), { p: [0, -.068, .06], noInk: 1 }); });
    // the chain: a diagonal X over the chest and a loop round the ribs
    const cx = grp(J.chest, 'chainX', 0, .02, .15); [[.7, 0], [-.7, 0]].forEach(a => put(cx, new T.TorusGeometry(.008, .0035, 5, 10), chain, { noInk: 1 })); put(J.chest, new T.TorusGeometry(.17, .009, 6, 26), chain, { p: [0, -.08, 0], r: [PI / 2, 0, 0], s: [1.08, .8, 1], noInk: 1 });
    [[1, .7], [-1, -.7]].forEach(([sd, a]) => { const bar = put(J.chest, cyl(.007, .007, .36, 6), chain, { p: [sd * .0, .06, .14], r: [0, 0, a], noInk: 1 }); bar.position.y += .18 * .0; });
    // head: the half-mask, the round black lenses, the hair and the wide hat
    const hd = J.head; put(hd, sph(.088, 16, 12), toon('#e8d8cc'), { p: [0, .065, 0], s: [1, 1.1, 1.02], name: 'skull' }); put(hd, new T.SphereGeometry(.094, 14, 10, 0, PI * 2, 0, 1.55), hairC, { p: [0, .075, -.012], r: [-.5, 0, 0], s: [1.04, 1.1, 1.1], name: 'hairCap' });
    put(hd, box(.11, .1, .02), bone, { p: [0, -.012, .082], name: 'mask' }); [-1, 1].forEach(sd => put(hd, new T.CircleGeometry(.022, 18), lensM, { p: [sd * .04, .078, .092], noInk: 1, name: 'lens' }));
    for (let i = 0; i < 5; i++) { const a = grp(hd, 'hairBack' + i, (i - 2) * .04, .12, -.085); put(a, caps(.026, .3), hairC, { p: [0, -.19, -.01], r: [.12, 0, (i - 2) * .05], noInk: 1 }); }
    const hat = grp(hd, 'hat', 0, .12, 0); put(hat, new T.CylinderGeometry(.27, .27, .012, 26), silver, { p: [0, .0, 0], s: [1, 1, .85], name: 'brim' }); put(hat, new T.CylinderGeometry(.1, .115, .12, 16), silver, { p: [0, .065, 0], name: 'crown' });
    J.root.updateMatrixWorld(true);
    // anchors
    const A = rig.anchors; A.mouth = grp(hd, 'mouthAnchor', 0, -.012, .09); A.chinTip = grp(hd, 'chinTip', 0, -.055, .06);
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { A['hand_grab' + s] = grp(J['hand' + s], 'hand_grab' + s, 0, -.05, 0); A['chain_shoulder' + s] = grp(J.chest, 'chain_shoulder' + s, sd * .14, .2, 0); A['slam_' + s] = grp(J.chest, 'slam_' + s, sd * .27 * K, .26 * K, .0); });
    A.chain_x = grp(J.chest, 'chain_x', 0, .03, .16); A.lightning_core = grp(J.chest, 'lightning_core', 0, .04, .16); A.chain_tip = grp(J.root, 'chain_tip', 0, 1.2, .5);
    return rig;
  }


  /* ---------- White Pawn: the Evil Fire Mage (1.30 m; the file is exported at its real height with the boots on y = 0, the game adds the hover) ----------
     A stocky robed mage (hood a pitch-black void with two ember eye slits, spiked gunmetal pauldrons, fur mantle, a ragged cloak, a staff in the right hand). The sculpt holds its forearms out in front (the left one up, the right one round the
     staff): that is REST pose, the proxy hangs its arms straight down (WP_DIM below is the proxy's own table: hips .58, shoulders .97, the legs hang to the boots) so an idle with straight arms shows the sculpt as built.
     The file (white_pawn_<tier>.glb) has no finger bones; the staff is a skinned prop on handR; the flames are NOT in the file (the game's VFX read the anchors).
     Anchors (the file's empties take over on attach): scepter_anchor (the fist's centre), scepter_orb (the fire orb at the staff's head), left_palm_anchor (4-5 cm above the open left palm: the palm fireball), ground_ring (the feet's centre on the floor, y = 0 in the rig). */
  const WP_DIM = { hips: .58, spine: .10, chest: .12, neck: .20, head: .07, shW: .24, shY: .17, upper: .37, fore: .35, hipW: .09, hipY: -.02, thigh: .26, shin: .21, ankle: .09 };
  function buildWhitePawn() {
    const J = skeleton(0, WP_DIM), D = J.root.userData.D, robe = toon('#191b20', { side: T.DoubleSide }), robeD = toon('#0f1013'), fur = toon('#241f1c'), gun = toon('#2a2e35'), wood = toon('#3a2314'), boot = toon('#17120f'), voidM = new T.MeshBasicMaterial({ color: '#050507' });
    const HL = hand(J, 'L', 1, '#1b1b1f', '#1b1b1f', false), HR = hand(J, 'R', -1, '#1b1b1f', '#1b1b1f', false);
    const rig = { id: 'white_pawn', height: 1.30, J, fingers: { L: HL.fingers, R: HR.fingers }, thumbs: { L: HL.thumb, R: HR.thumb }, props: {}, parts: {}, anchors: {}, glbAnchors: ['scepter_anchor', 'scepter_orb', 'left_palm_anchor', 'ground_ring'] };
    put(J.hips, cyl(.14, .16, .14, 14), robeD, { p: [0, .03, 0], s: [1, 1, .8] }); put(J.spine, cyl(.15, .15, .12, 14), robe, { p: [0, .05, 0], s: [1, 1, .8] }); put(J.chest, loft(TORSO), robe, { s: [1.0, .8, .8], name: 'robeChest' });
    put(J.hips, new T.CylinderGeometry(.19, .33, .46, 16, 1, true), robe, { p: [0, -.24, 0], s: [1, 1, .85], name: 'robeSkirt' }); put(J.chest, box(.52, .62, .02), robe, { p: [0, -.18, -.15], r: [.12, 0, 0], name: 'cape' });
    put(J.neck, cyl(.14, .19, .08, 12), fur, { p: [0, .0, 0], noInk: 1, name: 'furMantle' }); put(J.head, sph(.13, 16, 12), robe, { p: [0, .11, -.01], s: [1, 1.3, 1.1], name: 'hood' }); put(J.head, sph(.085, 12, 10), voidM, { p: [0, .09, .075], s: [.9, 1.1, .5], noInk: 1, name: 'void' });
    [-1, 1].forEach(sd => put(J.head, box(.04, .008, .004), glow('#ff6a00', 3.5), { p: [sd * .04, .105, .11], r: [0, 0, -sd * .35], noInk: 1, name: 'eye' + (sd > 0 ? 'L' : 'R') }));
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { const ua = J['uA' + s], fa = J['fA' + s], th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s];
      put(ua, sph(.07, 10, 8), gun, { noInk: 1 }); for (let i = 0; i < 4; i++) put(ua, cone(.016, .09), gun, { p: [sd * (.01 + i * .015), .06 - i * .008, -.03 + i * .03], r: [0, 0, -sd * (.9 + i * .15)], noInk: 1, name: 'spike' });
      put(ua, cyl(.05, .045, D.upper, 10), robe); put(fa, cyl(.045, .04, D.fore, 10), robe); put(th, cyl(.075, .06, D.thigh, 10), robeD); put(sh, cyl(.055, .05, D.shin, 10), boot); put(ft, caps(.045, .12), boot, { p: [0, -.02, .05], r: [PI / 2, 0, 0], s: [1, 1.1, .8] }); });
    put(J.handR, cyl(.014, .016, 1.9, 6), wood, { p: [0, .55, .06], r: [.25, 0, 0], name: 'staff', noInk: 1 }); put(J.handR, sph(.04, 10, 8), glow('#ff8c1a', 3), { p: [0, 1.46, .4], name: 'orb', noInk: 1 });
    const A = rig.anchors; A.scepter_anchor = grp(J.handR, 'scepter_anchor', 0, -.05, 0); A.scepter_orb = grp(J.handR, 'scepter_orb', 0, 1.46, .4); A.left_palm_anchor = grp(J.handL, 'left_palm_anchor', 0, -.06, .0); A.ground_ring = grp(J.root, 'ground_ring', 0, 0, 0);
    J.root.updateMatrixWorld(true); return rig;
  }

  /* ---------- Devil and Angel: the no-face hard-surface pair (files devil_<tier>.glb / angel_<tier>.glb, see tools/blender/l5_da.py) ----------
     Standard 17-joint skeleton scaled by K = helmet top / 1.63. Extra joints the pose modules drive and glbSync retargets: wing_L/R (child of chest), wingB_L/R (the outer wing, child of wing_L) and, for the Angel, halo (child of head: J.halo.position bobs it, J.halo.rotation spins it).
     Props in the file (not joints): eye_slits (emissive), wings_<tier>, and for the Angel halo, sword_<tier> (bone handR, weight 1.0), seam_lights. Anchors: hand_grabL/R, chinTip; eye_L / eye_R are the file's empties on the visor (the Devil's eye trails). */
  const DA = { devil: { K: 1.826 / 1.63, h: 1.95, ink: .0058 }, angel: { K: 1.90 / 1.63, h: 1.90, ink: .0052 }, wizard_light: { K: 1.175, h: 1.92, ink: .0050, wiz: true }, wizard_dark: { K: 1.196, h: 1.95, ink: .0056, wiz: true }, white_knight: { K: 1.83 / 1.63, h: 1.97, ink: .0056, kn: true }, black_knight: { K: 1.80 / 1.63, h: 2.08, ink: .0054, kn: true } };   // the Knights (tools/blender/l5_kn.py): K = the sculpt top / 1.63 (White 1.83 m, Black 1.80 m), h with the White's crown spikes / the Black's antlers   // the wizards: K = the pipeline's helmet top / 1.63; wiz = chest-held rest pose (l5_wiz.js drives the arms by FK from the file's own rest)
  function buildDA(id) {
    const c = DA[id], K = c.K, J = skeleton(K), D = J.root.userData.D, dev = id === 'devil', dark = toon(dev ? '#2a2426' : '#1c1f26'), trim = toon(dev ? '#4a151b' : '#d8d5ce'), gl = dev ? '#1a1a1f' : '#1c1f26';
    const HL = hand(J, 'L', 1, gl, gl, false), HR = hand(J, 'R', -1, gl, gl, false), rig = { id, height: c.h, J, fingers: { L: HL.fingers, R: HR.fingers }, thumbs: { L: HL.thumb, R: HR.thumb }, props: {}, parts: {}, anchors: {}, daX: true, wiz: !!c.wiz, inkW: c.ink };
    put(J.hips, cyl(.15 * K, .16 * K, .15 * K, 18), dark, { p: [0, .04, 0], s: [1, 1, .72] }); put(J.spine, cyl(.134 * K, .145 * K, .16 * K, 18), dark, { p: [0, .06, 0], s: [1, 1, .72] }); put(J.chest, loft(TORSO), dark, { s: [1.1, 1.05, .78], name: 'chest' });
    put(J.head, sph(.095, 14, 10), trim, { p: [0, .065, 0], s: [1, 1.15, 1.05], name: 'helmet' });
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { const ua = J['uA' + s], fa = J['fA' + s], th = J['th' + s], sh = J['sh' + s], ft = J['ft' + s]; put(ua, cyl(.05 * K, .045 * K, D.upper, 10), dark); put(fa, cyl(.045 * K, .04 * K, D.fore, 10), dark); put(th, cyl(.075 * K, .06 * K, D.thigh, 10), dark); put(sh, cyl(.055 * K, .045 * K, D.shin, 10), dark); put(ft, box(.11, .08, .28), dark, { p: [0, -.02, .06] }); });
    ['L', 'R'].forEach(s => { J['wing_' + s] = grp(J.chest, 'wing_' + s, 0, 0, 0); J['wingB_' + s] = grp(J['wing_' + s], 'wingB_' + s, 0, 0, 0); });
    if (!dev && !c.kn) J.halo = grp(J.head, 'halo', 0, .2, 0);
    const A = rig.anchors; A.mouth = grp(J.head, 'mouthAnchor', 0, -.012, .09); A.chinTip = grp(J.head, 'chinTip', 0, -.055, .06); A.eye_L = grp(J.head, 'eye_L', .05, .075, .09); A.eye_R = grp(J.head, 'eye_R', -.05, .075, .09);
    [['L', 1], ['R', -1]].forEach(([s, sd]) => { A['hand_grab' + s] = grp(J['hand' + s], 'hand_grab' + s, 0, -.05, 0); A['slam_' + s] = grp(J.chest, 'slam_' + s, sd * .27 * K, .26 * K, 0); });
    J.root.updateMatrixWorld(true); return rig;
  }

  const BUILD = { devil: () => buildDA('devil'), angel: () => buildDA('angel'), wizard_light: () => buildDA('wizard_light'), wizard_dark: () => buildDA('wizard_dark'), white_knight: () => buildDA('white_knight'), black_knight: () => buildDA('black_knight'), violinist: buildViolinist, guitarist: buildGuitarist, vampire: buildVampire, white_queen_human: buildWhiteQueenHuman, white_queen_werewolf: buildWerewolf, white_king: buildWhiteKing, white_pawn: buildWhitePawn };
  VG.L5 = { setLightning, loadGLB, preloadGLB, buildSync, attachGLB, update, basis, build(id) { const r = BUILD[id](); if (id === 'guitarist') makeStrap(r); r.scale = 1; return r; }, solve, snap, ik2, setInk, DIM, toon, ids: Object.keys(BUILD) };
})();
