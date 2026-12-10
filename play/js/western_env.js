/* Void Gambit - Theme 2 environment (VG.WENV): a dusty frontier showdown at sunset. A sandstone-and-timber chessboard on a plank stage, a rail fence, desert ground,
   cacti and boulders, a ring of far-off canyon mesas, a gradient sunset sky with a low sun, long raking shadows and drifting dust motes.
   Built once on first use; enter() / leave() swap it with the stone chamber without touching that code. */
(function () {
  const VG = window.VG, T = THREE, ENV = VG.ENV, rnd = ENV.rnd, hdr = ENV.hdr, TAU = Math.PI * 2, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), RT = VG.ThemeRuntime;
  const FOG = '#bd6a44';
  let G = null, E = null, saved = null, envRT = null;   // envRT = the PMREM render target behind E.env (disposed with the theme)   // E is created in build() (dystopia() / windFx() write into it)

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

  /* ---------- the dusk sky: a shader dome that follows the camera (drawn last, only where nothing else covers it: z = w puts it on the far plane, so the full-screen cloud shader never runs under geometry). NOTE camera.far is 200, so the dome radius must stay under it. A molten horizon under a sinking sun, banded clouds lit from below, first stars, a pale moon, and a far thunderhead that flickers silently ---------- */
  function sky(sun) {
    const sd = sun.clone().normalize(), a0 = Math.atan2(sd.x, sd.z), ang = (a, el) => new T.Vector3(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el));
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, uniforms: { uSun: { value: sd }, uMoon: { value: ang(a0 - 1.0, .62) }, uStorm: { value: ang(a0 + 1.9, .1) }, uT: { value: 0 }, uFlash: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }',
      fragmentShader: [
        'uniform vec3 uSun; uniform vec3 uMoon; uniform vec3 uStorm; uniform float uT; uniform float uFlash; varying vec3 vD;',
        'float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
        'float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }',
        'float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.02+vec2(3.1,1.7); a*=.5; } return s; }',
        'void main(){ vec3 d=normalize(vD); float y=clamp(d.y,-.2,1.); vec3 sn=normalize(uSun); vec2 hs=normalize(uSun.xz); vec2 hd=normalize(d.xz+vec2(1e-4)); float sd=dot(hd,hs)*.5+.5;',
        // gradient: ember-orange toward the sun, bruised plum away from it, indigo overhead
        ' vec3 hor=mix(vec3(.55,.24,.32),vec3(1.,.46,.16),pow(sd,1.6)), mid=mix(vec3(.34,.12,.34),vec3(.95,.24,.2),pow(sd,2.));',
        ' vec3 c=mix(hor,mid,smoothstep(0.,.16,y)); c=mix(c,vec3(.2,.08,.3),smoothstep(.08,.32,y)); c=mix(c,vec3(.03,.025,.09),smoothstep(.22,.75,y)); if(d.y<0.) c=mix(c,vec3(.45,.2,.16),clamp(-d.y*6.,0.,1.));',
        // stars, twinkling, only in the dark upper sky
        ' vec2 g=vec2(atan(d.z,d.x)*70.,asin(clamp(d.y,-1.,1.))*70.); vec2 gi=floor(g),gf=fract(g)-.5; float r=h(gi); vec2 off=(vec2(h(gi+3.7),h(gi+9.1))-.5)*.6; float st=step(.975,r)*smoothstep(.2,.0,length(gf-off))*(.55+.45*sin(uT*(1.3+r*3.)+r*50.));',
        ' c+=vec3(.85,.9,1.)*st*smoothstep(.22,.6,d.y)*(1.-.9*pow(sd,3.));',
        // the low sun: a hot disc, halo, and a glow band hugging the horizon
        ' float s=max(dot(d,sn),0.); c+=vec3(1.,.55,.22)*pow(s,6.)*.5+vec3(1.,.7,.35)*pow(s,40.)*.8+vec3(1.,.8,.5)*pow(s,300.)*1.4+vec3(3.4,2.3,1.2)*smoothstep(.9990,.9993,s)+vec3(1.,.5,.2)*exp(-pow(d.y*7.,2.))*pow(sd,3.)*.35;',
        // the moon, with faint maria
        ' float ms=dot(d,normalize(uMoon)); float mar=.8+.2*n(d.xz*40.+d.y*30.); c+=vec3(.95,.93,.86)*1.5*smoothstep(.99935,.9996,ms)*mar+vec3(.55,.6,.9)*pow(max(ms,0.),90.)*.25+vec3(.5,.55,.8)*pow(max(ms,0.),12.)*.04;',
        // banded clouds, lit from below by the sun (a second sample toward the sun fakes self-shadowing), thin cirrus higher up
        ' vec2 q=d.xz/(d.y+.28)*vec2(1.3,2.4)+vec2(uT*.006,0.); float cd=fbm(q*1.15), cs=fbm(q*1.15+hs*.09); float dens=smoothstep(.5,.72,cd)*smoothstep(.03,.2,d.y)*(1.-smoothstep(.55,.9,d.y)); float lit=clamp((cd-cs)*5.+.5,0.,1.);',
        ' vec3 under=mix(vec3(.16,.06,.2),vec3(1.,.42,.2)*1.25,lit*pow(sd,1.3)); under=mix(under,vec3(.3,.12,.34),(1.-pow(sd,1.3))*.6); c=mix(c,under,dens*.88);',
        ' vec2 q2=d.xz/(d.y+.5)*vec2(.8,5.)+vec2(uT*.003,0.); float ci=smoothstep(.55,.85,fbm(q2))*smoothstep(.15,.4,d.y)*(1.-smoothstep(.5,.85,d.y)); c+=vec3(.9,.35,.3)*ci*.28*pow(sd,1.5);',
        // the distant thunderhead: a dark bank on one horizon with silent lightning inside it
        ' float sm=smoothstep(.45,.95,dot(hd,normalize(uStorm.xz))); float ceil_=.12+.3*sm*(.6+.8*fbm(vec2(atan(d.z,d.x)*5.,uT*.01))); float bank=sm*(1.-smoothstep(ceil_-.06,ceil_,d.y)); vec3 bc=mix(vec3(.07,.04,.12),vec3(.28,.13,.2),fbm(d.xz*9.+d.y*4.+uT*.01));',
        ' bc+=vec3(.55,.6,1.)*uFlash*(.4+.9*fbm(d.xz*14.+uFlash)); c=mix(c,bc,bank*.92); c+=vec3(.12,.12,.22)*uFlash*sm;',
        ' gl_FragColor=vec4(c,1.); }'].join('\n') });
    const s = new T.Mesh(new T.SphereGeometry(150, 32, 20), m); s.renderOrder = 1000; s.frustumCulled = false; return s;
  }
  function envMap(rd, sun) {
    const es = new T.Scene(), g = new T.SphereGeometry(40, 24, 16), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 40; c.set(y > .3 ? '#6a3a70' : y > 0 ? '#ff9a50' : '#6a3c24'); col.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(col, 3)); es.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    const s = new T.Mesh(new T.PlaneGeometry(14, 10), new T.MeshBasicMaterial({ color: hdr('#ffc880', 6), side: T.DoubleSide })); s.position.copy(sun.clone().normalize().multiplyScalar(30)); s.lookAt(0, 0, 0); es.add(s);
    const pm = new T.PMREMGenerator(rd), rt = pm.fromScene(es, .03); pm.dispose(); es.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });   // the probe scene is throw-away
    envRT = rt; return rt.texture;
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
    canyon(G, sandM);   // the buttes, mesa rings, arch, hoodoos and dunes (replaces the old random mesa ring)
    camp(G);            // lanterns, barrels, crates, signpost, vultures
    dystopia(G);
    windFx(G);
    sunsetFx(G);
    // dust motes drifting in the low sun (they ride the arena wind)
    const nd = 260, dp = new Float32Array(nd * 3); for (let i = 0; i < nd; i++) dp.set([rnd(-14, 14), rnd(-1, 6), rnd(-14, 14)], i * 3); const dg = new T.BufferGeometry(); dg.setAttribute('position', new T.BufferAttribute(dp, 3));
    E.dust = new T.Points(dg, new T.PointsMaterial({ size: .09, map: ENV.glowTex(), color: hdr('#ffd9a0', 1.1), transparent: true, opacity: .55, depthWrite: false, blending: T.AdditiveBlending })); E.dust.frustumCulled = false; G.add(E.dust);
    // sky and lights
    E.sky = sky(E.sunDir); G.add(E.sky);
    E.sun = new T.DirectionalLight('#ffb067', 2.5); E.sun.position.copy(E.sunDir.clone().multiplyScalar(1.4)); /* the ONE shadow-casting light of the theme: a 1024 x 1024 directional map (every other light is shadowless) */
    if (RT) RT.configureSun(E.sun, { enabled: !!VG.theme.shadows, size: RT.profile.shadowSize, extent: 8, near: 1, far: 45 }); else { E.sun.castShadow = !!VG.theme.shadows; const sc = E.sun.shadow.camera; sc.left = sc.bottom = -8; sc.right = sc.top = 8; sc.near = 1; sc.far = 45; E.sun.shadow.mapSize.set(VG.theme.shadowSize, VG.theme.shadowSize); E.sun.shadow.bias = -.0006; E.sun.shadow.radius = 3; }
    E.sun.target.position.set(0, 0, 0); G.add(E.sun, E.sun.target);
    E.fill = new T.DirectionalLight('#ff8a64', .85); E.fill.position.set(7, 6, 11); G.add(E.fill);
    E.hemi = new T.HemisphereLight('#7a5a8a', '#8a5a34', .5); G.add(E.hemi);
    E.env = envMap(ctx.renderer, E.sunDir);
    // draw calls: the board tiles, studs, fence, rocks, cacti, ruins, derrick ... are static, so every mesh that shares a material is baked into ONE mesh (animated parts stay separate)
    E.sky.userData.noMerge = true;
    if (RT) E.merge = RT.mergeStatic(G, { exclude: [E.fanHead, E.sky].concat(E.weeds.map(w => w.g), E.vultures.map(v => v.g)) });
    return G;
  }

  /* ---------- the arena wind: ONE vector + gust curve shared by the sand, dust, tumbleweeds, windmill and every cloth / hair chain on the rigs ----------
     VG.WIND = { dir: unit world vector (x, z) the wind blows TOWARD, k: current strength (calm ~.15, gust peaks ~.45), gust: 0..1, on: 1 while Theme 2 is shown }
     Rigs read it in western_rigs.js (chainUpdate): each chain kind has a windG gain, so new batches only need to name their chains (cape_, hair_, scarf_ ...). */
  const WIND = VG.WIND = { dir: new T.Vector3(.86, 0, .5).normalize(), k: .15, gust: 0, on: 0 };
  function windStep(t) {
    const g = clamp(.5 + .5 * Math.sin(t * .41) * Math.sin(t * .157 + 1.3) + (ENV.vn(t * .35, 2, 11) - .5) * .5, 0, 1);   // slow rolling gust waves
    WIND.gust = g * g * (3 - 2 * g); WIND.k = .14 + .3 * WIND.gust + Math.sin(t * 2.7) * .012;
  }

  /* ---------- the dystopian frontier horizon: broken ruins, a windmill and a water tower, telegraph poles and rusted rails, cracked alkali flats, sunset haze ----------
     Everything sits well outside the fence (r > 14) so the board stays clean and readable. */
  function dystopia(G) {
    const GY = -1.52, rust = new T.MeshStandardMaterial({ color: '#6a3a26', roughness: .8, metalness: .45, flatShading: true }), oldWood = new T.MeshStandardMaterial({ color: '#5a4232', roughness: 1, flatShading: true }),
      adobe = new T.MeshStandardMaterial({ color: '#a8704f', roughness: 1, flatShading: true }), steel = new T.MeshStandardMaterial({ color: '#4a3a34', roughness: .6, metalness: .7 });
    const box = (w, h, d, m, x, y, z, ry = 0, rz = 0, rx = 0, par = G) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = false; par.add(o); return o; };
    // cracked alkali flats: pale salt pans with a crack network
    const cracks = paint(256, (u, v, i, j) => { const c = Math.pow(Math.max(0, 1 - Math.abs(f2(u * 6, v * 6, 21) - .5) * 18), 2) + Math.pow(Math.max(0, 1 - Math.abs(f2(u * 13 + 4, v * 13, 22) - .5) * 22), 2) * .6, m = .9 + .1 * f2(u * 20, v * 20, 23); return [236 * m - c * 120, 222 * m - c * 110, 198 * m - c * 95, 160 - c * 120]; }, 3);
    const saltM = new T.MeshStandardMaterial({ map: cracks.map, bumpMap: cracks.bump, bumpScale: .3, roughness: 1, color: '#d8b892', transparent: true, opacity: .62, polygonOffset: true, polygonOffsetFactor: -2 });
    [[-24, 10, 9], [22, 16, 11], [8, -26, 12], [-30, -18, 8], [34, -4, 10]].forEach(([x, z, r]) => { const m = new T.Mesh(new T.CircleGeometry(r, 28), saltM); m.rotation.x = -Math.PI / 2; m.position.set(x, GY + .012, z); m.scale.y = rnd(.6, 1); m.receiveShadow = true; G.add(m); });
    // windmill (farm pump): a lattice tower, a fan with broken blades that turns with the wind, a tail vane
    const wm = new T.Group(); wm.position.set(-27, GY, -31); G.add(wm); const TH = 9;
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => { const leg = box(.16, TH + .2, .16, oldWood, sx * .75, TH / 2, sz * .75, 0, -sx * .085, sz * .085, wm); });
    for (let k = 1; k < 5; k++) { const y = k * TH / 5, w = 1.5 * (1 - y / TH * .8); [0, 1, 2, 3].forEach(s => { const b = box(w * 1.05, .08, .08, oldWood, 0, y, 0, s * Math.PI / 2, (k + s) % 2 ? .5 : -.5, 0, wm); b.position.set(Math.sin(s * Math.PI / 2) * w / 2, y, Math.cos(s * Math.PI / 2) * w / 2); }); }
    const head = new T.Group(); head.position.y = TH + .3; wm.add(head); box(.5, .4, 1.2, rust, 0, 0, 0, 0, 0, 0, head); box(.06, 1.4, 2.4, rust, 0, .2, -1.8, 0, 0, 0, head);   // gearbox + tail vane
    const fan = new T.Group(); fan.position.z = .75; head.add(fan); for (let b = 0; b < 14; b++) { if (b === 3 || b === 4 || b === 10) continue; const bl = box(.28, 1.9, .03, rust, 0, 0, 0, 0, 0, 0, fan); const a = b / 14 * TAU; bl.position.set(Math.sin(a) * 1.25, Math.cos(a) * 1.25, 0); bl.rotation.set(0, .35, -a); }
    const hub = new T.Mesh(new T.CylinderGeometry(.22, .22, .2, 10), steel); hub.rotation.x = Math.PI / 2; fan.add(hub); E.fan = fan; E.fanHead = head;
    // rusted water tower, sagging on its legs
    const wt = new T.Group(); wt.position.set(25, GY, -27); wt.rotation.z = .05; G.add(wt);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => box(.22, 7, .22, oldWood, sx * 1.5, 3.5, sz * 1.5, 0, -sx * .04, sz * .04, wt)); [2.2, 4.6].forEach(y => [0, 1].forEach(s => box(3.4, .1, .1, oldWood, 0, y, 0, s * Math.PI / 2, 0, 0, wt).position.set(s ? 0 : 0, y, 0)));
    const tank = new T.Mesh(new T.CylinderGeometry(2.3, 2.3, 2.8, 16, 3), rust); tank.position.y = 8.4; wt.add(tank); const roof = new T.Mesh(new T.ConeGeometry(2.5, 1.2, 16), steel); roof.position.y = 10.4; roof.rotation.z = .12; wt.add(roof);
    for (let k = 0; k < 4; k++) { const hoop = new T.Mesh(new T.TorusGeometry(2.33, .05, 4, 24), steel); hoop.rotation.x = Math.PI / 2; hoop.position.y = 7.2 + k * .8; wt.add(hoop); }
    // telegraph line: leaning poles with crossarms and sagging wires (one pole snapped)
    const poles = []; for (let i = -6; i <= 6; i++) { const x = i * 9 + rnd(-.6, .6), z = 30 + i * 1.2, broken = i === 2, h = broken ? 3.2 : 7.5, p = new T.Group(); p.position.set(x, GY, z); p.rotation.set(rnd(-.04, .04), 0, broken ? .5 : rnd(-.06, .06)); G.add(p);
      box(.24, h, .24, oldWood, 0, h / 2, 0, 0, 0, 0, p); if (!broken) { box(2.2, .14, .14, oldWood, 0, h - .5, 0, .13, 0, 0, p); p.updateMatrixWorld(true); poles.push([-.9, 0, .9].map(o => new T.Vector3(o, h - .42, 0).applyMatrix4(p.matrixWorld))); } else poles.push(null); }
    const wireM = new T.LineBasicMaterial({ color: '#2a1a18', transparent: true, opacity: .75 });
    for (let i = 0; i + 1 < poles.length; i++) { const a = poles[i], b = poles[i + 1]; if (!a || !b) continue; for (let w = 0; w < 3; w++) { const pts = []; for (let s = 0; s <= 12; s++) { const k = s / 12, q = a[w].clone().lerp(b[w], k); q.y -= Math.sin(k * Math.PI) * .9; pts.push(q); } G.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), wireM)); } }
    // rusted rail track crossing the flats, with a buckled gap
    const sleepers = new T.InstancedMesh(new T.BoxGeometry(.3, .12, 2.4), oldWood, 110), dm = new T.Object3D(); let n = 0;
    for (let i = 0; i < 110; i++) { const x = -66 + i * 1.2; if (x > 8 && x < 12) continue; dm.position.set(x, GY + .05, 22 + Math.sin(x * .03) * 1.5); dm.rotation.set(0, rnd(-.08, .08), 0); dm.updateMatrix(); sleepers.setMatrixAt(n++, dm.matrix); } sleepers.count = n; G.add(sleepers);
    [-.72, .72].forEach(o => { [[-66, 8], [12, 66]].forEach(([x0, x1]) => { const pts = []; for (let x = x0; x <= x1; x += 2) pts.push(new T.Vector3(x, GY + .14, 22 + Math.sin(x * .03) * 1.5 + o)); const c = new T.CatmullRomCurve3(pts); const r = new T.Mesh(new T.TubeGeometry(c, Math.floor((x1 - x0) / 2), .06, 4), rust); G.add(r); }); });
    box(4.2, .12, .12, rust, 10, GY + .35, 21.5, .3, .25);   // a buckled rail lifted out of the gap
    // broken frontier ruins: adobe walls with jagged tops, a collapsed shack frame
    const wall = (x, z, len, h, ry) => { const g = new T.Group(); g.position.set(x, GY, z); g.rotation.y = ry; G.add(g); const seg = 8; for (let s = 0; s < seg; s++) { const hh = h * (.35 + .65 * Math.abs(Math.sin(s * 1.7 + x))) * (s === 3 ? .2 : 1); box(len / seg + .02, hh, .55, adobe, -len / 2 + (s + .5) * len / seg, hh / 2, 0, 0, 0, 0, g); } box(.9, .9, .2, oldWood, 0, h * .45, .3, 0, .1, 0, g); };
    wall(-17, 15, 7, 3.2, .4); wall(-21, 19, 5, 2.4, 1.9); wall(18, -16, 8, 3.6, -.3); wall(-14, -21, 6, 2.2, 2.6); wall(30, 9, 6, 2.8, 1.2);
    const shack = new T.Group(); shack.position.set(17, GY, 19); shack.rotation.y = -.6; G.add(shack); [[-1.6, -1.2, 3], [1.6, -1.2, 2.4], [-1.6, 1.2, 2.8], [1.6, 1.2, 1.2]].forEach(([x, z, h]) => box(.18, h, .18, oldWood, x, h / 2, z, 0, rnd(-.12, .12), 0, shack));
    box(3.6, .16, .16, oldWood, 0, 2.6, -1.2, 0, -.18, 0, shack); box(3.4, .14, 2.8, oldWood, .3, 1.6, .2, 0, -.45, .2, shack);   // a fallen roof slab
    // sunset haze band low on the horizon (keeps the far ring soft and warm without touching the board)
    const hc = document.createElement('canvas'); hc.width = 4; hc.height = 128; const hx = hc.getContext('2d'), gr = hx.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, 'rgba(255,170,110,0)'); gr.addColorStop(.6, 'rgba(255,160,100,.35)'); gr.addColorStop(1, 'rgba(240,140,90,.0)'); hx.fillStyle = gr; hx.fillRect(0, 0, 4, 128);
    const haze = new T.Mesh(new T.CylinderGeometry(64, 64, 16, 48, 1, true), new T.MeshBasicMaterial({ map: new T.CanvasTexture(hc), transparent: true, depthWrite: false, side: T.BackSide, fog: false })); haze.position.y = GY + 5; G.add(haze);
  }

  /* ---------- the canyon backdrop: a hero trio of buttes with the sun sinking in the notch between them, three hazy rings of layered mesas, hoodoo spires, a natural arch, dunes ---------- */
  function butte(w, h, tiers, seed) {   // a stepped sandstone butte: a talus skirt, tiered cliffs with ledges, a flat cap
    const pts = [new T.Vector2(w * 1.55, 0), new T.Vector2(w * 1.12, h * .16), new T.Vector2(w * 1.02, h * .3)];
    for (let i = 0; i < tiers; i++) { const y0 = h * (.3 + .66 * i / tiers), y1 = h * (.3 + .66 * (i + 1) / tiers) - h * .012, r = w * (1 - .07 * i); pts.push(new T.Vector2(r, y0 + h * .01), new T.Vector2(r * .97, y1), new T.Vector2(r * .9, y1 + h * .012)); }
    pts.push(new T.Vector2(pts[pts.length - 1].x * .92, h * .99), new T.Vector2(.001, h));
    const g = new T.LatheGeometry(pts, 11), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), j = 1 + (ENV.hs(x * .3 + seed, y * .5, z * .3) - .5) * .3; p.setXYZ(k, x * j, y, z * j); }
    g.computeVertexNormals(); return g;
  }
  function canyon(G, sandM) {
    const GY = -1.52, st = strata(), a0 = Math.atan2(E.sunDir.x, E.sunDir.z);
    const mk = (col, em) => new T.MeshStandardMaterial({ map: st.map, roughness: 1, color: col, emissive: em, flatShading: true });
    const far = mk('#a06a82', '#2c1236'), mid = mk('#7c424f', '#220e1e'), near = mk('#4e2434', '#150815');   // hazier and paler with distance; the near row is almost a silhouette against the sun
    const put = (g, m, az, r, sx = 1, sz = 1) => { const o = new T.Mesh(g, m); o.position.set(Math.sin(az) * r, GY - 1, Math.cos(az) * r); o.scale.set(sx, 1, sz); o.rotation.y = rnd(0, TAU); G.add(o); return o; };
    // the hero trio: a broad mesa, a slim totem spire and a wide butte, the sun setting in the gap between them
    put(butte(10, 50, 5, 1), mid, a0 - .22, 96); put(butte(4.6, 64, 6, 2), mid, a0 - .1, 104, 1, 1); put(butte(12, 34, 3, 3), mid, a0 + .16, 90, 1.2, .9);
    put(butte(7, 28, 3, 4), near, a0 + .46, 78); put(butte(6, 38, 4, 5), near, a0 - .46, 80);
    // rings of mesas, paler and hazier with distance
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + rnd(-.12, .12); put(butte(rnd(12, 26), rnd(20, 42), 3 + (i % 3), 10 + i), far, a, rnd(128, 150), rnd(.9, 1.5), rnd(.8, 1.2)); }
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU + rnd(-.15, .15); put(butte(rnd(7, 15), rnd(14, 34), 2 + (i % 3), 30 + i), mid, a, rnd(100, 120), rnd(.9, 1.4)); }
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + rnd(-.2, .2); put(butte(rnd(4, 9), rnd(8, 22), 2 + (i % 2), 50 + i), near, a, rnd(68, 88), rnd(.9, 1.3)); }
    // a natural stone arch on the far side of the stage
    const arch = new T.Mesh(new T.TorusGeometry(12, 3.4, 8, 18, Math.PI), mid); arch.position.set(Math.sin(a0 + 2.2) * 84, GY - 1.4, Math.cos(a0 + 2.2) * 84); arch.rotation.y = a0 + 2.2; arch.scale.z = 2.4; G.add(arch);
    // hoodoo spires: a narrow stack with a wide cap, scattered at mid range
    const hood = new T.MeshStandardMaterial({ map: st.map, roughness: 1, color: '#9a5a48', emissive: '#240e14', flatShading: true });
    for (let i = 0; i < 12; i++) {
      const a = rnd(0, TAU), r = rnd(30, 56), s = rnd(.8, 1.7), g = new T.Group(); g.position.set(Math.sin(a) * r, GY, Math.cos(a) * r); g.rotation.y = rnd(0, TAU);
      [[1.5, 1.8, 2.0, 0], [1.0, 1.2, 1.7, 2.0], [1.3, 1.5, 1.4, 3.6], [2.0, 1.4, .8, 4.7]].forEach(([rb, rt, hh, y]) => { const c = new T.Mesh(new T.CylinderGeometry(rt * s, rb * s, hh * s * 1.3, 8, 1), hood); c.position.y = (y + hh / 2) * s * 1.3; c.rotation.y = rnd(0, TAU); g.add(c); });
      G.add(g);
    }
    // dunes: low wind-carved sand swells that break up the flat floor
    for (let i = 0; i < 16; i++) { const a = rnd(0, TAU), r = rnd(16, 48), d = new T.Mesh(new T.SphereGeometry(1, 16, 8), sandM); d.position.set(Math.sin(a) * r, GY - .05, Math.cos(a) * r); d.scale.set(rnd(5, 12), rnd(.5, 1.3), rnd(4, 8)); d.rotation.y = rnd(0, TAU); d.receiveShadow = true; G.add(d); }
  }

  /* ---------- the camp round the stage: hanging lanterns on the fence, barrels, crates, hay, a wagon wheel, a hitching rail, a signpost; and vultures circling high above ---------- */
  function camp(G) {
    const GY = -1.52, F = 5.9, wood = new T.MeshStandardMaterial({ color: '#6a4528', roughness: .9, flatShading: true }), iron = new T.MeshStandardMaterial({ color: '#2a2724', metalness: .8, roughness: .5 }), hay = new T.MeshStandardMaterial({ color: '#c8a24c', roughness: 1, flatShading: true });
    const add = (geo, mat, x, y, z, ry = 0, rz = 0, rx = 0, par = G) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; o.receiveShadow = true; par.add(o); return o; };
    // lanterns on the corner posts and four mid posts: a glowing glass box, a little roof, and a flickering halo sprite
    const lanM = new T.MeshBasicMaterial({ color: hdr('#ff8a30', 1.7) }), glowM = new T.SpriteMaterial({ map: ENV.glowTex(), color: hdr('#ff9a40', 1.5), transparent: true, opacity: .8, depthWrite: false, blending: T.AdditiveBlending, fog: false });
    E.lanterns = [];
    [[F, F], [F, -F], [-F, F], [-F, -F], [F / 3, F], [-F / 3, -F], [F, -F / 3], [-F, F / 3]].forEach(([x, z], i) => {
      add(new T.BoxGeometry(.13, .19, .13), lanM, x, .78, z); add(new T.ConeGeometry(.1, .08, 4), iron, x, .92, z, Math.PI / 4); add(new T.BoxGeometry(.15, .03, .15), iron, x, .67, z);
      const s = new T.Sprite(glowM.clone()); s.position.set(x, .78, z); s.scale.setScalar(1.15); G.add(s); E.lanterns.push({ s, ph: i * 1.7 });
    });
    // barrels (banded), crates, hay bales, a wagon wheel, a hitching rail: all low, all outside the fence, nothing near the board
    const barrel = (x, z, s = 1) => { add(new T.CylinderGeometry(.3 * s, .3 * s, .85 * s, 12), wood, x, GY + .42 * s + .02, z); [-.27, .27].forEach(o => add(new T.TorusGeometry(.31 * s, .022, 4, 16), iron, x, GY + (.42 + o) * s + .02, z, 0, 0, Math.PI / 2)); };
    [[-8.6, 7.1], [-9.2, 6.1], [-8.0, 6.0]].forEach(([x, z], i) => barrel(x, z, i === 1 ? .9 : 1));
    const crate = (x, y, z, ry) => add(new T.BoxGeometry(.8, .8, .8), wood, x, GY + y + .4, z, ry);
    crate(8.8, 0, -7.4, .2); crate(9.7, 0, -7.0, -.15); crate(9.2, .8, -7.3, .5); crate(8.4, 0, -8.5, .9);
    [[-8.3, -7.6, 0], [-7.4, -8.2, .5]].forEach(([x, z, ry]) => add(new T.CylinderGeometry(.46, .46, .9, 14), hay, x, GY + .46, z, ry, Math.PI / 2));
    const wheel = new T.Group(); wheel.position.set(9.6, GY + .62, -6.0); wheel.rotation.set(.1, .6, .22); G.add(wheel);
    add(new T.TorusGeometry(.6, .05, 6, 20), wood, 0, 0, 0, 0, 0, 0, wheel); [0, 1, 2, 3].forEach(k => add(new T.BoxGeometry(1.2, .06, .06), wood, 0, 0, 0, 0, k * Math.PI / 4, 0, wheel)); add(new T.CylinderGeometry(.1, .1, .14, 8), iron, 0, 0, 0, 0, 0, Math.PI / 2, wheel);
    add(new T.BoxGeometry(.16, 1.1, .16), wood, -7.4, GY + .55, -9.4); add(new T.BoxGeometry(.16, 1.1, .16), wood, -9.2, GY + .55, -9.0); add(new T.BoxGeometry(2.1, .1, .1), wood, -8.3, GY + .95, -9.2, .22);
    // a crooked signpost
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 96; const sx = sc.getContext('2d'); sx.fillStyle = '#7a5230'; sx.fillRect(0, 0, 256, 96);
    for (let i = 0; i < 60; i++) { sx.fillStyle = 'rgba(40,20,8,' + (.05 + Math.random() * .12) + ')'; sx.fillRect(0, Math.random() * 96, 256, 1 + Math.random() * 2); }
    sx.strokeStyle = '#2a170a'; sx.lineWidth = 6; sx.strokeRect(5, 5, 246, 86); sx.fillStyle = '#26150a'; sx.font = '900 40px Impact, "Arial Black", sans-serif'; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillText('SHOWDOWN', 128, 52);
    const sTex = new T.CanvasTexture(sc); sTex.encoding = T.sRGBEncoding; sTex.anisotropy = 4;
    const sign = new T.Group(); sign.position.set(9.0, GY, 7.4); sign.rotation.y = .5; G.add(sign); add(new T.BoxGeometry(.14, 1.7, .14), wood, 0, .85, 0, 0, .05, 0, sign); add(new T.BoxGeometry(1.25, .48, .06), new T.MeshStandardMaterial({ map: sTex, roughness: .9 }), .15, 1.38, 0, 0, -.05, 0, sign);
    // vultures riding the thermals: black silhouettes (a body and two flapping wings) circling at different heights
    const wg = new T.BufferGeometry(); wg.setAttribute('position', new T.BufferAttribute(new Float32Array([0, 0, .22, 1.2, .12, .1, 1.0, .05, -.18, 0, 0, .22, 1.0, .05, -.18, 0, 0, -.22]), 3)); wg.computeVertexNormals();
    const bm = new T.MeshBasicMaterial({ color: '#160c16', side: T.DoubleSide, fog: false }); E.vultures = [];
    for (let i = 0; i < 6; i++) {
      const g = new T.Group(), body = new T.Mesh(new T.ConeGeometry(.12, .55, 5), bm); body.rotation.x = Math.PI / 2; g.add(body); const wr = new T.Mesh(wg, bm), wl = new T.Mesh(wg, bm); wl.scale.x = -1; g.add(wr, wl); g.scale.setScalar(rnd(1.5, 2.3)); G.add(g);
      E.vultures.push({ g, wr, wl, cx: rnd(-12, 12), cz: rnd(-12, 12), R: rnd(15, 34), y: rnd(12, 24), a: rnd(0, TAU), w: rnd(.07, .13) * (i % 2 ? 1 : -1), ph: rnd(0, 6) });
    }
  }
  const REDUCED = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  function campStep(dt, t) {
    E.lanterns.forEach(l => { const f = .9 + .1 * Math.sin(t * 9 + l.ph) + .06 * Math.sin(t * 23 + l.ph * 2) + (ENV.vn(t * 3 + l.ph, 4, 8) - .5) * .12; l.s.scale.setScalar(1.15 * f); l.s.material.opacity = .62 + .3 * f; });
    E.vultures.forEach(v => { v.a += dt * v.w; v.g.position.set(v.cx + Math.sin(v.a) * v.R, v.y + Math.sin(t * .3 + v.ph) * 1.2, v.cz + Math.cos(v.a) * v.R); v.g.rotation.y = Math.atan2(Math.cos(v.a) * v.w, -Math.sin(v.a) * v.w); v.g.rotation.z = v.w > 0 ? -.18 : .18; const fl = Math.sin(t * 1.6 + v.ph) * .22 + Math.sin(t * .5 + v.ph * 2) * .1; v.wr.rotation.z = fl; v.wl.rotation.z = -fl; });
    // distant, silent heat-lightning inside the thunderhead: a soft double pulse every 8-17 s (off for reduced motion)
    const B = E.bolt || (E.bolt = { next: t + 5, t0: -99 }); if (t > B.next) { B.t0 = t; B.next = t + 8 + Math.random() * 9; }
    const k = t - B.t0, fl = REDUCED || k > 1.2 ? 0 : Math.max(0, (Math.sin(k * 26) * .5 + .5) * Math.exp(-k * 4.2) * (k < .55 ? 1 : .35)) * .8;
    E.sky.material.uniforms.uFlash.value = fl; E.hemi.intensity = .5 + .2 * fl;
  }

  /* ---------- wind FX: drifting sand streaks, low dust swirls at the stage edges, rolling tumbleweeds ---------- */
  function windFx(G) {
    // sand streaks skimming the ground outside the stage, aligned with the wind
    const NS = 160, sp = new Float32Array(NS * 6), meta = []; for (let i = 0; i < NS; i++) { meta.push({ r: rnd(7.5, 34), a: rnd(0, TAU), y: -1.5 + rnd(0, .25), L: rnd(.5, 1.6), v: rnd(.8, 1.3) }); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(sp, 3));
    E.streaks = new T.LineSegments(sg, new T.LineBasicMaterial({ color: '#f6d9a8', transparent: true, opacity: .3, depthWrite: false })); E.streaks.frustumCulled = false; E.streakMeta = meta; G.add(E.streaks);
    meta.forEach(m => { m.x = Math.sin(m.a) * m.r; m.z = Math.cos(m.a) * m.r; });
    // dust swirls: little eddies kicked up along the stage edge on the lee side
    const NW = 4 * 50, wp = new Float32Array(NW * 3), wmeta = []; for (let s = 0; s < 4; s++) for (let i = 0; i < 50; i++) wmeta.push({ s, ph: rnd(0, 1), sp: rnd(.6, 1.2), a0: rnd(0, TAU) });
    const wg = new T.BufferGeometry(); wg.setAttribute('position', new T.BufferAttribute(wp, 3));
    E.swirl = new T.Points(wg, new T.PointsMaterial({ size: .16, map: ENV.glowTex(), color: hdr('#e8b880', .9), transparent: true, opacity: .45, depthWrite: false })); E.swirl.frustumCulled = false; E.swirlMeta = wmeta; G.add(E.swirl);
    E.swirlC = [[6.6, -2.5], [-2, 6.6], [3, -6.6], [-6.6, 3]].map(([x, z]) => new T.Vector3(x, -.3, z));
    // tumbleweeds: tangled two-shell balls that roll along the wind and bounce
    const weedM = new T.MeshBasicMaterial({ color: '#7d5f36', wireframe: true }), weedM2 = new T.MeshBasicMaterial({ color: '#a08050', wireframe: true });
    E.weeds = [0, 1, 2].map(i => { const g = new T.Group(), r = rnd(.38, .62); g.add(new T.Mesh(new T.IcosahedronGeometry(r, 1), weedM)); const inner = new T.Mesh(new T.IcosahedronGeometry(r * .75, 2), weedM2); inner.rotation.set(1, 2, 3); g.add(inner); G.add(g); return { g, r, lane: [9, -13, 22][i], s: -40 - i * 25, ph: rnd(0, 6) }; });
  }

  /* ---------- sunset upgrade: dust on the board, god-rays, heat haze + embers, ground-hugging sand, a broken skyline, an extra rim light ---------- */
  function alphaTex(size, fn, rep = 1) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), id = x.createImageData(size, size);
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const o = fn(i / size, j / size), k = (j * size + i) * 4; id.data[k] = o[0]; id.data[k + 1] = o[1]; id.data[k + 2] = o[2]; id.data[k + 3] = clamp(o[3], 0, 255); }
    x.putImageData(id, 0, 0); const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = 4; return t;
  }
  function sunsetFx(G) {
    const GY = -1.52, sunN = E.sunDir.clone().normalize(), WD0 = VG.WIND.dir;
    // 1. a thin film of wind-rippled sand over the board, heavier toward the edges and corners, plus little drifts banked against the plank border
    const film = alphaTex(512, (u, v) => { const e = Math.max(Math.abs(u - .5), Math.abs(v - .5)) * 2, rip = Math.sin((u * WD0.x + v * WD0.z) * 140 + f2(u * 4, v * 4, 33) * 7) * .5 + .5, a = clamp((e - .55) * 2.3, 0, 1) * .5 + (f2(u * 5, v * 5, 34) - .5) * .5 + .13; return [226, 188, 132, 255 * clamp(a * (.55 + .45 * rip) * .62, 0, .5)]; });
    const fm = new T.Mesh(new T.PlaneGeometry(8.0, 8.0), new T.MeshStandardMaterial({ map: film, transparent: true, depthWrite: false, roughness: 1, color: '#ffffff', polygonOffset: true, polygonOffsetFactor: -3 })); fm.rotation.x = -Math.PI / 2; fm.position.y = .004; fm.receiveShadow = true; fm.renderOrder = 2; G.add(fm);
    const driftM = new T.MeshStandardMaterial({ color: '#d9b283', roughness: 1 });
    for (let i = 0; i < 34; i++) { const side = i % 4, s = rnd(.25, .8), a = rnd(-3.6, 3.6), d = new T.Mesh(new T.SphereGeometry(1, 8, 5), driftM); d.scale.set(s * rnd(.7, 1.4), .045, s * .22); const off = 4.0; d.position.set(side < 2 ? a : (side === 2 ? off : -off), .0, side < 2 ? (side ? off : -off) : a); d.rotation.y = side < 2 ? 0 : Math.PI / 2; d.receiveShadow = true; G.add(d); }
    // 2. god-rays: long additive shafts fanning from the low sun across the stage, always turned to face the camera, brighter when you look toward the sun
    const gr = document.createElement('canvas'); gr.width = 128; gr.height = 16; const gx = gr.getContext('2d'), gg = gx.createLinearGradient(0, 0, 128, 0); gg.addColorStop(0, 'rgba(255,200,130,0)'); gg.addColorStop(.18, 'rgba(255,196,128,.55)'); gg.addColorStop(.7, 'rgba(255,170,100,.35)'); gg.addColorStop(1, 'rgba(255,150,90,0)'); gx.fillStyle = gg; gx.fillRect(0, 0, 128, 16);
    const rt = new T.CanvasTexture(gr), grm = new T.MeshBasicMaterial({ map: rt, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide, opacity: .1 });
    E.shafts = []; for (let i = 0; i < 9; i++) { const w = rnd(1.2, 4.6), a = sunN.clone().multiplyScalar(86), b = new T.Vector3(rnd(-7, 7), GY + rnd(.8, 2.5), rnd(-7, 7)), m = new T.Mesh(new T.PlaneGeometry(a.distanceTo(b), w), grm.clone()); m.material.opacity = 0; m.frustumCulled = false; m.renderOrder = 3; E.shafts.push({ m, a, b, k: rnd(.05, .12), ph: rnd(0, 6) }); G.add(m); }
    // 3. ember specks drifting up in the far haze + a shimmering heat band on the horizon
    const NE = 150, ep = new Float32Array(NE * 3), em = []; for (let i = 0; i < NE; i++) { const a = rnd(0, TAU), r = rnd(20, 70); ep.set([Math.sin(a) * r, GY + rnd(0, 7), Math.cos(a) * r], i * 3); em.push({ v: rnd(.2, .7), ph: rnd(0, 6) }); }
    const eg = new T.BufferGeometry(); eg.setAttribute('position', new T.BufferAttribute(ep, 3)); E.embers = new T.Points(eg, new T.PointsMaterial({ size: .2, map: ENV.glowTex(), color: hdr('#ff8a3a', 1.2), transparent: true, opacity: .65, depthWrite: false, blending: T.AdditiveBlending })); E.embers.frustumCulled = false; E.emberMeta = em; G.add(E.embers);
    const hz = alphaTex(256, (u, v) => { const w = Math.sin(u * 60 + f2(u * 3, v * 3, 41) * 9) * .5 + .5, a = Math.sin(Math.PI * v) * (.25 + .75 * w) * .5; return [255, 190, 130, 255 * a * .5]; });
    E.heat = new T.Mesh(new T.CylinderGeometry(52, 52, 4.5, 64, 1, true), new T.MeshBasicMaterial({ map: hz, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.BackSide, fog: false, opacity: .5 })); hz.repeat.set(5, 1); E.heat.position.y = GY + 1.8; G.add(E.heat); E.heatTex = hz;
    // 4. low blowing sand that sweeps across the board itself
    const NB = 140, bp = new Float32Array(NB * 3), bm = []; for (let i = 0; i < NB; i++) { bp.set([rnd(-9, 9), rnd(.03, .5), rnd(-9, 9)], i * 3); bm.push({ v: rnd(.7, 1.4), ph: rnd(0, 6) }); }
    const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.BufferAttribute(bp, 3)); E.bsand = new T.Points(bg, new T.PointsMaterial({ size: .42, map: ENV.glowTex(), color: hdr('#e8c690', .9), transparent: true, opacity: .14, depthWrite: false })); E.bsand.frustumCulled = false; E.bsandMeta = bm; G.add(E.bsand);
    const NS = 70, bs = new Float32Array(NS * 6), sm = []; for (let i = 0; i < NS; i++) sm.push({ x: rnd(-9, 9), z: rnd(-9, 9), y: rnd(.03, .32), L: rnd(.5, 1.5), v: rnd(.9, 1.5) });
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.BufferAttribute(bs, 3)); E.bstreaks = new T.LineSegments(sg, new T.LineBasicMaterial({ color: '#f3d7a4', transparent: true, opacity: .2, depthWrite: false })); E.bstreaks.frustumCulled = false; E.bstreakMeta = sm; G.add(E.bstreaks);
    // 5. a crimson-amber rim light from behind and to the right (the sun already rims from the back left)
    E.rim = new T.DirectionalLight('#ff6a5a', .85); E.rim.position.set(11, 3.4, -12); G.add(E.rim);
    // 6. a broken skyline just in front of the mesas: gutted walls, a leaning steeple, a derrick, a snapped arch (flat silhouettes the haze washes into)
    const sil = new T.MeshBasicMaterial({ color: '#4a2733' }), bx = (w, h, d, x, y, z, ry, par, rz = 0) => { const o = new T.Mesh(new T.BoxGeometry(w, h, d), sil); o.position.set(x, y, z); o.rotation.set(0, ry, rz); par.add(o); return o; };
    const winM = new T.MeshBasicMaterial({ color: hdr('#ffae4a', 1.9) }), winG = new T.PlaneGeometry(.38, .55);
    for (let i = 0; i < 15; i++) {
      const a = i / 15 * TAU + rnd(-.12, .12), r = rnd(58, 74), g = new T.Group(); g.position.set(Math.sin(a) * r, GY, Math.cos(a) * r); g.rotation.y = a + Math.PI; G.add(g); const kind = i % 5;
      if (kind === 0) { for (let s = 0; s < 7; s++) { const h = rnd(3, 11) * (s === 3 ? .35 : 1); bx(2.2, h, 1.2, (s - 3) * 2.3, h / 2, 0, 0, g); } }   // a gutted row of facades with jagged tops
      else if (kind === 1) { bx(3, 8, 3, 0, 4, 0, 0, g); const sp = new T.Mesh(new T.ConeGeometry(2.1, 7, 4), sil); sp.position.y = 11.5; sp.rotation.z = .1; g.add(sp); bx(.2, 1.6, .2, .3, 15.8, 0, 0, g, .1); }   // a leaning church steeple
      else if (kind === 2) { [-4, 4].forEach((x, k) => bx(1.4, k ? 6 : 9, 1.4, x, (k ? 6 : 9) / 2, 0, 0, g)); bx(9.2, 1.1, 1.3, 0, 8.4, 0, 0, g, .22); }   // a snapped arch
      else if (kind === 3) { for (let k = 0; k < 4; k++) bx(.3, 14, .3, (k % 2 ? 1 : -1) * 1.6 + (k > 1 ? .4 : 0), 7, (k < 2 ? -1 : 1) * 1.6, 0, g, (k % 2 ? -1 : 1) * .12); bx(3.4, .6, 3.4, 0, 14.2, 0, 0, g); }   // an oil derrick
      else { for (let s = 0; s < 5; s++) { const h = rnd(2, 6); bx(rnd(2, 4), h, 1.4, (s - 2) * 3, h / 2, rnd(-1, 1), rnd(-.2, .2), g); } bx(10, .5, 2.2, 0, 6.4, 0, 0, g, -.3); }   // broken shacks with a fallen roof
      // lit windows glowing warm in the dark facades (one shared emissive material, so every pane merges into a single mesh) and a glowing clock face on the steeple
      if (kind === 0 || kind === 4) g.children.slice().forEach(b => { const q = b.geometry.parameters; if (!q || q.height < 3) return; const nr = Math.floor((q.height - 1.2) / 1.9); for (let r = 0; r < nr; r++) for (let c = 0; c < 2; c++) { if (Math.random() < .35) continue; const w = new T.Mesh(winG, winM); w.position.set(b.position.x + (c ? .5 : -.5) * q.width * .45, 1.4 + r * 1.9, b.position.z + q.depth / 2 + .02); g.add(w); } });
      if (kind === 1) { const cf = new T.Mesh(new T.CircleGeometry(.9, 16), winM); cf.position.set(0, 6.6, 1.52); g.add(cf); }
    }
  }
  const _sv = new T.Vector3(), _sx = new T.Vector3(), _sy = new T.Vector3(), _sz = new T.Vector3(), _sm = new T.Matrix4(), _sf = new T.Vector3();
  function sunsetStep(dt, t, camera) {
    const wd = WIND.dir, wk = WIND.k, px = -wd.z, pz = wd.x; camera.getWorldDirection(_sf); const sn = E.sunDir, sl = Math.sqrt(sn.x * sn.x + sn.y * sn.y + sn.z * sn.z), look = clamp(((_sf.x * sn.x + _sf.y * sn.y + _sf.z * sn.z) / sl) * 1.3 + .35, 0, 1);
    // god-rays: re-aimed at the camera each frame, shimmering, strongest looking toward the sun and in a lull of the wind
    E.shafts.forEach(s => { _sx.copy(s.b).sub(s.a); const L = _sx.length(); _sx.divideScalar(L); _sv.copy(s.a).add(s.b).multiplyScalar(.5); _sz.copy(camera.position).sub(_sv); _sz.addScaledVector(_sx, -_sz.dot(_sx)).normalize(); _sy.crossVectors(_sz, _sx); _sm.makeBasis(_sx, _sy, _sz); s.m.quaternion.setFromRotationMatrix(_sm); s.m.position.copy(_sv); s.m.material.opacity = s.k * (.28 + .72 * look) * (.75 + .25 * Math.sin(t * .5 + s.ph)) * (1 - .35 * WIND.gust); });
    // embers: rise, drift downwind, flicker
    const ep = E.embers.geometry.attributes.position; E.emberMeta.forEach((m, i) => { let x = ep.getX(i) + wd.x * wk * 3 * dt + Math.sin(t * .7 + m.ph) * .25 * dt, y = ep.getY(i) + m.v * dt, z = ep.getZ(i) + wd.z * wk * 3 * dt + Math.cos(t * .6 + m.ph) * .25 * dt; if (y > 8 || Math.hypot(x, z) > 78) { const a = rnd(0, TAU), r = rnd(20, 70); x = Math.sin(a) * r; z = Math.cos(a) * r; y = -1.5; } ep.setXYZ(i, x, y, z); }); ep.needsUpdate = true; E.embers.material.opacity = .45 + .25 * Math.sin(t * 3.1) * Math.sin(t * 1.3) + .2 * WIND.gust;
    E.heatTex.offset.x += dt * .015; E.heatTex.offset.y = Math.sin(t * .9) * .02; E.heat.material.opacity = .32 + .18 * Math.sin(t * .6);
    // ground sand across the board
    const bp = E.bsand.geometry.attributes.position; E.bsandMeta.forEach((m, i) => { const s = (1.2 + wk * 6) * m.v; let x = bp.getX(i) + wd.x * s * dt + px * Math.sin(t * .8 + m.ph) * .25 * dt, z = bp.getZ(i) + wd.z * s * dt + pz * Math.sin(t * .8 + m.ph) * .25 * dt; const y = .04 + (Math.sin(t * 1.3 + m.ph) * .5 + .5) * (.12 + wk * .6); if (x > 9) x -= 18; else if (x < -9) x += 18; if (z > 9) z -= 18; else if (z < -9) z += 18; bp.setXYZ(i, x, y, z); }); bp.needsUpdate = true; E.bsand.material.opacity = .08 + .22 * WIND.gust;
    const sp = E.bstreaks.geometry.attributes.position; E.bstreakMeta.forEach((m, i) => { m.x += wd.x * wk * 16 * m.v * dt; m.z += wd.z * wk * 16 * m.v * dt; if (m.x > 9 || m.x < -9 || m.z > 9 || m.z < -9) { const a = rnd(-9, 9); m.x = -wd.x * 9 + px * a; m.z = -wd.z * 9 + pz * a; } const L = m.L * (.5 + wk * 2); sp.setXYZ(i * 2, m.x, m.y, m.z); sp.setXYZ(i * 2 + 1, m.x - wd.x * L, m.y + .01, m.z - wd.z * L); }); sp.needsUpdate = true; E.bstreaks.material.opacity = .06 + .3 * WIND.gust;
  }

  /* ---------- swap in / out ---------- */
  function enter(ctx) {
    if (!G) build(ctx); else if (!G.parent) ctx.scene.add(G); if (!E.env) E.env = envMap(ctx.renderer, E.sunDir); const sc = ctx.scene;   // (a disposed world is re-attached; its PMREM probe is rebuilt)
    if (!ENV.base) ENV.base = { fog: sc.fog, env: sc.environment, bg: ctx.bgScene.background, exp: ctx.S.grade.exposure.value, bloom: [ctx.S.grade.bloom.strength, ctx.S.grade.bloom.radius, ctx.S.grade.bloom.threshold], hl: ENV.hlCols };   // Theme 1's scene state, captured once by whichever theme is entered from it (a 2 <-> 3 switch mounts the new theme before the old one leaves, so a per-theme copy would restore the OTHER theme's state)
    saved = ENV.base;
    ctx.stoneObjs.forEach(o => { o.visible = false; }); const E0 = ctx.S.env; if (E0) { E0.haze.visible = false; E0.dust.visible = false; }
    G.visible = true; WIND.on = 1; sc.fog = new T.FogExp2(FOG, .0084); sc.environment = E.env; ctx.bgScene.background = new T.Color('#2a1626');
    ctx.S.grade.exposure.value = 1.0; ctx.S.grade.bloom.strength = .5; ctx.S.grade.bloom.radius = .55; ctx.S.grade.bloom.threshold = 1.0;
    ENV.hlCols = { colors: { capture: '#ff2a60', select: '#fff0a8', check: '#ff2a2a', last: '#ffcf6a', move: '#2fe6ff' }, k: { capture: 2.3, select: 1.2, check: 2.6, last: .8, move: 1.7 } };
  }
  function leave(ctx) {
    if (!G || !saved) return; const sc = ctx.scene; G.visible = false; WIND.on = 0; const RTc = VG.ThemeRuntime; if (RTc && RTc.current && RTc.current !== RTc.get('western') && RTc.current.id !== 'stone') return;   // another theme is already mounted and owns the chamber, fog, sky colour and grade: leave them alone
    ENV.base = null; ctx.stoneObjs.forEach(o => { o.visible = true; }); const E0 = ctx.S.env; if (E0) { E0.haze.visible = true; E0.dust.visible = true; }
    sc.fog = saved.fog; sc.environment = saved.env; ctx.bgScene.background = saved.bg; ctx.S.grade.exposure.value = saved.exp; ctx.S.grade.bloom.strength = saved.bloom[0]; ctx.S.grade.bloom.radius = saved.bloom[1]; ctx.S.grade.bloom.threshold = saved.bloom[2]; ENV.hlCols = saved.hl;
  }
  function update(S, dt, t, camera) {
    if (!G || !G.visible) return;
    E.sky.position.copy(camera.position); E.sky.material.uniforms.uT.value = t;
    windStep(t); const wd = WIND.dir, wk = WIND.k, px = -wd.z, pz = wd.x;   // wind direction and its perpendicular on the ground
    const wrap = v => (v > 14 ? v - 28 : v < -14 ? v + 28 : v);
    const p = E.dust.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const s = (1.4 + Math.sin(t * .3 + i) * .4) * wk * 2.4; p.setXYZ(i, wrap(p.getX(i) + wd.x * s * dt + Math.cos(t * .4 + i) * .06 * dt), p.getY(i) + Math.sin(t * .6 + i * 1.7) * .05 * dt, wrap(p.getZ(i) + wd.z * s * dt + Math.sin(t * .5 + i) * .06 * dt)); } p.needsUpdate = true;
    // sand streaks: skim downwind and recycle upwind; brighter in a gust
    const sp = E.streaks.geometry.attributes.position; E.streakMeta.forEach((m, i) => { m.x += wd.x * wk * 22 * m.v * dt; m.z += wd.z * wk * 22 * m.v * dt; const r = Math.hypot(m.x, m.z); if (r > 36 || r < 7) { const a = rnd(-1.2, 1.2), d = rnd(8, 34); m.x = -wd.x * 30 + px * d * a; m.z = -wd.z * 30 + pz * d * a; if (Math.hypot(m.x, m.z) < 7.5) m.x += 12; } const L = m.L * (.6 + wk * 2); sp.setXYZ(i * 2, m.x, m.y, m.z); sp.setXYZ(i * 2 + 1, m.x - wd.x * L, m.y + .02, m.z - wd.z * L); }); sp.needsUpdate = true; E.streaks.material.opacity = .14 + .42 * WIND.gust;
    // dust swirls rising and spinning off the stage edges
    const wp = E.swirl.geometry.attributes.position; E.swirlMeta.forEach((m, i) => { m.ph += dt * m.sp * (.25 + wk); if (m.ph > 1) m.ph -= 1; const c = E.swirlC[m.s], a = m.a0 + m.ph * 9, r = .15 + m.ph * .9; wp.setXYZ(i, c.x + Math.cos(a) * r + wd.x * m.ph * 1.6, c.y + m.ph * 1.1 - .2, c.z + Math.sin(a) * r + wd.z * m.ph * 1.6); }); wp.needsUpdate = true; E.swirl.material.opacity = .18 + .5 * WIND.gust;
    // tumbleweeds roll downwind in their lanes, bouncing, and loop round
    E.weeds.forEach(w => { w.s += dt * (1.2 + wk * 9); if (w.s > 55) w.s = -55; const x = wd.x * w.s + px * w.lane, z = wd.z * w.s + pz * w.lane; w.g.position.set(x, -1.52 + w.r + Math.abs(Math.sin(t * 2.6 + w.ph)) * (.15 + wk * .6), z); w.g.rotation.x += dt * (1.2 + wk * 9) / w.r * wd.z; w.g.rotation.z -= dt * (1.2 + wk * 9) / w.r * wd.x; });
    // the windmill faces into the wind and spins with it
    sunsetStep(dt, t, camera); campStep(dt, t);
    if (E.fan) { E.fanHead.rotation.y = Math.atan2(-wd.x, -wd.z); E.fan.rotation.z += dt * wk * 9; }
    if (S.hlGroup) S.hlGroup.children.forEach(g => { const u = g.userData, f = (.78 + .22 * Math.sin(t * 8 + u.ph) + (ENV.vn(t * 9 + u.ph, 1, 4) - .5) * .35) * u.a * 1.2; u.gl.material.opacity = .42 * f; u.bars.forEach(b => b.material.color.copy(u.base).multiplyScalar(.55 + .6 * f)); });
  }
  VG.WENV = { enter, leave, update, get sun() { return E && E.sun; }, get info() { return E && { merged: E.merge }; } };

  /* ---------- Theme 2 as a ThemeRuntime container (js/theme_runtime.js): mount() / dispose() lifecycle, pooled effects, throttled rigs, capped pixel ratio, pre-warm ---------- */
  if (RT) RT.register('western', {
    perf: { managed: true, throttle: { } },   // 1.5 pixel-ratio cap (1.25 on mobile) while mounted; idle pieces throttled
    prepare: async () => { if (VG.W && VG.W.preload) await VG.W.preload(); },   // sculpted GLB bodies (procedural fallback if absent)
    mount(ctx, c) {
      enter(ctx); c.own(G);
      // every sparkle burst / dust puff / muzzle spark of the theme = ONE Points object each (additive stars, normal-blend dust) - allocated now, so the first capture creates nothing
      const sp = c.pool({ scene: ctx.scene, max: 2048, additive: true, map: RT.glowTexture() }), dp = c.pool({ scene: ctx.scene, max: 512, additive: false, map: RT.puffTexture() });
      RT.fx.sparkle = sp; RT.fx.dust = dp; const SFX = VG.SFX, dust0 = SFX.dust;
      SFX.dust = (pos, o = {}) => dp.emit(pos, { kind: 1, n: o.n || 6, size: o.size || .5, life: o.life || .9, spread: o.spread || .35, up: o.up == null ? .5 : o.up, cols: [o.col || '#b7b0a3'], k: 1 });
      c.restore(() => { SFX.dust = dust0; RT.fx.sparkle = RT.fx.dust = null; });
      if (ctx.fx) c.restore(RT.disposingRemove(ctx.fx));   // one-shot effects (rings, flashes, beams ...) free their geometry + material when they end instead of leaking one set per capture
    },
    /* off-stage rehearsal of every one-shot effect + the see-through variants the kill sequences switch to (dissolve fade, ghost afterimage), compiled at mount so no program is built mid-capture */
    rehearse(ctx, c) {
      const X = VG.S3, S = X.S, SPK = VG.SPK, p = new T.Vector3(0, -40, 0), d = new T.Vector3(1, 0, 0), q = new T.Vector3(1, -40, 0), a0 = S.actors[0], cp = () => RT.compile(ctx);
      const run = f => { try { f(); } catch (e) { console.warn('[VG.ThemeRuntime] rehearsal step failed', e); } };
      [() => X.ring(p, 'white', .1, 1, .2), () => X.ring(p, 'white', .1, 1, .2, .1, true), () => X.flash(p, 'white', 1, .1, true), () => X.flash(p, 'white', 1, .1), () => X.sparks(p, 4, 'white', 1, .2, .1), () => X.sparks(p, 4, 'white', 1, .2, .1, { white: true }),
        () => X.embers(p, 4, 'white', .2), () => X.beam(p, q, 'white', .1, .03), () => X.bolt(p, q, 'white', .1, .05), () => X.slash(p, 'white', 1, 0, .1), () => X.lock(p, 'white', .1), () => X.scorch(p, 'white', 1, .1), () => X.arcs(p, q, 'white', .1), () => X.crack(p, 'white', 1, .1),
        () => SPK.muzzle(p, d), () => SPK.impact(p), () => SPK.casing(p), () => SPK.tracer(p, q), () => SPK.rocket(p, q, .1), () => a0 && SPK.ribbon(a0, 'R')].forEach(run);
      const swap = (objs, mk) => { const cache = new Map(), orig = objs.map(o => o.material); objs.forEach(o => { const m = o.material; if (!cache.has(m)) { const n = mk(m); c.held.push(n); cache.set(m, n); } o.material = cache.get(m); }); return () => objs.forEach((o, i) => { o.material = orig[i]; }); };
      const ms = []; S.actors.forEach(a => a.group.traverse(o => { if (o.isMesh && o.visible && o.material && !Array.isArray(o.material)) ms.push(o); }));
      run(() => { const undo = swap(ms, m => SPK.fadeClone(m)); try { cp(); } finally { undo(); } });   // dissolve: every piece material as its transparent twin, on the real (skinned / rigid) meshes
      run(() => { if (!a0) return; const own = ms.filter(o => { for (let n = o; n; n = n.parent) if (n === a0.group) return true; return false; }), gm = SPK.ghostMaterial(); const undo = swap(own, () => gm); try { cp(); } finally { undo(); } });   // flash-step afterimage
    },
    unmount: ctx => leave(ctx),
    // zero-leak: the world, its textures + PMREM probe, the rig materials / skeleton sources are released from the GPU (re-uploaded lazily if the theme is mounted again)
    release() { if (envRT) { envRT.dispose(); envRT = null; } if (E && E.env) { E.env.dispose(); E.env = null; } if (VG.W && VG.W.release) VG.W.release(); },
    endMatch(ctx, c) { c.pools.forEach(p => p.clear()); }
  });
})();
