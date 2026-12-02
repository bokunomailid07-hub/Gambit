/* Void Gambit - the medieval stone chessboard (VG.ENV.buildBoard / setHighlights).
   64 chiselled slabs (worn ivory limestone and dark slate, each with grain, cracks and chipped edges) laid over dark mortar, a heavy carved border etched with runes,
   a stepped plinth, corner pillars and low gothic arches. Move / capture markers are torchlit inlays set into the mortar grooves, not neon panels.
   Shared stone helpers (noise, chisel, textures, arches) are exported on VG.ENV for js/chamber.js. */
(function () {
  const VG = window.VG, T = THREE, ENV = VG.ENV = VG.ENV || {};
  const rnd = (a, b) => a + Math.random() * (b - a), TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hdr = (h, k) => new T.Color(h).multiplyScalar(k);

  /* ---------- noise + chiselled geometry ---------- */
  const hs = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const vn = (x, y, z) => {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); let fx = x - xi, fy = y - yi, fz = z - zi; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
    const L = (a, b, t) => a + (b - a) * t;
    return L(L(L(hs(xi, yi, zi), hs(xi + 1, yi, zi), fx), L(hs(xi, yi + 1, zi), hs(xi + 1, yi + 1, zi), fx), fy), L(L(hs(xi, yi, zi + 1), hs(xi + 1, yi, zi + 1), fx), L(hs(xi, yi + 1, zi + 1), hs(xi + 1, yi + 1, zi + 1), fx), fy), fz);
  };
  const fbm = (x, y) => vn(x, y, 0) * .5 + vn(x * 2.1, y * 2.1, 3) * .27 + vn(x * 4.3, y * 4.3, 7) * .15 + vn(x * 8.7, y * 8.7, 11) * .08;
  function chisel(geo, amp, f = 2.6, s = 0) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x + (vn(x * f + s, y * f, z * f) - .5) * amp, y + (vn(x * f, y * f + s + 7.3, z * f) - .5) * amp, z + (vn(x * f, y * f, z * f + s + 3.1) - .5) * amp); }
    geo.computeVertexNormals(); return geo;
  }
  let _glow = null;
  const glowTex = () => { if (_glow) return _glow; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); _glow = new T.CanvasTexture(c); _glow.encoding = T.sRGBEncoding; return _glow; };
  Object.assign(ENV, { hs, vn, fbm, chisel, hdr, glowTex, rnd });

  /* ---------- procedural stone texture: grain, worn edges, cracks, optional flagstone joints ---------- */
  ENV.stoneTexture = function (o) {
    const S = o.size || 256, seed = o.seed || 0, c = document.createElement('canvas'), bc = document.createElement('canvas'); c.width = c.height = bc.width = bc.height = S;
    const x = c.getContext('2d'), xb = bc.getContext('2d'), id = x.createImageData(S, S), ib = xb.createImageData(S, S), base = o.base, sc = o.scale || 90, ct = o.contrast || .7;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const n = fbm((i + seed * 71) / sc, (j + seed * 43) / sc), g = (hs(i, j, seed) - .5) * (o.grain == null ? .08 : o.grain), m = (1 - ct * .5) + ct * n + g; let e = 1;
      if (o.edge) { const d = Math.min(i, j, S - 1 - i, S - 1 - j) / (S * o.edge); e = .5 + .5 * Math.sqrt(clamp(d, 0, 1)); }
      const k = (j * S + i) * 4; id.data[k] = clamp(base[0] * m * e, 0, 255); id.data[k + 1] = clamp(base[1] * m * e, 0, 255); id.data[k + 2] = clamp(base[2] * m * e, 0, 255); id.data[k + 3] = 255;
      const hv = clamp((.4 + n * .45) * e * 255, 0, 255); ib.data[k] = ib.data[k + 1] = ib.data[k + 2] = hv; ib.data[k + 3] = 255;
    }
    x.putImageData(id, 0, 0); xb.putImageData(ib, 0, 0);
    if (o.flags) for (let k = 0; k < o.flags; k++) { const p = k * S / o.flags; x.fillStyle = 'rgba(6,5,4,.9)'; xb.fillStyle = '#000'; [[p - 1.5, 0, 3, S], [0, p - 1.5, S, 3]].forEach(r => { x.fillRect(...r); xb.fillRect(...r); }); }
    for (let q = 0; q < (o.cracks || 0); q++) {
      let px = rnd(0, S), py = rnd(0, S), a = rnd(0, TAU); const pts = [[px, py]], steps = 8 + Math.floor(Math.random() * 8);
      for (let s = 0; s < steps; s++) { a += rnd(-.7, .7); px += Math.cos(a) * rnd(10, 22); py += Math.sin(a) * rnd(10, 22); pts.push([px, py]); if (Math.random() < .18) { let bx = px, by = py, ba = a + rnd(-1.2, 1.2); pts.push(null, [bx, by]); for (let t = 0; t < 3; t++) { bx += Math.cos(ba) * rnd(6, 14); by += Math.sin(ba) * rnd(6, 14); ba += rnd(-.6, .6); pts.push([bx, by]); } pts.push(null, [px, py]); } }
      const stroke = (ctx, col, w) => { ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath(); let open = false; pts.forEach(p => { if (!p) { open = false; return; } if (!open) { ctx.moveTo(p[0], p[1]); open = true; } else ctx.lineTo(p[0], p[1]); }); ctx.stroke(); };
      stroke(x, o.crack || 'rgba(14,11,9,.75)', 1.4); stroke(xb, 'rgba(0,0,0,.95)', 2.4);
    }
    const map = new T.CanvasTexture(c), bump = new T.CanvasTexture(bc); map.encoding = T.sRGBEncoding; [map, bump].forEach(t => { t.wrapS = t.wrapT = T.RepeatWrapping; if (o.rep) t.repeat.set(o.rep, o.rep); t.anisotropy = 4; });
    return { map, bump };
  };

  /* a band of angular runes (stems with a few diagonal branches), amber on black, for the carved border */
  ENV.runeTexture = function (len = 1024, h = 128, seed = 1) {
    const c = document.createElement('canvas'); c.width = len; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, len, h);
    x.strokeStyle = '#ffb347'; x.lineCap = 'round'; x.shadowColor = '#ff8a1a'; x.shadowBlur = 7; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 16); x.lineTo(len, 16); x.moveTo(0, h - 16); x.lineTo(len, h - 16); x.stroke(); x.lineWidth = 5;
    const cell = h * .62; for (let px = cell * .5, i = 0; px < len - cell * .5; px += cell * (1 + (hs(i, seed, 2) > .78 ? .8 : 0)), i++) {
      if (hs(i, seed, 5) > .88) continue; const top = 34, bot = h - 34; x.beginPath(); x.moveTo(px, top); x.lineTo(px, bot);
      const br = 1 + Math.floor(hs(i, seed, 9) * 3); for (let b = 0; b < br; b++) { const y0 = top + (bot - top) * (hs(i, b, 3) * .6), side = hs(i, b, 7) > .5 ? 1 : -1, dy = (bot - top) * (.25 + hs(i, b, 1) * .3); x.moveTo(px, y0); x.lineTo(px + side * cell * .28, y0 + (hs(i, b, 4) > .5 ? dy : -dy * .6)); }
      x.stroke();
    }
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  };

  /* a pointed gothic arch: an extruded frame of the given opening width / apex height, thickness and depth */
  ENV.archGeo = function (w, h, th, depth) {
    const hw = w / 2, sp = h * .55, k = h - sp, sh = new T.Shape();
    sh.moveTo(-hw - th, 0); sh.lineTo(-hw - th, sp); sh.bezierCurveTo(-hw - th, sp + k * .65, -(hw + th) * .25, h + th * 1.2 - k * .1, 0, h + th * 1.3); sh.bezierCurveTo((hw + th) * .25, h + th * 1.2 - k * .1, hw + th, sp + k * .65, hw + th, sp);
    sh.lineTo(hw + th, 0); sh.lineTo(hw, 0); sh.lineTo(hw, sp); sh.bezierCurveTo(hw, sp + k * .6, hw * .25, h - k * .1, 0, h); sh.bezierCurveTo(-hw * .25, h - k * .1, -hw, sp + k * .6, -hw, sp); sh.lineTo(-hw, 0); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelSize: .02, bevelThickness: .02, bevelSegments: 1, curveSegments: 10 }); g.translate(0, 0, -depth / 2); return chisel(g, .035, 3);
  };
  /* a pillar: plinth block, tapering chiselled shaft, a carved capital */
  ENV.pillar = function (mat, r, hgt, trim) {
    const g = new T.Group(), mk = (geo, y) => { const m = new T.Mesh(geo, mat); m.position.y = y; g.add(m); return m; };
    mk(chisel(new T.BoxGeometry(r * 2.7, r * .9, r * 2.7, 2, 1, 2), r * .22), r * .45); mk(chisel(new T.CylinderGeometry(r * .88, r, hgt, 10, 5), r * .16, 3), r * .9 + hgt / 2); mk(chisel(new T.CylinderGeometry(r * 1.45, r * .95, r * .7, 10, 1), r * .14), r * .9 + hgt + r * .3); mk(chisel(new T.BoxGeometry(r * 3, r * .5, r * 3, 2, 1, 2), r * .2), r * .9 + hgt + r * .85);
    if (trim) { const ring = new T.Mesh(new T.TorusGeometry(r * .94, r * .1, 6, 14), mat); ring.rotation.x = Math.PI / 2; ring.position.y = r * 1.4; g.add(ring); }
    return g;
  };

  /* ---------- the board ---------- */
  ENV.buildBoard = function (scene, S) {
    const board = new T.Group(); scene.add(board), runeMats = [];
    var runeMats; S.runeMats = runeMats = [];
    // tile textures: three variants of each colour so no two neighbours look stamped
    const wTex = [0, 1, 2].map(i => ENV.stoneTexture({ base: [226, 215, 190], seed: i + 1, scale: 85, contrast: .62, edge: .07, cracks: 2 + i, crack: 'rgba(60,46,32,.7)', grain: .07 })), bTex = [0, 1, 2].map(i => ENV.stoneTexture({ base: [40, 43, 54], seed: i + 11, scale: 70, contrast: .8, edge: .07, cracks: 2 + i, crack: 'rgba(150,158,176,.34)', grain: .06 }));
    const mw = wTex.map(t => new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: .1, roughness: .88, metalness: 0, color: '#bdb39f' })), mb = bTex.map(t => new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: .1, roughness: .5, metalness: .12, color: '#aab0c4' }));
    const tg = [0, 1, 2, 3].map(v => { const g = new T.BoxGeometry(.955, .12, .955, 6, 1, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), edge = Math.max(Math.abs(x), Math.abs(z)) / .4775; p.setXYZ(i, x + (hs(x * 40 + v, z * 40, 1) - .5) * .014 * edge, y + (y > 0 ? (vn(x * 5 + v * 3, z * 5, 2) - .5) * .014 + (edge > .93 ? -hs(x * 33, z * 33, v) * .02 * Math.max(0, vn(x * 3 + v, z * 3, 9) - .5) * 2 : 0) : 0), z + (hs(x * 40, z * 40 + v, 4) - .5) * .014 * edge); } g.computeVertexNormals(); return g; });
    const mortar = new T.Mesh(new T.BoxGeometry(8.1, .1, 8.1), new T.MeshStandardMaterial({ color: '#100e0b', roughness: 1 })); mortar.position.y = -.075; board.add(mortar);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const white = (c + r) % 2 === 1, m = new T.Mesh(tg[(c * 3 + r * 5) % 4], (white ? mw : mb)[(c + r * 2) % 3]); m.position.set(c - 3.5, -.06 + (hs(c, r, 1) - .5) * .012, 3.5 - r); m.rotation.set((hs(c, r, 2) - .5) * .006, (hs(c, r, 3) - .5) * .018, (hs(c, r, 4) - .5) * .006); m.receiveShadow = true; board.add(m);
    }
    // carved border: four strips, a rune band on the top face and one on the outer face, a stepped plinth below
    const stone = new T.MeshStandardMaterial({ map: ENV.stoneTexture({ base: [150, 144, 132], seed: 31, scale: 100, contrast: .7, edge: 0, cracks: 3, rep: 1 }).map, roughness: .92, color: '#cfc6b6' }), stoneD = new T.MeshStandardMaterial({ map: ENV.stoneTexture({ base: [92, 90, 90], seed: 37, scale: 110, contrast: .7, cracks: 5 }).map, roughness: .95, color: '#b4b0aa' });
    const rt = ENV.runeTexture(1024, 128, 3), runeM = () => { const m = new T.MeshBasicMaterial({ map: rt, color: hdr('#ffffff', 1), transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: .65 }); runeMats.push(m); return m; };
    const strips = [[0, 4.4, 9.5, .72, 0], [0, -4.4, 9.5, .72, Math.PI], [4.4, 0, 9.5, .72, -Math.PI / 2], [-4.4, 0, 9.5, .72, Math.PI / 2]];
    strips.forEach(([x, z, len, wd, rot]) => {
      const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = rot; board.add(g);
      const s = new T.Mesh(chisel(new T.BoxGeometry(len, .46, wd, 12, 1, 2), .018, 3), stone); s.position.y = -.12; s.receiveShadow = true; g.add(s);
      const top = new T.Mesh(new T.PlaneGeometry(len - 1.1, wd * .46), runeM()); top.rotation.x = -Math.PI / 2; top.position.set(0, .112, .02); top.renderOrder = 2; g.add(top);
      const face = new T.Mesh(new T.PlaneGeometry(len - .4, .26), runeM()); face.position.set(0, -.08, wd / 2 + .003); face.renderOrder = 2; g.add(face);
      const lip = new T.Mesh(chisel(new T.BoxGeometry(len, .06, .09, 12, 1, 1), .012), stoneD); lip.position.set(0, .12, -wd / 2 + .06); g.add(lip); const lip2 = lip.clone(); lip2.position.z = wd / 2 - .06; g.add(lip2);
    });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => { const b = new T.Mesh(chisel(new T.BoxGeometry(.95, .5, .95, 2, 1, 2), .05), stoneD); b.position.set(sx * 4.4, -.1, sz * 4.4); board.add(b); });
    [[10.3, .34, -.58], [11.2, .4, -.95], [12.4, .46, -1.3]].forEach(([w, h, y], i) => { const p = new T.Mesh(chisel(new T.BoxGeometry(w, h, w, 8, 1, 8), .04, 2.2, i), i % 2 ? stoneD : stone); p.position.y = y; p.receiveShadow = true; board.add(p); });
    // corner pillars and low gothic arches along the perimeter
    const archM = stoneD, ar = ENV.archGeo(2.6, 1.55, .26, .34);
    [[-5.55, -5.55], [5.55, -5.55], [-5.55, 5.55], [5.55, 5.55]].forEach(([x, z]) => { const p = ENV.pillar(stone, .27, 1.7, true); p.position.set(x, -.45, z); board.add(p); });
    [[0, -5.55, 0], [0, 5.55, 0], [-5.55, 0, Math.PI / 2], [5.55, 0, Math.PI / 2]].forEach(([x, z, ry], i) => { const a = new T.Mesh(ar, archM); a.position.set(x, -.45, z); a.rotation.y = ry; board.add(a); [-1.55, 1.55].forEach(o => { const q = ENV.pillar(stone, .17, 1.1, false); q.position.set(x + (ry ? 0 : o), -.45, z + (ry ? o : 0)); board.add(q); }); });
    const hl = new T.Group(); scene.add(hl); S.hlGroup = hl; return { board, hl };
  };

  /* ---------- torchlit inlays for selection / legal moves / captures ---------- */
  ENV.setHighlights = function (hl, list) {
    while (hl.children.length) { const o = hl.children[0]; hl.remove(o); o.traverse(m => { if (m.material) m.material.dispose(); if (m.geometry && m.userData.own) m.geometry.dispose(); }); }
    list.forEach(h => {
      const kind = h.kind || 'move', HC = ENV.hlCols, COL = HC ? HC.colors : { capture: '#ff2a1a', select: '#ffd98a', check: '#ff1e1e', last: '#c9a35a', move: '#ffb347' }, KK = HC ? HC.k : { capture: 2.3, select: 1.15, check: 2.6, last: .7, move: 1.8 }, col = COL[kind] || COL.move, k = KK[kind] || 1.8, g = new T.Group(); g.position.set(h.x, .006, h.z);
      const gl = new T.Mesh(new T.PlaneGeometry(.98, .98), new T.MeshBasicMaterial({ map: glowTex(), color: hdr(col, k * .55), transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false })); gl.rotation.x = -Math.PI / 2; gl.renderOrder = 6; g.add(gl);
      const base = hdr(col, k), bars = [[0, -.5, 1.06, .065], [0, .5, 1.06, .065], [-.5, 0, .065, 1.06], [.5, 0, .065, 1.06]].map(([x, z, w, d]) => { const b = new T.Mesh(new T.BoxGeometry(w, .014, d), new T.MeshBasicMaterial({ color: base.clone() })); b.position.set(x, -.02, z); b.renderOrder = 6; g.add(b); return b; });
      if (kind === 'capture') [[-.36, -.36], [.36, -.36], [-.36, .36], [.36, .36]].forEach(([x, z]) => { const d = new T.Mesh(new T.OctahedronGeometry(.045, 0), new T.MeshBasicMaterial({ color: base.clone() })); d.position.set(x, .03, z); d.scale.y = .7; g.add(d); bars.push(d); });
      g.userData = { a: h.a == null ? 1 : h.a, ph: rnd(0, 6), base, gl, bars, kind }; hl.add(g);
    });
  };
})();
