/* Void Gambit - Theme 3 environment (VG.CENV): a translucent glass chessboard floating free in deep space (no ground, no flora, no horizon).
   - Board: 64 frosted / smoked glass tiles in two InstancedMeshes, a translucent crystal frame with faction-coloured edge lines, a shadow-catcher plane plus soft contact blobs under every piece.
   - Spores: one Points object animated on the GPU (a drift phase uniform the CPU advances by dt * speed, so a speed change never jumps).
   - Sky: a nebula shader (two cheap fbm layers + a rift band + stars) on a camera-centred sphere.
   - Check reactivity: while a king is in check the nebula, the rim light on every piece (shared uniforms in js/cosmos_rigs.js), the key light and the spore drift
     ease toward an alert grade, and ease back when the check is answered. Everything is lerped by dt: frame-rate independent.
   Registered with VG.ThemeRuntime as 'cosmos': mount / unmount / release / rehearse (every one-shot effect + the dissolve twins compiled before the first capture). */
(function () {
  const VG = window.VG, T = window.THREE, RT = VG.ThemeRuntime, ENV = VG.ENV, PI = Math.PI, TAU = PI * 2;
  const PACE = .4;   // scene time scale while Theme 3 is mounted: the choreography was authored 2.5x too fast, so everything (moves, dashes, finishers, FX, camera) runs at 1 / 2.5; hit-stop stays real time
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
      // 5-octave fbm for the dust (3 on phones); every sample is a 3D direction, so there is no seam anywhere on the sphere
      'float fbm5(vec3 p){ float a = .5, s = 0.0;\n#ifdef LITE\n for (int i = 0; i < 3; i++)\n#else\n for (int i = 0; i < 5; i++)\n#endif\n { s += a * vn(p); p = p * 2.07 + 3.7; a *= .5; } return s * 1.06; }\n' +
      // a star: ONE sharp gaussian pinpoint about a pixel wide (sc = cells per radian, so sig is in pixels whatever the layer), a faint halo only on the bright ones, near-white colours with a little temperature variation, and a thin 4-point glint on the few
      // brightest. The star sits well inside its cell and everything is windowed to the cell, so nothing is clipped at a cell face. Most stars are dim: brightness is a cube of a uniform draw.
      'vec3 starLayer(vec3 d, float sc, float dens, float px, float tw, float glint){ vec3 p = d * sc, id = floor(p), f = fract(p); float h = h3(id + 7.3); if (h < 1. - dens) return vec3(0.);\n' +
      ' vec3 j = vec3(h3(id + 1.7), h3(id + 3.1), h3(id + 5.3)) * .3 + .35, v = f - j; float hh = h3(id + 11.9), m = h3(id + 13.1), mag = m * m * m, r = length(v), sig = min(.1, px * sc * (.7 + .5 * mag));\n' +
      ' float win = 1. - smoothstep(.3, .5, max(abs(f.x - .5), max(abs(f.y - .5), abs(f.z - .5))));\n' +
      ' vec3 col = hh < .1 ? vec3(1., .8, .58) : hh < .5 ? vec3(1., .97, .93) : hh < .8 ? vec3(.86, .92, 1.) : vec3(.7, .82, 1.);\n' +
      ' float a = exp(-pow(r / sig, 2.)) + mag * .2 * exp(-pow(r / (sig * 3.), 2.));\n' +
      ' if (glint > 0. && mag > .87) { vec3 vt = v - d * dot(v, d), u = normalize(cross(d, vec3(.02, 1., .03))), w2 = cross(d, u); float x = dot(vt, u), y = dot(vt, w2), L = sig * 7.;\n' +
      '  a += glint * (mag - .87) * 7. * (exp(-abs(y) / (sig * .35)) * exp(-abs(x) / L) + exp(-abs(x) / (sig * .35)) * exp(-abs(y) / L)) * .5; }\n' +
      ' return col * a * win * (.3 + 2.2 * mag) * (1. - tw + tw * sin(uT * (1.4 + hh * 3.) + hh * 80.)); }\n' +
      // distant star clusters: three small dense knots with a soft glow, and a faint milky band (a great circle of haze, a dust lane through it and a denser star field along it)
      'float cluster(vec3 d, vec3 c, float size){ float a = acos(clamp(dot(d, c), -1., 1.)) / size; return exp(-a * a); }\n' +
      // shooting stars: five meteors, each a great-circle streak around its own axis (head + exponential tail), built from dot products of the view direction only
      'vec3 meteors(vec3 d){ vec3 acc = vec3(0.);\n' +
      ' for (int i = 0; i < 5; i++) { float fi = float(i); vec3 p = normalize(vec3(sin(fi * 7.1 + 1.), sin(fi * 3.3) * .5 + .1, cos(fi * 5.7))); if (dot(d, p) < .45) continue;\n' +
      '  vec3 t = normalize(cross(p, vec3(.3, 1., .2 + fi * .17))), n = normalize(cross(p, t)); float span = .55, L = .17 + .04 * fi, s = (fract(uT * (.018 + fi * .004) + fi * .37) - .5) * span * 2., rel = dot(d, t) - s;\n' +
      '  float tail = step(rel, 0.) * exp(min(rel, 0.) * 4. / L), head = exp(-pow(rel * 70., 2.)), line = smoothstep(.0032, 0., abs(dot(d, n)));\n' +
      '  acc += vec3(1., .76, .42) * line * (tail * .75 + head * 2.2) * smoothstep(span, span * .8, abs(s)); }\n' +
      ' return acc; }\n' +
      // planets: disc at (az, el), angular radius rad. Gas giants get warped fine bands, rocky worlds craters and a mottled surface; a crisp day / night terminator, a thin atmosphere on the limb
      // and a faint outer ring of glow. The last four sit BELOW the horizon so they show through the glass board from the usual top-down camera.
      'vec4 planets(vec3 d){ vec4 r = vec4(0.);\n' +
      ' for (int i = 0; i < 14; i++) { float fi = float(i), az, el, rad;\n' +
      '  if (i < 8) { az = fi * .7854 + .3 + (h1(fi + 1.) - .5) * .4; el = .05 + .32 * fract(fi * .618 + .1); rad = .06 + .14 * fract(fi * .382 + .27); }\n' +
      '  else { float j = fi - 8.; az = .5 + j * 1.0472 + (h1(fi + 9.) - .5) * .3; el = -.42 - .5 * fract(j * .618 + .2); rad = .085 + .06 * fract(j * .382 + .3); }\n' +
      '  vec3 c = dirAE(az, el); if (dot(d, c) < cos(rad * 2.6)) continue;\n' +
      '  vec3 t1 = normalize(cross(c, vec3(0., 1., 0.))), t2 = cross(c, t1); vec2 xy = vec2(dot(d, t1), dot(d, t2)) / sin(rad); float rr = length(xy);\n' +
      '  float k = mod(fi, 4.); vec3 A = k < .5 ? vec3(.06, .2, .32) : k < 1.5 ? vec3(.3, .1, .06) : k < 2.5 ? vec3(.07, .1, .26) : vec3(.14, .24, .2);\n' +
      '  vec3 B = k < .5 ? vec3(.46, .74, .82) : k < 1.5 ? vec3(.9, .54, .26) : k < 2.5 ? vec3(.46, .56, .86) : vec3(.7, .82, .64), atm = mix(B, vec3(.6, .8, 1.), .5);\n' +
      '  if (rr < 1.) { float z = sqrt(1. - rr * rr); vec3 P = vec3(xy, z), n = vec3(xy, -z); float ca = cos(fi * 1.7), sa = sin(fi * 1.7); P = vec3(P.x * ca - P.z * sa, P.y, P.x * sa + P.z * ca);\n' +
      '   float lit = dot(n, normalize(vec3(-.62, .36, -.69))), day = smoothstep(-.05, .24, lit), surf;\n' +
      '   if (mod(fi, 2.) < .5) { float wp = fbm(P * 3.4 + fi); surf = .5 + .5 * sin(P.y * (11. + fi * 1.6) + wp * 5.); surf = mix(.5, surf, .7); surf = mix(surf, fbm(vec3(P.x * 2.6, P.y * 14., P.z * 2.6) + fi), .6); }\n' +
      '   else { float cr = vn(P * 9. + fi), mt = fbm(P * 5.5 + fi); surf = mix(mt, 1. - mt, .0) * (1. - .45 * smoothstep(.6, .72, cr) + .25 * smoothstep(.72, .78, cr)); }\n' +
      '   vec3 col = mix(A, B, smoothstep(.2, .8, surf)); float shade = .04 + .96 * day * (.28 + .72 * clamp(lit, 0., 1.));\n' +
      '   col = col * shade * (.6 + .4 * z) + atm * pow(1. - z, 4.) * (.12 + 1.15 * clamp(lit + .3, 0., 1.)); r = vec4(col, 1.); }\n' +
      '  else if (r.a < .5) r.rgb += atm * (exp(-(rr - 1.) * 38.) * .55 + exp(-(rr - 1.) * 5.) * .05) * (.35 + clamp(dot(normalize(vec3(xy, 0.)), normalize(vec3(-.62, .36, 0.))) + .35, 0., 1.)); }\n' +
      ' return r; }\n' +
      'void main(){ vec3 d = normalize(vD);\n' +
      ' float w = fbm5(d * 1.7 + vec3(uT * .003, 0., uT * .002)); vec3 q = d * 3.2 + vec3(w * 1.6, w * 1.1, w * 1.4);\n' +
      ' float dust = fbm5(q), fil = pow(1. - abs(fbm5(q * 2.1 + 4.7) * 2. - 1.), 5.), lane = smoothstep(.5, .7, fbm5(d * 2.3 + w + 11.)), zone = smoothstep(.22, .52, vn(d * 1.1 + 3.)), body = smoothstep(.34, .6, dust) * (.25 + .75 * zone);\n' +
      ' vec3 c = mix(vec3(.005, .007, .024), mix(vec3(.05, .026, .19), vec3(.2, .08, .42), smoothstep(.45, .78, dust)), body);\n' +
      ' c += vec3(.34, .17, .7) * fil * body * .95 + vec3(.95, .52, .16) * fil * fil * smoothstep(.5, .8, dust) * zone * .5;\n' +
      ' c *= 1. - lane * zone * .7;\n' +
      ' c = mix(c, c * vec3(1.6, .5, .6) + vec3(.3, .015, .05) * body, uCk * .6);\n' +
      ' float clus = .25 + 1.4 * smoothstep(.38, .72, vn(d * 2.4 + 1.5)), open = 1. - lane * zone * .8;\n' +
      ' vec3 nB = normalize(vec3(.42, .78, -.46)); float bd = dot(d, nB), band = exp(-pow(bd / .17, 2.)), bn = fbm5(d * 5.2 + 7.), bandLane = smoothstep(.52, .7, fbm5(d * 7.5 + 3.)) * band;\n' +
      ' c += (mix(vec3(.5, .56, .85), vec3(.95, .72, .5), bn) * (.35 + .9 * bn) * .075 * band) * (1. - bandLane * .85);\n' +
      ' float cg = cluster(d, normalize(vec3(-.55, .32, .77)), .1) + cluster(d, normalize(vec3(.8, .22, .55)), .075) + cluster(d, normalize(vec3(-.2, -.35, -.91)), .12);\n' +
      ' c += (vec3(.55, .6, .95) * .16 + vec3(1., .8, .55) * .05) * cg;\n' +
      '#ifndef LITE\n float w2 = fbm5(d * 2.6 + w * 1.3 + 17.), m2 = smoothstep(.45, .75, w2) * smoothstep(.18, .55, vn(d * .9 + 9.)), f2 = pow(1. - abs(fbm5(q * 1.6 + 9.) * 2. - 1.), 6.);\n' +
      ' c += (vec3(.03, .22, .27) * m2 * .5 + vec3(.5, .1, .32) * f2 * m2 * .38) * (1. - lane * zone * .5);\n#endif\n' +
      ' float dn = clus + band * 3.4 + cg * 2.4;\n' +
      ' vec3 st = starLayer(d, 44., min(1., .16 * dn), .0009, .25, 1.) * 3.4 + starLayer(d, 90., min(1., .42 * dn), .0009, .35, 0.) * 1.9;\n' +
      '#ifndef LITE\n st += starLayer(d, 190., min(1., .5 * dn), .0009, .4, 0.) * 1.5 + starLayer(d, 420., min(1., .5 * dn + cg), .0009, .45, 0.) * 1.1;\n#endif\n' +
      ' st += meteors(d);\n' +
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
    const lightT = new T.InstancedMesh(tileG, glass('#ffffff', .34, '#2a4a98', '#9fb4ee'), 32), darkT = new T.InstancedMesh(tileG, glass('#ffffff', .23, '#03040a', '#2c3a68'), 32), m4 = new T.Matrix4(), cc = new T.Color();
    let li = 0, di = 0;
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const light = (c + r) % 2 === 1, v = (Math.sin(c * 12.9 + r * 78.2) * 43758.5 % 1 + 1) % 1; m4.makeTranslation(c - 3.5, (v - .5) * .006, 3.5 - r);
      if (light) { lightT.setMatrixAt(li, m4); lightT.setColorAt(li++, cc.set('#9fbcff').offsetHSL((v - .5) * .02, 0, (v - .5) * .05)); } else { darkT.setMatrixAt(di, m4); darkT.setColorAt(di++, cc.set('#10121e').offsetHSL(0, 0, (v - .5) * .03)); } }
    // crystal edge: a hairline highlight round the top of every square (one merged mesh, per-vertex colour: bright on the frosted squares, cool and quieter on the smoked ones)
    const eg = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const light = (c + r) % 2 === 1, col = cc.set(light ? '#eef4ff' : '#8ea6e6').multiplyScalar(light ? 1.35 : 1.0), x = c - 3.5, z = 3.5 - r, w = .955;
      [[w, .012, 0, .4775 - .006], [w, .012, 0, -(.4775 - .006)], [.012, w, .4775 - .006, 0], [.012, w, -(.4775 - .006), 0]].forEach(([bx, bz, ox, oz]) => { const g = new T.BoxGeometry(bx, .004, bz).translate(x + ox, .002, z + oz), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new T.BufferAttribute(a, 3)); g.deleteAttribute('uv'); g.deleteAttribute('normal'); eg.push(g); }); }
    const edges = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(eg), new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .8, depthWrite: false })); edges.renderOrder = 2; G.add(edges); eg.forEach(g => g.dispose());
    lightT.receiveShadow = darkT.receiveShadow = true; lightT.renderOrder = darkT.renderOrder = 1; G.add(lightT, darkT); E.tiles = lightT; E.tilesDark = darkT;
    // glowing seams between the tiles (one merged mesh) and the frame
    const seams = []; for (let i = 0; i <= 8; i++) { const p = i - 4; seams.push(new T.BoxGeometry(8.0, .01, .02).translate(0, -.035, p), new T.BoxGeometry(.02, .01, 8.0).translate(p, -.035, 0)); }
    const seam = new T.Mesh(T.BufferGeometryUtils.mergeBufferGeometries(seams), new T.MeshBasicMaterial({ color: hdr('#9db8ff', 1.25) })); G.add(seam); seams.forEach(g => g.dispose());
    const frameM = new T.MeshPhongMaterial({ color: '#8fb0ff', transparent: true, opacity: .26, emissive: '#0c1a3c', specular: '#bcd0ff', shininess: 120, depthWrite: false }), frame = new T.Group(); G.add(frame);
    [[0, 4.25, 8.9, .5], [0, -4.25, 8.9, .5], [4.25, 0, .5, 8.0], [-4.25, 0, .5, 8.0]].forEach(([x, z, w, d]) => { const b = new T.Mesh(new T.BoxGeometry(w, .22, d), frameM); b.position.set(x, -.08, z); b.receiveShadow = true; frame.add(b); });
    const edgeC = new T.MeshBasicMaterial({ color: hdr('#1a6bff', 2.4) }), edgeM = new T.MeshBasicMaterial({ color: hdr('#ff1a53', 2.2) }), edgeU = new T.MeshBasicMaterial({ color: hdr('#7f93c9', 1.6) });
    [[0, 4.03, 8.06, .03, edgeC], [0, -4.03, 8.06, .03, edgeM], [4.03, 2, .03, 4.03, edgeC], [-4.03, 2, .03, 4.03, edgeC], [4.03, -2, .03, 4.03, edgeM], [-4.03, -2, .03, 4.03, edgeM],
      [0, 4.48, 8.94, .025, edgeC], [0, -4.48, 8.94, .025, edgeM], [4.48, 0, .025, 8.94, edgeU], [-4.48, 0, .025, 8.94, edgeU]].forEach(([x, z, w, d, m]) => { const b = new T.Mesh(new T.BoxGeometry(w, .03, d), m); b.position.set(x, .02, z); frame.add(b); });
    [[-4.25, -4.25], [4.25, -4.25], [-4.25, 4.25], [4.25, 4.25]].forEach(([x, z]) => { const p = new T.Mesh(new T.OctahedronGeometry(.18, 0), z > 0 ? edgeC : edgeM); p.position.set(x, .32, z); p.scale.y = 1.8; frame.add(p); E.pylons = (E.pylons || []).concat(p); const b = new T.Mesh(new T.CylinderGeometry(.16, .24, .26, 6), frameM); b.position.set(x, .05, z); frame.add(b); });

    /* ---------- grounded shadows on the glass ----------
       Sun shadow: a ShadowMaterial plane just above the tiles (the transparent tiles themselves would barely show a shadow). Contact blobs: one soft radial decal per piece, darker and tighter for
       grounded pieces, wider / softer / paler for the levitating Kings and Bishops (and a piece mid-leap), updated per frame from S.actors; they also stand in for the sun shadow on phones. */
    if (sh) { const catcher = new T.Mesh(new T.PlaneGeometry(8, 8).rotateX(-PI / 2), new T.ShadowMaterial({ color: '#02030c', opacity: .5, depthWrite: false })); catcher.position.y = .006; catcher.receiveShadow = true; catcher.renderOrder = 3; G.add(catcher); }
    const blobM = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: {},
      vertexShader: 'attribute float aA; varying vec2 vU; varying float vA; void main(){ vU = uv - .5; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vU; varying float vA; void main(){ float r = length(vU) * 2.; float f = exp(-r * r * 3.2) * (1. - smoothstep(.75, 1., r)); gl_FragColor = vec4(.008, .012, .035, f * vA); if (gl_FragColor.a < .004) discard; }' });
    const blobG = new T.PlaneGeometry(1, 1).rotateX(-PI / 2); blobG.setAttribute('aA', new T.InstancedBufferAttribute(new Float32Array(32), 1));
    const blobs = new T.InstancedMesh(blobG, blobM, 32); blobs.frustumCulled = false; blobs.renderOrder = 3; blobs.count = 0; G.add(blobs); E.blobs = blobs;

    /* ---------- floating rocks ---------- */
    const NR = mobile() ? 8 : 14, rocks = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), toon('#1b2038'), NR); E.rockMeta = [];
    for (let i = 0; i < NR; i++) { const m = { r: rnd(14, 30), a: rnd(0, TAU), y: rnd(-6, 7), s: rnd(.3, 1.4), w: rnd(.01, .04) * (Math.random() < .5 ? -1 : 1), rx: rnd(0, TAU), ry: rnd(0, TAU), sp: rnd(.1, .4) }; E.rockMeta.push(m); }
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
    const hemi = new T.HemisphereLight('#b4c6dc', '#1a2230', .42), key = new T.DirectionalLight('#fff6ea', .92), rimC = new T.DirectionalLight('#4d8dff', .2), rimM = new T.DirectionalLight('#ff3a66', .16);   // a neutral dark-blue ground bounce (the old violet one tinted the white armour lilac)
    key.position.set(-5, 11, 6); rimC.position.set(-7, 4, 9); rimM.position.set(7, 4, -9); G.add(hemi, key, key.target, rimC, rimM);
    if (RT) RT.configureSun(key, { enabled: sh, extent: 6.5, size: mobile() ? 1024 : 2048 }); else key.castShadow = sh;
    E.key = key; E.hemi = hemi; E.rimC = rimC; E.rimM = rimM; E.keyBase = key.color.clone(); E.keyAlert = new T.Color('#ff9ab8');
    ctx.scene.add(G);
  }

  /* ---------- swap in / out ---------- */
  function enter(ctx) {
    if (!G) build(ctx); else if (!G.parent) ctx.scene.add(G); const sc = ctx.scene;
    if (!ENV.base) ENV.base = { fog: sc.fog, env: sc.environment, bg: ctx.bgScene.background, exp: ctx.S.grade.exposure.value, bloom: [ctx.S.grade.bloom.strength, ctx.S.grade.bloom.radius, ctx.S.grade.bloom.threshold], hl: ENV.hlCols };   // Theme 1's scene state, shared with Theme 2 (see western_env.js enter)
    saved = ENV.base;
    ctx.stoneObjs.forEach(o => { o.visible = false; }); const E0 = ctx.S.env; if (E0) { if (E0.haze) E0.haze.visible = false; if (E0.dust) E0.dust.visible = false; }
    G.visible = true; sc.fog = new T.FogExp2('#080a1c', .011); sc.environment = null; ctx.bgScene.background = new T.Color('#05030c');
    ctx.S.grade.exposure.value = .95; ctx.S.grade.bloom.strength = .4; ctx.S.grade.bloom.radius = .4; ctx.S.grade.bloom.threshold = 1.15;
    ENV.hlCols = { colors: { capture: '#ff1a53', select: '#cfe0ff', check: '#ff2a4a', last: '#8aa2ff', move: '#2a78ff' }, k: { capture: 2.4, select: 1.2, check: 2.7, last: .9, move: 2.1 } };
    CK.v = 0;
  }
  function leave(ctx) {
    if (!G || !saved) return; const sc = ctx.scene; G.visible = false; const RTc = VG.ThemeRuntime; if (RTc && RTc.current && RTc.current !== RTc.get('cosmos') && RTc.current.id !== 'stone') return;   // switching to another theme: it already set the scene state
    ENV.base = null; ctx.stoneObjs.forEach(o => { o.visible = true; }); const E0 = ctx.S.env; if (E0) { if (E0.haze) E0.haze.visible = true; if (E0.dust) E0.dust.visible = true; }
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
    E.sky.rotation.set(Math.sin(t * .021) * .012, t * .0042, Math.cos(t * .017) * .01);   // very slow weightless drift of the whole backdrop
    { const bl = E.blobs, ba = bl.geometry.attributes.aA; let n = 0; for (let i = 0; i < S.actors.length && n < 32; i++) { const a = S.actors[i]; if (a.dead || !a.group.visible) continue; const gp = a.group.position, lev = a.type === 'king' || a.type === 'bishop' ? .3 : 0, h = lev + Math.max(0, gp.y), sz = (a.type === 'pawn' ? .95 : 1.2) * (1 + h * .55);
      _p.set(gp.x + .14 * (1 + h), .008, gp.z - .1 * (1 + h)); _q.identity(); _s.set(sz, 1, sz); _m.compose(_p, _q, _s); bl.setMatrixAt(n, _m); ba.array[n++] = (lev ? .5 : .8) / (1 + h * 1.6) * (a.opaqueK == null ? 1 : a.opaqueK); }
      bl.count = n; bl.instanceMatrix.needsUpdate = true; ba.needsUpdate = true; }
    sporePh += dt * (.32 + k * .9); const pu = E.spores.material.uniforms; pu.uPh.value = sporePh; pu.uT.value = t; if (VG.S3) pu.uScale.value = VG.S3.H;
    for (let i = 0; i < E.rockMeta.length; i++) { const m = E.rockMeta[i], a = m.a + t * m.w; _p.set(Math.cos(a) * m.r, m.y + Math.sin(t * .3 + m.r) * .4, Math.sin(a) * m.r); _q.setFromEuler(_e.set(m.rx + t * m.sp, m.ry + t * m.sp * .7, 0)); _s.setScalar(m.s); _m.compose(_p, _q, _s); E.rocks.setMatrixAt(i, _m); }
    E.rocks.instanceMatrix.needsUpdate = true;
    if (E.pylons) for (let i = 0; i < E.pylons.length; i++) { const p = E.pylons[i]; p.rotation.y = t * .6 + i; p.position.y = .34 + Math.sin(t * 1.2 + i) * .05; }
    // check reactivity: rim colour / strength on every piece, the key light, the rim lights
    const U = VG.CX && VG.CX.U; if (U) { U.rimK.value = 1 + k * .7 + k * .25 * Math.sin(t * 6); U.rim.white.value.copy(_cw.set(VG.CX.PAL.white.rim)).lerp(_hw, k * .6); U.rim.black.value.copy(_cb.set(VG.CX.PAL.black.rim)).lerp(_hb, k * .7); }
    E.key.color.copy(E.keyBase).lerp(E.keyAlert, k * .45); E.rimM.intensity = .16 + k * .6; E.rimC.intensity = .2 + k * .2;
    if (VG.audioC) { VG.audioC.tension(k); VG.audioC.tick(dt); }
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

  VG.CENV = { PACE, enter, leave, update, get check() { return CK.v; }, get msaa() { return MS.rb ? MS.rb.samples : -1; } };

  /* ---------- Theme 3 as a ThemeRuntime container ---------- */
  if (RT) RT.register('cosmos', {
    perf: { managed: true, throttle: {} },
    prepare: async () => { await Promise.all([VG.CX && VG.CX.preload ? VG.CX.preload() : null, VG.audioC && VG.audioC.voice ? VG.audioC.voice.preload() : null]); },   // sculpted GLB bodies listed in models/cosmos/manifest.json (procedural cel rigs otherwise)
    mount(ctx, c) {
      { const Xs = VG.S3.S, ts0 = Xs.ts; Xs.ts = PACE; c.restore(() => { if (ts0 == null) delete Xs.ts; else Xs.ts = ts0; }); }   // the whole scene (tweens, FX, particles, rigs, camera tweens) runs at the theme's pace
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
