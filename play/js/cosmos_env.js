/* Void Gambit - Theme 3 environment (VG.CENV): a floating obsidian-and-coral asteroid slab adrift in a nebula rift.
   - Board: 64 bevelled tiles in ONE InstancedMesh (pearl-coral / obsidian), a glowing frame (cyan on the Astral side, magenta on the Abyssal side).
   - Slab: a low-poly flat-shaded asteroid with glowing coral fault lines, stalactites underneath; floating rocks orbit it (one InstancedMesh).
   - Flora: bioluminescent tendrils (two InstancedMeshes: cel stalks + glowing bulbs) that sway in the vertex shader; no per-frame CPU work.
   - Spores: one Points object animated on the GPU (a drift phase uniform the CPU advances by dt * speed, so a speed change never jumps).
   - Sky: a nebula shader (two cheap fbm layers + a rift band + stars) on a camera-centred sphere.
   - Check reactivity: while a king is in check the nebula, the rim light on every piece (shared uniforms in js/cosmos_rigs.js), the key light and the spore drift
     ease toward an alert grade, and ease back when the check is answered. Everything is lerped by dt: frame-rate independent.
   Registered with VG.ThemeRuntime as 'cosmos': mount / unmount / release / rehearse (every one-shot effect + the dissolve twins compiled before the first capture). */
(function () {
  const VG = window.VG, T = window.THREE, RT = VG.ThemeRuntime, ENV = VG.ENV, PI = Math.PI, TAU = PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a), hdr = (h, k) => new T.Color(h).multiplyScalar(k), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const mobile = () => !!(RT && RT.profile.mobile);
  let G = null, E = null, saved = null;
  const CK = { v: 0 };   // eased check level 0..1
  const _e0 = new T.Euler();

  const NOISE = 'float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }\n' +
    'float vn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }\n' +
    'float fbm(vec3 p){ float a = .5, s = 0.0; for (int i = 0; i < 3; i++) { s += a * vn(p); p = p * 2.03 + 3.1; a *= .5; } return s; }\n';

  function toon(col, o = {}) { const m = new T.MeshToonMaterial(Object.assign({ color: col, gradientMap: VG.CX && VG.CX.mats('white').body.gradientMap }, o)); return m; }

  function build(ctx) {
    G = new T.Group(); G.name = 'cosmosWorld'; E = {}; const sh = !!(VG.theme && VG.theme.shadows);

    /* ---------- sky: starfields + nebula pillars + planets + shooting stars ----------
       One camera-centred sphere, all procedural (no texture, no watermark): three layers of gold / violet / white star cells whose density is modulated by a cluster noise, a domain-warped
       nebula with dark pillars, luminous warm rims and a cool haze (teal -> violet), eight shaded planet discs at fixed world directions, and sparse diagonal shooting-star streaks.
       Phones get the LITE variant (one star layer fewer, no hue noise). Check reactivity: uCk pushes the whole sky toward an alert red. */
    const LITE = mobile() ? '#define LITE\n' : '';
    const SKY_F = LITE + 'uniform float uT; uniform float uCk; varying vec3 vD;\n' + NOISE +
      'float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }\n' +
      'vec3 dirAE(float az, float el){ return vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az)); }\n' +
      'vec3 starLayer(vec3 d, float sc, float dens, float sz, float tw){ vec3 p = d * sc, id = floor(p), f = fract(p); float h = h3(id + 7.3); if (h < 1. - dens) return vec3(0.);\n' +
      ' vec3 j = vec3(h3(id + 1.7), h3(id + 3.1), h3(id + 5.3)) * .6 + .2; float a = smoothstep(sz, 0., length(f - j)), hh = h3(id + 11.9);\n' +
      ' vec3 col = hh < .45 ? mix(vec3(1., .74, .28), vec3(1., .9, .6), hh * 2.2) : hh < .62 ? vec3(.7, .48, 1.) : hh < .76 ? vec3(.68, .84, 1.) : vec3(1.);\n' +
      ' return col * a * (.7 + 1.7 * h3(id + 13.1)) * (1. - tw + tw * sin(uT * (1.4 + hh * 3.) + hh * 80.)); }\n' +
      'vec4 planets(vec3 d){ vec4 r = vec4(0.);\n' +
      ' for (int i = 0; i < 8; i++) { float fi = float(i); float az = fi * .7854 + .3 + (h1(fi + 1.) - .5) * .4, el = .05 + .32 * fract(fi * .618 + .1), rad = .06 + .14 * fract(fi * .382 + .27);\n' +
      '  vec3 c = dirAE(az, el); if (dot(d, c) < cos(rad * 2.6)) continue;\n' +
      '  vec3 t1 = normalize(cross(c, vec3(0., 1., 0.))), t2 = cross(c, t1); vec2 xy = vec2(dot(d, t1), dot(d, t2)) / sin(rad); float rr = length(xy);\n' +
      '  float k = mod(fi, 4.); vec3 A = k < .5 ? vec3(.07, .24, .34) : k < 1.5 ? vec3(.34, .12, .07) : k < 2.5 ? vec3(.08, .12, .28) : vec3(.16, .26, .22);\n' +
      '  vec3 B = k < .5 ? vec3(.42, .7, .78) : k < 1.5 ? vec3(.86, .5, .24) : k < 2.5 ? vec3(.42, .52, .8) : vec3(.66, .78, .62);\n' +
      '  if (rr < 1.) { float z = sqrt(1. - rr * rr); vec3 n = vec3(xy, -z); float lit = clamp(dot(n, normalize(vec3(-.6, .38, -.7))), 0., 1.), band = fbm(vec3(xy.x * 1.4, xy.y * 5. + fi * 3., fi));\n' +
      '   vec3 col = mix(A, B, smoothstep(.25, .75, band)) * (.1 + .95 * smoothstep(0., .85, lit)); col += mix(A, B, .6) * pow(1. - z, 3.) * (.25 + .9 * lit); r = vec4(col, 1.); }\n' +
      '  else if (r.a < .5) r.rgb += mix(A, B, .6) * exp(-(rr - 1.) * 6.) * .13; }\n' +
      ' return r; }\n' +
      'void main(){ vec3 d = normalize(vD);\n' +
      ' float w1 = fbm(d * 1.5 + vec3(uT * .004, 0., 0.)); vec3 q = d * 2.3 + w1 * 1.3; float n = fbm(q + vec3(0., uT * .006, 0.));\n' +
      ' float mass = smoothstep(.47, .6, n), edge = exp(-pow((n - .545) * 17., 2.)), halo = smoothstep(.62, .47, n) * smoothstep(.3, .5, n);\n' +
      '#ifdef LITE\n float hue = w1;\n#else\n float hue = fbm(d * 3.1 + 9.);\n#endif\n' +
      ' vec3 c = mix(vec3(.008, .01, .03), vec3(.02, .02, .07), smoothstep(-.5, .7, d.y));\n' +
      ' vec3 cool = mix(vec3(.05, .32, .46), vec3(.36, .16, .52), smoothstep(.3, .7, w1)), warm = mix(vec3(1., .62, .16), vec3(1., .36, .12), smoothstep(.35, .7, hue));\n' +
      ' float zone = smoothstep(.38, .66, vn(d * 1.3 + 4.));\n' +
      ' c += cool * halo * (.12 + .26 * zone) + warm * edge * (.08 + .7 * zone) * .75; c = mix(c, vec3(.005, .006, .016), mass * .88);\n' +
      ' c += vec3(.5, .28, .12) * .05 * exp(-abs(d.y) * 8.);\n' +
      ' c = mix(c, c * vec3(1.6, .5, .6) + vec3(.35, .02, .06) * halo, uCk * .6);\n' +
      ' float clus = .25 + 1.4 * smoothstep(.38, .72, vn(d * 2.4 + 1.5)), open = 1. - mass * .85;\n' +
      ' vec3 st = starLayer(d, 60., .55 * clus, .2, .35) * 2.2 + starLayer(d, 130., .5 * clus, .17, .4) * 1.8;\n' +
      '#ifndef LITE\n st += starLayer(d, 280., .4 * clus, .16, .45) * 1.4 + starLayer(d, 30., .25, .26, .25) * 3.;\n#endif\n' +
      ' vec2 uv = vec2(atan(d.x, d.z) * 9., d.y * 14.); uv = mat2(.77, .64, -.64, .77) * uv; float row = floor(uv.y), hr = h1(row + 3.), w = abs(fract(uv.y) - .5), a = fract(uv.x * .09 + hr * 7. + uT * (.012 + hr * .01));\n' +
      ' float sh = step(.93, hr) * smoothstep(.035, 0., w) * pow(a, 9.) * smoothstep(1., .94, a); st += vec3(1., .72, .38) * sh * 2.2;\n' +
      ' vec4 pl = planets(d); c = mix(c + st * open, pl.rgb, pl.a);\n' +
      ' c *= 1. + uCk * .25; gl_FragColor = vec4(c, 1.); }';
    const sky = new T.Mesh(new T.SphereGeometry(90, 40, 20), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { uT: { value: 0 }, uCk: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
      fragmentShader: SKY_F }));
    sky.renderOrder = -10; sky.frustumCulled = false; G.add(sky); E.sky = sky;

    /* ---------- board: translucent glass / crystal tiles ----------
       Two InstancedMeshes (32 frosted astral squares, 32 smoked obsidian squares) in transparent Phong materials, so the starfield, the nebula and the planets show through the board.
       The squares stay readable: the light ones are pale and frosted (emissive lift), the dark ones nearly opaque smoked glass; the seams between them glow; a specular glint sits on each edge. */
    const tileG = new T.BoxGeometry(.955, .12, .955, 1, 1, 1); tileG.translate(0, -.06, 0);
    const glass = (col, op, em, spec) => new T.MeshPhongMaterial({ color: col, transparent: true, opacity: op, emissive: em, specular: spec, shininess: 130, depthWrite: true });
    const lightT = new T.InstancedMesh(tileG, glass('#ffffff', .52, '#1c2e52', '#7f96cc'), 32), darkT = new T.InstancedMesh(tileG, glass('#ffffff', .86, '#05060d', '#1f2744'), 32), m4 = new T.Matrix4(), cc = new T.Color();
    let li = 0, di = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const light = (c + r) % 2 === 1, v = (Math.sin(c * 12.9 + r * 78.2) * 43758.5 % 1 + 1) % 1; m4.makeTranslation(c - 3.5, (v - .5) * .006, 3.5 - r);
      if (light) { lightT.setMatrixAt(li, m4); lightT.setColorAt(li++, cc.set('#c4d6ff').offsetHSL((v - .5) * .02, 0, (v - .5) * .05)); } else { darkT.setMatrixAt(di, m4); darkT.setColorAt(di++, cc.set('#10121e').offsetHSL(0, 0, (v - .5) * .03)); } }
    lightT.receiveShadow = darkT.receiveShadow = true; lightT.renderOrder = darkT.renderOrder = 1; G.add(lightT, darkT); E.tiles = lightT; E.tilesDark = darkT;
    // glowing seams between the tiles (one merged mesh) and the frame
    const seams = []; for (let i = 0; i <= 8; i++) { const p = i - 4; seams.push(new T.BoxGeometry(8.0, .01, .02).translate(0, -.035, p), new T.BoxGeometry(.02, .01, 8.0).translate(p, -.035, 0)); }
    const seam = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(seams), new T.MeshBasicMaterial({ color: hdr('#9db8ff', 1.25) })); G.add(seam); seams.forEach(g => g.dispose());
    const frameM = toon('#120e1a'), frame = new T.Group(); G.add(frame);
    [[0, 4.25, 8.9, .5], [0, -4.25, 8.9, .5], [4.25, 0, .5, 8.0], [-4.25, 0, .5, 8.0]].forEach(([x, z, w, d]) => { const b = new T.Mesh(new T.BoxGeometry(w, .22, d), frameM); b.position.set(x, -.08, z); b.receiveShadow = true; frame.add(b); });
    const edgeC = new T.MeshBasicMaterial({ color: hdr('#1a6bff', 2.4) }), edgeM = new T.MeshBasicMaterial({ color: hdr('#ff1a53', 2.2) }), edgeU = new T.MeshBasicMaterial({ color: hdr('#7f93c9', 1.6) });
    [[0, 4.03, 8.06, .03, edgeC], [0, -4.03, 8.06, .03, edgeM], [4.03, 2, .03, 4.03, edgeC], [-4.03, 2, .03, 4.03, edgeC], [4.03, -2, .03, 4.03, edgeM], [-4.03, -2, .03, 4.03, edgeM],
      [0, 4.48, 8.94, .025, edgeC], [0, -4.48, 8.94, .025, edgeM], [4.48, 0, .025, 8.94, edgeU], [-4.48, 0, .025, 8.94, edgeU]].forEach(([x, z, w, d, m]) => { const b = new T.Mesh(new T.BoxGeometry(w, .03, d), m); b.position.set(x, .02, z); frame.add(b); });
    [[-4.25, -4.25], [4.25, -4.25], [-4.25, 4.25], [4.25, 4.25]].forEach(([x, z]) => { const p = new T.Mesh(new T.OctahedronGeometry(.18, 0), z > 0 ? edgeC : edgeM); p.position.set(x, .32, z); p.scale.y = 1.8; frame.add(p); E.pylons = (E.pylons || []).concat(p); const b = new T.Mesh(new T.CylinderGeometry(.16, .24, .26, 6), frameM); b.position.set(x, .05, z); frame.add(b); });

    /* ---------- the asteroid slab ---------- */
    const slabG = new T.IcosahedronGeometry(1, 3), sp = slabG.attributes.position, cols = new Float32Array(sp.count * 3), v = new T.Vector3(), ob = new T.Color('#191322'), co = new T.Color('#6e342f'), deep = new T.Color('#0b0812');
    const vkey = (x, y, z) => Math.round(x * 1000) + ',' + Math.round(y * 1000) + ',' + Math.round(z * 1000), jit = {};
    for (let i = 0; i < sp.count; i++) {
      v.fromBufferAttribute(sp, i); const k = vkey(v.x, v.y, v.z); if (!jit[k]) jit[k] = 1 + (Math.sin(v.x * 7.1 + v.z * 3.7) * Math.cos(v.y * 5.3 + v.x * 2.1)) * .12 + rnd(-.04, .04);
      v.multiplyScalar(jit[k]); v.set(v.x * 7.4, v.y * 2.6, v.z * 7.4); if (v.y > -.25) v.y = -.25 - (Math.abs(v.x) + Math.abs(v.z)) * .004; if (v.y < -1) v.y *= 1 + (1 - Math.hypot(v.x, v.z) / 7.5) * .9; sp.setXYZ(i, v.x, v.y, v.z);
    }
    for (let i = 0; i < sp.count; i += 3) { const y = (sp.getY(i) + sp.getY(i + 1) + sp.getY(i + 2)) / 3, f = Math.sin(sp.getX(i) * 1.3 + sp.getZ(i) * .7) > .55 ? co : y < -2.5 ? deep : ob; for (let j = 0; j < 3; j++) { cols[(i + j) * 3] = f.r; cols[(i + j) * 3 + 1] = f.g; cols[(i + j) * 3 + 2] = f.b; } }
    slabG.setAttribute('color', new T.BufferAttribute(cols, 3)); slabG.deleteAttribute('uv'); slabG.computeVertexNormals();
    const slabM = toon('#ffffff', { vertexColors: true });      // the slab has a window under the board: its fragments inside the board footprint are discarded (the hull's far side is back-facing and culled), so the glass tiles show the sky
    slabM.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCxW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCxW = (modelMatrix * vec4(position, 1.0)).xyz;'); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCxW;').replace('void main() {', 'void main() {\nif (abs(vCxW.x) < 4.6 && abs(vCxW.z) < 4.6) discard;'); }; slabM.customProgramCacheKey = () => 'cxSlabWindow';
    const slab = new T.Mesh(slabG, slabM); slab.receiveShadow = true; G.add(slab); E.slab = slab;
    // glowing fault lines down the flanks, stalactites under the slab
    const faults = []; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU + rnd(-.15, .15), r0 = rnd(6.6, 7.2), pts = []; let y = -.3; for (let j = 0; j < 6; j++) { const r = r0 * (1 - j * .05), aa = a + Math.sin(j * 1.7 + i) * .05; pts.push(new T.Vector3(Math.cos(aa) * r, y, Math.sin(aa) * r)); y -= rnd(.25, .45); } faults.push(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, .035, 4, false)); }
    const fault = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(faults), new T.MeshBasicMaterial({ color: hdr('#ff6a4a', 2.1) })); G.add(fault); faults.forEach(g => g.dispose()); E.fault = fault;
    const stal = []; for (let i = 0; i < 22; i++) { const a = rnd(0, TAU), r = rnd(0, 5.6), h = rnd(1, 3.4); stal.push(new T.ConeGeometry(rnd(.25, .6), h, 5).rotateX(PI).translate(Math.cos(a) * r, -2.2 - h / 2 + (r / 6), Math.sin(a) * r)); }
    const st = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(stal.map(g => { g.deleteAttribute('uv'); return g; })), toon('#140f1c')); G.add(st); stal.forEach(g => g.dispose());

    /* ---------- far ridges: a ring of distant dark spires on the horizon (the cosmic backdrop's rocky skyline); they also show, small and fogged, through the glass board ---------- */
    const NRG = mobile() ? 40 : 72, ridge = new T.InstancedMesh(new T.ConeGeometry(1, 1, 5, 1), toon('#0b0a14'), NRG), rq = new T.Quaternion(), rs = new T.Vector3(), rp = new T.Vector3(), rm = new T.Matrix4();
    for (let i = 0; i < NRG; i++) { const a = i / NRG * TAU + rnd(-.04, .04), r = rnd(58, 78), h = rnd(1.5, 7) * (.5 + .7 * Math.abs(Math.sin(a * 3.1 + 1.3))), w = rnd(1.2, 3.6); rp.set(Math.cos(a) * r, -9 + h / 2, Math.sin(a) * r); rs.set(w, h, w); rq.setFromEuler(_e0.set(rnd(-.08, .08), rnd(0, TAU), rnd(-.08, .08))); rm.compose(rp, rq, rs); ridge.setMatrixAt(i, rm); }
    ridge.frustumCulled = false; G.add(ridge);

    /* ---------- tendril flora (instanced, swayed in the vertex shader) ---------- */
    const N = mobile() ? 46 : 78, stalkG = new T.CylinderGeometry(.018, .06, 1, 6, 8, true).translate(0, .5, 0), bulbG = new T.SphereGeometry(.075, 8, 6).translate(0, 1.02, 0);
    const sway = (m, u) => { m.onBeforeCompile = s => { s.uniforms.uT = u.uT; s.uniforms.uSw = u.uSw; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform float uSw;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\nfloat cxPh = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3; float cxH = clamp(position.y, 0.0, 1.1); transformed.x += sin(uT * 1.1 * uSw + cxPh) * cxH * cxH * .22; transformed.z += cos(uT * .8 * uSw + cxPh * 1.3) * cxH * cxH * .16;\n#endif'); }; m.customProgramCacheKey = () => 'cxSway' + m.type; };
    E.sw = { uT: { value: 0 }, uSw: { value: 1 } };
    const stalkM = toon('#ffffff'); sway(stalkM, E.sw); const bulbM = new T.MeshBasicMaterial({ color: '#ffffff' }); sway(bulbM, E.sw);
    const stalks = new T.InstancedMesh(stalkG, stalkM, N), bulbs = new T.InstancedMesh(bulbG, bulbM, N), q = new T.Quaternion(), s3 = new T.Vector3(), p3 = new T.Vector3(), e = new T.Euler();
    for (let i = 0; i < N; i++) {
      let x, z; do { const a = rnd(0, TAU), r = rnd(4.75, 6.9); x = Math.cos(a) * r; z = Math.sin(a) * r; } while (Math.abs(x) < 4.7 && Math.abs(z) < 4.7);
      const h = rnd(.5, 1.6), white = z > rnd(-1.5, 1.5); p3.set(x, -.3, z); q.setFromEuler(e.set(rnd(-.2, .2), rnd(0, TAU), rnd(-.2, .2))); s3.set(1, h, 1); m4.compose(p3, q, s3);
      stalks.setMatrixAt(i, m4); bulbs.setMatrixAt(i, m4); stalks.setColorAt(i, cc.set(white ? '#1d3f8a' : '#5a0f2a')); bulbs.setColorAt(i, cc.set(white ? (i % 3 ? '#1a6bff' : '#5aa2ff') : (i % 3 ? '#ff1a53' : '#e6004c')).multiplyScalar(2.2));
    }
    stalks.frustumCulled = bulbs.frustumCulled = false; G.add(stalks, bulbs);
    // bulbs: same base matrix as their stalk but unscaled (no squashed spheres); the stalk height rides in an instanced attribute and the tip sways exactly like the stalk tip
    const hgt = new Float32Array(N);
    for (let i = 0; i < N; i++) { stalks.getMatrixAt(i, m4); m4.decompose(p3, q, s3); hgt[i] = s3.y; s3.set(1, 1, 1); m4.compose(p3, q, s3); bulbs.setMatrixAt(i, m4); }
    bulbG.setAttribute('aH', new T.InstancedBufferAttribute(hgt, 1));
    bulbM.onBeforeCompile = s => { s.uniforms.uT = E.sw.uT; s.uniforms.uSw = E.sw.uSw; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; uniform float uSw; attribute float aH;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += aH - 1.02;\n#ifdef USE_INSTANCING\nfloat cxPh = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3; transformed.x += sin(uT * 1.1 * uSw + cxPh) * .22; transformed.z += cos(uT * .8 * uSw + cxPh * 1.3) * .16;\n#endif'); };
    bulbM.customProgramCacheKey = () => 'cxBulb';
    E.stalks = stalks; E.bulbs = bulbs;

    /* ---------- floating rocks ---------- */
    const NR = mobile() ? 16 : 28, rocks = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), toon('#241b30'), NR); E.rockMeta = [];
    for (let i = 0; i < NR; i++) { const m = { r: rnd(9, 22), a: rnd(0, TAU), y: rnd(-5, 6), s: rnd(.25, 1.3), w: rnd(.01, .04) * (Math.random() < .5 ? -1 : 1), rx: rnd(0, TAU), ry: rnd(0, TAU), sp: rnd(.1, .4) }; E.rockMeta.push(m); }
    rocks.frustumCulled = false; G.add(rocks); E.rocks = rocks;

    /* ---------- spores (GPU drift) ---------- */
    const NS = mobile() ? 260 : 560, spG = new T.BufferGeometry(), base = new Float32Array(NS * 3), sc = new Float32Array(NS * 3), sd = new Float32Array(NS);
    const pal = ['#1a6bff', '#5aa2ff', '#ff1a53', '#e6004c', '#ffe9b0'];
    for (let i = 0; i < NS; i++) { const a = rnd(0, TAU), r = Math.sqrt(Math.random()) * 13; base[i * 3] = Math.cos(a) * r; base[i * 3 + 1] = rnd(0, 9); base[i * 3 + 2] = Math.sin(a) * r; cc.set(pal[i % 5]); sc[i * 3] = cc.r; sc[i * 3 + 1] = cc.g; sc[i * 3 + 2] = cc.b; sd[i] = Math.random(); }
    spG.setAttribute('position', new T.BufferAttribute(base, 3)); spG.setAttribute('color', new T.BufferAttribute(sc, 3)); spG.setAttribute('aS', new T.BufferAttribute(sd, 1));
    const spM = new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexColors: true, uniforms: { uPh: { value: 0 }, uT: { value: 0 }, uScale: { value: 300 } },
      vertexShader: 'uniform float uPh; uniform float uT; uniform float uScale; attribute float aS; varying vec3 vC; varying float vA; void main(){ vec3 p = position; p.y = mod(p.y + uPh * (.35 + aS * .65), 9.0) - 1.4; p.x += sin(uT * .4 + aS * 30.) * .35; p.z += cos(uT * .33 + aS * 21.) * .35; vC = color; vA = smoothstep(-1.4, -.6, p.y) * (1. - smoothstep(6.5, 7.6, p.y)) * (.55 + .45 * sin(uT * 2.3 + aS * 50.)); vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = (2.2 + aS * 3.5) * uScale / max(.1, -mv.z) * .012; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec3 vC; varying float vA; void main(){ vec2 d = gl_PointCoord - .5; float f = 1. - smoothstep(.1, .5, length(d)); gl_FragColor = vec4(vC * 1.8, f * vA); if (gl_FragColor.a < .01) discard; }' });
    const spores = new T.Points(spG, spM); spores.frustumCulled = false; spores.renderOrder = 5; G.add(spores); E.spores = spores;

    /* ---------- lights ---------- */
    const hemi = new T.HemisphereLight('#b4c6dc', '#1a2230', .5), key = new T.DirectionalLight('#fff6ea', 1.0), rimC = new T.DirectionalLight('#4d8dff', .2), rimM = new T.DirectionalLight('#ff3a66', .16);   // a neutral dark-blue ground bounce (the old violet one tinted the white armour lilac)
    key.position.set(-5, 11, 6); rimC.position.set(-7, 4, 9); rimM.position.set(7, 4, -9); G.add(hemi, key, key.target, rimC, rimM);
    if (RT) RT.configureSun(key, { enabled: sh, extent: 6.5, size: mobile() ? 1024 : 2048 }); else key.castShadow = sh;
    E.key = key; E.hemi = hemi; E.rimC = rimC; E.rimM = rimM; E.keyBase = key.color.clone(); E.keyAlert = new T.Color('#ff9ab8');
    ctx.scene.add(G);
  }

  /* ---------- swap in / out ---------- */
  function enter(ctx) {
    if (!G) build(ctx); else if (!G.parent) ctx.scene.add(G); const sc = ctx.scene;
    saved = { fog: sc.fog, env: sc.environment, bg: ctx.bgScene.background, exp: ctx.S.grade.exposure.value, bloom: [ctx.S.grade.bloom.strength, ctx.S.grade.bloom.radius, ctx.S.grade.bloom.threshold], hl: ENV.hlCols };
    ctx.stoneObjs.forEach(o => { o.visible = false; }); const E0 = ctx.S.env; if (E0) { if (E0.haze) E0.haze.visible = false; if (E0.dust) E0.dust.visible = false; }
    G.visible = true; sc.fog = new T.FogExp2('#080a1c', .011); sc.environment = null; ctx.bgScene.background = new T.Color('#05030c');
    ctx.S.grade.exposure.value = .95; ctx.S.grade.bloom.strength = .4; ctx.S.grade.bloom.radius = .4; ctx.S.grade.bloom.threshold = 1.15;
    ENV.hlCols = { colors: { capture: '#ff1a53', select: '#cfe0ff', check: '#ff2a4a', last: '#8aa2ff', move: '#2a78ff' }, k: { capture: 2.4, select: 1.2, check: 2.7, last: .9, move: 2.1 } };
    CK.v = 0;
  }
  function leave(ctx) {
    if (!G || !saved) return; const sc = ctx.scene; G.visible = false; ctx.stoneObjs.forEach(o => { o.visible = true; }); const E0 = ctx.S.env; if (E0) { if (E0.haze) E0.haze.visible = true; if (E0.dust) E0.dust.visible = true; }
    sc.fog = saved.fog; sc.environment = saved.env; ctx.bgScene.background = saved.bg; ctx.S.grade.exposure.value = saved.exp; ctx.S.grade.bloom.strength = saved.bloom[0]; ctx.S.grade.bloom.radius = saved.bloom[1]; ctx.S.grade.bloom.threshold = saved.bloom[2]; ENV.hlCols = saved.hl;
    const U = VG.CX && VG.CX.U; if (U) { U.rimK.value = 1; U.rim.white.value.set(VG.CX.PAL.white.rim); U.rim.black.value.set(VG.CX.PAL.black.rim); }
  }

  /* ---------- per frame (no allocation) ---------- */
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), _e = new T.Euler(), _cw = new T.Color(), _cb = new T.Color(), _hw = new T.Color('#ffffff'), _hb = new T.Color('#ff1f4a');
  let sporePh = 0;
  function update(S, dt, t, camera) {
    if (!G || !G.visible) return;
    msaaTick();
    const g = VG.game, chk = !!(g && g.active && !g.over && g.status && g.status.check); CK.v += ((chk ? 1 : 0) - CK.v) * Math.min(1, dt * 2.2); const k = CK.v;
    E.sky.position.copy(camera.position); const su = E.sky.material.uniforms; su.uT.value = t; su.uCk.value = k;
    E.sw.uT.value = t; E.sw.uSw.value = 1 + k * 1.2;
    sporePh += dt * (.32 + k * .9); const pu = E.spores.material.uniforms; pu.uPh.value = sporePh; pu.uT.value = t; if (VG.S3) pu.uScale.value = VG.S3.H;
    for (let i = 0; i < E.rockMeta.length; i++) { const m = E.rockMeta[i], a = m.a + t * m.w; _p.set(Math.cos(a) * m.r, m.y + Math.sin(t * .3 + m.r) * .4, Math.sin(a) * m.r); _q.setFromEuler(_e.set(m.rx + t * m.sp, m.ry + t * m.sp * .7, 0)); _s.setScalar(m.s); _m.compose(_p, _q, _s); E.rocks.setMatrixAt(i, _m); }
    E.rocks.instanceMatrix.needsUpdate = true;
    if (E.pylons) for (let i = 0; i < E.pylons.length; i++) { const p = E.pylons[i]; p.rotation.y = t * .6 + i; p.position.y = .34 + Math.sin(t * 1.2 + i) * .05; }
    // check reactivity: rim colour / strength on every piece, the key light, the rim lights
    const U = VG.CX && VG.CX.U; if (U) { U.rimK.value = 1 + k * .7 + k * .25 * Math.sin(t * 6); U.rim.white.value.copy(_cw.set(VG.CX.PAL.white.rim)).lerp(_hw, k * .6); U.rim.black.value.copy(_cb.set(VG.CX.PAL.black.rim)).lerp(_hb, k * .7); }
    E.key.color.copy(E.keyBase).lerp(E.keyAlert, k * .45); E.rimM.intensity = .16 + k * .6; E.rimC.intensity = .2 + k * .2;
    if (VG.audioC) VG.audioC.tension(k);
    E.fault.material.color.setRGB(2.1 * (1 + k * .4), .9 * (1 - k * .5), .62 * (1 + k * .3));
    if (S.hlGroup) S.hlGroup.children.forEach(h => { const u = h.userData; if (!u || !u.gl) return; const f = (.78 + .22 * Math.sin(t * 8 + u.ph) + (ENV.vn(t * 9 + u.ph, 1, 4) - .5) * .35) * u.a * 1.2; u.gl.material.opacity = .42 * f; u.bars.forEach(b => b.material.color.copy(u.base).multiplyScalar(.55 + .6 * f)); });
  }
  /* ---------- multisampled anti-aliasing ----------
     The canvas' own antialias flag does nothing here: the game draws through the bloom composer into a half-float render target, and that target had no MSAA,
     so every edge (rings, blades, armour, the ink outline) was aliased. While Cosmos is up the composer's read target gets 4x MSAA (WebGL2), resolved by three
     after each pass. The final pass is told not to swap, so ONE target needs samples (4x desktop, 2x phones). At a pixel ratio of 1.75+ the supersampling already smooths edges and the
     samples are dropped (4x MSAA at 2x on a big monitor would cost ~200 MB). The governor / quality can change the ratio at any time, so it is re-checked per frame. */
  const MS = { rb: null, fp: null, sw: true, r: null };
  function msaaMount(ctx, c) {
    const r = ctx.renderer, comp = ctx.composer; if (!r || !comp || !r.capabilities.isWebGL2 || !comp.passes.length) return;
    MS.r = r; MS.fp = comp.passes[comp.passes.length - 1]; MS.sw = MS.fp.needsSwap; MS.fp.needsSwap = false; MS.rb = comp.readBuffer; msaaTick();
    c.restore(() => { if (MS.fp) MS.fp.needsSwap = MS.sw; if (MS.rb && MS.rb.samples) { MS.rb.samples = 0; MS.rb.dispose(); } MS.rb = MS.fp = MS.r = null; });
  }
  function msaaTick() { const rb = MS.rb; if (!rb) return; const want = MS.r.getPixelRatio() >= 1.75 || (VG.gfx && VG.gfx.settings.quality === 'low') ? 0 : (RT && RT.profile.mobile ? 2 : 4); /* phones: 2x (a half-float target is bandwidth-heavy on tilers) */ if (rb.samples !== want) { rb.samples = want; rb.dispose(); } }

  VG.CENV = { enter, leave, update, get check() { return CK.v; }, get msaa() { return MS.rb ? MS.rb.samples : -1; } };

  /* ---------- Theme 3 as a ThemeRuntime container ---------- */
  if (RT) RT.register('cosmos', {
    perf: { managed: true, throttle: {} },
    prepare: async () => { if (VG.CX && VG.CX.preload) await VG.CX.preload(); },   // sculpted GLB bodies listed in models/cosmos/manifest.json (procedural cel rigs otherwise)
    mount(ctx, c) {
      enter(ctx); c.own(G); msaaMount(ctx, c); if (VG.CX && VG.CX.mountHalos) VG.CX.mountHalos(ctx, c);
      const sp = c.pool({ scene: ctx.scene, max: 2048, additive: true, map: RT.glowTexture() }), dp = c.pool({ scene: ctx.scene, max: 512, additive: false, map: RT.puffTexture() });
      RT.fx.sparkle = sp; RT.fx.dust = dp; const SFX = VG.SFX, dust0 = SFX.dust;
      SFX.dust = (pos, o = {}) => dp.emit(pos, { kind: 1, n: o.n || 6, size: o.size || .5, life: o.life || .9, spread: o.spread || .35, up: o.up == null ? .5 : o.up, cols: [o.col || '#6b5a8a'], k: 1 });
      c.restore(() => { SFX.dust = dust0; RT.fx.sparkle = RT.fx.dust = null; });
      if (ctx.fx) c.restore(RT.disposingRemove(ctx.fx));
      if (VG.CM && VG.CM.mount) VG.CM.mount(ctx, c);   // the choreography's preallocated smear / beam / callout objects
      if (VG.audioC) { VG.audioC.start(); c.restore(() => VG.audioC.stop()); }
    },
    // every one-shot effect + the dissolve twins of the rigs compiled before the first capture
    rehearse(ctx, c) {
      const X = VG.S3, S = X.S, p = new T.Vector3(0, -40, 0), q = new T.Vector3(1, -40, 0), undoCM = VG.CM && VG.CM.rehearse ? VG.CM.rehearse() : null, run = f => { try { f(); } catch (e) { console.warn('[VG.ThemeRuntime] cosmos rehearsal step failed', e); } };
      [() => X.ring(p, 'white', .1, 1, .2), () => X.ring(p, 'white', .1, 1, .2, .1, true), () => X.flash(p, 'white', 1, .1, true), () => X.flash(p, 'white', 1, .1), () => X.sparks(p, 4, 'white', 1, .2, .1), () => X.sparks(p, 4, 'white', 1, .2, .1, { white: true }),
        () => X.embers(p, 4, 'white', .2), () => X.beam(p, q, 'white', .1, .03), () => X.bolt(p, q, 'white', .1, .05), () => X.slash(p, 'white', 1, 0, .1), () => X.lock(p, 'white', .1), () => X.scorch(p, 'white', 1, .1), () => X.arcs(p, q, 'white', .1), () => X.crack(p, 'white', 1, .1),
      ].forEach(run);
      run(() => {   // dissolve twins on the real skinned meshes (one piece of each team), compiled with the scene, then put back
        const undo = [];
        ['white', 'black'].forEach(team => { const a = S.actors.find(x => x.team === team && x.ch && x.ch.cx); if (!a) return; const tw = VG.CX.dissolveTwins(team, a.ch.mask); a.ch.meshes.forEach((m, i) => { undo.push([m, m.material]); m.material = m.userData.ink ? tw[2] : i === 0 ? tw[0] : tw[1]; }); tw.forEach(m => c.held.push(m)); });
        try { RT.compile(ctx); } finally { undo.forEach(([m, mt]) => { m.material = mt; }); }
      });
      return undoCM;   // RT.rehearse compiles once more with the smear ribbon visible, then calls this
    },
    unmount: ctx => leave(ctx),
    release() { if (VG.CX) VG.CX.release(); },
    endMatch(ctx, c) { c.pools.forEach(p => p.clear()); }
  });
})();
