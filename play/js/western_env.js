/* Void Gambit - Theme 2 environment (VG.WENV): a dusty frontier showdown at sunset. A sandstone-and-timber chessboard on a plank stage, a rail fence, desert ground,
   cacti and boulders, a ring of far-off canyon mesas, a gradient sunset sky with a low sun, long raking shadows and drifting dust motes.
   Built once on first use; enter() / leave() swap it with the stone chamber without touching that code. */
(function () {
  const VG = window.VG, T = THREE, ENV = VG.ENV, rnd = ENV.rnd, hdr = ENV.hdr, TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const FOG = '#c5835a';
  let G = null, E = null, saved = null;

  /* ---------- procedural textures ---------- */
  function paint(size, fn, rep = 1, aniso = 4) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), id = x.createImageData(size, size), b = document.createElement('canvas'); b.width = b.height = size; const xb = b.getContext('2d'), ib = xb.createImageData(size, size);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const o = fn(i / size, j / size, i, j), k = (j * size + i) * 4; id.data[k] = clamp(o[0], 0, 255); id.data[k + 1] = clamp(o[1], 0, 255); id.data[k + 2] = clamp(o[2], 0, 255); id.data[k + 3] = 255; const h = clamp(o[3] == null ? 128 : o[3], 0, 255); ib.data[k] = ib.data[k + 1] = ib.data[k + 2] = h; ib.data[k + 3] = 255; }
    x.putImageData(id, 0, 0); xb.putImageData(ib, 0, 0);
    const map = new T.CanvasTexture(c), bump = new T.CanvasTexture(b); map.encoding = T.sRGBEncoding; [map, bump].forEach(t => { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = aniso; }); return { map, bump };
  }
  const n2 = (x, y, s = 0) => ENV.vn(x, y, s), f2 = (x, y, s = 0) => n2(x, y, s) * .55 + n2(x * 2.1, y * 2.1, s + 3) * .3 + n2(x * 4.4, y * 4.4, s + 7) * .15;
  const sandstone = seed => paint(256, (u, v, i, j) => { const band = Math.sin(v * 38 + f2(u * 3, v * 3, seed) * 5) * .5 + .5, m = .74 + .3 * f2(u * 7, v * 7, seed) + .06 * band + (ENV.hs(i, j, seed) - .5) * .08, crack = Math.pow(Math.max(0, 1 - Math.abs(f2(u * 5 + 2, v * 5, seed + 9) - .5) * 14), 2); return [226 * m - crack * 90, 190 * m - crack * 80, 138 * m - crack * 60, 120 + 90 * m - crack * 80]; });
  const timber = (seed, dark) => paint(256, (u, v, i, j) => { const plank = Math.floor(v * 4), pv = (v * 4) % 1, gap = pv < .035 || pv > .97 ? 1 : 0, g = f2(u * 1.4 + plank * 3.1, pv * 22, seed + plank) , knot = Math.pow(Math.max(0, 1 - Math.hypot((u - .5 - plank * .13) * 5, (pv - .5) * 9)), 3) * .5, m = (dark ? .5 : .75) + .55 * (g - .4) - knot * .25 - gap * .5 + (ENV.hs(i, j, seed) - .5) * .05; return [128 * m, 84 * m, 50 * m, 130 + 100 * (g - .4) - gap * 90]; });
  const sandGround = () => paint(512, (u, v, i, j) => { const rip = Math.sin((u * 1.0 + f2(u * 4, v * 4, 3) * .5) * 90) * .5 + .5, m = .72 + .22 * f2(u * 9, v * 9, 4) + .06 * rip + (ENV.hs(i, j, 5) - .5) * .06; return [212 * m, 164 * m, 108 * m, 110 + 70 * rip + 50 * f2(u * 9, v * 9, 4)]; }, 40);
  const strata = () => paint(128, (u, v) => { const b = Math.floor(v * 14 + f2(u * 2, v * 2, 5) * 2) % 3, m = .7 + .2 * f2(u * 8, v * 30, 6) + (b === 0 ? .1 : b === 1 ? -.06 : .0); return [150 * m, 66 * m, 44 * m, 128]; }, 3);

  /* ---------- the sunset sky (follows the camera, so it never parallaxes) ---------- */
  function sky(sun) {
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: sun.clone().normalize() }, uT: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'uniform vec3 uSun; uniform float uT; varying vec3 vD;\nfloat h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }\nfloat n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }\nvoid main(){ vec3 d=normalize(vD); float y=clamp(d.y,-.2,1.); vec3 hor=vec3(1.0,.62,.26), mid=vec3(.98,.36,.28), up=vec3(.52,.2,.42), top=vec3(.1,.07,.24);\n vec3 c=mix(hor,mid,smoothstep(0.,.14,y)); c=mix(c,up,smoothstep(.1,.42,y)); c=mix(c,top,smoothstep(.35,.95,y)); if(d.y<0.) c=mix(c,vec3(.55,.28,.18),clamp(-d.y*6.,0.,1.));\n float s=max(dot(d,normalize(uSun)),0.); c+=vec3(1.,.72,.38)*pow(s,10.)*.55+vec3(1.,.82,.5)*pow(s,80.)*1.2+vec3(3.2,2.4,1.5)*pow(s,2200.);\n vec2 q=d.xz/(d.y+.35)*2.2+vec2(uT*.01,0.); float cl=smoothstep(.5,.8,n(q*1.6)*.6+n(q*3.7)*.3+n(q*8.)*.1)*smoothstep(.02,.2,d.y)*(1.-smoothstep(.45,.8,d.y)); c=mix(c,mix(vec3(1.,.5,.3),vec3(.9,.35,.45),y*2.)*1.1,cl*.7);\n gl_FragColor=vec4(c,1.); }' });
    const s = new T.Mesh(new T.SphereGeometry(300, 32, 20), m); s.renderOrder = -20; s.frustumCulled = false; return s;
  }
  function envMap(rd, sun) {
    const es = new T.Scene(), g = new T.SphereGeometry(40, 24, 16), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 40; c.set(y > .3 ? '#6a3a70' : y > 0 ? '#ff9a50' : '#6a3c24'); col.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(col, 3)); es.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    const s = new T.Mesh(new T.PlaneGeometry(14, 10), new T.MeshBasicMaterial({ color: hdr('#ffc880', 6), side: T.DoubleSide })); s.position.copy(sun.clone().normalize().multiplyScalar(30)); s.lookAt(0, 0, 0); es.add(s);
    const pm = new T.PMREMGenerator(rd), tex = pm.fromScene(es, .03).texture; pm.dispose(); return tex;
  }

  /* ---------- the world ---------- */
  function build(ctx) {
    const scene = ctx.scene, S = ctx.S; G = new T.Group(); G.visible = false; scene.add(G); E = { sunDir: new T.Vector3(-9, 4.2, -13), dust: null, weed: null };
    const sandM = (() => { const t = sandGround(); return new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: .5, roughness: 1, color: '#d9b283' }); })();
    const ground = new T.Mesh(new T.CircleGeometry(150, 64), sandM); ground.rotation.x = -Math.PI / 2; ground.position.y = -1.52; ground.receiveShadow = true; G.add(ground);
    // board: sandstone and weathered timber tiles with a dark gap between
    const sw = [1, 2, 3].map(i => { const t = sandstone(i * 7); return new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: .08, roughness: .95, color: '#f1dcb2' }); }), tw = [1, 2, 3].map(i => { const t = timber(i * 11, true); return new T.MeshStandardMaterial({ map: t.map, bumpMap: t.bump, bumpScale: .12, roughness: .85, color: '#a98160' }); });
    const tg = [0, 1, 2, 3].map(v => { const g = new T.BoxGeometry(.955, .12, .955, 5, 1, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), edge = Math.max(Math.abs(x), Math.abs(z)) / .4775; p.setXYZ(i, x + (ENV.hs(x * 40 + v, z * 40, 1) - .5) * .012 * edge, y + (y > 0 ? (ENV.vn(x * 5 + v * 3, z * 5, 2) - .5) * .012 : 0), z + (ENV.hs(x * 40, z * 40 + v, 4) - .5) * .012 * edge); } g.computeVertexNormals(); return g; });
    const bd = new T.Group(); G.add(bd); const gap = new T.Mesh(new T.BoxGeometry(8.1, .1, 8.1), new T.MeshStandardMaterial({ color: '#2b180d', roughness: 1 })); gap.position.y = -.075; gap.receiveShadow = true; bd.add(gap);
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const light = (c + r) % 2 === 1, m = new T.Mesh(tg[(c * 3 + r * 5) % 4], (light ? sw : tw)[(c + r * 2) % 3]); m.position.set(c - 3.5, -.06 + (ENV.hs(c, r, 1) - .5) * .01, 3.5 - r); m.rotation.y = Math.floor(ENV.hs(c, r, 3) * 4) * Math.PI / 2 + (ENV.hs(c, r, 5) - .5) * .02; m.receiveShadow = true; bd.add(m); }
    // plank border, a stepped timber stage, iron studs
    const plank = timber(41, false), edgeM = new T.MeshStandardMaterial({ map: plank.map, bumpMap: plank.bump, bumpScale: .12, roughness: .9, color: '#b58a62' }), darkM = new T.MeshStandardMaterial({ map: timber(47, true).map, roughness: .95, color: '#8a6446' }), iron = new T.MeshStandardMaterial({ color: '#2a2724', metalness: .8, roughness: .5 });
    [[0, 4.4, 9.5, .72, 0], [0, -4.4, 9.5, .72, Math.PI], [4.4, 0, 9.5, .72, -Math.PI / 2], [-4.4, 0, 9.5, .72, Math.PI / 2]].forEach(([x, z, len, wd, rot]) => {
      const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = rot; bd.add(g); const s = new T.Mesh(new T.BoxGeometry(len, .46, wd, 1, 1, 1), edgeM); s.position.y = -.12; s.receiveShadow = true; s.castShadow = true; g.add(s);
      for (let i = -9; i <= 9; i++) { const st = new T.Mesh(new T.CylinderGeometry(.03, .03, .02, 8), iron); st.position.set(i * .5, .12, wd * .3); g.add(st); const st2 = st.clone(); st2.position.z = -wd * .3; g.add(st2); }
    });
    [[10.3, .34, -.58], [11.2, .4, -.95], [12.4, .46, -1.3]].forEach(([w, h, y], i) => { const p = new T.Mesh(new T.BoxGeometry(w, h, w), i % 2 ? darkM : edgeM); p.position.y = y; p.receiveShadow = true; p.castShadow = true; bd.add(p); });
    // low rail fence round the stage (posts every 2.2, two rails), kept low so nothing hides the board
    const post = (x, z, h = .95) => { const p = new T.Mesh(new T.BoxGeometry(.2, h, .2), darkM); p.position.set(x, -.3 + h / 2 - .05, z); p.castShadow = true; bd.add(p); const cap = new T.Mesh(new T.BoxGeometry(.26, .06, .26), edgeM); cap.position.set(x, -.3 + h - .02, z); bd.add(cap); };
    const rail = (x0, z0, x1, z1) => [.45, .72].forEach(y => { const L = Math.hypot(x1 - x0, z1 - z0), r = new T.Mesh(new T.BoxGeometry(L, .09, .07), edgeM); r.position.set((x0 + x1) / 2, -.3 + y - .05, (z0 + z1) / 2); r.rotation.y = -Math.atan2(z1 - z0, x1 - x0); r.castShadow = true; bd.add(r); });
    const F = 5.9, ps = [-F, -F / 3, F / 3, F]; ps.forEach(a => { [[a, F], [a, -F], [F, a], [-F, a]].forEach(([x, z]) => post(x, z)); }); [[-F, F, F, F], [-F, -F, F, -F], [-F, -F, -F, F], [F, -F, F, F]].forEach(a => rail(...a));

    // desert dressing: cacti, boulders, a dead stump; far canyon mesas
    const cactusM = new T.MeshStandardMaterial({ color: '#4d7a45', roughness: .9, flatShading: true }), rockM = new T.MeshStandardMaterial({ color: '#9a6a4c', roughness: 1, flatShading: true });
    const cactus = (x, z, s) => { const g = new T.Group(), trunk = new T.Mesh(new T.CylinderGeometry(.16 * s, .2 * s, 2.2 * s, 7), cactusM); trunk.position.y = 1.1 * s; g.add(trunk); [[-1, 1.0], [1, 1.35]].forEach(([sd, y]) => { const arm = new T.Group(); arm.position.set(sd * .17 * s, y * s, 0); const h = new T.Mesh(new T.CylinderGeometry(.09 * s, .1 * s, .55 * s, 6), cactusM); h.rotation.z = sd * Math.PI / 2; h.position.x = sd * .27 * s; arm.add(h); const v = new T.Mesh(new T.CylinderGeometry(.08 * s, .09 * s, .6 * s, 6), cactusM); v.position.set(sd * .52 * s, .27 * s, 0); arm.add(v); g.add(arm); }); g.position.set(x, -1.52, z); g.rotation.y = rnd(0, TAU); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); G.add(g); };
    [[-13, 9, 1.1], [15, 6, .9], [-9, -16, 1.3], [12, -13, 1], [-19, -3, .8], [20, -8, 1.2], [4, 20, .9], [-6, 18, 1.0], [25, 12, 1.1]].forEach(a => cactus(...a));
    for (let i = 0; i < 26; i++) { const a = rnd(0, TAU), r = rnd(11, 46), s = rnd(.35, 1.8), m = new T.Mesh(new T.DodecahedronGeometry(s, 0), rockM); m.position.set(Math.sin(a) * r, -1.52 + s * .3, Math.cos(a) * r); m.scale.set(rnd(.8, 1.5), rnd(.5, .9), rnd(.8, 1.5)); m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3)); m.castShadow = s > .9; G.add(m); }
    const st = strata(), mesaM = new T.MeshStandardMaterial({ map: st.map, roughness: 1, color: '#d27a5a', flatShading: true });
    for (let i = 0; i < 18; i++) { const a = i / 18 * TAU + rnd(-.1, .1), r = rnd(78, 118), w = rnd(12, 30), h = rnd(10, 34), g = new T.CylinderGeometry(w * rnd(.55, .8), w, h, 7 + Math.floor(rnd(0, 3)), 3), p = g.attributes.position; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); p.setXYZ(k, x * (1 + (ENV.hs(x, y, z) - .5) * .25), y, z * (1 + (ENV.hs(z, y, x) - .5) * .25)); } g.computeVertexNormals(); const m = new T.Mesh(g, mesaM); m.position.set(Math.sin(a) * r, -1.52 + h / 2 - 1, Math.cos(a) * r); m.rotation.y = rnd(0, TAU); G.add(m); }
    // tumbleweed rolling slowly across the far ground
    const weed = new T.Mesh(new T.IcosahedronGeometry(.55, 1), new T.MeshBasicMaterial({ color: '#8a6a3a', wireframe: true })); weed.position.set(-40, -1.0, -20); G.add(weed); E.weed = weed;
    // dust motes drifting in the low sun
    const nd = 260, dp = new Float32Array(nd * 3); for (let i = 0; i < nd; i++) dp.set([rnd(-14, 14), rnd(-1, 6), rnd(-14, 14)], i * 3); const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(dp, 3));
    E.dust = new T.Points(dg, new T.PointsMaterial({ size: .09, map: ENV.glowTex(), color: hdr('#ffd9a0', 1.1), transparent: true, opacity: .55, depthWrite: false, blending: T.AdditiveBlending })); E.dust.frustumCulled = false; G.add(E.dust);
    // sky and lights
    E.sky = sky(E.sunDir); G.add(E.sky);
    E.sun = new T.DirectionalLight('#ffb067', 2.5); E.sun.position.copy(E.sunDir.clone().multiplyScalar(1.4)); E.sun.castShadow = !!VG.theme.shadows; const sc = E.sun.shadow.camera; sc.left = sc.bottom = -8; sc.right = sc.top = 8; sc.near = 1; sc.far = 45; E.sun.shadow.mapSize.set(VG.theme.shadowSize, VG.theme.shadowSize); E.sun.shadow.bias = -.0006; E.sun.shadow.radius = 3; E.sun.target.position.set(0, 0, 0); G.add(E.sun, E.sun.target);
    E.fill = new T.DirectionalLight('#ff8a64', .85); E.fill.position.set(7, 6, 11); G.add(E.fill);
    E.hemi = new T.HemisphereLight('#7a5a8a', '#8a5a34', .5); G.add(E.hemi);
    E.env = envMap(ctx.renderer, E.sunDir);
    return G;
  }

  /* ---------- swap in / out ---------- */
  function enter(ctx) {
    if (!G) build(ctx); const sc = ctx.scene;
    saved = { fog: sc.fog, env: sc.environment, bg: ctx.bgScene.background, exp: ctx.S.grade.exposure.value, bloom: [ctx.S.grade.bloom.strength, ctx.S.grade.bloom.radius, ctx.S.grade.bloom.threshold], hl: ENV.hlCols };
    ctx.stoneObjs.forEach(o => { o.visible = false; }); const E0 = ctx.S.env; if (E0) { E0.haze.visible = false; E0.dust.visible = false; }
    G.visible = true; sc.fog = new T.FogExp2(FOG, .0095); sc.environment = E.env; ctx.bgScene.background = new T.Color('#2a1626');
    ctx.S.grade.exposure.value = 1.0; ctx.S.grade.bloom.strength = .5; ctx.S.grade.bloom.radius = .55; ctx.S.grade.bloom.threshold = 1.0;
    ENV.hlCols = { colors: { capture: '#ff2a60', select: '#fff0a8', check: '#ff2a2a', last: '#ffcf6a', move: '#2fe6ff' }, k: { capture: 2.3, select: 1.2, check: 2.6, last: .8, move: 1.7 } };
  }
  function leave(ctx) {
    if (!G || !saved) return; const sc = ctx.scene; G.visible = false; ctx.stoneObjs.forEach(o => { o.visible = true; }); const E0 = ctx.S.env; if (E0) { E0.haze.visible = true; E0.dust.visible = true; }
    sc.fog = saved.fog; sc.environment = saved.env; ctx.bgScene.background = saved.bg; ctx.S.grade.exposure.value = saved.exp; ctx.S.grade.bloom.strength = saved.bloom[0]; ctx.S.grade.bloom.radius = saved.bloom[1]; ctx.S.grade.bloom.threshold = saved.bloom[2]; ENV.hlCols = saved.hl;
  }
  function update(S, dt, t, camera) {
    if (!G || !G.visible) return;
    E.sky.position.copy(camera.position); E.sky.material.uniforms.uT.value = t;
    const p = E.dust.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i) + (.35 + Math.sin(t * .3 + i) * .12) * dt, y = p.getY(i) + Math.sin(t * .6 + i * 1.7) * .05 * dt, z = p.getZ(i) + Math.cos(t * .4 + i) * .1 * dt; if (x > 14) x = -14; p.setXYZ(i, x, y, z); } p.needsUpdate = true;
    const w = E.weed; w.position.x += dt * 1.6; w.position.z += dt * .5; w.rotation.z -= dt * 3; w.position.y = -1.0 + Math.abs(Math.sin(t * 3)) * .25; if (w.position.x > 60) { w.position.set(-60, -1, rnd(-40, 30)); }
    if (S.hlGroup) S.hlGroup.children.forEach(g => { const u = g.userData, f = (.78 + .22 * Math.sin(t * 8 + u.ph) + (ENV.vn(t * 9 + u.ph, 1, 4) - .5) * .35) * u.a * 1.2; u.gl.material.opacity = .42 * f; u.bars.forEach(b => b.material.color.copy(u.base).multiplyScalar(.55 + .6 * f)); });
  }
  VG.WENV = { enter, leave, update, get sun() { return E && E.sun; } };
})();
