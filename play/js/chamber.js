/* Void Gambit - the subterranean stone chamber (VG.ENV.buildChamber / update): a stone-flagged floor fading into mist, a ring of ribbed columns joined by pointed arches,
   rough-hewn walls with high arched windows that drop cool moonlight shafts, standing stone torches and wall braziers with flickering firelight and rising embers.
   Near-field architecture lives in the main scene (so it orbits with the board and takes real fog and light); a dark fixed haze sits behind everything. */
(function () {
  const VG = window.VG, T = THREE, ENV = VG.ENV, rnd = ENV.rnd, hdr = ENV.hdr, TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const FOG = '#0d0e13';

  /* a standing stone torch (or a wall brazier): returns the pieces that flicker */
  function flame(parent, y, size) {
    const mk = (col, k, w, h, dy) => { const s = new T.Sprite(new T.SpriteMaterial({ map: ENV.glowTex(), color: hdr(col, k), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); s.position.y = y + dy * size; s.userData = { w: w * size, h: h * size, dy: dy * size, y0: y }; s.scale.set(s.userData.w, s.userData.h, 1); parent.add(s); return s; };
    return [mk('#ff6a12', 1.5, .62, 1.0, .12), mk('#ffa42a', 1.9, .42, .78, .1), mk('#fff0b8', 2.4, .2, .42, .04)];
  }
  const iron = () => new T.MeshStandardMaterial({ color: '#2a2b30', metalness: .85, roughness: .5 });
  function torch(parent, x, z, stone, light, o = {}) {
    const g = new T.Group(), ir = iron(), sc = o.scale || 1, wall = !!o.wall; g.position.set(x, o.y || 0, z); parent.add(g);
    let top = 0;
    if (wall) g.add(new T.Mesh(ENV.chisel(new T.BoxGeometry(.8, .6, .8, 2, 2, 2), .06), stone).translateY(-.38));
    else {
      g.add(new T.Mesh(ENV.chisel(new T.BoxGeometry(.5, .22, .5, 2, 1, 2), .05), stone).translateY(.11));
      const shaft = new T.Mesh(ENV.chisel(new T.CylinderGeometry(.11, .16, 1.55 * sc, 8, 4), .03, 3), stone); shaft.position.y = .22 + .775 * sc; g.add(shaft);
      top = .22 + 1.55 * sc; g.add(new T.Mesh(ENV.chisel(new T.CylinderGeometry(.24, .13, .16, 8, 1), .02), stone).translateY(top + .04));
    }
    const cage = new T.Group(); cage.position.y = top + .12; g.add(cage); const ring = new T.Mesh(new T.TorusGeometry(.2, .018, 6, 14), ir); ring.rotation.x = Math.PI / 2; ring.position.y = .2; cage.add(ring);
    for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, bar = new T.Mesh(new T.CylinderGeometry(.012, .012, .26, 4), ir); bar.position.set(Math.cos(a) * .17, .1, Math.sin(a) * .17); bar.rotation.set(Math.sin(a) * .22, 0, -Math.cos(a) * .22); cage.add(bar); }
    const coal = new T.Mesh(new T.SphereGeometry(.13, 8, 6), new T.MeshBasicMaterial({ color: hdr('#ff5a10', 1.6) })); coal.position.y = .06; coal.scale.y = .6; cage.add(coal);
    const fl = flame(cage, .3, 1), lt = light ? new T.PointLight('#ff9a3c', 2, 12, 1.5) : null, wy = (o.y || 0) + top + .5; if (lt) { lt.position.set(x, wy, z); parent.add(lt); }
    return { g, fl, lt, wp: new T.Vector3(x, wy, z), seed: rnd(0, 100), base: o.base || 2 };
  }

  ENV.buildChamber = function (scene, bgScene, bgCam, S) {
    const E = { torches: [], shafts: [] }; S.env = E;
    scene.fog = new T.FogExp2(FOG, .026);
    // dark fixed haze behind everything (rarely visible: only when the camera is dragged low)
    bgScene.background = new T.Color('#07080b'); bgScene.fog = null;
    const haze = new T.Sprite(new T.SpriteMaterial({ map: ENV.glowTex(), color: hdr('#ff8a3a', .22), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); haze.position.set(0, -6, -90); haze.scale.set(260, 70, 1); bgScene.add(haze); E.haze = haze;
    const dust = (() => { const n = 260, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set([rnd(-60, 60), rnd(-20, 40), rnd(-120, -30)], i * 3); const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3)); const m = new T.Points(g, new T.PointsMaterial({ size: 1.4, sizeAttenuation: false, map: ENV.glowTex(), color: hdr('#a8b4d8', .35), transparent: true, opacity: .45, depthWrite: false, blending: T.AdditiveBlending })); bgScene.add(m); return m; })();
    E.dust = dust;

    // materials
    const rock = new T.MeshStandardMaterial({ ...(t => ({ map: t.map, bumpMap: t.bump }))(ENV.stoneTexture({ base: [96, 98, 108], seed: 51, scale: 120, contrast: .8, cracks: 6, rep: 1 })), bumpScale: .12, roughness: .95, color: '#9a9eb0' });
    const wallM = new T.MeshStandardMaterial({ ...(t => ({ map: t.map, bumpMap: t.bump }))(ENV.stoneTexture({ base: [70, 68, 70], seed: 57, scale: 70, contrast: .95, cracks: 8, rep: 6 })), bumpScale: .5, roughness: 1, color: '#8c8a90', side: T.BackSide });
    const fl = ENV.stoneTexture({ base: [88, 88, 96], seed: 61, size: 512, scale: 110, contrast: .8, cracks: 14, flags: 4, rep: 11 });
    const floor = new T.Mesh(new T.CircleGeometry(60, 48), new T.MeshStandardMaterial({ map: fl.map, bumpMap: fl.bump, bumpScale: .5, roughness: .9, color: '#a6a8b6' })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.52; floor.receiveShadow = true; scene.add(floor);
    // the floor under the plinth is lower than the board; a dark pit ring hides the seam
    // rough-hewn wall: an inside-out drum, vertices pushed in and out
    const wg = new T.CylinderGeometry(36, 36, 30, 64, 10, true), wp = wg.attributes.position; for (let i = 0; i < wp.count; i++) { const x = wp.getX(i), y = wp.getY(i), z = wp.getZ(i), n = ENV.fbm(Math.atan2(z, x) * 5 + 3, y * .35) * 3.4 - 1.5; wp.setXYZ(i, x * (1 + n / 36), y, z * (1 + n / 36)); } wg.computeVertexNormals();
    const wall = new T.Mesh(wg, wallM); wall.position.y = 12; scene.add(wall);
    // ribbed columns joined by pointed arches
    const NCOL = 10, R = 22, colG = new T.Group(); scene.add(colG);
    const arch = ENV.archGeo(2 * R * Math.sin(Math.PI / NCOL) - 1.7, 6.5, .75, 1.3);
    for (let i = 0; i < NCOL; i++) {
      const a = i / NCOL * TAU, x = Math.sin(a) * R, z = Math.cos(a) * R, c = new T.Group(); c.position.set(x, -1.5, z); c.rotation.y = a; colG.add(c);
      const core = ENV.pillar(rock, 1.0, 11, true); c.add(core); for (let k = 0; k < 8; k++) { const ka = k / 8 * TAU, rib = new T.Mesh(ENV.chisel(new T.CylinderGeometry(.22, .26, 11.4, 6, 3), .05, 3), rock); rib.position.set(Math.cos(ka) * .98, 6.6, Math.sin(ka) * .98); c.add(rib); }
      const a2 = (i + .5) / NCOL * TAU, ax = Math.sin(a2) * R * Math.cos(Math.PI / NCOL), az = Math.cos(a2) * R * Math.cos(Math.PI / NCOL), am = new T.Mesh(arch, rock); am.position.set(ax, 11.3, az); am.rotation.y = a2 + Math.PI / 2; colG.add(am);
      const spandrel = new T.Mesh(ENV.chisel(new T.BoxGeometry(2 * R * Math.sin(Math.PI / NCOL) + .6, 5.5, 1.1, 6, 3, 1), .12), rock); spandrel.position.set(ax, 11.3 + 6.3, az); spandrel.rotation.y = a2 + Math.PI / 2; colG.add(spandrel);
    }
    // high arched windows in the wall and the moonlight shafts they drop on the board
    const winG = ENV.archGeo(2.6, 6.5, .5, .5), glowG = new T.ShapeGeometry((() => { const s = new T.Shape(); s.moveTo(-1.3, 0); s.lineTo(-1.3, 3.6); s.bezierCurveTo(-1.3, 5.2, -.3, 6.1, 0, 6.5); s.bezierCurveTo(.3, 6.1, 1.3, 5.2, 1.3, 3.6); s.lineTo(1.3, 0); s.closePath(); return s; })());
    const shaftMat = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false, uniforms: { uCol: { value: new T.Color('#8fb0ff') }, uK: { value: .22 } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; varying float vY; void main(){ vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=-mv.xyz; vY=position.y; gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform vec3 uCol; uniform float uK; varying vec3 vN; varying vec3 vV; varying float vY; void main(){ float f=pow(abs(dot(normalize(vN),normalize(vV))),1.8); float h=smoothstep(-22.,-2.,vY); gl_FragColor=vec4(uCol*uK*f*(.35+.65*h), f*uK*(.35+.65*h)); }' });
    [[-2.5, 15], [-.35, 14], [2.0, 16], [3.9, 14.5]].forEach(([ang, y], i) => {
      const wx = Math.sin(ang) * 34.5, wz = Math.cos(ang) * 34.5, w = new T.Group(); w.position.set(wx, y - 3, wz); w.rotation.y = ang + Math.PI; scene.add(w);
      w.add(new T.Mesh(winG, rock)); const glow = new T.Mesh(glowG, new T.MeshBasicMaterial({ color: hdr('#9db8ff', 1.1), fog: false })); glow.position.z = -.1; w.add(glow);
      const tgt = new T.Vector3(Math.sin(ang) * 2.2, -1.2, Math.cos(ang) * 2.2), src = new T.Vector3(wx, y + .5, wz), dir = tgt.clone().sub(src), L = dir.length(); dir.normalize();
      const cg = new T.CylinderGeometry(.9, 3.6, L, 18, 1, true); cg.translate(0, -L / 2, 0); const cone = new T.Mesh(cg, shaftMat); cone.position.copy(src); cone.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), dir); scene.add(cone); E.shafts.push(cone);
    });
    // wall braziers
    for (let i = 0; i < 12; i++) { const a = (i + .5) / 12 * TAU + .1; if (Math.abs(((a + Math.PI) % TAU) - Math.PI) < .0) continue; const t = torch(scene, Math.sin(a) * 34, Math.cos(a) * 34, rock, i % 3 === 0, { y: 3 + (i % 2) * 1.2, wall: true, base: 2.4 }); t.g.scale.setScalar(2); E.torches.push(t); }
    // tall standing stone torches around the board
    [[-2.45, 5.9, 0], [2.45, 5.9, 0], [-5.9, 2.45, 1], [5.9, 2.45, 1], [-5.9, -2.45, 1], [5.9, -2.45, 1], [-2.45, -5.9, 1], [2.45, -5.9, 1]].forEach(([x, z, lit]) => { const t = torch(scene, x, z, rock, !!lit, { y: -1.52, scale: 2.1 }); E.torches.push(t); });
    // embers and ash rising from the board torches
    const near = E.torches.filter(t => Math.hypot(t.wp.x, t.wp.z) < 8), NE = 220, NA = 120, mkP = (n, size, col, add) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new T.BufferAttribute(new Float32Array(n * 3), 3)); const m = new T.Points(g, new T.PointsMaterial({ size, map: ENV.glowTex(), vertexColors: true, transparent: true, depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, sizeAttenuation: true })); m.frustumCulled = false; scene.add(m); return m; };
    const emb = mkP(NE, .09, 0, true), ash = mkP(NA, .05, 0, false); E.parts = [];
    const reset = (p, ember) => { const t = near[Math.floor(Math.random() * near.length)]; p.x = t.wp.x + rnd(-.15, .15); p.y = t.wp.y + rnd(0, .3); p.z = t.wp.z + rnd(-.15, .15); p.vx = rnd(-.2, .2); p.vy = ember ? rnd(.5, 1.5) : rnd(.15, .5); p.vz = rnd(-.2, .2); p.life = p.max = ember ? rnd(1.4, 3.6) : rnd(3, 7); p.ph = rnd(0, 6); };
    for (let i = 0; i < NE; i++) { const p = {}; reset(p, true); p.life = rnd(0, p.max); E.parts.push({ p, ember: true, i }); } for (let i = 0; i < NA; i++) { const p = {}; reset(p, false); p.life = rnd(0, p.max); E.parts.push({ p, ember: false, i }); }
    E.emb = emb; E.ash = ash; E.reset = reset;

    // lighting: cool moonlight from the front-left, a second cool rim from the back window, warm torches (above), a dim stone-coloured fill
    const moon = new T.DirectionalLight('#9fb4ff', .85); moon.position.set(-6, 12, 6); scene.add(moon); E.moon = moon;
    const rim = new T.DirectionalLight('#6f90d8', .6); rim.position.set(7, 10, -9); scene.add(rim);
    scene.add(new T.HemisphereLight('#232a44', '#241812', .28));
  };

  /* per-frame: torch flicker (intensity + colour drift), flames, embers, shafts, rune glow, highlight inlays */
  ENV.update = function (S, dt, t) {
    const E = S.env; if (!E) return;
    let avg = 0; E.torches.forEach(tr => { const n = ENV.vn(t * 6 + tr.seed, tr.seed, 1) * .6 + ENV.vn(t * 15 + tr.seed, 0, 2) * .4, k = .72 + n * .6; avg += k;
      if (tr.lt) { tr.lt.intensity = tr.base * k * 1.25; tr.lt.color.setHSL(.075 + (n - .5) * .03, 1, .56 + (n - .5) * .1); }
      tr.fl.forEach((s, i) => { const w = ENV.vn(t * (11 + i * 4) + tr.seed, i, 3); s.scale.set(s.userData.w * (.85 + w * .35), s.userData.h * (.8 + w * .55), 1); s.position.x = (w - .5) * .05; }); });
    avg /= Math.max(1, E.torches.length); S.torchK = avg;
    E.shafts.forEach((c, i) => { c.material.uniforms.uK.value = .2 + .05 * Math.sin(t * .4 + i); });
    E.dust.rotation.y = t * .004; E.haze.material.opacity = .55 + .12 * avg;
    const pe = E.emb.geometry.attributes.position, ce = E.emb.geometry.attributes.color, pa = E.ash.geometry.attributes.position, ca = E.ash.geometry.attributes.color;
    E.parts.forEach(q => { const p = q.p; p.life -= dt; if (p.life <= 0) E.reset(p, q.ember); p.x += (p.vx + Math.sin(t * .8 + p.ph) * .12) * dt; p.y += p.vy * dt; p.z += (p.vz + Math.cos(t * .7 + p.ph) * .1) * dt; const f = Math.max(0, p.life / p.max);
      if (q.ember) { pe.setXYZ(q.i, p.x, p.y, p.z); const k = f * (.6 + .4 * Math.sin(t * 20 + p.ph)) * 2.2; ce.setXYZ(q.i, 1 * k, .5 * k, .14 * k); } else { pa.setXYZ(q.i, p.x, p.y, p.z); const k = Math.sin(f * Math.PI) * .28; ca.setXYZ(q.i, .7 * k, .66 * k, .6 * k); } });
    pe.needsUpdate = ce.needsUpdate = pa.needsUpdate = ca.needsUpdate = true;
    if (S.runeMats) S.runeMats.forEach(m => { m.opacity = .45 + .35 * avg * (.8 + .2 * Math.sin(t * 2)); });
    if (S.hlGroup) S.hlGroup.children.forEach(g => { const u = g.userData, f = (.78 + .22 * Math.sin(t * 8 + u.ph) + (ENV.vn(t * 9 + u.ph, 1, 4) - .5) * .35) * u.a * 1.2; u.gl.material.opacity = .42 * f; u.bars.forEach(b => b.material.color.copy(u.base).multiplyScalar(.55 + .6 * f)); });
  };
})();
