/* Void Gambit - Level 5 environment (VG.L5ENV): "Gothic Castle Storm & Graveyard".
   Its own world and its own ThemeRuntime container ('level5'); nothing here comes from the Amber Canyon arena.
   References: tools/raw_glb/inputs/level5/env_ref_1..3.jpg (castle on a crag under a huge moon, misty gorge with an arch bridge, bare framing trees, bats).

   Layout (north = -z, the castle side; the board is at the origin, tile (c, r) at x = c - 3.5, z = 3.5 - r, top at y = 0; the ground is at GY):
     - sky dome: storm clouds that swirl, a huge moon with a halo, sheet lightning that lights the clouds around a chosen sector (shader, follows the camera)
     - far mountain rings (snow caps), a pine forest on the hills, bare twisted trees framing the board
     - a gorge with a river and drifting mist to the north, a stone arch bridge with torches, the castle on its crag (gothic spires, ramparts, amber windows that flicker)
     - the graveyard ring round the board: wet earth + cobble path + cracked stone border, tombstones, crosses, iron fence, broken pillars, a mausoleum, braziers
     - weather: slanted rain (one LineSegments draw), ripples on the puddles (one Points draw), ground mist layers
     - 8 lightning sectors (N, NE, E, SE, S, SW, W, NW): every 8-18 s a multi-stroke forked bolt + sheet flash in a different sector, a scene-light flash, then a delayed thunderclap (VG.L5AUDIO)
     - bat flocks: circling the spires, and a flock that sweeps across the moon every 45-80 s (one InstancedMesh, flapping in the vertex shader)
   Tiers: Full / Mobile (RT.profile.mobile) scale the rain, mist, tree, tombstone, bat and light counts.
   Debug: VG.L5ENV.debug.strike(sectorIndex?), .bats(), .state(); ?l5debug in the URL shows a button panel (lightning sectors, bats, howl, thunder). */
(function () {
  'use strict';
  const VG = window.VG, T = THREE, ENV = VG.ENV, RT = VG.ThemeRuntime, TAU = Math.PI * 2, qs = new URLSearchParams(location.search);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const hdr = ENV.hdr || ((h, k) => new T.Color(h).multiplyScalar(k)), GY = -1.6, HORIZON = '#203a60', FOGC = '#162640', SKYC = '#0c1833';   // sky: steel-blue horizon #203a60 -> indigo mid-sky #13264a -> midnight zenith #0c1833; fog a deeper slate-blue, so the far rings sink into blue mist
  /* the final pass tone-maps and gamma-encodes, so a hex written raw into a material comes out much lighter than the hex: `lin` turns a DISPLAY hex into the linear value that renders as that hex (sky stops, fog and rings use it, so they share one palette) */
  const lin = h => new T.Color(h).convertSRGBToLinear(), glsl = c => 'vec3(' + c.r.toFixed(5) + ',' + c.g.toFixed(5) + ',' + c.b.toFixed(5) + ')';
  const lowTier = () => !!(RT && RT.profile.mobile);
  let G = null, E = null, saved = null, envRT = null;

  function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const dirOf = a => new T.Vector3(Math.sin(a), 0, -Math.cos(a));           // sector azimuth (0 = north / the castle) -> horizontal direction
  const SECTORS = ['N (castle)', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'], SEC_A = SECTORS.map((_, i) => i * TAU / 8);
  const MOON = new T.Vector3(-.429, .326, -.843).normalize();                    // the moon: 19 deg up, 27 deg west of north, clear of the castle on its crag (also the shadow-casting moonlight's direction)

  /* ---------------------------------------------------------------- terrain: one height function used by the mesh, the forest and the props */
  function hgt(x, z) {
    const r = Math.hypot(x, z), flat = 1 - sm(19, 25, r); if (flat >= 1) return GY;
    const n = ENV.vn(x * .045, z * .045, 3) * .6 + ENV.vn(x * .11, z * .11, 8) * .3 + ENV.vn(x * .3, z * .3, 5) * .1;
    let h = (n - .35) * 7 * sm(18, 50, r) + sm(45, 110, r) * 24 * (.5 + n);                      // rolling hills that rise into a bowl round the valley
    h -= 15 * Math.exp(-Math.pow((z + 40) / 8.5, 2)) * (1 - sm(34, 64, Math.abs(x)));            // the gorge north of the graveyard (the river runs in it)
    const cd = Math.hypot((x + 5) * .9, z + 83); h += 25 * Math.exp(-Math.pow(cd / 19, 2)) * (.75 + .5 * ENV.vn(x * .2, z * .2, 11));   // the castle crag
    return GY + h * (1 - flat);
  }
  const CASTLE = { x: -5, z: -83 }; CASTLE.y = () => hgt(CASTLE.x, CASTLE.z) - 6.5;   // sunk into the crag so the footprint never hangs over the slope

  /* ---------------------------------------------------------------- procedural textures (canvas 2D) */
  function canvasTex(size, draw, o = {}) {
    const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); draw(x, size); const t = new T.CanvasTexture(c);
    if (o.srgb) t.encoding = T.sRGBEncoding; t.anisotropy = 4; if (o.repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(o.repeat, o.repeat); } return t;
  }
  /* the graveyard ground: wet soil with puddles (colour / roughness / bump), a cobble ring path + four spokes, a cracked stone border. 44 m across. */
  function groundMaps() {
    const S = 1024, W = 44, px = m => m / W * S, r = rng(5), C = ['#0f141a', '#2a3340'];
    const cc = document.createElement('canvas'), rc = document.createElement('canvas'), bc = document.createElement('canvas'); [cc, rc, bc].forEach(c => { c.width = c.height = S; });
    const col = cc.getContext('2d'), rou = rc.getContext('2d'), bum = bc.getContext('2d');
    col.fillStyle = '#10161d'; col.fillRect(0, 0, S, S); rou.fillStyle = '#d0d0d0'; rou.fillRect(0, 0, S, S); bum.fillStyle = '#808080'; bum.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { const x = r() * S, y = r() * S, s = 1 + r() * 3, v = 12 + r() * 26; col.fillStyle = `rgb(${v * .8 | 0},${v | 0},${v * 1.25 | 0})`; col.beginPath(); col.arc(x, y, s, 0, TAU); col.fill(); }   // soil grain
    const ring = (r0, r1, fn) => { const n = Math.floor(TAU * (r0 + r1) / 2 / .34); for (let i = 0; i < n * 3; i++) { const a = r() * TAU, rr = r0 + r() * (r1 - r0); fn(S / 2 + Math.cos(a) * px(rr), S / 2 + Math.sin(a) * px(rr), a); } };
    const cobble = (x, y) => { const s = px(.17 + r() * .09), v = 30 + r() * 38; col.fillStyle = `rgb(${v | 0},${(v * 1.04) | 0},${(v * 1.2) | 0})`; col.beginPath(); col.ellipse(x, y, s, s * (.7 + r() * .3), r() * 3, 0, TAU); col.fill(); bum.fillStyle = '#c8c8c8'; bum.beginPath(); bum.ellipse(x, y, s * .8, s * .6, 0, 0, TAU); bum.fill(); rou.fillStyle = '#9a9a9a'; rou.beginPath(); rou.ellipse(x, y, s * .8, s * .6, 0, 0, TAU); rou.fill(); };
    ring(7.5, 9.6, cobble);                                                                          // the cobble ring path
    [0, 1, 2, 3].forEach(k => { const a = k * Math.PI / 2; for (let i = 0; i < 380; i++) { const d = 9.6 + r() * 9.4, off = (r() - .5) * 1.8, x = S / 2 + Math.cos(a) * px(d) - Math.sin(a) * px(off), y = S / 2 + Math.sin(a) * px(d) + Math.cos(a) * px(off); cobble(x, y); } });   // spokes
    for (let i = 0; i < 70; i++) { const a = r() * TAU, d = 10 + r() * 10, x = S / 2 + Math.cos(a) * px(d), y = S / 2 + Math.sin(a) * px(d), s = px(.5 + r() * 1.3); [[rou, '#c4c4c4'], [col, 'rgba(10,16,26,.9)']].forEach(([ctx, c]) => { const g = ctx.createRadialGradient(x, y, 0, x, y, s); g.addColorStop(0, c); g.addColorStop(.8, c); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s, 0, TAU); ctx.fill(); }); }   // puddles: dark, mirror-smooth
    for (let i = 0; i < 26; i++) { const a = r() * TAU, d = 5.6 + r() * 3.5; let x = S / 2 + Math.cos(a) * px(d), y = S / 2 + Math.sin(a) * px(d); bum.strokeStyle = '#303030'; bum.lineWidth = 1.5; col.strokeStyle = 'rgba(0,0,0,.6)'; col.lineWidth = 1.2; col.beginPath(); bum.beginPath(); col.moveTo(x, y); bum.moveTo(x, y); for (let k = 0; k < 6; k++) { x += (r() - .5) * 26; y += (r() - .5) * 26; col.lineTo(x, y); bum.lineTo(x, y); } col.stroke(); bum.stroke(); }   // cracks
    const mk = (c, srgb) => { const t = new T.CanvasTexture(c); if (srgb) t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t; };
    return { map: mk(cc, true), rough: mk(rc), bump: mk(bc) };
  }
  const stoneTex = (seed, base) => canvasTex(256, (x, S) => { const r = rng(seed); x.fillStyle = base; x.fillRect(0, 0, S, S); for (let i = 0; i < 2600; i++) { const v = (r() - .5) * 34; x.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 255})`; x.fillRect(r() * S, r() * S, 1 + r() * 4, 1 + r() * 4); } x.strokeStyle = 'rgba(0,0,0,.5)'; for (let i = 0; i < 6; i++) { let px = r() * S, py = r() * S; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 7; k++) { px += (r() - .5) * 40; py += (r() - .3) * 40; x.lineTo(px, py); } x.stroke(); } }, { srgb: true, repeat: 1 });
  function noiseTex() { return canvasTex(128, (x, S) => { const r = rng(3), id = x.createImageData(S, S); for (let i = 0; i < S * S; i++) { const v = ENV.vn((i % S) / S * 8, Math.floor(i / S) / S * 8, 2) * .6 + r() * .4; id.data.set([255, 255, 255, v * 255], i * 4); } x.putImageData(id, 0, 0); }); }

  /* ---------------------------------------------------------------- the sky: a shader dome that follows the camera (z = w: drawn only where nothing nearer covers it) */
  function skyDome() {
    const m = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { uMoon: { value: MOON.clone() }, uT: { value: 0 }, uFlash: { value: 0 }, uFDir: { value: new T.Vector3(0, .3, -1) }, uMoodC: { value: new T.Color(0, 0, 0) }, uMood: { value: 0 }, uMoodP: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }',
      fragmentShader: ['uniform vec3 uMoon; uniform vec3 uFDir; uniform float uT; uniform float uFlash; uniform vec3 uMoodC; uniform float uMood; uniform float uMoodP; varying vec3 vD;',
        'float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }',
        'float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * n(p); p = p * 2.03 + vec2(3.1, 1.7); a *= .5; } return s; }',
        'void main(){ vec3 d = normalize(vD); float y = clamp(d.y, -.3, 1.); vec3 mn = normalize(uMoon);',
        // three stops (display hex): moonlit steel-blue horizon #203a60, indigo mid-sky #13264a, midnight-indigo zenith #0c1833 (the fog is the deeper #162640)
        ' vec3 c = mix(' + glsl(lin(HORIZON)) + ', ' + glsl(lin('#13264a')) + ', smoothstep(0., .3, y)); c = mix(c, ' + glsl(lin('#0c1833')) + ', smoothstep(.26, .9, y)); if (d.y < 0.) c = mix(c, ' + glsl(lin(HORIZON).multiplyScalar(.5)) + ', clamp(-d.y * 5., 0., 1.));',
        // faint stars in the gaps of the cloud
        ' vec2 g = vec2(atan(d.z, d.x) * 90., asin(clamp(d.y, -1., 1.)) * 90.); vec2 gi = floor(g), gf = fract(g) - .5; float rr = h(gi); float st = step(.978, rr) * smoothstep(.2, .0, length(gf - (vec2(h(gi + 3.7), h(gi + 9.1)) - .5) * .6)) * (.6 + .4 * sin(uT * (1.5 + rr * 3.) + rr * 50.));',
        // the moon: a huge luminous disc with maria, an inner glow and a wide soft halo
        ' float ms = dot(d, mn); vec3 mu = normalize(cross(mn, vec3(0., 1., 0.))), mw = cross(mu, mn); vec2 mp = vec2(dot(d, mu), dot(d, mw)) / .1217; float mr = length(mp);',
        ' float mar = 1. - .42 * smoothstep(.40, .62, fbm(mp * 1.7 + 1.3)) + .12 * (fbm(mp * 7.5) - .5);',
        ' float cra = 0.; for (int k = 0; k < 2; k++) { float sc = k == 0 ? 4.5 : 10.5; vec2 ci = floor(mp * sc), cf = fract(mp * sc) - .5; vec2 co = (vec2(h(ci + 1.7), h(ci + 8.3)) - .5) * .5; float cr = .14 + .18 * h(ci + 3.1), dd = length(cf - co); cra += step(.66, h(ci + 11.)) * (-.24 * smoothstep(cr, cr * .55, dd) + .16 * smoothstep(cr * .7, cr, dd) * smoothstep(cr * 1.35, cr, dd)) * (k == 0 ? 1. : .6); }',
        ' float limb = .70 + .30 * sqrt(max(0., 1. - mr * mr));',
        ' float disc = smoothstep(1., .985, mr) * step(0., ms); vec3 moon = ' + glsl(lin('#dceeff')) + ' * 2.1 * disc * mar * limb * (1. + cra);',
        ' c += moon + (1. - .9 * disc) * (vec3(.55, .66, .95) * pow(max(ms, 0.), 60.) * .55 + vec3(.40, .50, .78) * pow(max(ms, 0.), 8.) * .16 + vec3(.25, .33, .55) * pow(max(ms, 0.), 2.) * .07 + vec3(.50, .62, .95) * pow(max(ms, 0.), 24.) * .16);',   // the halo stays off the disc, so its surface keeps its contrast
        // storm clouds: domain-warped, swirling slowly round the zenith; silver rims toward the moon, dark and bruised away from it
        ' vec2 q = d.xz / (d.y + .32) * vec2(1.15, 1.9); q += vec2(fbm(q * .7 + uT * .013), fbm(q * .7 + 7.3 - uT * .011)) * 1.25; q += vec2(uT * .01, uT * .004);',
        ' float cd = fbm(q * 1.1), cs = fbm(q * 1.1 + normalize(mn.xz) * .16); float dens = smoothstep(.42, .72, cd) * smoothstep(-.02, .14, d.y); dens *= 1. - .94 * smoothstep(.90, .985, ms); float lit = clamp((cd - cs) * 6. + .35, 0., 1.);',
        ' float nearM = pow(max(ms, 0.), 5.); vec3 cloud = mix(vec3(.018, .03, .07), vec3(.085, .125, .22), cd); cloud += vec3(.55, .68, .95) * lit * (.25 + .9 * nearM) * dens; cloud += vec3(.35, .45, .7) * nearM * .35;',
        ' c = mix(c, cloud, dens * .8);',
        ' vec2 q2 = d.xz / (d.y + .55) * vec2(.8, 4.5) + vec2(uT * .004, 0.); float ci = smoothstep(.52, .85, fbm(q2)) * smoothstep(.12, .4, d.y); c += vec3(.35, .45, .65) * ci * .12 * (.4 + nearM * 2.);',
        // sheet lightning: the clouds around the struck sector flare cold white-blue
        ' float lobe = smoothstep(.15, .97, dot(d, normalize(uFDir))); c += vec3(.5, .62, 1.) * uFlash * (.18 + 1.25 * dens * (.4 + .8 * fbm(q * 2.3 + uFlash))) * lobe + vec3(.14, .18, .3) * uFlash * .5;',
        ' c += vec3(.8, .9, 1.) * st * smoothstep(.2, .55, d.y) * (1. - dens) * (1. - .85 * nearM);',
        // mood pulse (pulseSkyMood): a band of colour rises from the horizon through the clouds, strongest where the cloud is thick
        ' float wv = exp(-pow((d.y + .08 - uMoodP * 1.15) * 3.4, 2.)); c += uMoodC * uMood * (.10 + 1.5 * wv * (.30 + dens) + .21 * (1. - smoothstep(0., .5, y)));',
        ' gl_FragColor = vec4(c, 1.); }'].join('\n') });
    const s = new T.Mesh(new T.SphereGeometry(150, 40, 24), m); s.renderOrder = 1000; s.frustumCulled = false; s.userData.noMerge = true; return s;
  }
  /* the reflection probe: a dark storm gradient + the moon as one hot quad, so wet stone, iron and armour catch a cold moon highlight */
  function envMap(rd) {
    const es = new T.Scene(), g = new T.SphereGeometry(40, 24, 16), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color();
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 40; c.set(y > .45 ? '#0e1522' : y > .05 ? '#26344a' : y > -.05 ? '#5b7089' : '#10161d'); col.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new T.BufferAttribute(col, 3));
    es.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    const s = new T.Mesh(new T.PlaneGeometry(13, 13), new T.MeshBasicMaterial({ color: hdr('#d6e6ff', 7), side: T.DoubleSide })); s.position.copy(MOON.clone().multiplyScalar(30)); s.lookAt(0, 0, 0); es.add(s);
    const pm = new T.PMREMGenerator(rd), rt = pm.fromScene(es, .03); pm.dispose(); es.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); envRT = rt; return rt.texture;
  }

  /* ---------------------------------------------------------------- geometry helpers: vertex-coloured parts merged into one mesh per material */
  const BGU = () => T.BufferGeometryUtils;
  function part(geo, hex, m4) { const g = geo.index ? geo.toNonIndexed() : geo; if (m4) g.applyMatrix4(m4); const n = g.attributes.position.count, c = new Float32Array(n * 3), k = new T.Color(hex); for (let i = 0; i < n; i++) c.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new T.BufferAttribute(c, 3)); if (!g.attributes.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(n * 2), 2)); g.deleteAttribute('uv2'); return g; }
  const M = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(sx, sy, sz));
  const merge = list => { const m = BGU().mergeBufferGeometries(list, false); list.forEach(g => g.dispose()); m.computeVertexNormals(); return m; };
  const box = (w, h, d, hex, x, y, z, ry = 0) => part(new T.BoxGeometry(w, h, d), hex, M(x, y + h / 2, z, ry));
  const cone = (r, h, seg, hex, x, y, z, ry = 0) => part(new T.ConeGeometry(r, h, seg), hex, M(x, y + h / 2, z, ry));
  const cyl = (r0, r1, h, seg, hex, x, y, z) => part(new T.CylinderGeometry(r1, r0, h, seg), hex, M(x, y + h / 2, z));

  /* ---------------------------------------------------------------- the castle: keep, wings, curtain wall, a forest of spires, crenellations; windows are a separate instanced mesh */
  function castle() {
    const r = rng(21), L = [], WIN = [], W0 = '#111823', W1 = '#0d131c', ROOF = '#0a0e16', pick = () => (r() < .5 ? W0 : W1);
    const tower = (x, z, rad, h, spireH, seg = 8) => { L.push(cyl(rad * 1.05, rad, h, seg, pick(), x, 0, z)); L.push(cyl(rad * 1.3, rad * 1.15, .9, seg, W0, x, h - .9, z)); L.push(cone(rad * 1.25, spireH, seg, ROOF, x, h, z)); for (let k = 0; k < 2; k++) WIN.push([x + (r() - .5) * rad * .8, h * (.45 + k * .22), z + rad * 1.04]); };
    // the keep and its great hall
    L.push(box(15, 13, 9, W0, 0, 0, 0)); L.push(box(9, 7, 9.4, W1, 0, 13, 0)); L.push(cone(5.4, 8, 4, ROOF, 0, 20, 0, Math.PI / 4));
    L.push(box(5.4, 26, 5.4, W0, 0, 0, -1)); L.push(box(6.4, 1.4, 6.4, W1, 0, 26, -1)); L.push(cone(4.7, 17, 4, ROOF, 0, 27.4, -1, Math.PI / 4)); L.push(cone(.35, 6, 6, ROOF, 0, 44.4, -1));
    L.push(box(5, 15, 5, W1, -8.4, 0, 0)); L.push(cone(3.9, 10, 4, ROOF, -8.4, 15, 0, Math.PI / 4)); L.push(box(5, 18, 5, W0, 8.6, 0, -.5)); L.push(cone(3.9, 12, 4, ROOF, 8.6, 18, -.5, Math.PI / 4));
    // the wings and curtain wall with crenellations
    L.push(box(34, 6.5, 5, W1, 0, 0, 5.5)); for (let i = -16; i <= 16; i += 1.5) L.push(box(.9, 1.1, 1.1, W0, i, 6.5, 7.6));
    L.push(box(16, 9, 5, W0, -17, 0, 1)); L.push(box(16, 9, 5, W0, 17, 0, 1)); for (let i = -9; i <= 9; i += 1.6) { L.push(box(.9, 1.1, 1, W1, -17 + i, 9, 3.3)); L.push(box(.9, 1.1, 1, W1, 17 + i, 9, 3.3)); }
    // corner towers, turrets and a spire forest
    tower(-23, 2, 2.4, 17, 11); tower(23, 2, 2.4, 19, 12); tower(-14, 7.8, 1.7, 12, 8); tower(14, 7.8, 1.7, 12, 8); tower(-4.6, 6, 1.5, 11, 7, 6); tower(4.6, 6, 1.5, 11, 7, 6); tower(-12, -3, 2, 22, 13); tower(12, -3, 2, 24, 14);
    [[-3, -3.5, 1.1, 18], [3.2, -4, 1, 21], [-6.5, -1, .9, 15], [6.5, -2, .9, 16], [-19, -2, 1.1, 14], [19.5, -2, 1.1, 15]].forEach(([x, z, rad, h]) => tower(x, z, rad, h, 5 + r() * 4, 6));
    for (let i = 0; i < 14; i++) L.push(cone(.35 + r() * .3, 3 + r() * 5, 5, ROOF, (r() - .5) * 38, 9 + r() * 6, (r() - .5) * 8));                     // pinnacles and finials
    const cmap = stoneTex(10, '#5a6575'); cmap.wrapS = cmap.wrapT = T.RepeatWrapping; cmap.repeat.set(3, 5); const geo = merge(L), mat = new T.MeshStandardMaterial({ vertexColors: true, map: cmap, roughness: .88, metalness: .02, emissive: new T.Color('#9ab8ff'), emissiveIntensity: 0 }), mesh = new T.Mesh(geo, mat); mesh.userData.noMerge = true;
    // amber windows (instanced pointed-arch quads), facing the board
    [[-5, 8.5, 4.55], [-1.7, 8.5, 4.55], [1.7, 8.5, 4.55], [5, 8.5, 4.55], [-2.2, 15.5, 4.75], [0, 15.5, 4.75], [2.2, 15.5, 4.75], [-1, 22, 1.75], [1, 22, 1.75], [0, 30, 1.75], [0, 34.5, 1.75]].forEach(a => WIN.push(a));   // the hall, upper hall and keep (explicit front-face positions)
    for (let i = -14; i <= 14; i += 2.8) { WIN.push([i, 1.6, 8.07]); WIN.push([i, 4, 8.07]); }
    const wg = new T.PlaneGeometry(.55, 1.15), wm = new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }), wi = new T.InstancedMesh(wg, wm, WIN.length), rows = [], m4 = new T.Matrix4(), col = new T.Color();
    WIN.forEach((w, i) => { m4.makeTranslation(w[0], w[1] + .6, w[2]); wi.setMatrixAt(i, m4); col.set('#ffa640').multiplyScalar(1.4 + r() * .6); wi.setColorAt(i, col); rows.push({ k: 1 + r() * .6, ph: r() * 9, sp: .8 + r() * 2 }); });
    wi.instanceMatrix.needsUpdate = true; wi.instanceColor.needsUpdate = true; wi.userData.noMerge = true; wi.frustumCulled = false;
    const g = new T.Group(); g.add(mesh, wi); g.userData = { mat, wi, rows, base: new T.Color('#ffa640') }; return g;
  }
  /* the stone arch bridge over the gorge, with parapets and torches (the piers sink into the mist) */
  function bridge() {
    const L = [], S0 = '#161d28', S1 = '#1c2531', x0 = -1.5, z0 = -23, z1 = -63, n = 4, span = (z0 - z1) / n, deck = GY + 2.5;
    L.push(box(4.8, .55, z0 - z1 + 2, S1, x0, deck - .55, (z0 + z1) / 2)); [-2.2, 2.2].forEach(s => { L.push(box(.45, 1, z0 - z1 + 2, S0, x0 + s, deck, (z0 + z1) / 2)); });
    for (let i = 0; i <= n; i++) { const z = z0 - i * span; L.push(box(5, 20, 1.7, S0, x0, deck - 20.5, z)); L.push(box(5.4, .9, 2.1, S1, x0, deck - 1.4, z)); }
    for (let i = 0; i < n; i++) { const zc = z0 - (i + .5) * span; [-2.35, 2.35].forEach(s => L.push(part(new T.TorusGeometry(span / 2 - .9, .55, 8, 22, Math.PI), S1, M(x0 + s, deck - 1.6, zc, Math.PI / 2)))); }
    L.push(box(4.8, 3.2, 3, S0, x0, GY - .6, z0 + 3.2)); L.push(box(4.4, 3, 3, S0, x0, GY - .4, z1 - 2));                                   // the abutments
    // a gatehouse at the near end (two round towers, pitched roofs, a pointed arch between them) and crenellated parapets
    [-2.7, 2.7].forEach(sx => { L.push(cyl(1.15, 1.25, 8, 9, S0, x0 + sx, deck - .2, z0 + .6)); L.push(cyl(1.4, 1.2, .8, 9, S1, x0 + sx, deck + 7, z0 + .6)); L.push(cone(1.55, 4.6, 9, '#0a0e16', x0 + sx, deck + 7.8, z0 + .6)); });
    L.push(box(4.2, 1.2, 1.6, S1, x0, deck + 4.6, z0 + .6)); L.push(part(new T.TorusGeometry(1.5, .32, 6, 16, Math.PI), S1, M(x0, deck + 1.1, z0 + 1.45, 0)));
    for (let i = 0; i < 17; i++) { const z = z0 - 2 - i * ((z0 - z1 - 4) / 16); [-2.2, 2.2].forEach(sx => L.push(box(.5, .55, .5, S0, x0 + sx, deck + .95, z))); }
    const bmap = stoneTex(9, '#5a6575'); bmap.wrapS = bmap.wrapT = T.RepeatWrapping; bmap.repeat.set(3, 3);
    const m = new T.Mesh(merge(L), new T.MeshStandardMaterial({ vertexColors: true, map: bmap, roughness: .86, metalness: .02, envMapIntensity: .3 })); m.castShadow = false; m.userData.noMerge = true;
    const torches = []; for (let i = 0; i <= 8; i++) { [-2.2, 2.2].forEach((s, k) => { if ((i + k) % 2) return; torches.push(new T.Vector3(x0 + s, deck + 1.5, z0 - i * (z0 - z1) / 8)); }); }
    return { mesh: m, torches };
  }
  /* ---------------------------------------------------------------- silhouette rings: four concentric open cylinders, each wearing a canvas-drawn silhouette strip (alpha cut-out, so they write depth and the sky dome stays behind them).
     Alto's-Adventure layering: the nearest ring is near-black, each further ring steps toward the horizon / fog colour (aerial perspective), so the camera orbit gives real parallax.
       ring 1  r  57  #070910  gnarled bare trees on low mounds        ring 2  r  70  #0e1322  a jagged pine ridge
       ring 3  r  97  #192137  ruined gothic spires, walls, pointed windows (cut-outs)        ring 4  r 126  #2a3a58  rolling hills with a fringe of tiny pines
     The strips are drawn in METRES (isotropic, so a branch is as thick sideways as upwards) and tile seamlessly round the circle. A clear window is left toward the castle crag so the castle and the moon still show.
     Cost per ring: one draw call, 192 triangles and one texture of about 3072 x 130 (half that on Mobile). Textures are sRGB-tagged, so the hex values above are the colours you see. */
  function silRings(low) {
    const THETA_C = Math.atan2(CASTLE.x, CASTLE.z) + TAU;   // the castle's azimuth in the cylinder's own angle (x = r sin t, z = r cos t)
    const SPEC = [
      { r: 57, y0: GY - 1.4, h: 16, kind: 'trees', hex: '#070910', win: .88, seed: 31, W: 3072 },
      { r: 70, y0: 1, h: 26, kind: 'pines', hex: '#0e1322', win: .85, seed: 47, W: 3072 },
      { r: 97, y0: 12, h: 40, kind: 'spires', hex: '#141d35', win: .55, seed: 52, W: 3072 },
      { r: 126, y0: 14, h: 50, kind: 'hills', hex: '#1b2a48', win: .3, seed: 63, W: 2048 }];
    return SPEC.map((sp, ri) => {
      const circ = TAU * sp.r, W = low ? sp.W / 2 : sp.W, k = W / circ, H = Math.ceil(sp.h * k / 4) * 4, rnd = rng(sp.seed), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x = cv.getContext('2d'); x.setTransform(k, 0, 0, -k, 0, H); x.fillStyle = x.strokeStyle = sp.hex; x.lineCap = x.lineJoin = 'round';
      const wrap = fn => { for (const o of [-circ, 0, circ]) { x.save(); x.translate(o, 0); fn(); x.restore(); } };        // every shape is drawn three times, so the strip tiles
      const winAt = px => { let d = Math.abs(px / circ * TAU - THETA_C); d = Math.min(d, TAU - d); return 1 - sp.win * Math.exp(-Math.pow(d / .5, 2)); };   // < 1 round the castle
      // a periodic ridge line (sines with whole cycles round the circle), 0..1
      const F = [2, 3, 5, 8, 13, 21].map((f, i) => [f, rnd() * TAU, 1 / (1 + i * .9)]), fN = F.reduce((a, q) => a + q[2], 0);
      const ridge = px => { let v = 0; for (const [f, ph, a] of F) v += a * Math.sin(px / circ * TAU * f + ph); return .5 + .5 * v / fN * 1.7; };
      const base = (px, lo, hi) => (lo + (hi - lo) * Math.min(1, Math.max(0, ridge(px)))) * winAt(px);
      // the landmass under everything: a filled hill profile
      const land = (lo, hi, step) => wrap(() => { x.beginPath(); x.moveTo(0, -2); for (let px = 0; px <= circ + step; px += step) x.lineTo(px, base(px, lo, hi)); x.lineTo(circ + step, -2); x.closePath(); x.fill(); });
      if (sp.kind === 'trees') {
        land(1.2, 4.2, 2);
        const n = low ? 30 : 46;   // gnarled bare trees: a trunk that forks twice or three times, every limb bending
        const bare = (bx, by, ang, len, w, d, rr) => {
          const bend = (rr() - .5) * 1.0, ex = bx + Math.sin(ang + bend) * len, ey = by + Math.cos(ang + bend) * len; x.lineWidth = w;
          x.beginPath(); x.moveTo(bx, by); x.quadraticCurveTo(bx + Math.sin(ang - bend * .7) * len * .55, by + Math.cos(ang - bend * .7) * len * .55, ex, ey); x.stroke();
          if (d > 0) { const m = 2 + (rr() < .45 ? 1 : 0); for (let i = 0; i < m; i++) bare(ex, ey, ang + (rr() - .5) * 1.5 + (i - (m - 1) / 2) * .55, len * (.66 + rr() * .16), w * .66, d - 1, rr); } };
        for (let i = 0; i < n; i++) { const px = (i + .2 + rnd() * .6) / n * circ, m = winAt(px), sd = (rnd() * 4294967296) >>> 0, ln = (3.4 + rnd() * 3.2) * m, lw = .42 + rnd() * .3; wrap(() => { const rr = rng(sd); bare(px, base(px, 1.2, 4.2) - .4, (rr() - .5) * .35, ln, lw, 3, rr); }); }
      } else if (sp.kind === 'pines') {
        land(2.5, 7, 2.5);
        const step = low ? 3.2 : 2.3;   // a ridge of jagged conifers: stacked, notched tiers, never a smooth cone
        for (let px = 0; px < circ; px += step * (.7 + rnd() * .7)) {
          const m = winAt(px), th = (6 + rnd() * 8) * m, bw = (1.5 + rnd() * 1.6) * Math.max(.4, m), y0 = base(px, 2.5, 7) - .5, tiers = 5, lean = (rnd() - .5) * .5;
          wrap(() => { for (let t = 0; t < tiers; t++) { const yb = y0 + th * t / tiers * .8, yt = y0 + th * (t + 1.7) / tiers * .8 + .2, w = bw * (1 - t / (tiers + .6)), xc = px + lean * (yb - y0) * .15;
            x.beginPath(); x.moveTo(xc, Math.min(yt, y0 + th)); x.lineTo(xc - w * .42, yb + (yt - yb) * .6); x.lineTo(xc - w * .62, yb + (yt - yb) * .55); x.lineTo(xc - w, yb); x.lineTo(xc + w, yb); x.lineTo(xc + w * .6, yb + (yt - yb) * .5); x.lineTo(xc + w * .4, yb + (yt - yb) * .58); x.closePath(); x.fill(); } });
        }
      } else if (sp.kind === 'spires') {
        land(5, 14, 3);
        const clusters = low ? 9 : 14;   // ruined gothic clusters: a tower with a needle spire, flanking pinnacles, a broken wall with pointed windows cut out of it
        const win = (wx, wy, ww, wh) => { x.beginPath(); x.moveTo(wx - ww / 2, wy); x.lineTo(wx - ww / 2, wy + wh * .6); x.quadraticCurveTo(wx - ww / 2, wy + wh * .92, wx, wy + wh); x.quadraticCurveTo(wx + ww / 2, wy + wh * .92, wx + ww / 2, wy + wh * .6); x.lineTo(wx + ww / 2, wy); x.closePath(); x.fill(); };
        const spire = (sx, sy, sw, sh) => { x.beginPath(); x.moveTo(sx - sw / 2, sy); x.lineTo(sx - sw * .32, sy + sh * .55); x.lineTo(sx, sy + sh); x.lineTo(sx + sw * .32, sy + sh * .55); x.lineTo(sx + sw / 2, sy); x.closePath(); x.fill(); x.lineWidth = .22; x.beginPath(); x.moveTo(sx, sy + sh); x.lineTo(sx, sy + sh + sh * .16); x.stroke(); };
        for (let c = 0; c < clusters; c++) {
          const cx = (c + .25 + rnd() * .5) / clusters * circ, m = winAt(cx), by = base(cx, 5, 14) - 1;
          const sd = (rnd() * 4294967296) >>> 0;
          wrap(() => {
            const rr = rng(sd), tw = (3.6 + rr() * 2.6) * Math.max(.5, m), th = (13 + rr() * 14) * m; x.fillStyle = sp.hex;
            x.fillRect(cx - tw / 2, by, tw, th); if (rr() < .7) spire(cx, by + th, tw * 1.12, (8 + rr() * 8) * m); else { x.beginPath(); x.moveTo(cx - tw / 2, by + th); x.lineTo(cx - tw * .2, by + th + 2.2 * m); x.lineTo(cx, by + th + .8 * m); x.lineTo(cx + tw * .25, by + th + 2.8 * m); x.lineTo(cx + tw / 2, by + th); x.closePath(); x.fill(); }   // a broken-off top
            for (const sgn of [-1, 1]) { const px = cx + sgn * (tw * .5 + 2.2 + rr() * 1.4), ph = (th * (.45 + rr() * .25)), pw = tw * (.38 + rr() * .2); x.fillRect(px - pw / 2, by, pw, ph); spire(px, by + ph, pw * 1.2, (4 + rr() * 5) * m); }
            const wl = (9 + rr() * 8), wh = (6 + rr() * 5) * m, wx = cx + (rr() < .5 ? -1 : 1) * (tw / 2 + 5 + wl / 2); x.fillRect(wx - wl / 2, by, wl, wh);   // a ruined wall with a jagged top
            x.beginPath(); x.moveTo(wx - wl / 2, by + wh); for (let q = 0; q <= 6; q++) x.lineTo(wx - wl / 2 + wl * q / 6, by + wh + (q % 2 ? 1.6 : .2) * (.5 + rr()) * m); x.lineTo(wx + wl / 2, by + wh); x.closePath(); x.fill();
            x.globalCompositeOperation = 'destination-out'; for (let q = 0; q < 3; q++) win(wx - wl / 2 + wl * (q + .5) / 3, by + wh * .22, 1.1, wh * .6); win(cx, by + th * .55, tw * .3, th * .22); x.globalCompositeOperation = 'source-over';
          });
        }
      } else {   // 'hills': rolling, soft, the lightest ring, fringed with tiny pines and the odd far tower
        land(6, 20, 4);
        for (let px = 0; px < circ; px += 2.2 + rnd() * 3) { const m = winAt(px), hh = (1.8 + rnd() * 2.4) * m, bb = base(px, 6, 20) - .4, w = .7 + rnd() * .6; wrap(() => { x.beginPath(); x.moveTo(px, bb + hh); x.lineTo(px - w, bb); x.lineTo(px + w, bb); x.closePath(); x.fill(); }); }
        for (let i = 0; i < (low ? 4 : 7); i++) { const px = (i + .3 + rnd() * .4) / 7 * circ, m = winAt(px), bb = base(px, 6, 20) - .6; wrap(() => { x.fillRect(px - 1.1, bb, 2.2, 7 * m); x.beginPath(); x.moveTo(px - 1.5, bb + 7 * m); x.lineTo(px, bb + 7 * m + 7 * m); x.lineTo(px + 1.5, bb + 7 * m); x.closePath(); x.fill(); }); }
      }
      // aerial haze: the foot of every ring melts toward the horizon colour (the fog does the rest)
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'source-atop'; const gr = x.createLinearGradient(0, H, 0, H * .35); gr.addColorStop(0, HORIZON + 'b0'); gr.addColorStop(1, HORIZON + '00'); x.fillStyle = gr; x.fillRect(0, 0, W, H); x.restore();
      const tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding; tex.wrapS = T.RepeatWrapping; tex.anisotropy = low ? 1 : 4; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter;
      const geo = new T.CylinderGeometry(sp.r, sp.r, sp.h, 96, 1, true); geo.translate(0, sp.y0 + sp.h / 2, 0);
      const mat = new T.MeshBasicMaterial({ map: tex, side: T.BackSide, alphaTest: .42, transparent: false, fog: true }); mat.depthWrite = true;
      const m = new T.Mesh(geo, mat); m.userData.noMerge = true; m.frustumCulled = false; m.name = 'l5ring' + (ri + 1); return m;
    });
  }

  /* low ground-mist ribbons: three thin annuli just below / around the board edge, filaments of noise that drift at different speeds and directions (alpha .08-.14), clear of the playable tiles */
  function mistRibbons(low) {
    const spec = [{ r0: 7.4, r1: 15, y: GY + .12, a: .11, K: 3.4, s: .05, col: '#6683b4' }, { r0: 7.9, r1: 20, y: GY + .46, a: .09, K: 2.5, s: -.034, col: '#5a77a6' }, { r0: 8.6, r1: 26, y: GY + .9, a: .13, K: 1.8, s: .022, col: '#6f8dc0' }].slice(0, low ? 2 : 3);
    return spec.map(o => {
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide,
        uniforms: { uT: { value: 0 }, uCol: { value: lin(o.col) }, uA: { value: o.a }, uK: { value: o.K }, uS: { value: o.s }, uR0: { value: o.r0 }, uR1: { value: o.r1 } },
        vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'uniform float uT, uA, uK, uS, uR0, uR1; uniform vec3 uCol; varying vec2 vP;\nfloat h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }\nfloat fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.07 + 1.3; a *= .5; } return s; }\n' +
          'void main(){ float r = length(vP), an = atan(vP.y, vP.x); vec2 dir = vec2(cos(an), sin(an)); vec2 p = dir * uK * 2. + vec2(r * .16 + uT * uS, uT * uS * .6); float f = fbm(p) * .65 + .35 * fbm(p * 2.3 + 4.1 - uT * uS);\n float fil = smoothstep(.42, .8, f); float rad = smoothstep(uR0, uR0 + 3., r) * (1. - smoothstep(uR1 - 6., uR1, r)); gl_FragColor = vec4(uCol, uA * fil * rad * 1.9); }' });
      const mesh = new T.Mesh(new T.RingGeometry(o.r0, o.r1, 72, 1), m); mesh.rotation.x = -Math.PI / 2; mesh.position.y = o.y; mesh.renderOrder = 6; mesh.userData.noMerge = true; mesh.frustumCulled = false; return mesh;
    });
  }

  /* floating motes / ash: one Points draw; the drift is computed in the vertex shader (no per-frame CPU work) */
  function motes(n) {
    const g = new T.BufferGeometry(), seed = new Float32Array(n * 4), r = rng(77); for (let i = 0; i < n; i++) { const a = r() * TAU, d = 3 + Math.pow(r(), .6) * 20; seed.set([Math.sin(a) * d, r(), -Math.cos(a) * d, r()], i * 4); }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aS', new T.BufferAttribute(seed, 4));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false, uniforms: { uT: { value: 0 }, uPx: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: 'attribute vec4 aS; uniform float uT, uPx; varying float vA; varying float vW;\nvoid main(){ float t = uT, s = aS.w; vec3 p = vec3(aS.x, 0., aS.z); p.x += sin(t * .11 + s * 40.) * 1.6 + t * .06; p.z += cos(t * .09 + s * 30.) * 1.6; p.y = ' + (GY).toFixed(2) + ' + mod(aS.y * 9. + t * (.05 + s * .12), 9.) + sin(t * .4 + s * 20.) * .25;\n vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float d = -mv.z; gl_PointSize = clamp((1.1 + s * 2.3) * uPx * 14. / max(d, 1.), 1., 5.); vA = (.35 + .65 * (.5 + .5 * sin(t * (.6 + s * 1.7) + s * 60.))) * smoothstep(0., 1.2, p.y - ' + (GY).toFixed(2) + ') * (1. - smoothstep(7., 9., p.y - ' + (GY).toFixed(2) + ')); vW = step(.86, s); }',
      fragmentShader: 'varying float vA; varying float vW; void main(){ vec2 q = gl_PointCoord - .5; float a = smoothstep(.5, .1, length(q)) * vA; if (a < .01) discard; vec3 c = mix(vec3(.50, .62, .85), vec3(1., .62, .30), vW); gl_FragColor = vec4(c * a * .55, a); }' });
    const pts = new T.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 7; pts.userData.noMerge = true; return pts;
  }
  /* ---------------------------------------------------------------- props */
  function terrainMesh() {
    const SZ = 280, N = lowTier() ? 90 : 130, g = new T.PlaneGeometry(SZ, SZ, N, N); g.rotateX(-Math.PI / 2); const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color(), lo = new T.Color('#0b1118'), mid = new T.Color('#1b2430'), hi = new T.Color('#33425a'), top = new T.Color('#6b7f99'), farA = lin('#0b101c'), farB = lin('#16203a');   // beyond the graveyard the hills fade to the silhouette rings' palette (aerial perspective), so the rings carry the skyline
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y = hgt(x, z); p.setY(i, y); const t = (y - GY + 6) / 36, n = ENV.vn(x * .4, z * .4, 6), rr = Math.hypot(x, z); c.copy(lo).lerp(mid, sm(0, .35, t)).lerp(hi, sm(.3, .7, t)).lerp(top, sm(.78, 1, t) * .6).multiplyScalar(.85 + n * .35); c.lerp(farA, sm(52, 92, rr) * .94).lerp(farB, sm(96, 140, rr) * .75).multiplyScalar(.9 + n * .2); col.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new T.BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0, flatShading: true })); m.receiveShadow = false; m.userData.noMerge = true; return m;
  }
  /* a bare gothic tree: a trunk that forks into twisting branches, drawn as one merged tapered-cylinder mesh */
  function deadTree(seed) {
    const r = rng(seed), L = [], br = (p, dir, len, rad, depth) => {
      const end = p.clone().addScaledVector(dir, len), g = new T.CylinderGeometry(rad * .62, rad, len, 5), q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), dir), mid = p.clone().addScaledVector(dir, len / 2);
      L.push(part(g, '#0c0f13', new T.Matrix4().compose(mid, q, new T.Vector3(1, 1, 1)))); if (depth <= 0) return;
      const n = depth > 2 ? 2 : 2 + (r() < .5 ? 1 : 0); for (let i = 0; i < n; i++) { const d = dir.clone().add(new T.Vector3((r() - .5) * 1.5, (r() - .2) * .7 + .25, (r() - .5) * 1.5)).normalize(); br(end, d, len * (.68 + r() * .12), rad * .64, depth - 1); } };
    br(new T.Vector3(), new T.Vector3((r() - .5) * .25, 1, (r() - .5) * .25).normalize(), 2.6, .34, 4); return merge(L);
  }
  /* graveyard furniture: slabs, crosses, obelisks, broken pillars, iron fence panels, a mausoleum */
  function gravestones() {
    const out = [], lowT = lowTier(), r = rng(33), stone = new T.MeshStandardMaterial({ map: stoneTex(4, '#2e353f'), roughness: .86, metalness: 0, color: '#aab4c4', envMapIntensity: .3 }), iron = new T.MeshStandardMaterial({ color: '#10141a', roughness: .42, metalness: .75 });
    const slabShape = (() => { const s = new T.Shape(); s.moveTo(-.4, 0); s.lineTo(.4, 0); s.lineTo(.4, .8); s.absarc(0, .8, .4, 0, Math.PI, false); s.lineTo(-.4, 0); return s; })();
    const types = [
      { geo: new T.ExtrudeGeometry(slabShape, { depth: .16, bevelEnabled: false }), n: lowT ? 22 : 42, s: [.8, 1.3] },
      { geo: merge([box(.18, 1.5, .16, '#3a434f', 0, 0, 0), box(.8, .18, .16, '#343c47', 0, .85, 0), box(.5, .2, .5, '#2f3640', 0, -.1, 0), part(new T.TorusGeometry(.27, .05, 5, 12), '#3a434f', M(0, .9, 0)), box(.2, .06, .2, '#2d4a2c', .1, .02, .1)]), n: lowT ? 10 : 20, s: [.8, 1.3], col: true },
      { geo: merge([cyl(.34, .26, 1.9, 4, '#39424e', 0, 0, 0), cone(.27, .5, 4, '#2f3742', 0, 1.9, 0), box(.8, .22, .8, '#2f3640', 0, -.05, 0), box(.5, .12, .5, '#2d4a2c', 0, .2, 0)]), n: lowT ? 4 : 8, s: [.8, 1.2], col: true },
      { geo: merge([cyl(.36, .34, 1.1, 8, '#3a434f', 0, 0, 0), cone(.34, .5, 5, '#2d3540', .1, 1.0, 0), cyl(.38, .38, .12, 8, '#2d4a2c', 0, .5, 0)]), n: lowT ? 3 : 6, s: [.8, 1.4], col: true }];
    types.forEach((tp, ti) => {
      const mat = tp.col ? new T.MeshStandardMaterial({ vertexColors: true, roughness: .75, map: null }) : stone, im = new T.InstancedMesh(tp.geo, mat, tp.n), m4 = new T.Matrix4(); let k = 0;
      for (let i = 0; i < tp.n * 8 && k < tp.n; i++) { const a = r() * TAU, d = 10.6 + r() * 9, x = Math.sin(a) * d, z = -Math.cos(a) * d; if (Math.abs(x + 1.5) < 3.4 && z < -8) continue; if (E.placed.some(q => Math.hypot(q[0] - x, q[1] - z) < 1.5)) continue; E.placed.push([x, z]); const s = tp.s[0] + r() * (tp.s[1] - tp.s[0]); m4.compose(new T.Vector3(x, GY - .05 - r() * .15, z), new T.Quaternion().setFromEuler(new T.Euler((r() - .5) * .22, a + Math.PI + (r() - .5) * .6, (r() - .5) * .2)), new T.Vector3(s, s, s)); im.setMatrixAt(k++, m4); }
      im.count = k; im.instanceMatrix.needsUpdate = true; im.castShadow = false; im.userData.noMerge = true; out.push(im);
    });
    // wrought-iron fence sections on an arc, with gaps
    const fl = [], pk = 1.04; for (let i = -4; i <= 4; i++) { fl.push(box(.04, pk, .04, '#10141a', i * .14, 0, 0)); fl.push(cone(.05, .16, 4, '#10141a', i * .14, pk, 0)); } fl.push(box(1.3, .05, .05, '#10141a', 0, .2, 0)); fl.push(box(1.3, .05, .05, '#10141a', 0, .8, 0));
    const fg = merge(fl), fim = new T.InstancedMesh(fg, new T.MeshStandardMaterial({ vertexColors: true, roughness: .42, metalness: .75 }), 60), m4 = new T.Matrix4(); let fk = 0;
    for (let a = .3; a < TAU && fk < 60; a += 1.3 / 20.5) { const ang = a, near = Math.abs(Math.sin(ang * 3.1) + Math.cos(ang * 1.7)) > .9; if (near) continue; const x = Math.sin(ang) * 20.5, z = -Math.cos(ang) * 20.5; if (Math.abs(x + 1.5) < 4 && z < 0) continue; m4.compose(new T.Vector3(x, GY, z), new T.Quaternion().setFromEuler(new T.Euler(0, -ang, (r() - .5) * .04)), new T.Vector3(1, 1, 1)); fim.setMatrixAt(fk++, m4); }
    fim.count = fk; fim.instanceMatrix.needsUpdate = true; fim.userData.noMerge = true; out.push(fim);
    // the mausoleum and its broken pillars (east side, outside every sightline)
    const gable = (() => { const sh = new T.Shape(); sh.moveTo(-2.7, 0); sh.lineTo(2.7, 0); sh.lineTo(0, 2.1); sh.closePath(); return new T.ExtrudeGeometry(sh, { depth: 4.5, bevelEnabled: false }); })();
    const arch = (() => { const sh = new T.Shape(); sh.moveTo(-.62, 0); sh.lineTo(.62, 0); sh.lineTo(.62, 1.5); sh.quadraticCurveTo(.5, 2.35, 0, 2.7); sh.quadraticCurveTo(-.5, 2.35, -.62, 1.5); sh.closePath(); return new T.ExtrudeGeometry(sh, { depth: .2, bevelEnabled: false }); })();
    const ML = [box(4.2, 3.2, 3.6, '#46505e', 0, 0, 0), box(4.8, .3, 4.2, '#363f4c', 0, 3.2, 0), part(gable, '#1f2630', M(0, 3.45, 2.25, Math.PI)), part(arch, '#06080c', M(0, 0, 1.72)),
      box(1.7, .12, .9, '#3a4350', 0, 0, 2.2), box(2.1, .12, .5, '#343c48', 0, -.1, 2.55), box(.4, 3.6, .5, '#3a4350', -2.05, 0, 1.75), box(.4, 3.6, .5, '#3a4350', 2.05, 0, 1.75),
      box(.2, 1.3, .16, '#46505e', 0, 5.3, 0), box(.7, .18, .16, '#46505e', 0, 5.0, 0), box(.5, .4, .3, '#2d4a2c', -1.6, 3.5, 1.9), box(.6, .3, .3, '#2d4a2c', 1.4, 3.5, -1.9)];
    [-1.75, 1.75].forEach(x => ML.push(cyl(.24, .2, 3.0, 8, '#4d5867', x, 0, 2.1)));
    const stoneM = new T.MeshStandardMaterial({ vertexColors: true, roughness: .88, metalness: 0, map: (() => { const t = stoneTex(6, '#6b7686'); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(2, 2); return t; })(), envMapIntensity: .3 });
    const mg = new T.Mesh(merge(ML), stoneM); mg.position.set(18.2, GY, 3.6); mg.rotation.y = -Math.PI / 2 - .25; mg.userData.noMerge = true; out.push(mg);
    const bp = []; [[15.2, 11.5], [-16.5, 9], [-13.5, -12.5], [13.5, -14], [-4, 18.6]].forEach(([x, z], i) => { const h = 1.4 + r() * 1.8; bp.push(part(new T.CylinderGeometry(.34, .4, h, 8), '#46515f', M(x, GY + h / 2, z, 0, 1, 1, 1, (r() - .5) * .12, (r() - .5) * .12))); bp.push(part(new T.ConeGeometry(.4, .5, 5), '#3a4452', M(x, GY + h + .1, z, r() * 3, 1, .6, 1))); bp.push(part(new T.BoxGeometry(.9, .3, .9), '#3a4452', M(x, GY + .1, z))); });
    const bpm = new T.Mesh(merge(bp), new T.MeshStandardMaterial({ vertexColors: true, roughness: .8 })); bpm.userData.noMerge = true; out.push(bpm);
    return out;
  }
  /* iron braziers round the cobble ring: a bowl on three legs, an ember glow and a flame that flickers */
  function braziers() {
    const out = [], n = lowTier() ? 4 : 6, L = [], flame = new T.PlaneGeometry(.9, 1.5);
    L.push(cyl(.46, .6, .5, 10, '#16191f', 0, 1.0, 0)); [0, 1, 2].forEach(i => { const a = i / 3 * TAU; L.push(part(new T.CylinderGeometry(.04, .05, 1.1, 5), '#16191f', M(Math.cos(a) * .32, .55, Math.sin(a) * .32, 0, 1, 1, 1, Math.sin(a) * .12, -Math.cos(a) * .12))); });
    const geo = merge(L), mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .7 }), flames = [], lights = [];
    for (let i = 0; i < n; i++) { const a = (i + .5) / n * TAU + .3, x = Math.sin(a) * 10.4, z = -Math.cos(a) * 10.4, g = new T.Group(); g.position.set(x, GY, z); g.add(new T.Mesh(geo, mat));
      const fm = new T.MeshBasicMaterial({ map: flameTex(), color: hdr('#ff9a3a', .85), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), f = new T.Mesh(flame, fm); f.position.y = 1.9; f.userData.noMerge = true; g.add(f); flames.push({ f, ph: i * 1.7, g });
      const gl = new T.Sprite(new T.SpriteMaterial({ map: ENV.glowTex(), color: hdr('#ff8a2a', .4), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); gl.scale.set(2.4, 2.4, 1); gl.position.y = 1.9; g.add(gl); flames[i].gl = gl;
      out.push(g); }   // no PointLights: the warm glow is the additive sprite alone (every light costs every lit fragment)
    return { groups: out, flames };
  }
  let _ft = null; const flameTex = () => _ft || (_ft = canvasTex(64, (x, S) => { const g = x.createRadialGradient(S / 2, S * .62, 1, S / 2, S * .6, S * .5); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(.3, 'rgba(255,150,40,.85)'); g.addColorStop(1, 'rgba(255,60,0,0)'); x.fillStyle = g; x.save(); x.translate(S / 2, S / 2); x.scale(.55, 1); x.translate(-S / 2, -S / 2); x.fillRect(0, 0, S, S); x.restore(); }, { srgb: true }));
  /* ground mist: big noise-alpha discs drifting at several heights; the low ones fade out over the board so it stays crisp */
  function mistLayer(o) {
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: T.DoubleSide,
      uniforms: { uT: { value: 0 }, uCol: { value: new T.Color(o.col) }, uA: { value: o.a }, uS: { value: o.s }, uV: { value: o.v }, uHole: { value: o.hole || 0 }, uFlash: { value: 0 }, uR: { value: o.r } },
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uT, uA, uS, uHole, uFlash, uR; uniform vec3 uCol; uniform vec2 uV; varying vec3 vP;\nfloat h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }\nfloat fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * n(p); p = p * 2.1 + 1.7; a *= .5; } return s; }\nvoid main(){ vec2 p = vP.xy * uS + uV * uT; float d = fbm(p) * .8 + fbm(p * 2.3 - uV * uT * .6) * .35; float r = length(vP.xy); float a = smoothstep(.34, .78, d) * uA * (1. - smoothstep(uR * .72, uR, r)); a *= mix(1., smoothstep(uHole * .8, uHole * 1.35, r), step(.5, uHole)); gl_FragColor = vec4(uCol * (1. + uFlash * 2.2), a); }' });
    const mesh = new T.Mesh(new T.CircleGeometry(o.r, 48), m); mesh.rotation.x = -Math.PI / 2; mesh.position.y = o.y; mesh.renderOrder = 5; mesh.userData.noMerge = true; mesh.frustumCulled = false; return mesh;
  }
  /* the river in the gorge: dark water with a cold sheen, the moon's glitter and a shifting ripple */
  function river() {
    const m = new T.ShaderMaterial({ fog: false, uniforms: { uT: { value: 0 }, uMoon: { value: MOON.clone() }, uFlash: { value: 0 } }, transparent: false,
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'uniform float uT, uFlash; uniform vec3 uMoon; varying vec3 vW;\nfloat h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1., 1.)), f.x), f.y); }\nvoid main(){ vec3 v = normalize(vW - cameraPosition); vec2 p = vW.xz * .35; float rip = n(p + vec2(uT * .15, uT * .1)) + n(p * 2.2 - vec2(uT * .2, 0.)) * .5; vec3 nrm = normalize(vec3((rip - .75) * .5, 1., (n(p * 1.7 + 5.) - .5) * .4)); vec3 rf = reflect(v, nrm); float fr = pow(1. - max(dot(-v, vec3(0., 1., 0.)), 0.), 3.); vec3 sky = mix(vec3(.05, .08, .13), vec3(.25, .34, .48), smoothstep(0., .4, rf.y) * 0. + (1. - rf.y)); float g = pow(max(dot(rf, normalize(uMoon)), 0.), 90.) * 2.4; vec3 c = mix(vec3(.015, .03, .05), sky * .7, fr * .8 + .15) + vec3(.75, .85, 1.) * g + vec3(.2, .3, .5) * uFlash; gl_FragColor = vec4(c, 1.); }' });
    const mesh = new T.Mesh(new T.PlaneGeometry(200, 56), m); mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, GY - 11.5, -42); mesh.userData.noMerge = true; return mesh;
  }
  /* the board: a placeholder of cold marble and slate on a stone plinth (the real board design comes later), tile (c, r) at x = c - 3.5, z = 3.5 - r, tops at y = 0 */
  /* ---------------- the board: a centuries-old, rain-slicked gothic relic ----------------
     8 x 8 bevelled slabs (the exact grid: tile (c, r) at x = c - 3.5, z = 3.5 - r, tops at y = 0) in four instanced meshes (plain / filigree
     limestone, plain / cracked basalt), sunken moss mortar, a runic inlaid border, three chamfered plinth tiers, an iron rail,
     four obelisks with crouching gargoyles, moss mounds and tilted sunken slabs on the ground. The tile materials are returned in
     userData.wet so the update loop can make them react to the rain and to every lightning flash. */
  function bevelGeo(w, h, d, bv) {          // a chamfered box, top at y = 0, bottom at y = -h; UVs are projected from the position (metres)
    const sh = new T.Shape(), a = w / 2 - bv, b = d / 2 - bv; sh.moveTo(-a, -b); sh.lineTo(a, -b); sh.lineTo(a, b); sh.lineTo(-a, b); sh.closePath();
    const g = new T.ExtrudeGeometry(sh, { depth: Math.max(.001, h - 2 * bv), bevelEnabled: true, bevelThickness: bv, bevelSize: bv, bevelSegments: 1, steps: 1 });
    g.rotateX(-Math.PI / 2); g.translate(0, -bv, 0);   // extrusion z -> y; the top now sits at y = (h - 2bv) + bv - bv ... fixed just below
    g.computeBoundingBox(); g.translate(0, -g.boundingBox.max.y, 0); g.computeVertexNormals(); return g;
  }
  function projectUV(g, sx, ox = 0, oz = 0) {   // tiles: top faces map 0..1 across the face, sides use height
    const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      if (ay >= ax && ay >= az) uv.set([(x + ox) * sx, (z + oz) * sx], i * 2); else if (ax >= az) uv.set([(z + oz) * sx, y * sx], i * 2); else uv.set([(x + ox) * sx, y * sx], i * 2); }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); return g;
  }
  function tileTex(kind, seed) {              // 256 px per slab: limestone (plain / filigree) or basalt (plain / cracked)
    return canvasTex(256, (x, S) => {
      const r = rng(seed), lite = kind[0] === 'l', base = lite ? '#7a828e' : '#181b22'; x.fillStyle = base; x.fillRect(0, 0, S, S);
      for (let i = 0; i < 2400; i++) { const v = (r() - .5) * (lite ? 46 : 22), s = 1 + r() * 4; x.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`; x.fillRect(r() * S, r() * S, s, s); }   // stone grain
      if (lite) { for (let i = 0; i < 14; i++) { const cx = r() * S, cy = r() * S, rr = 16 + r() * 34; const g = x.createRadialGradient(cx, cy, 0, cx, cy, rr); g.addColorStop(0, 'rgba(70,82,98,.30)'); g.addColorStop(1, 'rgba(70,82,98,0)'); x.fillStyle = g; x.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); }   // mottled damp patches
        for (let i = 0; i < 26; i++) { const e = r() * 4 | 0, t = r() * S, d = r() * 14, px = e === 0 ? t : e === 1 ? S - d : e === 2 ? t : d, py = e === 0 ? d : e === 1 ? t : e === 2 ? S - d : t, rr = 6 + r() * 16; const g = x.createRadialGradient(px, py, 0, px, py, rr); g.addColorStop(0, 'rgba(62,86,52,.55)'); g.addColorStop(1, 'rgba(62,86,52,0)'); x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2); } }   // moss creeping in from the edges
      else { for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(150,170,195,${.05 + r() * .10})`; x.fillRect(r() * S, r() * S, 1 + r() * 1.5, 1 + r() * 1.5); }   // damp micro-pitting
        for (let i = 0; i < 6; i++) { const cx = r() * S, cy = r() * S, rr = 20 + r() * 40, g = x.createRadialGradient(cx, cy, 0, cx, cy, rr); g.addColorStop(0, 'rgba(120,150,190,.10)'); g.addColorStop(1, 'rgba(120,150,190,0)'); x.fillStyle = g; x.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); } }   // wet sheen patches
      const crack = (n, a) => { for (let i = 0; i < n; i++) { let px = r() * S, py = r() * S, an = r() * TAU; x.strokeStyle = lite ? `rgba(20,26,36,${a})` : `rgba(120,138,160,${a})`; x.lineWidth = .8 + r() * .7; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 7; k++) { an += (r() - .5) * 1.1; px += Math.cos(an) * (10 + r() * 14); py += Math.sin(an) * (10 + r() * 14); x.lineTo(px, py); } x.stroke(); } };
      crack(lite ? 2 : 3, lite ? .5 : .30); if (kind === 'd2') crack(5, .34);
      if (kind === 'l2') {                    // carved filigree: an inset border with corner curls and a centre rosette
        x.strokeStyle = 'rgba(38,48,64,.62)'; x.lineWidth = 3; x.strokeRect(22, 22, S - 44, S - 44); x.lineWidth = 1.6; x.strokeRect(32, 32, S - 64, S - 64);
        [[34, 34, 0], [S - 34, 34, 1], [S - 34, S - 34, 2], [34, S - 34, 3]].forEach(([cx, cy, q]) => { x.save(); x.translate(cx, cy); x.rotate(q * Math.PI / 2); x.beginPath(); x.arc(14, 14, 12, Math.PI, Math.PI * 1.5); x.moveTo(14, 2); x.arc(14, 14, 7, Math.PI * 1.1, Math.PI * 1.9); x.stroke(); x.restore(); });
        x.lineWidth = 2.2; x.beginPath(); x.arc(S / 2, S / 2, 38, 0, TAU); x.stroke(); for (let i = 0; i < 8; i++) { const a = i * TAU / 8; x.beginPath(); x.ellipse(S / 2 + Math.cos(a) * 26, S / 2 + Math.sin(a) * 26, 15, 6, a, 0, TAU); x.stroke(); }
        x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.arc(S / 2 - 1, S / 2 - 1, 9, 0, TAU); x.fill(); }
      x.strokeStyle = lite ? 'rgba(255,255,255,.16)' : 'rgba(170,190,220,.14)'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, S - 3, S - 3);   // worn, lit rim
    }, { srgb: true });
  }
  const RUNES = [[[.5, 0, .5, 1], [.5, .35, .85, .12], [.5, .62, .85, .4]], [[.2, 0, .2, 1], [.2, .15, .78, .45], [.78, .45, .2, .72]], [[.25, 0, .25, 1], [.25, .12, .78, .3], [.78, .3, .25, .5]], [[.5, 0, .5, 1], [.5, .2, .15, .55], [.5, .2, .85, .55]], [[.25, 0, .25, 1], [.75, 0, .75, 1], [.25, .5, .75, .15]], [[.5, 0, .5, 1], [.5, 0, .85, .3], [.5, .5, .85, .8]]];
  function runeTex(glow) {                    // a 4 m strip of inlaid runes (stone with carved glyphs, or the same glyphs as an emissive mask)
    return canvasTex(1024, (x, S) => {
      const r = rng(41); x.fillStyle = glow ? '#000' : '#242b36'; x.fillRect(0, 0, S, S);
      if (!glow) { for (let i = 0; i < 1800; i++) { const v = (r() - .5) * 28; x.fillStyle = v > 0 ? `rgba(255,255,255,${v / 255})` : `rgba(0,0,0,${-v / 255})`; x.fillRect(r() * S, r() * S, 1 + r() * 3, 1 + r() * 3); } }
      x.lineCap = 'round'; const cell = S / 8; for (let i = 0; i < 8; i++) { const gx = i * cell + cell * .26, gw = cell * .5, gy = S * .3, gh = S * .4; x.strokeStyle = glow ? '#fff' : '#0b0f15'; x.lineWidth = glow ? 11 : 15; RUNES[(i * 5 + 1) % 6].forEach(([a, b, c, d]) => { x.beginPath(); x.moveTo(gx + a * gw, gy + b * gh); x.lineTo(gx + c * gw, gy + d * gh); x.stroke(); }); }
      x.strokeStyle = glow ? '#7fb4ff' : '#5a6678'; x.lineWidth = glow ? 5 : 6; x.strokeRect(6, S * .12, S - 12, S * .76);
    }, { srgb: !glow, repeat: 1 });
  }
  function gargoyle() {                       // a crouching gargoyle from a dozen primitives (+Z is the way it faces)
    const L = [], c = '#39424f', d = '#2a313c';
    L.push(part(new T.BoxGeometry(.34, .24, .48), c, M(0, .2, -.02, 0, 1, 1, 1, -.18)));                         // hunched torso
    L.push(part(new T.BoxGeometry(.24, .13, .22), d, M(0, .06, .22)));                                              // forepaws
    L.push(part(new T.BoxGeometry(.28, .13, .22), d, M(0, .06, -.22)));                                            // hind legs
    L.push(part(new T.BoxGeometry(.2, .2, .22), c, M(0, .38, .26, 0, 1, 1, 1, .12)));                              // head
    L.push(part(new T.BoxGeometry(.13, .1, .15), d, M(0, .33, .4, 0, 1, 1, 1, .3)));                               // snout
    [-1, 1].forEach(s => { L.push(part(new T.ConeGeometry(.04, .17, 5), '#20262f', M(s * .08, .52, .22, 0, 1, 1, 1, -.25, -s * .25)));   // horns
      L.push(part(new T.BoxGeometry(.02, .3, .34), d, M(s * .2, .45, -.12, 0, 1, 1, 1, .15, -s * .55)));              // wings
      L.push(part(new T.BoxGeometry(.02, .22, .3), c, M(s * .34, .56, -.16, 0, 1, 1, 1, .25, -s * .85))); });
    L.push(part(new T.ConeGeometry(.045, .3, 5), d, M(0, .12, -.5, 0, 1, 1, 1, Math.PI / 2 + .2)));                 // tail
    return L;
  }
  function board(env) {
    const g = new T.Group(), r = rng(19), low = lowTier(), wet = [];
    const mk = (map, o = {}) => { const m = new T.MeshStandardMaterial(Object.assign({ map, bumpMap: map, bumpScale: 1.6, roughness: .74, metalness: 0, envMapIntensity: .22 }, o)); wet.push(m); return m; };
    // 1. the 64 slabs, bevelled so every edge catches the moon and the lightning
    const tg = projectUV(bevelGeo(.97, .12, .97, .02), 1 / .97, .485, .485); tg.translate(0, .004, 0); const kindsX = null, kinds = { l1: mk(tileTex('l1', 11), { color: '#ffffff' }), l2: mk(tileTex('l2', 12), { color: '#ffffff' }), d1: mk(tileTex('d1', 13), { roughness: .7 }), d2: mk(tileTex('d2', 14), { roughness: .68 }) };
    const slots = { l1: [], l2: [], d1: [], d2: [] };
    for (let rr = 0; rr < 8; rr++) for (let c = 0; c < 8; c++) { const lite = (c + rr) % 2 === 1, k = (lite ? 'l' : 'd') + (r() < (lite ? .3 : .34) ? 2 : 1); slots[k].push([c - 3.5, 3.5 - rr]); }
    Object.keys(slots).forEach(k => { const im = new T.InstancedMesh(tg, kinds[k], Math.max(1, slots[k].length)), m4 = new T.Matrix4(), col = new T.Color(); im.count = slots[k].length;
      slots[k].forEach(([x, z], i) => { m4.makeTranslation(x, 0, z); im.setMatrixAt(i, m4); const v = .86 + r() * .18; col.setRGB(v, v, v * (.98 + r() * .04)); im.setColorAt(i, col); });
      im.receiveShadow = true; im.userData.noMerge = true; g.add(im); });
    // 2. sunken mortar with moss in the seams
    const gm = new T.MeshStandardMaterial({ map: canvasTex(1024, (x, S) => { const q = rng(23); x.fillStyle = '#06080b'; x.fillRect(0, 0, S, S);
        for (let i = 0; i <= 8; i++) { const p = (i + .05) / 8.1 * S; for (let k = 0; k < 90; k++) { const t = q() * S, w = 1 + q() * 5, green = q() < .6; x.fillStyle = green ? `rgba(${28 + q() * 20 | 0},${52 + q() * 34 | 0},${30 + q() * 16 | 0},${.35 + q() * .4})` : `rgba(120,135,120,${.12 + q() * .14})`; x.fillRect(p - w / 2 + (q() - .5) * 4, t, w, 2 + q() * 9); x.fillRect(t, p - w / 2 + (q() - .5) * 4, 2 + q() * 9, w); } } }, { srgb: true }), roughness: .92, metalness: 0 });
    const grout = new T.Mesh(new T.BoxGeometry(8.1, .1, 8.1), gm); grout.position.y = -.075; grout.receiveShadow = true; grout.userData.noMerge = true; g.add(grout);
    // 3. the inner border: slate with a tarnished silver and iron inlay and the file / rank letters (A-H, 1-8) engraved into it; the runes run round the plinth top outside it
    const slate = new T.MeshStandardMaterial({ map: stoneTex(17, '#2b323d'), roughness: .55, metalness: .06, color: '#8d99ab', envMapIntensity: .6 });
    [[0, -4.275, 9.1, .55, 0], [0, 4.275, 9.1, .55, 0], [-4.275, 0, .55, 8, 0], [4.275, 0, .55, 8, 0]].forEach(([x, z, w, d]) => { const m = new T.Mesh(new T.BoxGeometry(w, .1, d), slate); m.position.set(x, -.03, z); m.receiveShadow = true; m.userData.noMerge = true; g.add(m); });
    const inl = [], sil = '#a3adbb', irn = '#1a1f27';   // inlay lines: silver on the grid side, iron on the outer rim, a silver dot at every file / rank
    [[0, -4.04, 8.1, .028, sil], [0, 4.04, 8.1, .028, sil], [-4.04, 0, .028, 8.1, sil], [4.04, 0, .028, 8.1, sil], [0, -4.52, 9.1, .05, irn], [0, 4.52, 9.1, .05, irn], [-4.52, 0, .05, 9.0, irn], [4.52, 0, .05, 9.0, irn]].forEach(([x, z, w, d, c]) => inl.push(part(new T.BoxGeometry(w, .016, d), c, M(x, .026, z))));
    const inlay = new T.Mesh(merge(inl), new T.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .85, envMapIntensity: 1.2 })); inlay.userData.noMerge = true; g.add(inlay);
    const lt = canvasTex(1024, (x, S) => { x.clearRect(0, 0, S, S); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 150px Georgia, "Times New Roman", serif'; const ch = 'ABCDEFGH12345678';
        for (let i = 0; i < 16; i++) { const cx = (i % 4) * 256 + 128, cy = (i / 4 | 0) * 256 + 128; x.lineWidth = 12; x.strokeStyle = 'rgba(10,13,18,.9)'; x.strokeText(ch[i], cx, cy); x.fillStyle = '#b4bfce'; x.fillText(ch[i], cx, cy); x.fillStyle = 'rgba(255,255,255,.35)'; x.fillText(ch[i], cx - 3, cy - 3); } }, { srgb: true });
    const lq = [], lp = [], lu = []; const addQ = (cx, cz, i) => { const u0 = (i % 4) / 4, v0 = 1 - ((i / 4 | 0) + 1) / 4, h = .17; lp.push(cx - h, .027, cz + h, cx + h, .027, cz + h, cx + h, .027, cz - h, cx - h, .027, cz + h, cx + h, .027, cz - h, cx - h, .027, cz - h); lu.push(u0, v0, u0 + .25, v0, u0 + .25, v0 + .25, u0, v0, u0 + .25, v0 + .25, u0, v0 + .25); };
    for (let k = 0; k < 8; k++) { const c = k - 3.5; addQ(c, 4.295, k); addQ(c, -4.295, k); addQ(-4.295, 3.5 - k, 8 + k); addQ(4.295, 3.5 - k, 8 + k); }   // files along the long edges, ranks 1-8 (White's rank 1 at +z) down the short ones
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3)); lg.setAttribute('uv', new T.Float32BufferAttribute(lu, 2)); lg.computeVertexNormals();
    const letters = new T.Mesh(lg, new T.MeshStandardMaterial({ map: lt, transparent: true, alphaTest: .35, roughness: .4, metalness: .6, emissive: new T.Color('#7fa6d8'), emissiveMap: lt, emissiveIntensity: .12, envMapIntensity: 1, side: T.DoubleSide })); letters.userData.noMerge = true; g.add(letters);
    const bandMat = (len) => { const mp = runeTex(false), em = runeTex(true); [mp, em].forEach(t => { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(len / 4, 1); }); return new T.MeshStandardMaterial({ map: mp, emissiveMap: em, emissive: new T.Color('#5f9bff'), emissiveIntensity: .35, roughness: .42, metalness: .08, envMapIntensity: .6 }); };
    const bl = bandMat(10.2), bs = bandMat(9.1); E.runes = [bl, bs];
    [[0, -4.825, 10.2, .55, bl, 0], [0, 4.825, 10.2, .55, bl, 0], [-4.825, 0, 9.1, .55, bs, Math.PI / 2], [4.825, 0, 9.1, .55, bs, Math.PI / 2]].forEach(([x, z, w, d, mat, ry]) => {
      const m = new T.Mesh(new T.BoxGeometry(w, .03, d), mat); m.position.set(x, -.07 + .005, z); m.rotation.y = ry; m.receiveShadow = true; m.userData.noMerge = true; g.add(m); });
    // 4. the stepped plinth: three chamfered tiers, stone worn and cracked, moss at the foot
    const stone = (seed, base, rep) => { const t = stoneTex(seed, base); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep); return new T.MeshStandardMaterial({ map: t, roughness: .7, metalness: .04, color: '#9aa6b8', envMapIntensity: .55 }); };
    [[10.2, .5, -.3, 14, '#323a47'], [11.4, .5, -.8, 15, '#2c333f'], [12.8, .62, -1.3, 16, '#262d38']].forEach(([w, h, y, seed, base], i) => { const geo = projectUV(bevelGeo(w, h, w, .05), 1 / 3), p = new T.Mesh(geo, stone(seed, base, 1)); p.position.y = y + h / 2 - .02 + (i === 2 ? .0 : 0); p.receiveShadow = true; p.castShadow = i === 0; p.userData.noMerge = true; g.add(p); });
    // (no rail: the rim of the board is completely open; the iron fence stands out in the graveyard)
    // 6. four low corner plinths on the second tier, below ankle height and outside the first tier: a stone block with a small iron ember-bowl; the gargoyles crouch on the third tier
    const ob = [], fl = [], gl = gargoyle(), BY = -.57, BR = 5.45; g.userData.flames = fl;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], ci) => { const x = sx * BR, z = sz * BR;
      ob.push(part(new T.BoxGeometry(.5, .2, .5), '#2a313c', M(x, BY + .1, z))); ob.push(part(new T.BoxGeometry(.36, .16, .36), '#323b48', M(x, BY + .28, z)));
      ob.push(part(new T.CylinderGeometry(.17, .09, .1, 8), '#14181e', M(x, BY + .4, z)));                         // the bowl
      [0, 1, 2, 3].forEach(i => { const a = i * Math.PI / 2 + .4; ob.push(part(new T.BoxGeometry(.02, .1, .02), '#14181e', M(x + Math.cos(a) * .15, BY + .46, z + Math.sin(a) * .15))); });
      const fg = new T.Group(); fg.position.set(x, BY + .55, z); const fm = new T.MeshBasicMaterial({ map: flameTex(), color: hdr('#ff7b29', .62), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false }), f = new T.Mesh(new T.PlaneGeometry(.2, .32), fm); f.userData.noMerge = true; fg.add(f);
      const gs = new T.Sprite(new T.SpriteMaterial({ map: ENV.glowTex(), color: hdr('#b81d24', .26), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); gs.scale.set(.85, .85, 1); fg.add(gs);
      fl.push({ f, gl: gs, ph: ci * 1.9 + .6, g: fg }); g.add(fg);
      const x3 = sx * 6.15, z3 = sz * 6.15, y3 = -1.01, ry = Math.atan2(sx, sz); gl.forEach(p => { const q = p.clone(); q.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x3, y3, z3), new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0)), new T.Vector3(1.15, 1.15, 1.15))); ob.push(q); }); });
    const om = new T.Mesh(merge(ob), new T.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: .06, envMapIntensity: .35 })); om.castShadow = false; om.userData.noMerge = true; g.add(om);
    const EN = low ? 6 : 10, ep = new Float32Array(4 * EN * 3), eg = new T.BufferGeometry(); eg.setAttribute('position', new T.BufferAttribute(ep, 3));
    const em = new T.Points(eg, new T.PointsMaterial({ color: hdr('#ff7b29', 1.0), size: .035, transparent: true, opacity: .7, depthWrite: false, blending: T.AdditiveBlending, fog: false, sizeAttenuation: true })); em.frustumCulled = false; em.userData.noMerge = true; g.add(em); g.userData.em = { geo: eg, n: EN };
    // 7. moss mounds along the tiers and the foot, tilted sunken slabs and a mossy ring on the ground
    const ms = [], mr = rng(61); for (let i = 0; i < (low ? 40 : 90); i++) { const a = mr() * TAU, tier = mr() < .5 ? 0 : 1, hw = [5.1, 5.7][tier] - .05 - mr() * .3, d = (mr() - .5) * 2 * hw, side = mr() * 4 | 0, x = side < 2 ? d : (side === 2 ? -hw : hw), z = side < 2 ? (side === 0 ? -hw : hw) : d, y = [-.06, -.56][tier];
      ms.push(part(new T.SphereGeometry(.07 + mr() * .12, 6, 4), mr() < .5 ? '#2d4a2c' : '#3a5a34', M(x, y, z, 0, 1.3, .35, 1))); }
    for (let i = 0; i < 26; i++) { const a = i / 26 * TAU + mr() * .2, hw = 6.4, d = Math.min(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); const rr = hw / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) + .15; ms.push(part(new T.SphereGeometry(.12 + mr() * .15, 6, 4), '#27422a', M(Math.cos(a) * rr, GY + .03, Math.sin(a) * rr, 0, 1.4, .3, 1))); }
    const mm = new T.Mesh(merge(ms), new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })); mm.userData.noMerge = true; g.add(mm);
    const sl = [], sr = rng(73); for (let i = 0; i < (low ? 8 : 14); i++) { const a = i / (low ? 8 : 14) * TAU + sr() * .25, rr = 8.4 + sr() * 2.6, w = .9 + sr() * .9, d = 1.1 + sr() * .9; sl.push(part(new T.BoxGeometry(w, .3, d), sr() < .5 ? '#3a4351' : '#2f3744', M(Math.cos(a) * rr, GY + .0, Math.sin(a) * rr, a + sr() * .6, 1, 1, 1, (sr() - .5) * .14, (sr() - .5) * .14))); }
    const sm = new T.Mesh(merge(sl), new T.MeshStandardMaterial({ vertexColors: true, roughness: .85 })); sm.receiveShadow = true; sm.castShadow = true; sm.userData.noMerge = true; g.add(sm);
    g.userData.wet = wet; return g;
  }
  /* rain: slanted streaks in one LineSegments (animated in the vertex shader), ripples on the puddles in one Points draw */
  function rain(n) {   // thin slanted storm streaks: one camera-facing quad per drop (width ~1.5 mm, never under a pixel), slant 15 degrees from the vertical, fast fall, silver-blue at ~28 % alpha
    const pos = new Float32Array(n * 12), corner = new Float32Array(n * 8), w = new Float32Array(n * 4), idx = new Uint32Array(n * 6), r = rng(77);
    for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 24, x = Math.cos(a) * d, z = Math.sin(a) * d, y = r() * 20, k = r();
      for (let v = 0; v < 4; v++) { pos.set([x, y, z], (i * 4 + v) * 3); w[i * 4 + v] = k; }
      corner.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8); idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aC', new T.BufferAttribute(corner, 2)); g.setAttribute('aW', new T.BufferAttribute(w, 1)); g.setIndex(new T.BufferAttribute(idx, 1));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { uT: { value: 0 }, uWind: { value: new T.Vector2(.5, .2) }, uFlash: { value: 0 }, uA: { value: .28 }, uPx: { value: .00062 } },
      vertexShader: ['attribute vec2 aC; attribute float aW; uniform float uT, uPx; uniform vec2 uWind; varying float vA;',
        'void main(){ vec3 p = position; float sp = 26. + aW * 12.; p.y = mod(p.y - uT * sp, 20.); vec2 w2 = normalize(uWind + vec2(.0001)); float sl = .268 * clamp(length(uWind) * 1.2, .85, 1.25); p.xz += w2 * (20. - p.y) * sl;',
        ' float len = .32 + aW * .5; vec3 e = vec3(w2.x * sl, 1., w2.y * sl) * len; vec4 a0 = modelViewMatrix * vec4(p, 1.), a1 = modelViewMatrix * vec4(p + e, 1.);',
        ' vec4 mv = mix(a0, a1, aC.x); vec3 side = normalize(cross(a1.xyz - a0.xyz, mv.xyz)); float wd = max(.0015, uPx * -mv.z); mv.xyz += side * wd * aC.y;',
        ' vA = 1. - aC.x * .75; gl_Position = projectionMatrix * mv; }'].join('\n'),
      fragmentShader: 'uniform float uA, uFlash; varying float vA; void main(){ gl_FragColor = vec4(vec3(.765, .843, .941) * (1. + uFlash * 2.5), vA * uA * (1. + uFlash * .8)); }' });
    const ls = new T.Mesh(g, m); ls.frustumCulled = false; ls.renderOrder = 8; ls.userData.noMerge = true; return ls;
  }
  function ripples(n, onBoard) {
    const pos = new Float32Array(n * 3), ph = new Float32Array(n), r = rng(onBoard ? 8 : 5); for (let i = 0; i < n; i++) { if (onBoard) pos.set([(r() - .5) * 7.8, .015, (r() - .5) * 7.8], i * 3); else { const a = r() * TAU, d = 7 + r() * 12; pos.set([Math.cos(a) * d, GY + .03, Math.sin(a) * d], i * 3); } ph[i] = r(); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aPh', new T.BufferAttribute(ph, 1));
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { uT: { value: 0 }, uPx: { value: onBoard ? 12 : 70 }, uFlash: { value: 0 } },
      vertexShader: 'attribute float aPh; uniform float uT, uPx; varying float vP; void main(){ vP = fract(aPh + uT * .6); vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = uPx * (.3 + vP) * (24. / -mv.z); }',
      fragmentShader: 'uniform float uFlash; varying float vP; void main(){ float d = length(gl_PointCoord - .5) * 2.; float ring = smoothstep(.16, 0., abs(d - vP * .9)) * (1. - vP); if (d > 1.) discard; gl_FragColor = vec4(vec3(.6, .72, .95) * (1. + uFlash * 2.), ring * .42); }' });
    const pt = new T.Points(g, m); pt.frustumCulled = false; pt.renderOrder = 7; pt.userData.noMerge = true; return pt;
  }
  /* the lightning bolt: a camera-facing ribbon polyline (main stroke + forks), rebuilt on every strike into one preallocated geometry */
  function boltMesh() {
    const MAXV = 2 * 420, g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(MAXV * 3), 3)); g.setAttribute('aU', new T.BufferAttribute(new Float32Array(MAXV), 1)); g.setIndex(new T.BufferAttribute(new Uint16Array(MAXV * 3), 1)); g.setDrawRange(0, 0);
    const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: T.AdditiveBlending, fog: false, side: T.DoubleSide, uniforms: { uA: { value: 0 } },
      vertexShader: 'attribute float aU; varying float vU; void main(){ vU = aU; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p; }',
      fragmentShader: 'uniform float uA; varying float vU; void main(){ float c = 1. - abs(vU); gl_FragColor = vec4(vec3(.7, .82, 1.) * (pow(c, 1.4) * 2.2 + pow(c, 8.) * 2.), uA * pow(c, .8)); }' });
    const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 20; mesh.userData.noMerge = true; return mesh;
  }
  /* bats: a flat silhouette (body + two two-triangle wings) whose wings flap in the vertex shader, one InstancedMesh for every flock */
  function batMesh(n) {
    const v = [], tri = (a, b, c) => v.push(...a, ...b, ...c); tri([0, 0, .28], [-.07, 0, -.1], [.07, 0, -.1]); tri([-.07, 0, .12], [-.04, 0, .3], [-.12, 0, .1]);
    [-1, 1].forEach(s => { tri([s * .05, 0, .12], [s * .05, 0, -.12], [s * .5, 0, .02]); tri([s * .5, 0, .02], [s * .05, 0, -.12], [s * .78, 0, -.22]); tri([s * .5, 0, .02], [s * .78, 0, -.22], [s * .66, 0, .1]); });
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); const ph = new Float32Array(n); for (let i = 0; i < n; i++) ph[i] = Math.random() * 6.28; g.setAttribute('aPh', new T.InstancedBufferAttribute(ph, 1));
    const m = new T.ShaderMaterial({ side: T.DoubleSide, fog: false, uniforms: { uT: { value: 0 }, uC: { value: new T.Color('#03050a') } },
      vertexShader: 'attribute float aPh; uniform float uT; void main(){ vec3 p = position; p.y += sin(uT * 13. + aPh) * abs(p.x) * 1.1; p.z -= abs(p.x) * .25 * (1. + sin(uT * 13. + aPh)) * .5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.); }',
      fragmentShader: 'uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 1.); }' });
    const im = new T.InstancedMesh(g, m, n); im.frustumCulled = false; im.userData.noMerge = true; im.instanceMatrix.setUsage(T.DynamicDrawUsage); return im;
  }

  /* ---------------------------------------------------------------- world assembly */
  function build(ctx) {
    const scene = ctx.scene, low = lowTier(); G = new T.Group(); G.name = 'l5world'; G.visible = false; scene.add(G); E = { placed: [], t: 0, low, flash: 0, strokes: [], next: 6 + Math.random() * 6, last: -1, batFlock: null, nextSweep: 22 + Math.random() * 20 };
    E.env = envMap(ctx.renderer);
    E.sky = skyDome(); G.add(E.sky);
    E.rings = silRings(low); E.rings.forEach(m => G.add(m));
    E.terrain = terrainMesh(); G.add(E.terrain);
    const gm = groundMaps(), disc = new T.Mesh(new T.CircleGeometry(22, 64), new T.MeshStandardMaterial({ map: gm.map, roughnessMap: gm.rough, bumpMap: gm.bump, bumpScale: 1.4, roughness: 1, metalness: 0, envMapIntensity: .12, transparent: true, alphaMap: canvasTex(64, (x, S) => { const gr = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); gr.addColorStop(0, '#fff'); gr.addColorStop(.78, '#fff'); gr.addColorStop(1, '#000'); x.fillStyle = gr; x.fillRect(0, 0, S, S); }), envMapIntensity: .5 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = GY + .02; disc.receiveShadow = true; disc.userData.noMerge = true; G.add(disc);
    E.board = board(E.env); E.board.userData.noMerge = false; G.add(E.board);
    E.castle = castle(); E.castle.position.set(CASTLE.x, CASTLE.y(), CASTLE.z); E.castle.scale.setScalar(1.15); G.add(E.castle);
    { const rg = new T.CylinderGeometry(19, 36, 44, 14, 4, true), rp = rg.attributes.position;   // the rock the castle stands on: jittered flat-shaded cone, so no footprint hangs in the air
      for (let i = 0; i < rp.count; i++) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), k = 1 + (ENV.vn(x * .09 + 4, z * .09, 6) - .5) * .5 * (y < 21 ? 1 : 0); rp.setXYZ(i, x * k, y + (ENV.vn(x * .12, z * .12 + 9, 3) - .5) * 4 * (y < 21 ? 1 : 0), z * k); }
      rg.computeVertexNormals(); const rock = new T.Mesh(rg, new T.MeshStandardMaterial({ color: '#232b38', roughness: .95, metalness: 0, flatShading: true, side: T.DoubleSide, envMapIntensity: .2 }));
      rock.position.set(CASTLE.x, CASTLE.y() - 20, CASTLE.z); rock.userData.noMerge = true; G.add(rock); }
    const br = bridge(); G.add(br.mesh); E.torches = br.torches.map((p, i) => { const s = new T.Sprite(new T.SpriteMaterial({ map: ENV.glowTex(), color: hdr('#ffa040', 1.7), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); s.scale.set(2.2, 2.2, 1); s.position.copy(p); G.add(s); return { s, ph: i * 2.1 }; });
    const rv = river(); G.add(rv); E.river = rv;
    // bare trees: big framing ones close to the board, smaller ones further out
    const tv = [deadTree(1), deadTree(2), deadTree(3)], r = rng(14);
    tv.forEach((geo, vi) => { const n = (low ? 4 : 7) + (vi === 0 ? 3 : 0), im = new T.InstancedMesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), n), m4 = new T.Matrix4(); let k = 0;
      for (let i = 0; i < n * 10 && k < n; i++) { const a = r() * TAU, d = 24 + r() * 26, x = Math.sin(a) * d, z = -Math.cos(a) * d; if (Math.abs(x + 1.5) < 6 && z < -14) continue; const y = hgt(x, z); if (y < GY - 1.5) continue; const s = 1.5 + r() * 1.7; m4.compose(new T.Vector3(x, y - .2, z), new T.Quaternion().setFromEuler(new T.Euler((r() - .5) * .14, r() * 6, (r() - .5) * .14)), new T.Vector3(s, s * (1 + r() * .4), s)); im.setMatrixAt(k++, m4); }
      im.count = k; im.instanceMatrix.needsUpdate = true; im.userData.noMerge = true; G.add(im); });
    gravestones().forEach(o => G.add(o));
    const bz = braziers(); bz.groups.forEach(g => G.add(g)); E.flames = bz.flames.concat(E.board.userData.flames || []);
    // mist: the low layers hug the graveyard (and fade out over the board), the high ones fill the gorge round the bridge and castle crag
    E.mists = [mistLayer({ r: 34, y: GY + .25, col: '#6f8cbc', a: .16, s: .16, v: [.012, .006], hole: 6.6 }), mistLayer({ r: 40, y: GY + .85, col: '#627fae', a: .11, s: .12, v: [-.008, .01], hole: 7.4 }), mistLayer({ r: 90, y: GY - 3.5, col: '#5f7cae', a: .36, s: .07, v: [.01, .004] }), mistLayer({ r: 110, y: GY + 3, col: '#52709f', a: .24, s: .055, v: [-.006, .008] })];
    if (!low) E.mists.push(mistLayer({ r: 120, y: GY + 12, col: '#4f6a98', a: .2, s: .045, v: [.005, -.004] })); E.mists.forEach(m => G.add(m));
    E.ribbons = mistRibbons(low); E.ribbons.forEach(m => G.add(m)); E.motes = motes(low ? 90 : 220); G.add(E.motes);
    E.mistCols = E.mists.map(m => m.material.uniforms.uCol.value.clone());
    E.rain = rain(low ? 900 : 2600); G.add(E.rain); E.rip = ripples(low ? 22 : 70); G.add(E.rip); E.rip2 = ripples(low ? 14 : 36, true); G.add(E.rip2);
    E.bolt = boltMesh(); G.add(E.bolt);
    E.bats = batMesh(low ? 14 : 30); G.add(E.bats); E.batState = [];
    // lights: the moon (the one shadow caster, along MOON, up and to the left of the castle, ice-blue #a8cfff, so pieces are rim-lit and cast long shadows toward the camera), a cold front key, a sky fill, the lightning flash
    E.moon = new T.DirectionalLight('#a8cfff', 1.45); E.moon.position.copy(MOON.clone().multiplyScalar(60)); E.moon.target.position.set(0, 0, 0);
    if (RT) RT.configureSun(E.moon, { enabled: !!(VG.theme && VG.theme.shadows), size: lowTier() ? 512 : 1024, extent: 9, near: 1, far: 90 }); G.add(E.moon, E.moon.target);
    if (E.moon.shadow) { E.moon.shadow.bias = -.0016; E.moon.shadow.normalBias = .09; }   // the bevelled slabs showed striped shadow acne at the far rank
    E.key = new T.DirectionalLight('#7c98d0', .85); E.key.position.set(6, 9, 13); G.add(E.key);
    E.hemiK = .44; E.hemi = new T.HemisphereLight('#22365e', '#0e1217', E.hemiK); G.add(E.hemi);
    E.fl = new T.DirectionalLight('#d9e6ff', 0); E.fl.position.set(0, 12, -20); G.add(E.fl, E.fl.target);
    E.sky.userData.noMerge = true;
    return G;
  }

  /* ---------------------------------------------------------------- lightning: a sector is picked, a forked bolt is built toward the sky there, and the strokes / flash curve plays out */
  function buildBolt(sector) {
    const a = SEC_A[sector] + (Math.random() - .5) * .5, base = dirOf(a), R = 120 + Math.random() * 12, top = 62 + Math.random() * 18, bot = 5 + Math.random() * 8, cam = VG.S3.camera, right = new T.Vector3(-base.z, 0, base.x), pos = E.bolt.geometry.attributes.position, au = E.bolt.geometry.attributes.aU, idx = E.bolt.geometry.index;
    let vi = 0, ii = 0; const w0 = 1.9;
    const stroke = (p0, p1, w, depth) => {
      const segs = depth ? 7 : 16, pts = [p0.clone()];
      for (let i = 1; i < segs; i++) { const t = i / segs, p = p0.clone().lerp(p1, t), j = (depth ? 3 : 5) * (1 - t * .3); p.addScaledVector(right, (Math.random() - .5) * j); p.y += (Math.random() - .5) * j * .4; pts.push(p); } pts.push(p1.clone());
      const dirC = new T.Vector3(); for (let i = 0; i < pts.length; i++) { if (vi + 4 > 420 * 2) break; const p = pts[i]; dirC.copy(cam.position).sub(p).normalize(); const ww = w * (1 - i / pts.length * .5), off = new T.Vector3().crossVectors(new T.Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize(), dirC).normalize().multiplyScalar(ww);
        pos.setXYZ(vi, p.x + off.x, p.y + off.y, p.z + off.z); au.setX(vi, -1); pos.setXYZ(vi + 1, p.x - off.x, p.y - off.y, p.z - off.z); au.setX(vi + 1, 1); if (i < pts.length - 1) { idx.setX(ii++, vi); idx.setX(ii++, vi + 1); idx.setX(ii++, vi + 2); idx.setX(ii++, vi + 1); idx.setX(ii++, vi + 3); idx.setX(ii++, vi + 2); } vi += 2; }
      return pts; };
    const p0 = new T.Vector3(base.x * R + right.x * (Math.random() - .5) * 30, top, base.z * R + right.z * (Math.random() - .5) * 30), p1 = new T.Vector3(p0.x + (Math.random() - .5) * 18, bot, p0.z + (Math.random() - .5) * 18), pts = stroke(p0, p1, w0, 0);
    for (let f = 0; f < 3 + (Math.random() * 2 | 0); f++) { const o = pts[2 + (Math.random() * (pts.length - 5) | 0)], e = o.clone().add(new T.Vector3((Math.random() - .5) * 38, -(12 + Math.random() * 22), (Math.random() - .5) * 38)); stroke(o, e, w0 * .5, 1); }
    pos.needsUpdate = true; au.needsUpdate = true; idx.needsUpdate = true; E.bolt.geometry.setDrawRange(0, ii); return { a, dir: base };
  }
  function strike(sector) {
    if (!E || !G) return; if (sector == null) { do { sector = (Math.random() * 8) | 0; } while (sector === E.last); } E.last = sector;
    const info = buildBolt(sector), d = info.dir, u = E.sky.material.uniforms; u.uFDir.value.set(d.x, .32, d.z).normalize(); E.fl.position.set(d.x * 40, 22, d.z * 40); E.flashDir = d.clone();
    // a multi-stroke flash: bright - dark - brighter - dark - tail (seconds from now: [start, length, peak])
    E.strokes = [[0, .07, 1], [.11, .05, .55], [.19, .11, 1.15], [.36, .2, .5]].map(s => ({ t0: s[0], t1: s[0] + s[1], k: s[2] })); E.sf = 0; E.sector = sector;
    const camAz = VG.S3.orb.az + (VG.S3.orb.uAz || 0), rel = info.a - (camAz + Math.PI), delay = .4 + Math.random() * 1.4, close = clamp(1 - delay / 1.9, 0, 1); VG.L5AUDIO && VG.L5AUDIO.thunder({ delay, pan: Math.sin(rel), close });
    // the castle's spires catch the flash when the strike is on the north side
    E.castleK = clamp(d.z * -1, 0, 1) * (Math.abs(d.x) < .6 ? 1 : .35);
    document.dispatchEvent(new CustomEvent('vg-l5-lightning', { detail: { sector, name: SECTORS[sector], delay } })); return { sector, name: SECTORS[sector], delay };
  }
  function lightningStep(dt) {
    const u = E.sky.material.uniforms; E.sf = (E.sf || 0) + dt; if (E.hold) { E.sf = .05; E.strokes = [{ t0: 0, t1: 9, k: 1 }]; } let k = 0; if (E.strokes.length) { E.strokes.forEach(s => { if (E.sf >= s.t0 && E.sf < s.t1) k = Math.max(k, s.k * (.75 + .25 * Math.random())); else if (E.sf >= s.t1 && E.sf < s.t1 + .18) k = Math.max(k, s.k * .3 * (1 - (E.sf - s.t1) / .18)); }); if (E.sf > .9) { E.strokes = []; k = 0; } }
    E.flash += (k - E.flash) * Math.min(1, dt * 40); const f = E.flash; u.uFlash.value = f; E.bolt.material.uniforms.uA.value = f > .05 ? Math.min(1, f * 1.2) : 0; E.bolt.visible = f > .05;
    E.fl.intensity = f * 3.4; E.hemi.intensity = E.hemiK + f * .8; E.castle.userData.mat.emissiveIntensity = f * .55 * (E.castleK || 0); E.rain.material.uniforms.uFlash.value = f * .6; E.rip.material.uniforms.uFlash.value = f; E.rip2.material.uniforms.uFlash.value = f; if (E.board.userData.wet) E.board.userData.wet.forEach(m => { m.envMapIntensity = (m.userData.e0 || (m.userData.e0 = m.envMapIntensity)) + f * .9; }); E.runes.forEach(m => { m.emissiveIntensity = .35 + f * .9 + .08 * Math.sin(E.t * 1.7); }); E.river.material.uniforms.uFlash.value = f; E.mists.forEach(m => { m.material.uniforms.uFlash.value = f * .5; });
    E.next -= dt; if (E.next <= 0 && !E.manual) { strike(); E.next = 8 + Math.random() * 10; }
  }

  /* ---------------------------------------------------------------- bats */
  function batsStep(dt, t) {
    const B = E.bats, n = B.count, ca = CASTLE, cy = CASTLE.y() + 36, m4 = _m4, q = _q, sc = _v, ps = _p;
    if (!E.batState.length) for (let i = 0; i < n; i++) E.batState.push({ kind: i < Math.ceil(n * .55) ? 0 : 1, a: Math.random() * TAU, rad: 12 + Math.random() * 22, h: Math.random() * 16 - 4, sp: .35 + Math.random() * .35, ph: Math.random() * 9, s: 2.6 + Math.random() * 1.6 });
    E.nextSweep -= dt; if (E.nextSweep <= 0 && !E.sweep) { E.sweep = { t: 0, dur: 15, a0: Math.atan2(MOON.x, -MOON.z) - 1.1 * (Math.random() < .5 ? 1 : -1) }; E.nextSweep = 45 + Math.random() * 35; }
    if (E.sweep) { E.sweep.t += dt; if (E.sweep.t > E.sweep.dur + 2) E.sweep = null; }
    for (let i = 0; i < n; i++) { const b = E.batState[i]; let x, y, z, yaw; const flap = t * 13 + b.ph;
      if (b.kind === 0) { b.a += dt * b.sp * (i % 2 ? 1 : -1); x = ca.x + Math.cos(b.a) * b.rad; z = ca.z + Math.sin(b.a) * b.rad * .8; y = cy + b.h + Math.sin(t * .6 + b.ph) * 2; const nx = -Math.sin(b.a) * (i % 2 ? 1 : -1), nz = Math.cos(b.a) * .8 * (i % 2 ? 1 : -1); yaw = Math.atan2(nx, nz); }
      else { const s = E.sweep; if (!s) { x = 0; y = -200; z = 0; yaw = 0; } else { const u = clamp(s.t / s.dur - (i % 10) * .02, 0, 1), az = s.a0 + u * 2.2 * (s.a0 < Math.atan2(MOON.x, -MOON.z) ? 1 : -1), R = 118 - (i % 5) * 4; x = Math.sin(az) * R; z = -Math.cos(az) * R; y = 48 + Math.sin(u * 6 + i) * 6 + (i % 4) * 3; yaw = az + (s.a0 < Math.atan2(MOON.x, -MOON.z) ? 1 : -1) * Math.PI / 2 + Math.PI; if (u <= 0 || u >= 1) y = -200; } }
      q.setFromEuler(_e.set(Math.sin(flap * .5) * .08, yaw, Math.sin(t * .6 + b.ph) * .25)); const s = b.kind ? b.s * 2.2 : b.s; sc.set(s, s, s); ps.set(x, y, z); m4.compose(ps, q, sc); B.setMatrixAt(i, m4); }
    B.instanceMatrix.needsUpdate = true; B.material.uniforms.uT.value = t;
  }
  const _m4 = new T.Matrix4(), _q = new T.Quaternion(), _v = new T.Vector3(), _p = new T.Vector3(), _e = new T.Euler();

  /* ---------------------------------------------------------------- scene hooks */
  const WIND = () => VG.WIND;
  /* gothic highlights: moonlit silver-blue runic rings for White, crimson blood glyphs for Black and for every capture, hugging the slab edges */
  let hlOrig = null, hlTex = null;
  const glyphRing = () => hlTex || (hlTex = canvasTex(256, (x, S) => { x.clearRect(0, 0, S, S); x.strokeStyle = '#fff'; x.lineCap = 'round'; x.lineWidth = 4;
    [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([a, b]) => { x.beginPath(); x.moveTo(S / 2 + a * 112, S / 2 + b * 68); x.lineTo(S / 2 + a * 112, S / 2 + b * 112); x.lineTo(S / 2 + a * 68, S / 2 + b * 112); x.stroke(); });   // corner brackets on the bevel
    x.lineWidth = 2.4; x.beginPath(); x.arc(S / 2, S / 2, 78, 0, TAU); x.stroke(); x.lineWidth = 1.6; x.beginPath(); x.arc(S / 2, S / 2, 64, 0, TAU); x.stroke();
    for (let i = 0; i < 12; i++) { const a = i * TAU / 12; x.save(); x.translate(S / 2 + Math.cos(a) * 90, S / 2 + Math.sin(a) * 90); x.rotate(a + Math.PI / 2); x.lineWidth = 2.4; RUNES[(i * 5 + 2) % 6].forEach(([p0, p1, p2, p3]) => { x.beginPath(); x.moveTo((p0 - .5) * 13, (p1 - .5) * 17); x.lineTo((p2 - .5) * 13, (p3 - .5) * 17); x.stroke(); }); x.restore(); }
  }, { srgb: true }));
  function hlGothic(hl, list) {
    const sel = list.find(h => h.kind === 'select'); let black = false;
    if (sel) { const A = VG.S3.S.actors.find(a => !a.dead && a.pos && Math.abs(a.pos.x - sel.x) < .4 && Math.abs(a.pos.z - sel.z) < .4); black = !!A && A.team === 'black'; }
    const sv = '#7cc4ff', cr = '#d92638', mv = black ? cr : sv;
    ENV.hlCols = { colors: { capture: cr, select: mv, check: '#ff2a3a', last: black ? '#7a2630' : '#4d7fae', move: mv }, k: { capture: 2.3, select: 1.3, check: 2.6, last: .8, move: 1.6 } };
    hlOrig(hl, list);
    hl.children.forEach(g => { const u = g.userData; u.bars.slice(0, 4).forEach(b => { b.visible = false; });
      const ring = new T.Mesh(new T.PlaneGeometry(.95, .95), new T.MeshBasicMaterial({ map: glyphRing(), color: u.base.clone(), transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = .004; ring.renderOrder = 6; g.add(ring); u.bars.push(ring); u.glk = .3; });
  }
  function enter(ctx) {
    if (!G) build(ctx); else if (!G.parent) ctx.scene.add(G); if (!E.env) E.env = envMap(ctx.renderer); const sc = ctx.scene;
    const ob = VG.S3 && VG.S3.orb; if (ob) { ob.elMin = .03; if (ob.elT > .4) { ob.elT = .28; ob.rT = Math.max(ob.rT, 15.5); } const cam = VG.S3.camera; if (cam && !E.fov0) { E.fov0 = cam.fov; cam.fov = 52; cam.updateProjectionMatrix(); } }   // the backdrop only shows near the horizon: let the orbit go low and start there
    if (!ENV.base) ENV.base = { fog: sc.fog, env: sc.environment, bg: ctx.bgScene.background, exp: ctx.S.grade.exposure.value, bloom: [ctx.S.grade.bloom.strength, ctx.S.grade.bloom.radius, ctx.S.grade.bloom.threshold], hl: ENV.hlCols };
    saved = ENV.base; ctx.stoneObjs.forEach(o => { o.visible = false; }); const E0 = ctx.S.env; if (E0) { E0.haze.visible = false; E0.dust.visible = false; }
    G.visible = true; E.fogC = lin(FOGC); sc.fog = new T.FogExp2(E.fogC.clone(), .0029); sc.environment = E.env; ctx.bgScene.background = new T.Color(SKYC);
    ctx.S.grade.exposure.value = 1.08; ctx.S.grade.bloom.strength = .6; ctx.S.grade.bloom.radius = .6; ctx.S.grade.bloom.threshold = 1.0;
    ENV.hlCols = { colors: { capture: '#ff3a5c', select: '#cfe6ff', check: '#ff2a2a', last: '#8ec4ff', move: '#5fe0ff' }, k: { capture: 2.3, select: 1.3, check: 2.6, last: .9, move: 1.7 } };
    if (!hlOrig && ENV.setHighlights !== hlGothic) { hlOrig = ENV.setHighlights; ENV.setHighlights = hlGothic; }
    const w = WIND(); if (w) { w.on = 1; w.dir.set(.8, 0, -.6).normalize(); }   // Amber Canyon pieces (the White side) sway their cloth in the storm wind
    E.next = 5 + Math.random() * 5;
  }
  function leave(ctx) {
    const ob = VG.S3 && VG.S3.orb; if (ob) { ob.elMin = null; ob.lookUp = 0; } if (E && E.fov0) { const cam = VG.S3.camera; if (cam) { cam.fov = E.fov0; cam.updateProjectionMatrix(); } E.fov0 = 0; }
    if (hlOrig) { ENV.setHighlights = hlOrig; hlOrig = null; }
    if (!G || !saved) return; const sc = ctx.scene; G.visible = false; const w = WIND(); if (w) w.on = 0; const RTc = VG.ThemeRuntime; if (RTc && RTc.current && RTc.current !== RTc.get('level5') && RTc.current.id !== 'stone') return;
    ENV.base = null; ctx.stoneObjs.forEach(o => { o.visible = true; }); const E0 = ctx.S.env; if (E0) { E0.haze.visible = true; E0.dust.visible = true; }
    sc.fog = saved.fog; sc.environment = saved.env; ctx.bgScene.background = saved.bg; ctx.S.grade.exposure.value = saved.exp; ctx.S.grade.bloom.strength = saved.bloom[0]; ctx.S.grade.bloom.radius = saved.bloom[1]; ctx.S.grade.bloom.threshold = saved.bloom[2];
  }
  function update(S, dt, t, camera) {
    if (!G || !G.visible) return; E.t += dt; const tt = E.t;
    E.sky.position.copy(camera.position); E.sky.material.uniforms.uT.value = tt; E.motes.material.uniforms.uT.value = tt; E.ribbons.forEach(m => { m.material.uniforms.uT.value = tt; }); moodStep(dt);
    { const ob = VG.S3.orb, lo = Math.max(0, Math.min(1, (.40 - ob.el) / .28)); ob.lookUp = (ob.lookUp || 0) + (lo * 4.0 - (ob.lookUp || 0)) * Math.min(1, dt * 3); }   // the lower the camera, the higher it looks, so the castle and moon come into frame
    // storm wind: slow gust waves; the rain, mist and cloth all lean with it
    const g = clamp(.5 + .5 * Math.sin(tt * .37) * Math.sin(tt * .13 + 1.1) + (ENV.vn(tt * .3, 2, 7) - .5) * .5, 0, 1), w = WIND(); if (w) { w.gust = g * g * (3 - 2 * g); w.k = .22 + .38 * w.gust; }
    E.rain.material.uniforms.uT.value = tt; E.rain.material.uniforms.uWind.value.set(.45 + g * .5, .15 + g * .2); E.rip.material.uniforms.uT.value = tt; E.rip2.material.uniforms.uT.value = tt; E.river.material.uniforms.uT.value = tt; E.mists.forEach(m => { m.material.uniforms.uT.value = tt; });
    lightningStep(dt); batsStep(dt, tt); if (VG.L5AUDIO) VG.L5AUDIO.tick(dt);
    // flames, torches and windows flicker
    { const em = E.board.userData.em; if (em) { const pa = em.geo.attributes.position.array, n = em.n; [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz], ci) => { for (let i = 0; i < n; i++) { const k = ci * n + i, ph = (tt * .45 + i / n + ci * .31) % 1; pa[k * 3] = sx * 5.45 + Math.sin(tt * 1.3 + i * 2.1 + ci) * .05 * ph + .02 * Math.sin(i * 7.3); pa[k * 3 + 1] = -.1 + ph * .55; pa[k * 3 + 2] = sz * 5.45 + Math.cos(tt * 1.1 + i * 1.7 + ci) * .05 * ph; } }); em.geo.attributes.position.needsUpdate = true; } }
    E.flames.forEach(f => { const k = .8 + .22 * Math.sin(tt * 9 + f.ph) + (ENV.vn(tt * 8 + f.ph, 1, 4) - .5) * .4; f.f.scale.set(.9 + k * .15, .75 + k * .5, 1); f.f.lookAt(camera.position.x, f.f.getWorldPosition(_p).y, camera.position.z); f.gl.material.opacity = .55 + k * .35; if (f.pl) f.pl.intensity = (5 + k * 3) * (f.plk || 1); });
    E.torches.forEach(o => { const k = .75 + .3 * Math.sin(tt * 7 + o.ph) + (ENV.vn(tt * 7 + o.ph, 3, 2) - .5) * .35; o.s.material.opacity = clamp(k, .3, 1.1); });
    E.fr = (E.fr || 0) + 1; if (E.fr % 3 === 0) { const wi = E.castle.userData.wi, rows = E.castle.userData.rows, c = _c; rows.forEach((rw, i) => { const k = rw.k * (.85 + .2 * Math.sin(tt * rw.sp + rw.ph)); c.copy(E.castle.userData.base).multiplyScalar(1.2 * k); wi.setColorAt(i, c); }); wi.instanceColor.needsUpdate = true; }
    if (S.hlGroup) S.hlGroup.children.forEach(gg => { const u = gg.userData, f = (.78 + .22 * Math.sin(tt * 8 + u.ph) + (ENV.vn(tt * 9 + u.ph, 1, 4) - .5) * .35) * u.a * 1.2; u.gl.material.opacity = .42 * f * (u.glk || 1); u.bars.forEach(b => b.material.color.copy(u.base).multiplyScalar(.55 + .6 * f)); });
  }
  /* pulseSkyMood(colorHex, seconds): a coloured ripple rises through the moonlit clouds, tints the ground mist and the fog (and so the distant rings), then fades. The colour is a DISPLAY hex (Light Wizard #ff1493 magenta, Dark Wizard #00ff66 emerald). Costs three uniforms and a handful of colour lerps per frame, only while a pulse is running. */
  function pulseSkyMood(hex, dur) { if (!E) return false; E.mood = { c: lin(hex), t: 0, dur: Math.max(.3, dur || 1.4) }; return true; }
  function moodStep(dt) {
    const u = E.sky.material.uniforms, fog = VG.S3 && VG.S3.scene && VG.S3.scene.fog; if (!E.mood) { if (u.uMood.value) { u.uMood.value = 0; if (fog && E.fogC) fog.color.copy(E.fogC); E.mists.forEach((m, i) => m.material.uniforms.uCol.value.copy(E.mistCols[i])); } return; }
    const M = E.mood; M.t += dt; const p = M.t / M.dur; if (p >= 1) { E.mood = null; return; }
    const k = p < .16 ? p / .16 : Math.pow(1 - (p - .16) / .84, 1.6), kk = k;
    u.uMoodC.value.copy(M.c); u.uMood.value = kk * .55; u.uMoodP.value = Math.min(1, p * 1.25);
    if (fog && E.fogC) fog.color.copy(E.fogC).lerp(M.c, kk * .22); E.mists.forEach((m, i) => m.material.uniforms.uCol.value.copy(E.mistCols[i]).lerp(M.c, kk * .5));
  }
  const _c = new T.Color();
  VG.L5ENV = { pulseSkyMood, enter, leave, update, strike, SECTORS, get group() { return G; }, get ready() { return !!G; },
    debug: { strike: i => strike(i == null ? undefined : i), bats: () => { if (E) { E.sweep = { t: 0, dur: 15, a0: Math.atan2(MOON.x, -MOON.z) - 1.1 }; } return !!E; }, manual: v => { if (E) E.manual = !!v; }, hold: v => { if (E) { E.hold = !!v; if (!v) E.sf = 9; } }, state: () => E && { t: E.t, last: E.last, flash: E.flash, next: E.next, sweep: !!E.sweep, tris: G && 0 }, hgt } };

  /* ---------------------------------------------------------------- ThemeRuntime container: the level5 arena. The effect pools and the first-capture rehearsal are Amber Canyon's (the White pieces and their kills are its pieces), reused as they are. */
  if (RT) RT.register('level5', {
    perf: { managed: true, throttle: {} },
    prepare: async () => { if (VG.W && VG.W.preload) await VG.W.preload(); },
    mount(ctx, c) {
      enter(ctx); c.own(G);
      const sp = c.pool({ scene: ctx.scene, max: 2048, additive: true, map: RT.glowTexture() }), dp = c.pool({ scene: ctx.scene, max: 512, additive: false, map: RT.puffTexture() });
      RT.fx.sparkle = sp; RT.fx.dust = dp; const SFX = VG.SFX, dust0 = SFX.dust;
      SFX.dust = (pos, o = {}) => dp.emit(pos, { kind: 1, n: o.n || 6, size: o.size || .5, life: o.life || .9, spread: o.spread || .35, up: o.up == null ? .5 : o.up, cols: [o.col || '#8e9aae'], k: 1 });
      c.restore(() => { SFX.dust = dust0; RT.fx.sparkle = RT.fx.dust = null; });
      if (ctx.fx) c.restore(RT.disposingRemove(ctx.fx));
      if (VG.L5AUDIO) { VG.L5AUDIO.start(); c.restore(() => VG.L5AUDIO.stop()); }
    },
    rehearse(ctx, c) { const W = RT.get('western'); if (W && W.def.rehearse) W.def.rehearse(ctx, c); },
    unmount: ctx => leave(ctx),
    release() { if (envRT) { envRT.dispose(); envRT = null; } if (E && E.env) E.env = null; G = null; E = null; if (VG.W && VG.W.release) VG.W.release(); },
    endMatch(ctx, c) { c.pools.forEach(p => p.clear()); }
  });

  /* ?l5debug: a small panel to fire every effect on demand (no waiting for the timers) */
  if (qs.has('l5debug')) window.addEventListener('DOMContentLoaded', () => {
    const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:99999;background:rgba(8,12,20,.82);color:#cfe0ff;font:11px monospace;padding:6px;border-radius:6px;display:flex;flex-wrap:wrap;gap:4px;max-width:340px';
    const b = (l, f) => { const e = document.createElement('button'); e.textContent = l; e.style.cssText = 'font:11px monospace;padding:2px 6px'; e.onclick = f; d.appendChild(e); };
    SECTORS.forEach((s, i) => b('⚡ ' + s.split(' ')[0], () => VG.L5ENV.debug.strike(i))); b('bats', () => VG.L5ENV.debug.bats()); b('howl', () => VG.L5AUDIO && VG.L5AUDIO.debug.howl()); b('bat call', () => VG.L5AUDIO && VG.L5AUDIO.debug.batCall()); b('thunder', () => VG.L5AUDIO && VG.L5AUDIO.debug.thunder()); document.body.appendChild(d);
  });
})();
