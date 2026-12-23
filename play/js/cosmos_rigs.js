/* Rig modes: the DEFAULT is the anime character rigs below (2 draw calls per piece: body + glow; the ink line is drawn in the body shader, no outline mesh). `?rig=totem` swaps in a plain
   chess-piece stand-in (a few thousand triangles per piece) that keeps the same skeleton, pose tables and FX anchors; it exists for profiling only. Sculpted `.glb` bodies in
   play/assets/cosmos/ replace the procedural character of any archetype they are listed for.

   Void Gambit - Theme 3 (Multiverse Cosmos) characters: VG.CX.build(type, team) -> { group, hSq, update(a, dt, t), anchor(name), mouth(), weapon, dispose() }.
   White = Astral Symbionts (ivory cyber-organic armour, cyan #00F0FF / mint #80FFDB cores). Black = Abyssal Parasites (obsidian chitin, magenta #FF007F / ultraviolet #9E00FF veins).

   How a rig is made (cheap on phones):
   - Every piece is a rigid-skinned procedural figure: each part is modelled in the space of one bone, baked into the bind pose, and all parts that share a material are merged into ONE SkinnedMesh.
     A piece is 2 draw calls (cel body + emissive cores), plus an ink hull on desktop. The merged geometry is built once per archetype and shared by every piece of that archetype.
   - Shared per-team materials: MeshToonMaterial (3-step ramp) with a crisp view-space rim injected in onBeforeCompile; the rim colour / strength uniforms are shared, so check reactivity
     (js/cosmos_env.js) moves every piece at once. Cores are MeshBasicMaterial with HDR vertex colours, so the bloom pass picks them up; each piece owns a clone (same program) for its own flare.
   - Animation is data-driven: per-archetype pose tables (idle + ready / wind / strike / cast / hit / alt deltas, Euler radians per bone) blended additively by actor channels
     (a.cReady, a.cWind, a.cStrike, a.cCast, a.cHit, a.cAlt) that js/cosmos_moves.js tweens, plus a procedural layer (walk / prowl / hover / skitter, breathing, gaze, cloth chains, spinners).
     update() allocates nothing: flat Float32Array pose tables and scratch objects only.
   - Dissolve: ch.dissolve(k) swaps the piece onto noise-dissolve twins of its materials (programs pre-compiled by the theme's rehearse step). */
(function () {
  const VG = window.VG, T = window.THREE, PI = Math.PI, TAU = PI * 2, BGU = T.BufferGeometryUtils;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const RIG = new URLSearchParams(location.search).get('rig') === 'totem' ? 'totem' : 'detail', TOTEM = RIG === 'totem';   // default = the anime character rigs; ?rig=totem = the chess-piece stand-in
  const mobile = () => !!(VG.ThemeRuntime && VG.ThemeRuntime.profile.mobile);

  /* ======================================================= palette ======================================================= */
  const PAL = {
    white: { iv: '#c4c4c4', ivS: '#bbb9b3', suit: '#1d3a40', suitD: '#122429', joint: '#28343b', gold: '#d6b25a', bronze: '#8a6a3a', skin: '#e9c7ab', hair: '#a9c8ff', visor: '#06142b',
      core: '#0a48ff', mint: '#2979ff', rim: '#1560ff', fx: '#1a6bff', fx2: '#5aa2ff', name: 'Astral Symbionts' },
    black: { iv: '#3b1530', ivS: '#150a12', suit: '#220c1c', suitD: '#150a12', joint: '#150a12', gold: '#5a1428', bronze: '#34102a', skin: '#24101a', hair: '#4a1030', visor: '#080305',
      core: '#ff1a53', mint: '#e6004c', rim: '#ff1a53', fx: '#ff1a53', fx2: '#e6004c', name: 'Abyssal Parasites' }
  };

  /* ======================================================= materials ======================================================= */
  // rim = the pure team accent (#00F0FF / #FF007F); ink = outline width in drawing-buffer pixels (kept constant on screen by extruding in clip space), inkRes = 2 / buffer size
  const U = { rimK: { value: 1 }, rim: { white: { value: new T.Color(PAL.white.rim) }, black: { value: new T.Color(PAL.black.rim) } }, ink: { value: 1.6 }, inkK: { value: 1 }, inkRes: { value: new T.Vector2(1 / 640, 1 / 360) } };
  /* 3-step cel ramps (NearestFilter = hard bands). The ramp is the diffuse irradiance, so its tint colours the shadow bands: cool grey-cyan under the White ivory
     (and a lit step below 1 so alabaster never clips to flat white), violet under the Black obsidian. */
  /* Material kinds (a per-vertex `aKind` float, set by the .glb loader from the slot name; every other geometry carries 0 = the original look). One body material serves all kinds, so a
     character is still one draw call: the kind picks a ROW of the ramp sheet (its own toon bands), a rim multiplier and a stylised specular band (see RIM below).
       0 armour / default: 3 hard bands, a tiny glint    1 metal: 2 hard bands + a sharp bright highlight    2 cloth: soft broad ramp, wide sheen rim
       3 rubber: low-contrast matte, no highlight        4 leather: 4 bands, a broad soft sheen */
  const NK = 5, RW = 12, RAMPS = {}, RAMP_RGB = { white: [[32, 44, 60], [108, 122, 138], [164, 163, 157]], black: [[86, 52, 72], [176, 128, 150], [252, 240, 246]] };
  const GLOW_T = { white: .84, black: 1 };      // White's sapphire reads pale once a channel passes 1.0 (tone mapping and bloom pull it toward white), so its authored glow runs a little lower and stays a saturated cobalt
  const GLOW_K = .55;   // global emission scale for every authored glow part (eyes, veins, cores, blade edges): sharp and grounded, not blown out
  const _mx = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), _sc3 = (a, k) => a.map(v => Math.min(255, v * k));
  const ramp = team => {
    if (RAMPS[team]) return RAMPS[team]; const S = RAMP_RGB[team], d = new Uint8Array(RW * NK * 4);
    const row = (k, i) => {
      const x = i / (RW - 1), b = Math.floor(i / 4);
      if (k === 1) return i < 6 ? _sc3(S[0], .78) : i < 10 ? S[1] : _sc3(S[2], 1.04);
      if (k === 2) { const L = _mx(S[0], S[1], .32); return x < .5 ? _mx(L, S[1], x / .5) : _mx(S[1], S[2], (x - .5) / .5); }
      if (k === 3) return [_mx(S[0], S[1], .55), S[1], _mx(S[1], S[2], .5)][b];
      if (k === 4) return i < 3 ? S[0] : i < 6 ? _mx(S[0], S[1], .6) : i < 9 ? S[1] : _sc3(S[2], .97);
      return S[b];
    };
    for (let k = 0; k < NK; k++) for (let i = 0; i < RW; i++) { const c = row(k, i), o = (k * RW + i) * 4; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255; }
    const t = new T.DataTexture(d, RW, NK, T.RGBAFormat); t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return (RAMPS[team] = t);
  };
  // r147's toon shader reads only the ramp's red channel and has no row select: this copy returns the tinted rgb of row `vCxK`
  const GRAD_F = 'varying float vCxK;\n#ifdef USE_GRADIENTMAP\n\tuniform sampler2D gradientMap;\n#endif\nvec3 getGradientIrradiance( vec3 normal, vec3 lightDirection ) {\n\tvec2 coord = vec2( dot( normal, lightDirection ) * 0.5 + 0.5, ( floor( vCxK + 0.5 ) + 0.5 ) / ' + NK + '.0 );\n\treturn texture2D( gradientMap, coord ).rgb;\n}';
  // Fresnel rim: a crisp band on the silhouette, strongest where the surface turns away from the camera; added as emissive so it holds in shadow and feeds the bloom a little
  const RIM = '\n{ float cxR = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), cxK = floor(vCxK + 0.5); float rimM = cxK < 0.5 ? 1.0 : cxK < 1.5 ? 0.55 : cxK < 2.5 ? 1.35 : cxK < 3.5 ? 0.4 : 0.7, rimLo = ((cxK > 1.5 && cxK < 2.5) ? 0.38 : (cxK > 2.5 && cxK < 3.5) ? 0.70 : 0.52) + uRimN * 0.1;'
    + ' totalEmissiveRadiance += uRimCol * (smoothstep(rimLo, rimLo + 0.2 - uRimN * 0.08, cxR) * 0.72 + pow(cxR, 4.0) * (0.28 - uRimN * 0.12)) * uRimK * rimM;'
    + ' vec3 cxH = normalize(normalize(vec3(-0.35, 0.65, 0.68)) + normalize(vViewPosition)); float cxNH = max(dot(normal, cxH), 0.0), cxS = 0.0;'
    + ' if (cxK < 0.5) cxS = smoothstep(0.972, 0.978, cxNH) * 0.2; else if (cxK < 1.5) cxS = smoothstep(0.962, 0.968, cxNH) * 0.85 + smoothstep(0.86, 0.865, cxNH) * 0.14; else if (cxK > 3.5) cxS = smoothstep(0.90, 0.95, cxNH) * 0.24;'
    + ' totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * cxS; }';
  const DISS_V = ['#include <common>', '#include <common>\nvarying vec3 vCxP;'], DISS_V2 = ['#include <begin_vertex>', '#include <begin_vertex>\nvCxP = position;'];
  // The dissolve is smooth: three octaves of trilinear value noise (no hash cells, so no blocks), a slow rise from the feet, a wide faction-coloured burn band and a thin white-hot rim on the edge of the cut,
  // plus fine pitting so the edge frays into ash instead of stepping.
  const DISS_F = '#include <common>\nvarying vec3 vCxP; uniform float uDiss; uniform float uDH; uniform vec3 uDCol;\nfloat cxH(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }\n' +
    'float cxV(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(cxH(i), cxH(i + vec3(1., 0., 0.)), f.x), mix(cxH(i + vec3(0., 1., 0.)), cxH(i + vec3(1., 1., 0.)), f.x), f.y), mix(mix(cxH(i + vec3(0., 0., 1.)), cxH(i + vec3(1., 0., 1.)), f.x), mix(cxH(i + vec3(0., 1., 1.)), cxH(i + vec3(1., 1., 1.)), f.x), f.y), f.z); }\n';
  const DISS_CUT = '\nfloat cxN = cxV(vCxP * 3.1) * .5 + cxV(vCxP * 7.3 + 4.1) * .3 + cxV(vCxP * 19.0 + 9.7) * .14 + cxV(vCxP * 41.0 + 2.3) * .06; float cxTh = mix(cxN, 1.0 - clamp(vCxP.y / uDH, 0.0, 1.0), .38); float cxD = cxTh - uDiss * 1.12; if (cxD < 0.0) discard; float cxE = (1.0 - smoothstep(0.0, .13, cxD)) * step(.001, uDiss); float cxHot = (1.0 - smoothstep(0.0, .035, cxD)) * step(.001, uDiss);';
  const INK_F = '\n{ float cxF = dot(normal, normalize(vViewPosition)); float cxL = 1.0 - smoothstep(0.1, 0.23, cxF); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.012, 0.008, 0.03), cxL * uInkK); }';
  /* Baked mask texture (a .glb made with cx_pipeline.py --bake): R = undersuit, G = glow, B = panel groove, in the model's own UVs (aMaskUv). It carries coverage, not colour, so each faction recolours it:
     suit colour over the armour where R, a dark seam where B, the faction glow colour as emission where G. Only armour (kind 0) takes suit and groove; the glow works on any kind. */
  const MASK_V = ['#include <common>', '#include <common>\nattribute vec2 aMaskUv; varying vec2 vCxUv;'], MASK_V2 = ['#include <begin_vertex>', '#include <begin_vertex>\nvCxUv = aMaskUv;'];
  const MASK_F = '\n{ vec3 cxM = texture2D(uCxMask, vCxUv).rgb; float cxA = step(vCxK, 0.5);'
    + ' diffuseColor.rgb *= mix(vec3(1.0), uCxTint, max(cxA, uCxTintAll)); diffuseColor.rgb = mix(diffuseColor.rgb, uCxSuit, cxM.r * cxA); diffuseColor.rgb *= 1.0 - cxM.b * 0.7 * cxA; diffuseColor.rgb *= 1.0 - cxM.g * 0.85;'
    + ' totalEmissiveRadiance += uCxGlow * cxM.g * 1.25; }';
  /* Surface maps (a .glb packed with tools/cx_pack_surface.py): a tangent-space normal map and one ORM image (R = AO, G = roughness, B = metal) in the model's own UV atlas (aMaskUv, i.e. vCxUv).
     OPT-IN: bodyMat only adds any of this when the mask texture carries them (mask.userData.surf, set by fromGLB), so every other Theme 3 piece keeps its exact program and look.
     The toon shader has no roughness, so G drives a Blinn satin lobe (as in Level 5's SURF_F) and R is applied at half strength. The normal is perturbed with the derivative tangent frame
     (the file has no tangents; the v axis runs down in glTF, hence the y flip, the same sign the glTF loader gives three's own normal maps). */
  const SURF_U = '\nuniform sampler2D uCxNrm; uniform sampler2D uCxOrm; uniform float uCxNs;';
  const SURF_N = '\n{ vec3 cxN = texture2D(uCxNrm, vCxUv).xyz * 2.0 - 1.0; cxN.xy *= vec2(uCxNs, -uCxNs) * faceDirection;'
    + ' vec3 cxQ0 = dFdx(-vViewPosition), cxQ1 = dFdy(-vViewPosition); vec2 cxS0 = dFdx(vCxUv), cxS1 = dFdy(vCxUv); vec3 cxQ1p = cross(cxQ1, normal), cxQ0p = cross(normal, cxQ0);'
    + ' vec3 cxT = cxQ1p * cxS0.x + cxQ0p * cxS1.x, cxB = cxQ1p * cxS0.y + cxQ0p * cxS1.y; float cxDet = max(dot(cxT, cxT), dot(cxB, cxB)), cxSc = cxDet == 0.0 ? 0.0 : inversesqrt(cxDet);'
    + ' normal = normalize(mat3(cxT * cxSc, cxB * cxSc, normal) * cxN); }';
  const SURF_A = '\ndiffuseColor.rgb *= mix(1.0, texture2D(uCxOrm, vCxUv).r, 0.5);';
  const SURF_S = '\n#if NUM_DIR_LIGHTS > 0\n{ float cxRr = clamp(texture2D(uCxOrm, vCxUv).g, 0.08, 1.0), cxSh = max(4.0, 2.0 / pow(cxRr, 4.0) - 2.0), cxKs = clamp((0.70 - cxRr) * 2.5, 0.0, 1.0); vec3 cxV = normalize(vViewPosition), cxSp = vec3(0.0);'
    + ' for (int i = 0; i < NUM_DIR_LIGHTS; i++) { vec3 cxL = directionalLights[i].direction, cxHh = normalize(cxL + cxV); cxSp += directionalLights[i].color * pow(max(dot(normal, cxHh), 0.0), cxSh) * max(dot(normal, cxL), 0.0); }'
    + ' outgoingLight += cxSp * cxKs * 0.4; }\n#endif\n';
  /* Metal (ORM B), a second opt-in on top of the surface maps: only a body whose material carries extras.cxMetal (tools/cx_pack_surface.py, the Rooks) reads B. Metal darkens the diffuse a little,
     strengthens the satin lobe and tints it halfway toward the surface hue (a toon stand-in for a metallic specular). Every body without the flag (the White Bishop) keeps SURF_A / SURF_S exactly. */
  const SURF_AM = '\n{ vec3 cxO = texture2D(uCxOrm, vCxUv).rgb; diffuseColor.rgb *= mix(1.0, cxO.r, 0.5) * (1.0 - 0.15 * cxO.b); }';
  const SURF_SM = SURF_S.replace('{ float cxRr = clamp(texture2D(uCxOrm, vCxUv).g,', '{ vec3 cxOr = texture2D(uCxOrm, vCxUv).rgb; float cxMt = cxOr.b; float cxRr = clamp(cxOr.g,')
    .replace('outgoingLight += cxSp * cxKs * 0.4; }', 'vec3 cxHue = 1.732 * normalize(diffuseColor.rgb + 1e-4); outgoingLight += mix(cxSp, vec3(dot(cxSp, vec3(0.2126, 0.7152, 0.0722))) * cxHue, cxMt) * cxKs * 0.4 * (1.0 + 0.6 * cxMt); }');   // a metal highlight takes the surface hue, not the light's (the arena\'s red key light stained the White trim pink)
  const MASKU = {};
  const maskUniforms = (team, tex) => { const k = team + (tex ? tex.uuid : ''); return MASKU[k] || (MASKU[k] = { uCxMask: { value: tex }, uCxSuit: { value: new T.Color(tex && tex.userData.suit || PAL[team].suit) }, uCxGlow: { value: new T.Color(PAL[team].core).multiplyScalar(GLOW_T[team]) }, uCxTint: { value: tex && tex.userData.tint ? new T.Color(...tex.userData.tint) : team === 'white' ? new T.Color(.9, 1.0, 1.08) : new T.Color(.56, .46, .5) }, uCxGlint: { value: team === 'white' ? 1 : .35 }, uCxRimS: { value: tex && tex.userData.rimS || 1 }, uCxSpec: { value: tex && tex.userData.specS != null ? tex.userData.specS : 1 }, uCxInkS: { value: tex && tex.userData.inkS || 1 }, uCxTintAll: { value: tex && tex.userData.tintAll ? 1 : 0 } }); };
  function bodyMat(team, diss, mask) {
    const surf = mask && mask.userData && mask.userData.surf || null;      // null for every model without baked surface maps: the shader below is then byte-for-byte what it was
    const m = new T.MeshToonMaterial({ vertexColors: true, gradientMap: ramp(team), side: T.DoubleSide }); m.name = 'cx_body';   // double sided: a sculpted .glb has seams where a limb separates from the body (hand / thigh); the inside of the shell must not read as a hole
    m.onBeforeCompile = sh => {
      sh.uniforms.uRimCol = U.rim[team]; sh.uniforms.uRimN = { value: team === 'black' ? 1 : 0 }; sh.uniforms.uRimK = U.rimK; sh.uniforms.uInkK = U.inkK;
      let f = sh.fragmentShader.replace('#include <gradientmap_pars_fragment>', GRAD_F).replace('#include <common>', (diss ? DISS_F : '#include <common>\n') + 'uniform vec3 uRimCol; uniform float uRimN; uniform float uRimK; uniform float uInkK;' + (mask ? '\nvarying vec2 vCxUv; uniform sampler2D uCxMask; uniform vec3 uCxSuit; uniform vec3 uCxGlow; uniform vec3 uCxTint; uniform float uCxGlint; uniform float uCxRimS; uniform float uCxSpec; uniform float uCxInkS; uniform float uCxTintAll;' : '') + (surf ? SURF_U : ''));
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aKind; varying float vCxK;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCxK = aKind;');
      if (mask) { Object.assign(sh.uniforms, maskUniforms(team, mask)); sh.vertexShader = sh.vertexShader.replace(...MASK_V).replace(...MASK_V2); f = f.replace('#include <color_fragment>', '#include <color_fragment>' + MASK_F + (surf ? (surf.metal ? SURF_AM : SURF_A) : '')); if (surf) { sh.uniforms.uCxNrm = { value: surf.nrm }; sh.uniforms.uCxOrm = { value: surf.orm }; sh.uniforms.uCxNs = { value: 1 }; f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + SURF_N); } }
      if (diss) { Object.assign(sh.uniforms, diss); sh.vertexShader = sh.vertexShader.replace(...DISS_V).replace(...DISS_V2); f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + DISS_CUT); }
      // single-pass ink: the grazing-angle band of the silhouette is blended to a dark ink after lighting (no extra mesh, no extra draw call)
      f = f.replace('#include <output_fragment>', (surf ? (surf.metal ? SURF_SM : SURF_S) : '') + '#include <output_fragment>' + (mask ? INK_F.replace('cxL * uInkK)', 'cxL * uInkK * uCxInkS)') : INK_F));
      sh.fragmentShader = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + (mask ? RIM.replace('* 0.2;', '* 0.2 * uCxGlint;').replace('* uRimK * rimM;', '* uRimK * rimM * uCxRimS;').replace('* cxS; }', '* cxS * uCxSpec; }') : RIM) + (diss ? '\ntotalEmissiveRadiance += uDCol * cxE * 3.2 + vec3(1.0, .93, .86) * cxHot * 2.6;' : ''));
    };
    m.customProgramCacheKey = () => (diss ? 'cxBodyDK' : 'cxBodyK') + (mask ? 'M' : '') + (surf ? (surf.metal ? 'Sm' : 'S') : '') + team; return m;
  }
  function glowMat(diss) {
    const m = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }); m.name = 'cx_glow';   // double sided: the scarf / mantle ribbons are single sheets
    if (diss) { m.onBeforeCompile = sh => { Object.assign(sh.uniforms, diss); sh.vertexShader = sh.vertexShader.replace(...DISS_V).replace(...DISS_V2); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', DISS_F).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + DISS_CUT).replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.rgb += uDCol * cxE * 2.6 + vec3(1.0, .93, .86) * cxHot * 2.2;'); }; m.customProgramCacheKey = () => 'cxGlowD'; }
    return m;
  }
  /* inverted-hull ink: back faces pushed out along the skinned normal in CLIP space, so the line is the same width in pixels near and far (an anime cel line, not a
     shell that grows with distance); a hair of world-space push keeps it from z-fighting with the body. Needs transformedNormal, which MeshBasic has when skinned. */
  const INK_V = '\n{ vec3 cxTN = transformedNormal;\n#ifdef FLIP_SIDED\ncxTN = -cxTN;\n#endif\nvec4 cxN = projectionMatrix * vec4(cxTN, 0.0); vec2 cxD = cxN.xy / max(length(cxN.xy), 1e-5); gl_Position.xy += cxD * uInk * uInkRes * gl_Position.w; gl_Position.z += 0.0004 * gl_Position.w; }';
  function inkMat(diss) {
    const m = new T.MeshBasicMaterial({ color: '#05030c', side: T.BackSide }); m.name = 'ink';
    m.onBeforeCompile = sh => {
      sh.uniforms.uInk = U.ink; sh.uniforms.uInkRes = U.inkRes;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uInk; uniform vec2 uInkRes;' + (diss ? '\nvarying vec3 vCxP;' : '')).replace('#include <begin_vertex>', '#include <begin_vertex>' + (diss ? '\nvCxP = position;' : '')).replace('#include <project_vertex>', '#include <project_vertex>' + INK_V);
      if (diss) { Object.assign(sh.uniforms, diss); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', DISS_F).replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>' + DISS_CUT); }
    };
    m.customProgramCacheKey = () => (diss ? 'cxInkD' : 'cxInk'); return m;
  }
  const MATS = {};
  const teamMats = team => MATS[team] || (MATS[team] = { body: bodyMat(team), glow: glowMat(), ink: inkMat() });

  /* ======================================================= geometry kit ======================================================= */
  const V = (x, y, z) => new T.Vector3(x, y, z);
  /* Geometry detail. DET scales every curved primitive's segment count: 1.5x on desktop (rings, halos, staffs and armour curves land at 24-72 segments), 0.85x on phones (the ink outline is on there too, so the base mesh is kept light). Decided when an archetype is first baked (templates are cached for the session). Cones, octahedra and
     icosahedra stay faceted on purpose: they are the crystals, claws and spikes. */
  let DET = 1.5;
  const sg = (n, min = 3) => Math.max(min, Math.round(n * DET));
  const smoothN = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = BGU.mergeVertices(g, 1e-5); g.dispose(); m.computeVertexNormals(); return m; };
  /* Rounded box: a subdivided cube whose vertices are pulled onto (inner box + radius r). The grid is spaced so the c outer rows of each face cover the rounding,
     which keeps the count low: c = 1 is 108 triangles, c = 2 300. Normals are the analytic rounding direction, so the cel bands follow the bevel and
     the ink hull has no cracks at the corners. Hair-thin parts (glow lines) stay plain boxes. */
  function rbox(w, h, d, rf = .24) {
    const mn = Math.min(w, h, d), mx = Math.max(w, h, d); if (mn < .006) return new T.BoxGeometry(w, h, d);
    const c = mx < .06 || DET < 1.3 ? 1 : 2, n = c * 2 + 1, r = mn * rf, hx = [w / 2, h / 2, d / 2], g = new T.BoxGeometry(1, 1, 1, n, n, n), pos = g.attributes.position, nor = g.attributes.normal;
    const lin = (t, hh) => { const i = Math.round((t + .5) * n); return i <= c ? -hh + r * (i / c) : i >= n - c ? hh - r * ((n - i) / c) : 0; };
    const P = [0, 0, 0], I = [0, 0, 0], O = [0, 0, 0];
    for (let v = 0; v < pos.count; v++) {
      P[0] = lin(pos.getX(v), hx[0]); P[1] = lin(pos.getY(v), hx[1]); P[2] = lin(pos.getZ(v), hx[2]);
      for (let a = 0; a < 3; a++) { const lim = hx[a] - r; I[a] = P[a] < -lim ? -lim : P[a] > lim ? lim : P[a]; O[a] = P[a] - I[a]; }
      let L = Math.hypot(O[0], O[1], O[2]); if (L < 1e-9) { O[0] = nor.getX(v); O[1] = nor.getY(v); O[2] = nor.getZ(v); L = 1; }
      const nx = O[0] / L, ny = O[1] / L, nz = O[2] / L; pos.setXYZ(v, I[0] + nx * r, I[1] + ny * r, I[2] + nz * r); nor.setXYZ(v, nx, ny, nz);
    }
    return g;
  }
  const G = {
    box: rbox,
    sph: (r, ws = 14, hs = 10, ps, pl, ts, tl) => new T.SphereGeometry(r, sg(ws), Math.max(4, Math.round(hs * Math.min(DET, 1.3))), ps || 0, pl || TAU, ts || 0, tl || PI),   // height rings grow slower than the width: triangles scale with both
    cyl: (rt, rb, h, s = 12, open) => new T.CylinderGeometry(rt, rb, h, sg(s), 1, !!open),
    // the back half of a flared open cylinder (capes, mantles): faces -z, both sides drawn by a thin double layer
    shell: (rt, rb, h, arc = PI * 1.1, s = 12) => { const a = new T.CylinderGeometry(rt, rb, h, sg(s), 2, true, PI - arc / 2, arc), b = new T.CylinderGeometry(rt * .96, rb * .96, h, sg(s), 2, true, PI - arc / 2, arc); b.index.array.reverse(); const m = BGU.mergeBufferGeometries([a, b]); a.dispose(); b.dispose(); return m; },
    // a curved cloth / armour panel: a thin rounded slab bent around the body (edges swept forward by `curve`) so capes, scarves and tassets read as cloth, not boards
    panel(w, h, th, curve = .5, rf = .4) {
      const g = new T.BoxGeometry(w, h, th, sg(5), 2, 1), pos = g.attributes.position;
      for (let v = 0; v < pos.count; v++) { const x = pos.getX(v), f = (2 * x / w); pos.setZ(v, pos.getZ(v) + curve * f * f * w * .3); const y = pos.getY(v); if (y < 0) pos.setX(v, x * (1 + rf * .3 * (-y / h))); }
      g.computeVertexNormals(); return g;
    },
    cone: (r, h, s = 8) => new T.ConeGeometry(r, h, s),
    tor: (R, r, rs = 6, ts = 28, arc = TAU) => new T.TorusGeometry(R, r, sg(rs), sg(ts, 12), arc),
    cap: (r, l, rs = 10) => new T.CapsuleGeometry(r, l, Math.max(3, Math.round(3 * DET * .75)), sg(rs)),
    oct: r => new T.OctahedronGeometry(r, 0),
    ico: (r, d = 0) => new T.IcosahedronGeometry(r, d),
    // lathe through a Catmull-Rom spline of the profile: a 5-point torso becomes a smooth sculpted form instead of stacked cones
    lathe: (pts, seg = 16) => { const sp = new T.SplineCurve(pts.map(p => new T.Vector2(p[0], p[1]))), q = sp.getPoints(Math.max(pts.length * Math.round(2 * DET), 6)); q.forEach(v => { if (v.x < 0) v.x = 0; }); return smoothN(new T.LatheGeometry(q, sg(seg))); },
    // a tapered tube along a Catmull-Rom path (horns, tails, scythes, antlers, tendrils, ribbons)
    tube(pts, r, seg = 14, rs = 6, taper = .15) {
      seg = sg(seg); rs = sg(rs);
      const cv = new T.CatmullRomCurve3(pts.map(p => V(p[0], p[1], p[2]))), g = new T.TubeGeometry(cv, seg, r, rs, false), pos = g.attributes.position, c = V(0, 0, 0), v = V(0, 0, 0);
      for (let i = 0; i <= seg; i++) { cv.getPointAt(i / seg, c); const f = 1 + (taper - 1) * (i / seg); for (let j = 0; j <= rs; j++) { const n = i * (rs + 1) + j; v.fromBufferAttribute(pos, n).sub(c).multiplyScalar(f).add(c); pos.setXYZ(n, v.x, v.y, v.z); } }
      return smoothN(g);
    },
    // a flat blade / shard / wing outline (x,y points, blade along +y), extruded thin with a two-step bevel and centred on z
    blade(pts, th) {
      const s = new T.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: th, bevelEnabled: true, bevelThickness: th * .45, bevelSize: th * .5, bevelSegments: DET >= 2 ? 2 : 1, curveSegments: 4 }); g.translate(0, 0, -th / 2); return g;
    },
    // a helix ribbon (the Nova glaive's solar ribbon, gravity coils)
    helix(r, h, turns, w, y0 = 0) { const pts = []; for (let i = 0; i <= turns * 10; i++) { const a = i / 10 * TAU; pts.push([Math.cos(a) * r, y0 + h * i / (turns * 10), Math.sin(a) * r]); } return G.tube(pts, w, turns * 22 / DET, 5, 1); }
  };
  // totem mode never needs the detailed parts: the kit's geometry calls become free (one shared empty geometry) so no archetype pays for geometry it will not draw
  const G0 = Object.assign({}, G), EMPTY = new T.BufferGeometry();
  if (TOTEM) Object.keys(G).forEach(n => { G[n] = () => EMPTY; });
  const IDX = n => { const a = new (n > 65535 ? Uint32Array : Uint16Array)(n); for (let i = 0; i < n; i++) a[i] = i; return new T.BufferAttribute(a, 1); };
  function clean(g) {
    if (g.index === null) g.setIndex(IDX(g.attributes.position.count));
    Object.keys(g.attributes).forEach(k => { if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); }); if (!g.attributes.normal) g.computeVertexNormals(); g.clearGroups(); g.morphAttributes = {}; return g;
  }
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _s = new T.Vector3(), _p = new T.Vector3(), _c = new T.Color();

  /* a Kit collects bones + parts for one archetype, then bakes them into shared skinned geometry */
  function Kit(H, team) {
    const P = PAL[team], bones = [], by = {}, parts = { b: [], g: [] }, refs = {}, meta = { chains: [], spin: [], orbit: [] }, halos = [], hcand = [];
    const k = {
      H, team, P, u: n => n * H, by, meta, refs,
      bone(name, parent, x, y, z, rx = 0, ry = 0, rz = 0) { const b = new T.Bone(); b.name = name; b.position.set(x, y, z); b.rotation.set(rx, ry, rz); if (parent) by[parent].add(b); b.userData.i = bones.length; bones.push(b); by[name] = b; return b; },
      // part(bone, geometry, 'b' | 'g', colour, [x,y,z], [rx,ry,rz], [sx,sy,sz] | s, glowK)
      part(bone, geo, mat, col, p, r, s, gk) {
        if (TOTEM) return k;
        _p.set(...(p || [0, 0, 0])); _q.setFromEuler(_e.set(...(r || [0, 0, 0]))); if (typeof s === 'number') _s.setScalar(s); else _s.set(...(s || [1, 1, 1]));
        geo = clean(geo); geo.applyMatrix4(_m.compose(_p, _q, _s)); parts[mat].push({ bone: by[bone], geo, col: _c.set(col).multiplyScalar(mat === 'g' ? (gk || 2.4) * GLOW_K * GLOW_T[team] : 1).clone() });
        // bright cores (eyes, chest cores, gems) become halo candidates: the biggest few per archetype get a soft additive glow sprite
        if (mat === 'g' && (gk || 2.4) >= 2.8) { geo.computeBoundingSphere(); const bs = geo.boundingSphere; if (bs.radius > H * .006) hcand.push({ bone, p: [bs.center.x, bs.center.y, bs.center.z], col, size: Math.max(bs.radius * 5, H * .05) }); }
        return k;
      },
      b(bone, geo, col, p, r, s) { return k.part(bone, geo, 'b', col, p, r, s); },
      g(bone, geo, col, gk, p, r, s) { return k.part(bone, geo, 'g', col, p, r, s, gk); },
      ref(name, bone, p, r, len) { refs[name] = { bone, p: p || [0, 0, 0], r: r || [0, 0, 0], len: len || 0 }; return k; },
      chain(names, o) { meta.chains.push(Object.assign({ names, amp: .25, freq: 2.2, drag: .45, axis: 'x', sign: 1 }, o)); return k; },
      spin(name, axis, speed) { meta.spin.push({ name, axis, speed }); return k; },
      // an explicit glow halo (weapon tips, the Juggernaut's micro black hole): size = world diameter of the soft sprite
      halo(bone, p, col, size) { halos.push({ bone, p: p || [0, 0, 0], col, size }); return k; },
      bake() {
        bones[0].updateMatrixWorld(true); const out = {}, kept = {}, keep = k.keep ? new Set(k.keep) : null;
        // one part -> skinned geometry in rest-pose world space (rigid to its bone); `copy` bakes a clone and leaves the part untouched
        const bakePart = (pt, copy) => {
          const g = copy ? pt.geo.clone() : pt.geo; g.applyMatrix4(pt.bone.matrixWorld); const n = g.attributes.position.count, col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), bi = pt.bone.userData.i;
          for (let i = 0; i < n; i++) { col[i * 3] = pt.col.r; col[i * 3 + 1] = pt.col.g; col[i * 3 + 2] = pt.col.b; si[i * 4] = bi; sw[i * 4] = 1; }
          g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4)); return g;
        };
        const merged = geos => { const m = BGU.mergeBufferGeometries(geos, false); geos.forEach(g => g.dispose()); m.computeBoundingSphere(); m.boundingSphere.radius *= 1.6; m.computeBoundingBox(); return m; };
        ['b', 'g'].forEach(mk => {
          const list = parts[mk]; if (!list.length) return;
          const kl = keep ? list.filter(pt => keep.has(pt.bone.name)) : [];      // bone-attached props the sculpt does not carry (a weapon): also baked on their own, so they survive when a GLB replaces the body
          if (kl.length) kept[mk] = merged(kl.map(pt => bakePart(pt, true)));
          out[mk] = merged(list.map(pt => bakePart(pt, false)));
        });
        hcand.sort((a, b) => b.size - a.size); const hl = halos.concat(hcand.slice(0, Math.max(0, 5 - halos.length)));
        const wp = bones.map(b => b.getWorldPosition(new T.Vector3()));
        return { H, team, geo: out, kept, wp, halos: hl.map(h => ({ bone: h.bone, p: h.p, col: new T.Color(h.col), size: h.size })), defs: bones.map(b => ({ n: b.name, parent: b.parent && b.parent.isBone ? b.parent.userData.i : -1, p: b.position.clone(), r: b.rotation.clone() })), refs, meta };
      }
    };
    return k;
  }

  /* ======================================================= shared body builders ======================================================= */
  // the standard humanoid skeleton (fractions of H); ankle height = leg - .02 - th - sh
  function humanoid(k, o) {
    const u = k.u;
    k.bone('hips', null, 0, u(o.leg), 0); k.bone('spine', 'hips', 0, u(o.sp || .08), 0); k.bone('chest', 'spine', 0, u(o.ch || .12), 0); k.bone('neck', 'chest', 0, u(o.nk || .14), 0); k.bone('head', 'neck', 0, u(o.hd || .05), 0);
    [1, -1].forEach(s => {
      const S = s > 0 ? 'L' : 'R';
      k.bone('u' + S, 'chest', s * u(o.shW), u(o.shY || .1), 0); k.bone('f' + S, 'u' + S, 0, -u(o.ua), 0); k.bone('h' + S, 'f' + S, 0, -u(o.fa), 0);
      k.bone('t' + S, 'hips', s * u(o.hipW), -u(.02), 0); k.bone('k' + S, 't' + S, 0, -u(o.th), 0); k.bone('a' + S, 'k' + S, 0, -u(o.sh), 0);
    });
  }
  // tapered limb hanging down from a bone: top radius r0, bottom r1
  const limb = (k, bone, len, r0, r1, col, o = {}) => k.b(bone, G.cyl(r1, r0, len, o.seg || 12), col, [o.x || 0, -len / 2 + (o.y || 0), o.z || 0], o.r, o.s);
  const joint = (k, bone, r, col, p) => k.b(bone, G.sph(r, 12, 8), col, p);
  const disc = (k, bone, r, col, gk, p, rot) => k.g(bone, G.cyl(r, r, r * .35, 14), col, gk, p, rot || [PI / 2, 0, 0]);
  const strip = (k, bone, w, h, col, gk, p, rot) => k.g(bone, G.box(w * 1.7, h, w * 1.1), col, gk, p, rot);   // veins / circuit lines: wide enough to read from the board camera
  // clawed hand: palm + n curved talons (glowing tips)
  function claws(k, bone, size, col, tip, n = 4, gk = 2.6) {
    const u = size; k.b(bone, G.sph(u * .55, 10, 8), col, [0, -u * .4, 0], 0, [1, 1.1, .8]);
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * u * .32; k.b(bone, G.tube([[x, -u * .7, 0], [x * 1.1, -u * 1.15, u * .18], [x * 1.15, -u * 1.45, u * .5]], u * .1, 6, 5, .25), col); k.g(bone, G.cone(u * .07, u * .3, 5), tip, gk, [x * 1.15, -u * 1.5, u * .6], [-PI * .65, 0, 0]); }
  }
  // armoured legs (shared by the humanoids): thigh, knee, shin, boot; o.heel = heeled boot, o.glow = knee / ankle cores
  function legs(k, o) {
    const u = k.u, P = k.P, L = o.leg;
    ['L', 'R'].forEach(S => {
      limb(k, 't' + S, u(o.th), u(o.tr0), u(o.tr1), o.thighCol || P.iv); joint(k, 'k' + S, u(o.kr), o.kneeCol || P.joint);
      if (o.glow !== false) disc(k, 'k' + S, u(o.kr * .55), P.core, 2.4, [0, u(.005), u(o.kr * .95)]);
      limb(k, 'k' + S, u(o.sh) * .9, u(o.sr0), u(o.sr1), o.shinCol || P.iv);
      k.b('k' + S, G.box(u(o.sr0 * 1.5), u(o.sh * .55), u(o.sr0 * .9)), o.plateCol || P.iv, [0, -u(o.sh * .4), u(o.sr0 * .7)], [-.06, 0, 0]);
      if (o.glow !== false) strip(k, 'k' + S, u(.009), u(o.sh * .3), P.core, 1.9, [0, -u(o.sh * .42), u(o.sr0 * 1.2)], [-.06, 0, 0]);
      const fh = u(L - .02 - o.th - o.sh);   // ankle height above the ground
      k.b('a' + S, G.box(u(o.footW || .05), fh * .9, u(o.footL || .11)), o.bootCol || P.iv, [0, -fh * .5, u(o.footL * .3 || .03)]);
      k.b('a' + S, G.cyl(u(o.sr1 * 1.05), u(o.sr1 * 1.25), fh * 1.1, 10), o.bootCol || P.iv, [0, -fh * .2, 0]);
      if (o.heel) k.b('a' + S, G.cone(u(.014), fh * 1.1, 6), o.bootCol || P.iv, [0, -fh * .55, -u(.035)], [PI, 0, 0]);
      if (o.glow !== false) k.g('a' + S, G.tor(u(o.sr1 * 1.3), u(.004), 4, 18), P.mint, 1.8, [0, fh * .25, 0], [PI / 2, 0, 0]);
    });
  }
  // a cloth chain hanging from `parent` (cape, scarf, tail, hair): n bones, each with a slab / ribbon part
  function clothChain(k, prefix, parent, n, p0, segLen, mk, o = {}) {
    const names = []; for (let i = 0; i < n; i++) { const nm = prefix + i; k.bone(nm, i ? prefix + (i - 1) : parent, i ? 0 : p0[0], i ? -segLen : p0[1], i ? 0 : p0[2], i ? (o.bends ? o.bends[i] : (o.bend || 0)) : (o.rx || 0), 0, 0); names.push(nm); mk(nm, i); }
    k.chain(names, o); return names;
  }

  /* ======================================================= pose styles (additive Euler deltas over the idle pose) ======================================================= */
  const HIT = { spine: [-.18, 0, 0], chest: [-.32, 0, .08], neck: [-.12, 0, 0], head: [-.32, .2, 0], uL: [-.5, 0, .7], uR: [-.5, 0, -.7], fL: [-.6, 0, 0], fR: [-.6, 0, 0], tL: [-.25, 0, 0], kL: [.45, 0, 0] };
  const STYLE = {
    polearm: {
      idle: { uR: [-.28, 0, -.06], fR: [-.95, 0, 0], wR: [1.23, 0, 0], uL: [.06, 0, .14], fL: [-.22, 0, 0] },
      ready: { uR: [-.15, 0, -.1], fR: [.35, 0, 0], wR: [-.95, 0, -.25], uL: [-.85, 0, -.25], fL: [-.75, 0, 0], chest: [.06, .35, 0], spine: [0, .12, 0], head: [0, -.3, 0], tL: [-.35, 0, 0], kL: [.35, 0, 0], tR: [.25, 0, 0] },
      wind: { uR: [-2.0, 0, -.45], fR: [.25, 0, 0], wR: [-.35, 0, 0], uL: [-1.0, 0, .35], fL: [-.4, 0, 0], chest: [-.14, .6, 0], spine: [-.06, .3, 0], head: [.1, -.5, 0], tL: [-.4, 0, 0], kL: [.4, 0, 0], tR: [.3, 0, 0] },
      strike: { uR: [-.75, 0, .15], fR: [.75, 0, 0], wR: [-1.25, 0, .2], uL: [.35, 0, .45], fL: [-.3, 0, 0], chest: [.3, -.6, 0], spine: [.14, -.35, 0], head: [-.1, .4, 0], tL: [-.55, 0, 0], kL: [.55, 0, 0], tR: [.35, 0, 0] },
      cast: { uR: [-1.6, 0, -.2], fR: [.4, 0, 0], wR: [-.5, 0, 0], uL: [-1.4, 0, .5], fL: [-.2, 0, 0], chest: [-.18, 0, 0], head: [-.25, 0, 0] },
      alt: { uR: [-1.2, 0, -.9], fR: [-.2, 0, 0], wR: [-1.4, .4, 1.1], chest: [.1, -.9, 0], spine: [0, -.4, 0] },
      hit: HIT
    },
    twin: {
      idle: { uL: [-.05, 0, .16], uR: [-.05, 0, -.16], fL: [-.35, 0, 0], fR: [-.35, 0, 0] },
      ready: { uL: [-.9, -.1, .1], fL: [-1.25, 0, 0], uR: [-.55, .1, -.25], fR: [-1.45, 0, 0], chest: [.12, .3, 0], spine: [.1, .1, 0], head: [0, -.3, 0], tL: [-.5, 0, 0], kL: [.7, 0, 0], tR: [.3, 0, 0], kR: [.5, 0, 0] },
      wind: { uR: [-1.5, 0, -.9], fR: [-.9, 0, 0], uL: [-1.3, 0, .2], fL: [-1.5, 0, 0], chest: [0, .75, 0], spine: [.1, .35, 0], head: [0, -.6, 0], tL: [-.6, 0, 0], kL: [.8, 0, 0], tR: [.35, 0, 0], kR: [.6, 0, 0] },
      strike: { uR: [-1.35, 0, .55], fR: [-.15, 0, 0], uL: [-.2, 0, .7], fL: [-.4, 0, 0], chest: [.25, -.75, 0], spine: [.2, -.35, 0], head: [0, .45, 0], tL: [-.7, 0, 0], kL: [.5, 0, 0], tR: [.45, 0, 0], kR: [.2, 0, 0] },
      alt: { uL: [-1.35, 0, -.55], fL: [-.15, 0, 0], uR: [-.2, 0, -.7], chest: [.25, .75, 0], spine: [.2, .35, 0] },
      cast: { uL: [-2.4, 0, .3], uR: [-2.4, 0, -.3], fL: [-.3, 0, 0], fR: [-.3, 0, 0], head: [-.3, 0, 0] },
      hit: HIT
    },
    claw: {
      idle: { uL: [-.15, 0, .22], uR: [-.15, 0, -.22], fL: [-.5, 0, 0], fR: [-.5, 0, 0], spine: [.12, 0, 0], chest: [.1, 0, 0], neck: [-.1, 0, 0], head: [-.1, 0, 0] },
      ready: { uL: [-.7, 0, .3], uR: [-.7, 0, -.3], fL: [-.7, 0, 0], fR: [-.7, 0, 0], spine: [.25, 0, 0], chest: [.15, 0, 0], head: [-.3, 0, 0], tL: [-.7, 0, 0], kL: [.9, 0, 0], tR: [-.4, 0, 0], kR: [.7, 0, 0] },
      wind: { uR: [-2.3, 0, -.7], fR: [-.6, 0, 0], uL: [-1.1, 0, .6], fL: [-1.0, 0, 0], chest: [-.25, .5, 0], spine: [-.1, .2, 0], head: [.1, -.3, 0], tL: [-.9, 0, 0], kL: [1.1, 0, 0], tR: [-.5, 0, 0], kR: [.9, 0, 0] },
      strike: { uR: [-.4, 0, .5], fR: [-.1, 0, 0], uL: [-.9, 0, .1], fL: [-.5, 0, 0], chest: [.45, -.5, 0], spine: [.3, -.25, 0], head: [-.2, .3, 0], tL: [-1.0, 0, 0], kL: [.5, 0, 0], tR: [.4, 0, 0], kR: [.3, 0, 0] },
      alt: { uL: [-2.3, 0, .7], fL: [-.6, 0, 0], chest: [.3, .5, 0] },
      cast: { uL: [-1.6, 0, .9], uR: [-1.6, 0, -.9], fL: [-.4, 0, 0], fR: [-.4, 0, 0], head: [-.4, 0, 0], chest: [-.2, 0, 0] },
      hit: HIT
    },
    caster: {
      idle: { uL: [-.2, 0, .24], uR: [-.2, 0, -.24], fL: [-.8, 0, .1], fR: [-.8, 0, -.1] },
      ready: { uL: [-.6, 0, .55], uR: [-.6, 0, -.55], fL: [-.9, 0, 0], fR: [-.9, 0, 0], chest: [-.08, 0, 0], head: [-.12, 0, 0] },
      wind: { uL: [-2.4, 0, .5], uR: [-2.4, 0, -.5], fL: [-.4, 0, 0], fR: [-.4, 0, 0], chest: [-.25, 0, 0], spine: [-.1, 0, 0], head: [-.35, 0, 0] },
      strike: { uL: [-1.45, 0, .1], uR: [-1.45, 0, -.1], fL: [.05, 0, 0], fR: [.05, 0, 0], chest: [.25, 0, 0], spine: [.12, 0, 0], head: [.05, 0, 0] },
      cast: { uL: [-1.2, 0, 1.2], uR: [-1.2, 0, -1.2], fL: [-.3, 0, 0], fR: [-.3, 0, 0], head: [-.3, 0, 0], chest: [-.15, 0, 0] },
      alt: { uR: [-2.6, 0, -.2], fR: [-.2, 0, 0], uL: [-.3, 0, .6] },
      hit: HIT
    },
    brawler: {
      idle: { uL: [-.05, 0, .28], uR: [-.05, 0, -.28], fL: [-.45, 0, 0], fR: [-.45, 0, 0], chest: [.06, 0, 0] },
      ready: { uL: [-.9, 0, .3], uR: [-.9, 0, -.3], fL: [-1.1, 0, 0], fR: [-1.1, 0, 0], chest: [.15, 0, 0], spine: [.08, 0, 0], tL: [-.35, 0, 0], kL: [.45, 0, 0], tR: [.2, 0, 0] },
      wind: { uR: [-2.7, 0, -.3], fR: [-.5, 0, 0], uL: [-2.5, 0, .3], fL: [-.5, 0, 0], chest: [-.3, 0, 0], spine: [-.15, 0, 0], head: [.15, 0, 0] },
      strike: { uR: [-1.25, 0, .15], fR: [-.05, 0, 0], uL: [-1.25, 0, -.15], fL: [-.05, 0, 0], chest: [.45, 0, 0], spine: [.3, 0, 0], head: [-.25, 0, 0], tL: [-.6, 0, 0], kL: [.7, 0, 0], tR: [.3, 0, 0], kR: [.5, 0, 0] },
      alt: { uR: [-1.6, 0, .4], fR: [0, 0, 0], chest: [.25, -.6, 0], spine: [.1, -.3, 0] },
      cast: { uL: [-2.6, 0, .6], uR: [-2.6, 0, -.6], fL: [-.2, 0, 0], fR: [-.2, 0, 0], head: [-.3, 0, 0] },
      hit: HIT
    },
    gunner: {
      idle: { uR: [-.25, 0, -.08], fR: [-.55, 0, 0], uL: [-.05, 0, .15], fL: [-.3, 0, 0], wR: [.6, 0, 0] },
      ready: { uR: [-1.3, 0, .15], fR: [-.15, 0, 0], wR: [-.1, 0, 0], uL: [-1.0, 0, -.35], fL: [-.6, 0, 0], chest: [0, .2, 0], head: [0, -.15, 0], tL: [-.3, 0, 0], kL: [.35, 0, 0], tR: [.2, 0, 0] },
      wind: { uR: [-1.4, 0, .15], fR: [-.15, 0, 0], wR: [-.2, 0, 0], uL: [-1.1, 0, -.35], fL: [-.6, 0, 0], chest: [-.06, .25, 0], head: [-.05, -.2, 0], tL: [-.3, 0, 0], kL: [.35, 0, 0], tR: [.2, 0, 0] },
      strike: { uR: [-1.75, 0, .15], fR: [-.15, 0, 0], wR: [-.4, 0, 0], uL: [-1.3, 0, -.35], fL: [-.6, 0, 0], chest: [-.18, .2, 0], spine: [-.08, 0, 0], head: [-.15, -.15, 0] },
      cast: { uL: [-1.6, 0, .4], fL: [-.4, 0, 0], head: [-.25, 0, 0] },
      alt: { uR: [-.6, 0, -.6], fR: [-1.2, 0, 0] },
      hit: HIT
    }
  };
  const merge = (a, b) => { const o = {}; Object.keys(a).forEach(p => { o[p] = Object.assign({}, a[p]); }); Object.keys(b || {}).forEach(p => { o[p] = Object.assign(o[p] || {}, b[p]); }); return o; };

  /* ======================================================= ARCHETYPES ======================================================= */
  const ARCH = {};

  /* ----- WHITE QUEEN · Nova Sovereign (sheet 1): star-forged valkyrie in ivory plate, winged helm with a cyan visor, mint hair, crystal shoulder wings, heeled sabatons,
          a collapsible solar-ribbon glaive (bronze haft, gold + cyan spiral ribbon, a long cyan leaf blade) ----- */
  ARCH['white:queen'] = { H: 1.62, style: 'polearm', loco: 'glide', keep: ['wR'], kcol: { 2: '#a9c8ff' }, suitCol: '#34506f',                    // kcol: the cloth kind (her hair) is icy mint, not the shared white-mint. keep: the glaive stays procedural when the sculpt (which has no weapon) loads
    // the sculpt holds her right forearm out in front, fist raised round the glaive's haft: that pose is the REST pose, so her idle arms are no delta at all and every move is a delta from it
    poses: { idle: { uR: [0, 0, 0], fR: [0, 0, 0], wR: [0, 0, 0], uL: [0, 0, 0], fL: [-.04, 0, 0] } },
    build(k) {
    const u = k.u, P = k.P, o = { leg: .55, th: .221, sh: .216, hipW: .06, shW: .105, shY: .043, ua: .148, fa: .123, sp: .068, ch: .123, nk: .08, hd: .037 };       // joint heights fitted to the sculpt (knee .50, ankle .15, shoulder 1.27, elbow 1.03, wrist .83)
    humanoid(k, o);
    k.by.fR.rotation.set(-PI / 2, 0, -.52);                          // forearm horizontal, pointing forward and a little outward (the fist sits at x -.30, 0.2 in front of the shoulder line)
    legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .052, tr1: .036, kr: .03, sr0: .034, sr1: .024, heel: true, footL: .1, footW: .042, kneeCol: P.suit });
    // pelvis + armoured hip skirt
    k.b('hips', G.lathe([[0, -.075 * k.H], [u(.05), u(-.07)], [u(.074), u(-.035)], [u(.07), u(.03)], [u(.056), u(.08)], [0, u(.09)]]), P.iv, 0, 0, [1, 1, .78]);
    k.b('hips', G.sph(u(.04), 10, 8), P.suit, [0, -u(.065), u(.01)], 0, [1, .7, .8]);
    [1, -1].forEach(s => { k.b('hips', G.box(u(.034), u(.1), u(.01)), P.iv, [s * u(.06), -u(.055), u(.0)], [0, s * PI / 2, s * .12]); k.g('hips', G.box(u(.006), u(.06), u(.004)), P.core, 1.8, [s * u(.066), -u(.055), u(.0)], [0, s * PI / 2, s * .12]); });
    // waist (dark under-suit) and a segmented abdomen plate
    k.b('spine', G.lathe([[u(.05), 0], [u(.046), u(.06)], [u(.056), u(.13)]]), P.suit, 0, 0, [1, 1, .8]);
    for (let i = 0; i < 3; i++) k.b('spine', G.box(u(.06 - i * .004), u(.03), u(.02)), P.iv, [0, u(.025 + i * .036), u(.034)], [-.12, 0, 0]);
    // cuirass: bust, central core, V lines
    k.b('chest', G.lathe([[u(.056), 0], [u(.068), u(.04)], [u(.078), u(.08)], [u(.07), u(.12)], [u(.04), u(.145)], [0, u(.15)]]), P.iv, 0, 0, [1, 1, .74]);
    [1, -1].forEach(s => k.b('chest', G.sph(u(.032), 12, 10), P.iv, [s * u(.03), u(.072), u(.04)], 0, [1, .9, .9]));
    k.g('chest', G.oct(u(.016)), P.core, 3, [0, u(.1), u(.06)], 0, [1, 1.3, .6]); k.g('chest', G.sph(u(.011), 8, 6), P.core, 2.6, [0, u(.038), u(.056)]);
    [1, -1].forEach(s => { strip(k, 'chest', u(.006), u(.06), P.core, 1.8, [s * u(.022), u(.05), u(.062)], [0, 0, s * .55]); strip(k, 'chest', u(.005), u(.05), P.core, 1.5, [s * u(.052), u(.03), u(.05)], [0, 0, -s * .2]); });
    k.b('chest', G.cyl(u(.03), u(.038), u(.04), 12), P.suit, [0, u(.14), 0]);
    // back: segmented spine plates + crystal shoulder wings (three shards a side on an ivory root)
    for (let i = 0; i < 4; i++) k.b('chest', G.box(u(.05 - i * .006), u(.02), u(.016)), P.iv, [0, u(.03 + i * .028), -u(.052)], [.15, 0, 0]);
    k.g('chest', G.box(u(.006), u(.1), u(.004)), P.core, 1.7, [0, u(.06), -u(.06)]);
    [1, -1].forEach(s => {
      k.b('chest', G.box(u(.05), u(.03), u(.02)), P.iv, [s * u(.06), u(.115), -u(.05)], [0, 0, s * .5]);
      [[.16, .6, .05], [.13, .9, .02], [.1, 1.2, -.01]].forEach(([L, a, z], i) => { k.g('chest', G.oct(u(.025)), i ? P.mint : P.core, 2.2, [s * (u(.08) + Math.sin(a) * u(L) * .5), u(.13) + Math.cos(a) * u(L) * .5, -u(.06) + u(z)], [0, 0, -s * a], [.55, L / .05, .35]); });
    });
    // head: face, helm (crown cap + cheek guards), cyan visor, crest gem, swept wing fins
    k.b('head', G.sph(u(.05), 14, 12), P.skin, [0, u(.045), u(.004)], 0, [.84, 1, .92]);
    k.b('head', G.sph(u(.058), 16, 10, 0, TAU, 0, PI * .56), P.iv, [0, u(.05), -u(.004)], 0, [.94, 1, 1]);
    [1, -1].forEach(s => k.b('head', G.box(u(.012), u(.05), u(.05)), P.iv, [s * u(.046), u(.035), u(.012)], [0, s * .25, 0]));
    k.g('head', G.tor(u(.047), u(.0085), 4, 18, PI * .78), P.core, 2.8, [0, u(.054), u(.008)], [0, PI * 1.39 - PI, 0], [1, .95, 1.12]);
    k.g('head', G.oct(u(.011)), P.core, 3, [0, u(.088), u(.05)], 0, [1, 1.4, .6]); k.b('head', G.cone(u(.016), u(.045), 6), P.iv, [0, u(.09), u(.035)], [.5, 0, 0]);
    [1, -1].forEach(s => { k.b('head', G.cone(u(.014), u(.08), 6), P.iv, [s * u(.05), u(.085), -u(.01)], [-.45, 0, -s * .5], [1, 1, .4]); k.b('head', G.cone(u(.01), u(.055), 6), P.iv, [s * u(.054), u(.065), -u(.024)], [-.75, 0, -s * .7], [1, 1, .4]); k.g('head', G.sph(u(.009), 8, 6), P.core, 2.4, [s * u(.055), u(.055), u(.0)]); });
    // long mint hair: a mantle behind the helm + two chain segments down the back, and side locks
    k.b('head', G.sph(u(.06), 12, 10), P.hair, [0, u(.03), -u(.03)], 0, [1.05, 1.1, .8]);
    clothChain(k, 'hair', 'head', 3, [0, u(.02), -u(.05)], u(.1), (nm, i) => k.b(nm, G.sph(u(.05 - i * .009), 10, 8), P.hair, [0, -u(.05), -u(.008)], [.1, 0, 0], [1.25 - i * .1, 1.5, .45]), { amp: .18, drag: .35, rx: .35, bend: .05 });
    [1, -1].forEach(s => k.b('head', G.sph(u(.022), 8, 8), P.hair, [s * u(.05), -u(.01), -u(.012)], [0, 0, s * .2], [.6, 2.1, .7]));
    // arms: pauldrons with cores, ivory vambraces, dark gloves
    ['L', 'R'].forEach((S, j) => {
      const s = j ? -1 : 1;
      k.b('u' + S, G.sph(u(.046), 14, 10, 0, TAU, 0, PI * .62), P.iv, [s * u(.008), u(.012), 0], [0, 0, s * .35], [1.1, .95, 1]); disc(k, 'u' + S, u(.016), P.core, 2.6, [s * u(.04), -u(.005), 0], [0, 0, PI / 2 - s * .35]);
      k.b('u' + S, G.box(u(.05), u(.03), u(.05)), P.iv, [s * u(.02), -u(.035), 0], [0, 0, s * .25]);
      limb(k, 'u' + S, u(.16), u(.026), u(.023), P.iv); joint(k, 'f' + S, u(.024), P.suit);
      limb(k, 'f' + S, u(.13), u(.024), u(.029), P.iv); strip(k, 'f' + S, u(.006), u(.08), P.core, 1.8, [s * u(.02), -u(.07), u(.012)]);
      k.b('h' + S, G.box(u(.034), u(.045), u(.022)), P.suitD, [0, -u(.02), 0]); k.b('h' + S, G.box(u(.012), u(.03), u(.014)), P.suitD, [s * u(.02), -u(.015), u(.012)], [0, 0, s * .4]);
    });
    // the solar-ribbon glaive: scaled to .83 and slid down its own axis so the grip sits ~42% up the shaft (tip about 2.17 m above the board, 1.95 m long overall); the glow keys are a notch lower
    const gs = .83, gsh = .19, mv = p => p ? [p[0] * gs, p[1] * gs - gsh, p[2] * gs] : [0, -gsh, 0];
    const Wb = (geo, col, p, r, sc) => { geo.scale(gs, gs, gs); return k.b('wR', geo, col, mv(p), r, sc); }, Wg = (geo, col, gk, p, r, sc) => { geo.scale(gs, gs, gs); return k.g('wR', geo, col, gk * .88, mv(p), r, sc); };
    const Wr = (nm, p, r, len) => k.ref(nm, 'wR', mv(p), r, len ? len * gs : len), Wh = (p, col, size) => k.halo('wR', mv(p), col, size * gs);
    k.bone('wR', 'hR', 0, -u(.025), u(.005)); k.by.wR.quaternion.setFromEuler(k.by.fR.rotation).invert();       // the haft stays vertical whatever the forearm does at rest
    Wb(G.cyl(u(.009), u(.009), u(1.12), 8), P.bronze, [0, u(.12), 0]);
    Wb(G.helix(u(.013), u(.18), 3, u(.0035)), P.gold, [0, u(.46), 0]); Wg(G.helix(u(.016), u(.2), 2.5, u(.004)), P.core, 2.2, [0, u(.44), 0]);
    Wb(G.cyl(u(.018), u(.012), u(.035), 8), P.gold, [0, u(.66), 0]); Wg(G.oct(u(.016)), P.core, 3, [0, u(.69), 0], 0, [1, 1.5, 1]);
    Wg(G.blade([[0, 0], [u(.03), u(.06)], [u(.028), u(.17)], [u(.008), u(.3)], [-u(.012), u(.22)], [-u(.026), u(.1)], [-u(.014), u(.03)]], u(.008)), P.core, 2.4, [0, u(.69), 0]);
    Wg(G.blade([[0, 0], [u(.012), u(.05)], [u(.008), u(.15)], [-u(.004), u(.24)], [-u(.01), u(.1)]], u(.01)), P.mint, 3.2, [0, u(.71), u(.001)]);
    Wg(G.tube([[u(.02), u(.62), 0], [u(.05), u(.72), u(.01)], [u(.02), u(.84), 0], [u(.04), u(.92), 0]], u(.004), 12, 4, .4), P.gold, 1.6);
    Wb(G.cone(u(.01), u(.06), 6), P.gold, [0, -u(.47), 0], [PI, 0, 0]); Wg(G.oct(u(.008)), P.core, 2.6, [0, -u(.44), 0], 0, [1, 1.6, 1]);
    Wr('blade', [0, u(.69), 0], [0, 0, PI / 2], u(.3)); Wr('tip', [0, u(.98), 0]); Wh([0, u(.98), 0], P.core, u(.16));
  } };

  // Eclipse Empress poses: the sculpt's six-arm stance is the REST pose (main arms out with the forearms up, middle arms out, lower arms out and down), so idle is no delta and every pose is a delta from it.
  // From that rest an arm swings forward / back about its bone's Y (dy < 0 = forward) and up / down in the frontal plane about Z (dz > 0 raises the left arm); the right arm is the mirror image (x kept, y and z negated).
  const BQP = (() => {
    const mir = o => { const r = {}; Object.keys(o).forEach(n => { if (/L$/.test(n) && n !== 'tL' && n !== 'kL' && n !== 'aL') { r[n] = o[n]; r[n.replace(/L$/, 'R')] = [o[n][0], -o[n][1], -o[n][2]]; } else r[n] = o[n]; }); return r; };
    return {
      idle: {},
      ready: mir({ uL: [0, -.15, .1], fL: [0, -.2, 0], umL: [0, -.2, .05], fmL: [0, -.25, 0], ulL: [0, -.15, .05], flL: [0, -.2, 0], chest: [-.05, 0, 0], head: [-.08, 0, 0] }),
      wind: mir({ uL: [0, .45, .35], fL: [0, .35, .25], umL: [0, .4, .25], fmL: [0, .4, 0], ulL: [0, .3, .2], flL: [0, .3, 0], chest: [-.22, 0, 0], spine: [-.08, 0, 0], head: [-.3, 0, 0] }),
      strike: mir({ uL: [0, -1.15, -.15], fL: [0, -.6, -.15], umL: [0, -1.2, -.1], fmL: [0, -.5, 0], ulL: [0, -1.05, 0], flL: [0, -.4, 0], chest: [.22, 0, 0], spine: [.1, 0, 0], head: [.05, 0, 0] }),
      cast: mir({ uL: [0, -.3, .6], fL: [0, -.2, .35], umL: [0, -.25, .4], fmL: [0, -.2, .2], ulL: [0, -.2, .3], flL: [0, -.15, .2], head: [-.3, 0, 0], chest: [-.12, 0, 0] }),
      alt: Object.assign(mir({ uL: [0, -.2, .3], umL: [0, -.15, .2], ulL: [0, -.1, .15] }), { uR: [0, 1.2, -.1], fR: [0, .5, 0], umR: [0, 1.1, 0], fmR: [0, .5, 0], ulR: [0, 1.0, 0], flR: [0, .4, 0], chest: [.1, -.5, 0] }),
      hit: { spine: [-.18, 0, 0], chest: [-.32, 0, .08], neck: [-.12, 0, 0], head: [-.32, .2, 0], uL: [0, .5, -.25], uR: [0, -.5, .25], umL: [0, .4, -.2], umR: [0, -.4, .2], ulL: [0, .3, -.15], ulR: [0, -.3, .15], tL: [-.25, 0, 0], kL: [.45, 0, 0] }
    };
  })();

  /* ----- BLACK QUEEN · Eclipse Empress (sheet 2): six-armed obsidian monarch, horned crown + halo ring, magenta-veined chitin, spiked pauldrons,
          a tattered star-field mantle, dark-matter rings spinning round every hand ----- */
  ARCH['black:queen'] = { H: 1.66, style: 'caster', loco: 'glide', kcol: { 3: '#4a1030' }, keep: ['halo', 'ringL', 'ringR', 'ringmL', 'ringmR', 'ringlL', 'ringlR'], build(k) {       // keep: the halo and the six dark-matter rings stay procedural (they spin) when the sculpt loads
    const u = k.u, P = k.P, o = { leg: .53, th: .24, sh: .225, hipW: .05, shW: .115, shY: .072, ua: .108, fa: .102, sp: .08, ch: .12, nk: .14, hd: .05 };      // main arm fitted to the sculpt: shoulder (.19, 1.33), elbow (.37, 1.33), wrist (.385, 1.50)
    humanoid(k, o);
    legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .05, tr1: .035, kr: .028, sr0: .032, sr1: .023, heel: true, footL: .1, footW: .04, kneeCol: P.suit, glow: true });
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; k.b('t' + S, G.cone(u(.03), u(.09), 5), P.iv, [s * u(.035), -u(.06), u(.01)], [0, 0, s * 2.6], [1, 1, .5]); k.b('k' + S, G.cone(u(.02), u(.06), 5), P.iv, [0, u(.0), u(.035)], [1.2, 0, 0], [1, 1, .6]); strip(k, 't' + S, u(.005), u(.13), P.core, 2, [s * u(.02), -u(.12), u(.04)]); });
    k.b('hips', G.lathe([[0, u(-.07)], [u(.05), u(-.065)], [u(.07), u(-.03)], [u(.066), u(.03)], [u(.05), u(.08)], [0, u(.09)]]), P.iv, 0, 0, [1, 1, .8]);
    // layered chitin skirt plates (front panel + side tassets)
    [-1, 0, 1].forEach(s => k.b('hips', G.blade([[-u(.03), 0], [u(.03), 0], [u(.022), -u(.16)], [0, -u(.2)], [-u(.022), -u(.16)]], u(.01)), P.iv, [s * u(.05), -u(.04), u(.05 - Math.abs(s) * .02)], [-.12, s * .7, 0]));
    k.g('hips', G.box(u(.005), u(.13), u(.004)), P.core, 2.2, [0, -u(.1), u(.06)], [-.12, 0, 0]);
    k.b('spine', G.lathe([[u(.05), 0], [u(.044), u(.06)], [u(.056), u(.13)]]), P.suitD, 0, 0, [1, 1, .8]);
    for (let i = 0; i < 4; i++) k.b('spine', G.cone(u(.05 - i * .005), u(.03), 4), P.iv, [0, u(.02 + i * .03), u(.03)], [-1.35, 0, 0], [1, 1, .45]);
    k.b('chest', G.lathe([[u(.056), 0], [u(.068), u(.04)], [u(.078), u(.085)], [u(.07), u(.12)], [u(.04), u(.145)], [0, u(.15)]]), P.iv, 0, 0, [1, 1, .74]);
    [1, -1].forEach(s => { k.b('chest', G.sph(u(.03), 10, 8), P.iv, [s * u(.03), u(.07), u(.04)]); strip(k, 'chest', u(.005), u(.07), P.core, 2.2, [s * u(.03), u(.05), u(.064)], [0, 0, s * .5]); strip(k, 'chest', u(.004), u(.08), P.mint, 2, [s * u(.06), u(.06), u(.03)], [0, 0, -s * .15]); });
    k.g('chest', G.oct(u(.015)), P.core, 3, [0, u(.1), u(.062)], 0, [1, 1.4, .6]);
    // spine ridge on the back
    for (let i = 0; i < 6; i++) k.b(i < 3 ? 'spine' : 'chest', G.cone(u(.012), u(.035), 4), P.iv, [0, u(.02 + (i % 3) * .04), -u(.048)], [-2.0, 0, 0]);
    // spiked pauldrons
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; k.b('u' + S, G.sph(u(.045), 12, 8, 0, TAU, 0, PI * .6), P.iv, [s * u(.01), u(.01), 0], [0, 0, s * .3]); [0, 1, 2].forEach(i => k.b('u' + S, G.cone(u(.016), u(.07 - i * .012), 5), P.iv, [s * u(.03 + i * .012), u(.035 - i * .012), (i - 1) * u(.022)], [0, 0, -s * (.5 + i * .25)])); strip(k, 'u' + S, u(.005), u(.06), P.core, 2.2, [s * u(.042), u(.0), 0], [0, 0, -s * .6]); });
    // head: smooth obsidian mask, UV eyes, horned crown, halo ring + bead
    k.b('head', G.sph(u(.05), 14, 12), P.iv, [0, u(.045), u(.004)], 0, [.84, 1.05, .95]); k.b('head', G.cone(u(.03), u(.05), 4), P.iv, [0, u(.012), u(.03)], [PI + .25, 0, 0], [1, 1, .55]);
    [1, -1].forEach(s => k.g('head', G.box(u(.02), u(.007), u(.006)), P.mint, 3.2, [s * u(.018), u(.05), u(.044)], [0, s * .3, s * -.25]));
    k.g('head', G.oct(u(.008)), P.core, 3, [0, u(.078), u(.045)], 0, [1, 1.5, .6]);
    [1, -1].forEach(s => {
      k.b('head', G.tube([[s * u(.03), u(.08), 0], [s * u(.075), u(.13), -u(.01)], [s * u(.085), u(.2), u(.01)], [s * u(.065), u(.26), u(.0)]], u(.018), 16, 6, .08), P.iv);
      k.g('head', G.tube([[s * u(.075), u(.14), u(.012)], [s * u(.085), u(.2), u(.018)], [s * u(.065), u(.26), u(.006)]], u(.007), 8, 4, .2), P.core, 2.8);
      k.b('head', G.tube([[s * u(.045), u(.06), -u(.01)], [s * u(.08), u(.09), -u(.02)], [s * u(.1), u(.13), -u(.03)]], u(.009), 8, 5, .1), P.iv);
      k.b('head', G.tube([[s * u(.04), u(.04), -u(.02)], [s * u(.075), u(.05), -u(.04)], [s * u(.095), u(.08), -u(.05)]], u(.007), 8, 5, .1), P.iv);
    });
    k.b('head', G.sph(u(.056), 12, 8, 0, TAU, 0, PI * .55), P.iv, [0, u(.05), -u(.01)]);
    k.bone('halo', 'head', 0, u(.31), -u(.03)); k.g('halo', G.tor(u(.05), u(.005), 4, 36), P.core, 2.8, 0, [PI / 2 - .25, 0, 0]); k.g('halo', G.sph(u(.012), 8, 6), P.mint, 2.8, [0, u(.06), 0]); k.spin('halo', 'y', .5);
    // the mantle: four segments from the shoulders, tattered hem, star-field speckles on both faces
    const hem = (nm) => { for (let i = 0; i < 5; i++) k.b(nm, G.cone(u(.035), u(.09 + (i % 2) * .05), 3), P.suit, [u(-.1 + i * .05), -u(.13), 0], [PI, 0, 0], [1, 1, .15]); };
    clothChain(k, 'cape', 'chest', 4, [0, u(.12), -u(.058)], u(.12), (nm, i) => {
      k.b(nm, G.shell(u(.1 + i * .03), u(.13 + i * .03), u(.13)), P.suitD, [0, -u(.06), u(.04)], 0, [1, 1, .55]); if (i === 3) hem(nm);
      for (let j = 0; j < 4; j++) k.g(nm, G.oct(u(.004 + (j % 2) * .002)), j % 3 ? '#ffffff' : P.mint, 2.4, [u(((j * 37 + i * 11) % 20 - 10) * .011), -u(.02 + (j * 13 % 10) * .01), (j % 2 ? 1 : -1) * u(.006)]);
    }, { amp: .14, drag: .5, rx: .1, bend: .04 });
    // six arms: the main pair (raised, rings over the palms), a middle pair, a lower pair; every hand clawed with a spinning dark-matter ring
    const arm = (S, s, ring) => {
      limb(k, 'u' + S, u(o.ua), u(.024), u(.02), P.iv); joint(k, 'f' + S, u(.022), P.suit); limb(k, 'f' + S, u(o.fa), u(.022), u(.026), P.iv);
      k.b('f' + S, G.cone(u(.012), u(.05), 4), P.iv, [s * u(.022), -u(.05), -u(.01)], [0, 0, -s * 1.9]); strip(k, 'f' + S, u(.005), u(.08), P.core, 2.2, [s * u(.016), -u(.06), u(.016)]);
      claws(k, 'h' + S, u(.035), P.iv, P.core, 4);
      if (ring) { k.bone('ring' + S, 'h' + S, 0, -u(.04), 0); k.g('ring' + S, G.tor(u(.05), u(.004), 4, 32), P.core, 2.8, 0, [PI / 2 + .3, 0, 0]); k.g('ring' + S, G.tor(u(.04), u(.003), 4, 28), P.mint, 2.8, 0, [PI / 2 - .5, .4, 0]); k.spin('ring' + S, 'y', s * 2.4); }
    };
    ['L', 'R'].forEach((S, j) => { arm(S, j ? -1 : 1, true); const s = j ? -1 : 1; k.by['u' + S].rotation.set(0, 0, s * PI / 2); k.by['f' + S].rotation.set(0, 0, s * PI / 2); });      // main arm: upper arm straight out, forearm straight up
    [['m', .114, 0, .078, .085, 1.2546, .6857], ['l', .114, -.066, .09, .078, .833, -.833]].forEach(([nm, x, y, ua, fa, ru, rf]) => [1, -1].forEach(s => { const S = s > 0 ? 'L' : 'R'; k.bone('u' + nm + S, 'chest', s * u(x), u(y), -u(.01)); k.bone('f' + nm + S, 'u' + nm + S, 0, -u(ua), 0); k.bone('h' + nm + S, 'f' + nm + S, 0, -u(fa), 0); k.by['u' + nm + S].rotation.set(0, 0, s * ru); k.by['f' + nm + S].rotation.set(0, 0, s * rf);        // rest = the sculpt's pose: upper arm out, forearm out and up (middle) or down (lower)
       k.b('u' + nm + S, G.sph(u(.022), 8, 6), P.iv); limb(k, 'u' + nm + S, u(ua), u(.02), u(.017), P.iv); joint(k, 'f' + nm + S, u(.018), P.suit); limb(k, 'f' + nm + S, u(fa), u(.018), u(.022), P.iv); strip(k, 'f' + nm + S, u(.004), u(.06), P.core, 2.2, [s * u(.014), -u(.05), u(.012)]); claws(k, 'h' + nm + S, u(.03), P.iv, P.core, 4); k.bone('ring' + nm + S, 'h' + nm + S, 0, -u(.035), 0); k.g('ring' + nm + S, G.tor(u(.042), u(.0035), 4, 28), nm === 'm' ? P.mint : P.core, 2.8, 0, [PI / 2 + .4, 0, 0]); k.spin('ring' + nm + S, 'y', -s * 2.0); }));
    k.ref('blade', 'hR', [0, -u(.04), 0], [0, 0, -PI / 2], u(.12)); k.ref('tip', 'ringR', [0, 0, 0]);
  },
  poses: BQP };

  /* ----- WHITE KNIGHT · Phase Strider (sheet 3): athletic cyber-knight. Layered alabaster armour (pectorals, segmented abdomen and spine, stacked pauldrons, contoured thigh / shin guards,
          armoured boots) over a recessed slate-charcoal undersuit, angular helm with swept twin fins and a glowing cyan visor slit, a full two-tail mint scarf, and two curved mantis-arc blades
          bowing out along the forearms (dark inner spine, bright mint edge). Glow is kept to the visor, scarf, core nodes and blade edges. ----- */
  ARCH['white:knight'] = { H: 1.4, style: 'twin', loco: 'leap', build(k) {
    const u = k.u, P = k.P, SU = '#1e2d34', SUD = '#141f25', o = { leg: .52, th: .235, sh: .22, hipW: .062, shW: .13, ua: .16, fa: .15, sp: .08, ch: .13, nk: .14, hd: .05 };
    const U3 = a => a.map(u), pl = (bone, w, h, d, col, pos, rot, rf) => k.b(bone, G.box(u(w), u(h), u(d), rf == null ? .3 : rf), col, U3(pos), rot);
    humanoid(k, o);
    legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .05, tr1: .04, kr: .036, sr0: .036, sr1: .028, footL: .14, footW: .066, kneeCol: SUD, thighCol: SU, shinCol: SU, plateCol: SU, glow: false });
    ['L', 'R'].forEach((S, j) => {
      const s = j ? -1 : 1;
      // thigh guards: a broad front plate and a wrapped outer plate over the dark thigh
      pl('t' + S, .08, .17, .056, P.iv, [s * .004, -.105, .04], [-.05, 0, 0], .38); pl('t' + S, .048, .15, .084, P.iv, [s * .05, -.1, -.002], [0, 0, s * .06], .4); pl('t' + S, .04, .09, .06, P.ivS, [-s * .04, -.085, .004], [0, 0, -s * .05], .4); pl('t' + S, .07, .15, .04, P.ivS, [0, -.1, -.04], [.06, 0, 0], .4);
      // knee cap + node, shin guard, calf plate, ankle cuff, toe cap
      pl('k' + S, .066, .052, .056, P.iv, [0, .004, .046], [-.1, 0, 0], .4); disc(k, 'k' + S, u(.012), P.core, 2.5, [0, u(.004), u(.077)], [PI / 2, 0, 0]);
      pl('k' + S, .068, .19, .07, P.iv, [0, -.125, .022], [-.07, 0, 0], .36); pl('k' + S, .058, .12, .05, P.ivS, [0, -.095, -.034], [.12, 0, 0], .4);
      pl('a' + S, .062, .04, .066, P.iv, [0, u(0) + .016, 0], [0, 0, 0], .45); pl('a' + S, .062, .028, .1, P.iv, [0, -.002, .05], [-.12, 0, 0], .45); disc(k, 'a' + S, u(.009), P.core, 2.2, [s * u(.034), u(.012), u(.004)], [0, 0, PI / 2]);
    });
    // pelvis: belt, hip plates, groin guard
    k.b('hips', G.lathe([[0, u(-.075)], [u(.054), u(-.065)], [u(.07), u(-.02)], [u(.07), u(.04)], [u(.062), u(.085)], [0, u(.095)]]), SU, 0, 0, [1, 1, .82]);
    pl('hips', .17, .05, .11, P.iv, [0, .012, .004], null, .4); pl('hips', .07, .08, .05, P.ivS, [0, -.04, .05], [-.12, 0, 0], .4);
    [1, -1].forEach(s => pl('hips', .045, .1, .09, P.iv, [s * .078, -.03, 0], [0, 0, s * .22], .4));
    // abdomen: a dark core wrapped in narrowing segmented plates (front and back)
    k.b('spine', G.lathe([[u(.062), 0], [u(.056), u(.06)], [u(.068), u(.135)]]), SU, 0, 0, [1, 1, .82]);
    for (let i = 0; i < 4; i++) { pl('spine', .082 - i * .011, .028, .034, i % 2 ? P.ivS : P.iv, [0, .012 + i * .034, .046], [-.14, 0, 0], .45); pl('spine', .078 - i * .009, .028, .03, i % 2 ? P.ivS : P.iv, [0, .012 + i * .034, -.046], [.14, 0, 0], .45); }
    // chest: dark core, big pectorals, sternum + collar plates, layered back plates, spine ridge
    k.b('chest', G.lathe([[u(.07), 0], [u(.092), u(.05)], [u(.108), u(.09)], [u(.098), u(.132)], [u(.05), u(.156)], [0, u(.162)]]), SU, 0, 0, [1, 1, .8]);
    [1, -1].forEach(s => {
      pl('chest', .08, .09, .05, P.iv, [s * .046, .088, .062], [-.16, s * .22, s * .08], .4);
      pl('chest', .07, .06, .045, P.ivS, [s * .05, .036, .06], [-.1, s * .15, 0], .4);
      pl('chest', .085, .11, .05, P.iv, [s * .05, .098, -.058], [.16, -s * .28, 0], .38);
    });
    pl('chest', .05, .12, .05, P.iv, [0, .075, .07], [-.14, 0, 0], .4); pl('chest', .13, .035, .08, P.ivS, [0, .152, .014], [-.2, 0, 0], .45); pl('chest', .04, .15, .04, P.ivS, [0, .08, -.07], [.1, 0, 0], .45);
    k.g('chest', G.sph(u(.016), 10, 8), P.core, 3, [0, u(.1), u(.092)]); k.b('chest', G.tor(u(.02), u(.006), 6, 18), P.joint, [0, u(.1), u(.088)]);
    // neck + gorget
    k.b('neck', G.cyl(u(.03), u(.036), u(.07), 12), SU, [0, u(.015), 0]); pl('neck', .1, .03, .09, P.iv, [0, -.006, 0], null, .45);
    // helm: angular shell, brow, jaw wedge, dark visor plate with a glowing V slit, ear pods, twin swept fins
    k.b('head', G.sph(u(.058), 18, 14), P.iv, [0, u(.045), -u(.004)], 0, [.92, 1.05, 1.02]);
    pl('head', .072, .075, .062, P.iv, [0, .036, .026], [.08, 0, 0], .45); pl('head', .082, .02, .05, P.ivS, [0, .074, .03], [.32, 0, 0], .5); k.b('head', G.cone(u(.036), u(.06), 4), P.iv, [0, u(.004), u(.034)], [PI + .35, 0, 0], [1, 1, .62]);
    pl('head', .066, .03, .02, '#0a161b', [0, .045, .058], [.05, 0, 0], .5);
    [1, -1].forEach(s => {
      k.g('head', G.box(u(.04), u(.012), u(.01)), P.core, 4, [s * u(.022), u(.046), u(.07)], [0, s * .35, s * .4]);
      k.b('head', G.cyl(u(.024), u(.02), u(.034), 14), P.iv, [s * u(.052), u(.044), u(-.004)], [0, 0, PI / 2]); disc(k, 'head', u(.013), P.mint, 2.2, [s * u(.071), u(.044), u(-.004)], [0, 0, PI / 2]);
      const fin = [[0, 0], [u(.03), u(.03)], [u(.026), u(.07)], [u(.0), u(.13)], [-u(.01), u(.07)], [-u(.016), u(.025)]].map(q => [q[0] * s, q[1]]); if (s < 0) fin.reverse();
      k.b('head', G.blade(fin, u(.008)), P.iv, [s * u(.036), u(.06), -u(.018)], [-1.0, s * .25, -s * .3]);
    });
    pl('head', .014, .04, .09, P.ivS, [0, .1, -.004], null, .5);
    // the scarf: a thick collar wrap + two full tails
    k.g('neck', G.tor(u(.05), u(.019), 8, 22), P.mint, 1.35, [0, u(.0), 0], [PI / 2 + .12, 0, 0], [1, 1, 1.5]);
    [1, -1].forEach(s => clothChain(k, 'scf' + (s > 0 ? 'L' : 'R') + '_', 'neck', 4, [s * u(.03), u(.0), -u(.045)], u(.075), (nm, i) => k.g(nm, G.panel(u(.085 - i * .012), u(.095), u(.006), .45), P.mint, 1.5 - i * .15, [0, -u(.045), 0], [0, 0, s * .12]), { amp: .3, drag: .9, rx: 1.2 + (s > 0 ? 0 : .15), bend: .1, freq: 3.2 }));
    // arms: stacked pauldrons, armoured upper arm, chunky vambraces over a dark undersuit, mantis-arc blades
    ['L', 'R'].forEach((S, j) => {
      const s = j ? -1 : 1;
      k.b('u' + S, G.sph(u(.056), 16, 12, 0, TAU, 0, PI * .58), P.iv, [s * u(.016), u(.014), 0], [0, 0, s * .38], [1.0, .86, 1.1]);
      k.b('u' + S, G.sph(u(.052), 16, 12, 0, TAU, 0, PI * .5), P.ivS, [s * u(.024), -u(.01), 0], [0, 0, s * .5], [1.0, .8, 1.08]);
      disc(k, 'u' + S, u(.014), P.core, 2.5, [s * u(.052), u(.018), u(.02)], [0, 0, PI / 2 - s * .45]);
      limb(k, 'u' + S, u(.165), u(.034), u(.03), SU); pl('u' + S, .056, .1, .062, P.iv, [s * .008, -.085, 0], [0, 0, s * .06], .4);
      k.b('f' + S, G.sph(u(.03), 12, 10), SUD); limb(k, 'f' + S, u(.145), u(.032), u(.034), SU);
      pl('f' + S, .068, .125, .074, P.iv, [s * .006, -.078, 0], [0, 0, 0], .36); pl('f' + S, .05, .07, .056, P.ivS, [s * .004, -.138, .002], [0, 0, 0], .4); pl('f' + S, .05, .05, .06, P.ivS, [0, .0, .01], [-.2, 0, 0], .42);
      k.b('h' + S, G.box(u(.04), u(.05), u(.03), .4), SUD, [0, -u(.02), 0]); k.b('h' + S, G.box(u(.034), u(.04), u(.026), .45), P.iv, [0, -u(.05), 0]);
      // blade housing on the outer forearm, then the crescent: dark spine plate + a bright edge strip, built mirrored (no negative scale: that would flip the winding)
      pl('f' + S, .028, .1, .05, P.ivS, [s * .045, -.06, 0], [0, 0, s * .1], .4);
      const N = 12, outer = [], inner = [], edge = []; for (let q = 0; q <= N; q++) { const t = q / N, ox = .034 + .068 * Math.sin(Math.PI * Math.pow(t, .85) * .95), y = -.03 - .36 * t, w = .036 * Math.pow(1 - t, .85) + .002, we = .012 * Math.pow(1 - t, .8) + .0015; outer.push([ox, y]); inner.push([ox - w, y]); edge.push([ox - we, y]); }
      const mk = (A, B) => { const pts = A.concat(B.slice().reverse()).map(q => [u(q[0]) * s, u(q[1])]); if (s < 0) pts.reverse(); return pts; };
      const lean = [-.3, 0, 0];   // the crescent also sweeps forward (side view of the sheet)
      k.b('f' + S, G.blade(mk(outer, inner), u(.008)), '#27424a', [0, 0, 0], lean);
      k.g('f' + S, G.blade(mk(outer, edge), u(.0105)), P.core, 2.8, [0, 0, 0], lean);
    });
    k.ref('blade', 'fR', [-u(.08), -u(.1), u(.03)], [0, 0, -PI / 2], u(.3)); k.ref('blade2', 'fL', [u(.08), -u(.1), u(.03)], [0, 0, -PI / 2], u(.3)); k.ref('tip', 'fR', [-u(.05), -u(.38), u(.1)]);
    k.halo('head', [0, u(.048), u(.07)], P.core, u(.1));
  } };

  /* ----- BLACK KNIGHT · Rift Stalker (sheet 4): digitigrade panther-wraith, panther mask with magenta eye-slits, magenta-veined obsidian musculature,
          two scythe-limbs from the shoulder blades, hooked talons, a segmented tail ending in a blade ----- */
  ARCH['black:knight'] = { H: 1.42, style: 'claw', loco: 'prowl', build(k) {
    const u = k.u, P = k.P;
    humanoid(k, { leg: .5, th: .2, sh: .17, hipW: .06, shW: .13, ua: .17, fa: .16, sp: .08, ch: .10, nk: .08, hd: .04 });      // the panther head sits low on the shoulders (turnaround sheet: neck base about 0.75 of the height)
    // digitigrade legs: thigh forward, long shin back, a metatarsal + clawed paw
    ['L', 'R'].forEach((S, j) => {
      const s = j ? -1 : 1; k.by['k' + S].position.set(0, -u(.2), u(.04)); k.by['a' + S].position.set(0, -u(.17), -u(.07));
      k.bone('m' + S, 'a' + S, 0, 0, 0);
      limb(k, 't' + S, u(.2), u(.058), u(.04), P.iv, { r: [-.2, 0, 0], z: u(.02) }); k.g('t' + S, G.tube([[s * u(.03), -u(.03), u(.04)], [s * u(.04), -u(.1), u(.04)], [s * u(.025), -u(.17), u(.05)]], u(.004), 8, 4, .5), P.core, 2.4);
      joint(k, 'k' + S, u(.034), P.iv); k.b('k' + S, G.cyl(u(.024), u(.036), u(.19), 10), P.iv, [0, -u(.085), -u(.035)], [-.4, 0, 0]); k.g('k' + S, G.sph(u(.01), 6, 6), P.core, 2.8, [s * u(.02), -u(.05), -u(.0)]);
      k.b('a' + S, G.cyl(u(.018), u(.022), u(.075), 8), P.iv, [0, -u(.025), u(.015)], [.6, 0, 0]);
      k.b('a' + S, G.sph(u(.034), 10, 8), P.iv, [0, -u(.05), u(.05)], 0, [1, .55, 1.3]);
      for (let i = 0; i < 3; i++) { const x = (i - 1) * u(.02); k.b('a' + S, G.cone(u(.008), u(.04), 5), P.iv, [x, -u(.055), u(.09)], [PI / 2 + .3, 0, 0]); k.g('a' + S, G.cone(u(.005), u(.018), 4), P.core, 2.6, [x, -u(.064), u(.115)], [PI / 2 + .5, 0, 0]); }
    });
    k.b('hips', G.lathe([[0, u(-.06)], [u(.055), u(-.05)], [u(.075), u(-.01)], [u(.07), u(.04)], [u(.055), u(.08)], [0, u(.09)]]), P.iv, 0, 0, [1, 1, .8]);
    k.b('spine', G.lathe([[u(.055), 0], [u(.048), u(.06)], [u(.065), u(.14)]]), P.iv, 0, 0, [1, 1, .8]);
    for (let i = 0; i < 3; i++) [1, -1].forEach(s => k.b('spine', G.sph(u(.02), 8, 6), P.iv, [s * u(.02), u(.02 + i * .035), u(.04)], 0, [1.2, .8, .6]));
    // chest: heavy pectorals, ribbed flanks, a bright fracture over the heart
    k.b('chest', G.lathe([[u(.065), 0], [u(.085), u(.05)], [u(.1), u(.1)], [u(.09), u(.14)], [u(.05), u(.165)], [0, u(.17)]]), P.iv, 0, 0, [1, 1, .75]);
    [1, -1].forEach(s => { k.b('chest', G.sph(u(.045), 12, 8), P.iv, [s * u(.038), u(.1), u(.04)], 0, [1, .75, .7]); for (let i = 0; i < 3; i++) k.g('chest', G.box(u(.004), u(.03), u(.004)), P.core, 2, [s * u(.07), u(.02 + i * .03), u(.03)], [0, 0, s * .6]); });
    k.g('chest', G.tube([[-u(.02), u(.13), u(.068)], [u(.0), u(.1), u(.075)], [-u(.01), u(.07), u(.07)], [u(.015), u(.04), u(.062)]], u(.005), 10, 4, .3), P.core, 3); k.g('chest', G.sph(u(.012), 8, 6), P.core, 3.2, [0, u(.1), u(.075)]);
    for (let i = 0; i < 5; i++) k.b(i < 2 ? 'spine' : 'chest', G.cone(u(.012), u(.04), 4), P.iv, [0, u(.03 + (i % 3) * .045), -u(.055)], [-2.1, 0, 0]);
    // panther mask: muzzle, brow, ears, magenta slits
    k.b('neck', G.cyl(u(.04), u(.05), u(.06), 10), P.iv, [0, u(.0), u(.01)]);
    k.b('head', G.sph(u(.055), 14, 12), P.iv, [0, u(.04), 0], 0, [.95, .9, 1.05]); k.b('head', G.box(u(.06), u(.04), u(.06)), P.iv, [0, u(.02), u(.05)], [.15, 0, 0]); k.b('head', G.box(u(.09), u(.02), u(.04)), P.iv, [0, u(.065), u(.035)], [.3, 0, 0]);
    [1, -1].forEach(s => { k.b('head', G.cone(u(.022), u(.05), 4), P.iv, [s * u(.035), u(.09), -u(.005)], [-.2, 0, -s * .35], [1, 1, .5]); k.g('head', G.box(u(.026), u(.006), u(.006)), P.core, 3.4, [s * u(.022), u(.052), u(.06)], [0, s * .3, -s * .3]); k.g('head', G.box(u(.018), u(.004), u(.006)), P.core, 3, [s * u(.02), u(.042), u(.064)], [0, s * .3, -s * .3]); });
    k.g('head', G.box(u(.04), u(.006), u(.006)), P.core, 2.4, [0, u(.005), u(.075)]);
    // arms + talons
    ['L', 'R'].forEach((S, j) => {
      const s = j ? -1 : 1; k.b('u' + S, G.sph(u(.05), 12, 8), P.iv, [s * u(.01), u(.0), 0], 0, [1, .9, 1]); k.b('u' + S, G.cone(u(.016), u(.05), 4), P.iv, [s * u(.04), u(.02), -u(.01)], [0, 0, -s * .9]);
      limb(k, 'u' + S, u(.17), u(.034), u(.026), P.iv); strip(k, 'u' + S, u(.004), u(.1), P.core, 2.2, [s * u(.025), -u(.08), u(.012)], [0, 0, s * .15]);
      joint(k, 'f' + S, u(.026), P.iv); limb(k, 'f' + S, u(.16), u(.028), u(.022), P.iv); k.b('f' + S, G.cone(u(.012), u(.05), 4), P.iv, [s * u(.025), -u(.04), -u(.015)], [0, 0, -s * 2.2]);
      claws(k, 'h' + S, u(.04), P.iv, P.core, 4, 3);
    });
    // scythe-limbs from the shoulder blades: upper arm up and out to an elbow, forearm up to a hook joint, a long crescent blade sweeping out and down. Bone heads are fitted to the turnaround
    // (metres at H = 1.42: base .126 out / 1.10 up / .10 back, elbow .18 / 1.16, hook .218 / 1.336, blade tip .33 / 1.05); `aim` turns a world head / tail pair into the bone's local transform.
    const aim = (name, parent, h, t) => { const pb = k.by[parent]; pb.updateWorldMatrix(true, false); const inv = pb.matrixWorld.clone().invert(), hl = new T.Vector3(...h).applyMatrix4(inv), tl = new T.Vector3(...t).applyMatrix4(inv), d = tl.clone().sub(hl).normalize();
      const pq = new T.Quaternion().setFromRotationMatrix(pb.matrixWorld), wd = new T.Vector3(...t).sub(new T.Vector3(...h)).normalize(), q = pq.clone().invert().multiply(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), wd));
      const b = k.bone(name, parent, hl.x, hl.y, hl.z); b.quaternion.copy(q); b.updateMatrixWorld(true); return b; };
    [1, -1].forEach(s => { const S = s > 0 ? 'L' : 'R', W = (x, y, z) => [s * u(x / 1.42), u(y / 1.42), -u(z / 1.42)];
      k.by.hips.updateMatrixWorld(true);
      aim('sy' + S, 'chest', W(.126, 1.10, .10), W(.18, 1.16, .12)); aim('sz' + S, 'sy' + S, W(.18, 1.16, .12), W(.218, 1.336, .14)); aim('sw' + S, 'sz' + S, W(.218, 1.336, .14), W(.33, 1.05, .14));
      k.b('sy' + S, G.sph(u(.03), 8, 6), P.iv); k.b('sy' + S, G.cyl(u(.016), u(.022), u(.06), 8), P.iv, [0, u(.03), 0]); joint(k, 'sz' + S, u(.026), P.iv); k.g('sz' + S, G.sph(u(.01), 6, 6), P.core, 2.6, [0, 0, u(.02)]);
      k.b('sz' + S, G.cyl(u(.014), u(.018), u(.13), 8), P.iv, [0, u(.065), 0]); joint(k, 'sw' + S, u(.022), P.iv);
      k.b('sw' + S, G.blade([[0, 0], [u(.03), -u(.04)], [u(.05), -u(.12)], [u(.04), -u(.2)], [-u(.01), -u(.22)], [u(.012), -u(.14)], [u(.0), -u(.05)]], u(.008)), P.iv, [0, 0, 0], [0, PI / 2 * s, 0]);
      k.g('sw' + S, G.blade([[0, 0], [u(.012), -u(.08)], [u(.008), -u(.17)], [-u(.008), -u(.21)], [u(.0), -u(.1)]], u(.005)), P.core, 3, [s * u(.002), 0, u(.006)], [0, PI / 2 * s, 0]);
    });
    // the tail: six segments, spined, ending in a blade
    clothChain(k, 'tail', 'hips', 6, [0, -u(.02), -u(.06)], u(.092), (nm, i) => {
      k.b(nm, G.cyl(u(.022 - i * .0025), u(.025 - i * .0025), u(.08), 8), P.iv, [0, -u(.037), 0]); k.b(nm, G.cone(u(.008), u(.025), 4), P.iv, [0, -u(.03), -u(.02)], [-2.2, 0, 0]); if (i % 2) k.g(nm, G.tor(u(.022 - i * .002), u(.003), 4, 14), P.core, 2.2, [0, -u(.075), 0], [PI / 2, 0, 0]);
      if (i === 5) { k.b(nm, G.blade([[0, 0], [u(.03), -u(.05)], [u(.015), -u(.12)], [-u(.005), -u(.15)], [u(.005), -u(.06)]], u(.007)), P.iv, [0, -u(.08), 0], [0, PI / 2, 0]); k.g(nm, G.blade([[0, 0], [u(.012), -u(.06)], [-u(.004), -u(.13)]], u(.004)), P.core, 3, [0, -u(.09), u(.004)], [0, PI / 2, 0]); }
    }, { amp: .2, drag: .3, rx: .61, bends: [0, .18, 0, .26, .36, .37], freq: 1.6, sway: .35 });      // heading per segment: 55, 45, 45, 30, 9, -12 degrees below the horizontal (sheet side view)
    k.ref('blade', 'hR', [0, -u(.05), u(.04)], [0, 0, -PI / 2], u(.1)); k.ref('tip', 'hR', [0, -u(.08), u(.03)]);
  },
  poses: {
    idle: { syL: [.05, 0, 0], syR: [.05, 0, 0], szL: [.08, 0, 0], szR: [.08, 0, 0], swL: [.1, 0, 0], swR: [.1, 0, 0], tL: [-.35, 0, 0], tR: [-.35, 0, 0], kL: [.25, 0, 0], kR: [.25, 0, 0], aL: [.1, 0, 0], aR: [.1, 0, 0] },
    ready: { syL: [.22, 0, -.15], syR: [.22, 0, .15], szL: [.22, 0, 0], szR: [.22, 0, 0], swL: [.28, 0, 0], swR: [.28, 0, 0] },
    wind: { syL: [-.22, 0, -.22], syR: [-.22, 0, .22], szL: [-.2, 0, 0], szR: [-.2, 0, 0], swL: [-.3, 0, 0], swR: [-.3, 0, 0] },
    strike: { syL: [.55, 0, .08], syR: [.55, 0, -.08], szL: [.45, 0, 0], szR: [.45, 0, 0], swL: [.5, 0, 0], swR: [.5, 0, 0] },
    alt: { syL: [-.1, 0, -.25], syR: [.6, 0, .2], szL: [-.1, 0, 0], szR: [.5, 0, 0], swL: [-.15, 0, 0], swR: [.55, 0, 0] }      // the shred alternates the sides: with the left claw, the right scythe-limb cuts and the left one cocks back
  },
  /* the sculpt already stands in the sheet's stance (upright torso, digitigrade legs, arms hanging with the claws forward): the procedural idle (torso pitched forward, thighs and knees folded) would apply the lean twice */
  glbPoses: { idle: { spine: [.03, 0, 0], chest: [.025, 0, 0], neck: [0, 0, 0], head: [.02, 0, 0], tL: [-.05, 0, 0], tR: [-.05, 0, 0], kL: [.05, 0, 0], kR: [.05, 0, 0], aL: [.02, 0, 0], aR: [.02, 0, 0], uL: [-.06, 0, .1], uR: [-.06, 0, -.1], fL: [-.25, 0, 0], fR: [-.25, 0, 0] } },
  /* joint limits (radians, delta from the rest pose, per Euler axis): the scythe chain stacks three bones about x and the neck / head see choreography plus gaze, so the sum is clamped to what the skin weights can carry cleanly */
  limits: (() => { const o = {}; ['L', 'R'].forEach(S => { o['sy' + S] = [[-.5, .6], [-.15, .15], [-.4, .4]]; o['sz' + S] = [[-.45, .5], [-.1, .1], [-.15, .15]]; o['sw' + S] = [[-.5, .6], [-.15, .15], [-.15, .15]]; }); o.neck = [[-.3, .3], [-.4, .4], [-.2, .2]]; o.head = [[-.35, .4], [-.6, .6], [-.25, .25]]; return o; })() };

  /* ===== first-pass archetypes (refined when their turnaround sheets arrive) ===== */
  /* WHITE PAWN · Sporeling Scout: a small bio-suited scout under a glowing fungal cowl with hanging tendrils, a pulse-dart sidearm */
  ARCH['white:pawn'] = { H: 1.0, style: 'gunner', loco: 'walk', build(k) {
    const u = k.u, P = k.P, o = { leg: .52, th: .23, sh: .19, hipW: .075, shW: .13, shY: .055, ua: .16, fa: .13, sp: .08, ch: .12, nk: .12, hd: .055 };
    humanoid(k, o); legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .055, tr1: .045, kr: .036, sr0: .04, sr1: .032, footL: .12, footW: .055, thighCol: P.suit, kneeCol: P.iv });
    k.b('hips', G.sph(u(.08), 12, 10), P.suit, [0, 0, 0], 0, [1, .8, .85]); k.b('hips', G.box(u(.15), u(.03), u(.1)), P.iv, [0, u(.03), 0]); k.g('hips', G.sph(u(.012), 8, 6), P.mint, 2.4, [0, u(.03), u(.05)]);
    k.b('spine', G.sph(u(.075), 12, 10), P.suit, [0, u(.05), 0], 0, [1, 1, .85]);
    k.b('chest', G.sph(u(.09), 14, 10), P.iv, [0, u(.05), 0], 0, [1, .95, .85]); k.g('chest', G.sph(u(.018), 10, 8), P.core, 2.8, [0, u(.06), u(.075)]); [1, -1].forEach(s => { strip(k, 'chest', u(.007), u(.06), P.mint, 1.8, [s * u(.04), u(.04), u(.07)], [0, 0, s * .4]); k.b('chest', G.cyl(u(.025), u(.03), u(.12), 8), P.iv, [s * u(.035), u(.05), -u(.08)]); k.g('chest', G.cyl(u(.012), u(.012), u(.1), 8), P.mint, 2, [s * u(.035), u(.05), -u(.1)]); });
    k.b('head', G.sph(u(.06), 14, 12), P.suitD, [0, u(.04), u(.01)], 0, [.9, 1, .95]); k.g('head', G.box(u(.07), u(.018), u(.01)), P.core, 3, [0, u(.045), u(.065)]);
    // the fungal cowl: a cap with glowing gills, spots and tendrils
    k.b('head', G.sph(u(.11), 18, 8, 0, TAU, 0, PI * .5), P.iv, [0, u(.06), -u(.005)], 0, [1, .7, 1]); k.g('head', G.cyl(u(.105), u(.075), u(.02), 18, true), P.mint, 1.8, [0, u(.055), -u(.005)]);
    for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .3; k.g('head', G.sph(u(.012), 6, 5), P.core, 2.6, [Math.cos(a) * u(.06), u(.12), Math.sin(a) * u(.06)]); }
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + .5; if (Math.sin(a) > .6) continue; k.g('head', G.tube([[Math.cos(a) * u(.095), u(.055), Math.sin(a) * u(.095)], [Math.cos(a) * u(.1), u(.0), Math.sin(a) * u(.1)], [Math.cos(a) * u(.09), -u(.06), Math.sin(a) * u(.09)]], u(.006), 8, 4, .3), P.mint, 1.7); }
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; k.b('u' + S, G.sph(u(.042), 10, 8), P.iv, [s * u(.01), 0, 0]); limb(k, 'u' + S, u(.15), u(.03), u(.027), P.suit); joint(k, 'f' + S, u(.028), P.iv); limb(k, 'f' + S, u(.13), u(.03), u(.034), P.iv); k.b('h' + S, G.sph(u(.028), 8, 6), P.suitD, [0, -u(.02), 0]); });
    k.bone('wR', 'hR', 0, -u(.03), u(.01)); k.b('wR', G.box(u(.03), u(.05), u(.03)), P.suitD, [0, 0, 0]); k.b('wR', G.cyl(u(.02), u(.024), u(.13), 10), P.iv, [0, u(.0), u(.07)], [PI / 2, 0, 0]); k.g('wR', G.tor(u(.022), u(.005), 4, 14), P.core, 2.6, [0, 0, u(.12)]); k.g('wR', G.box(u(.006), u(.006), u(.08)), P.mint, 2.4, [0, u(.024), u(.07)]);
    k.ref('blade', 'wR', [0, 0, u(.02)], [0, -PI / 2, 0], u(.12)); k.ref('tip', 'wR', [0, 0, u(.14)]);
  } };
  /* WHITE ROOK · Monolith Warden: living-stone golem, massive ivory slabs, cyan / mint gravity rings orbiting the body, crystal spires on its back */
  /* Rocket thrusters (both Rooks): a nozzle bone per jet whose Y scale is the flame length, driven by a.cThr (0..1) in update(); each flame is a faction-coloured cone around a white-hot core,
     pointing along the bone's -Y. `rx` swings the jet: 0 = straight down, ~1.7 = backwards. They are kept props, so they survive when a sculpt replaces the body. */
  function flame(k, name, parent, x, y, z, rx, col, r, len) {
    const u = k.u, P = k.P; k.bone(name, parent, x, y, z, rx, 0, 0);
    k.g(name, G.cone(u(r), u(len), 8), col, 2.2, [0, -u(len) / 2, 0], [PI, 0, 0]); k.g(name, G.cone(u(r * .5), u(len * .62), 6), P.core, 3.4, [0, -u(len) * .31, 0], [PI, 0, 0]); k.g(name, G.cone(u(r * 1.5), u(len * .3), 8), col, 1.4, [0, -u(len) * .15, 0], [PI, 0, 0]);
  }
  const ROOK_FLY = { cast: { uL: [-1.5, 0, .1], uR: [-1.5, 0, -.1], fL: [-.12, 0, 0], fR: [-.12, 0, 0], chest: [.12, 0, 0], head: [-.12, 0, 0], tL: [.3, 0, 0], tR: [.3, 0, 0], kL: [.5, 0, 0], kR: [.5, 0, 0] } };   // both open palms thrust forward, legs trailing together (the same on both sides: no kick)

  // Kings (both): the scepter aims at the victim on cast (right arm out, wR swings the staff from hanging to pointing along the arm) and both hands close on the squeeze (strike): the King bends over the crush
  const KING_PO = {
    ready: { uR: [-.25, 0, -.08], fR: [-.2, 0, 0], uL: [-.2, 0, .1], fL: [-.15, 0, 0], head: [-.06, 0, 0] },
    wind: { uR: [-.7, 0, -.1], fR: [-.35, 0, 0], wR: [1.2, 0, 0], uL: [-.55, 0, .35], fL: [-.4, 0, 0], chest: [-.12, 0, 0], head: [-.15, 0, 0] },
    cast: { uR: [-1.2, 0, -.12], fR: [-.2, 0, 0], wR: [2.4, 0, 0], uL: [-.85, 0, .4], fL: [-.45, 0, 0], chest: [-.1, 0, 0], head: [-.12, 0, 0] },
    strike: { uR: [-1.05, 0, -.05], fR: [-.5, 0, 0], wR: [2.2, 0, 0], uL: [-1.0, 0, -.1], fL: [-.95, 0, 0], chest: [.3, 0, 0], spine: [.14, 0, 0], head: [.22, 0, 0] }
  };
  // The two Kings are posed from their sculpts: the sculpt's stance is the REST pose (right forearm forward, fist round the scepter; left arm hanging), idle is therefore zero and every other pose is the old
  // absolute arm pose (STYLE.polearm idle + KING_PO delta) minus that rest. Bone angles are Euler x (negative = forward), y, z (outward = +z on L, -z on R).
  const kingStyle = rest => {
    const T0 = merge(STYLE.polearm, KING_PO), idle = T0.idle, arm = Object.keys(rest), out = {};
    Object.keys(T0).forEach(p => { out[p] = Object.assign({}, T0[p]); if (p === 'idle') { arm.forEach(b => { out[p][b] = [0, 0, 0]; }); return; }
      arm.forEach(b => { const a = idle[b] || [0, 0, 0], d = T0[p][b] || [0, 0, 0]; out[p][b] = [a[0] + d[0] - rest[b][0], a[1] + d[1] - rest[b][1], a[2] + d[2] - rest[b][2]]; }); });
    return out;
  };
  ARCH['white:rook'] = { H: 1.45, style: 'brawler', loco: 'stomp', legsLock: true, rimS: .45, specS: 0, inkS: 1, tint: [.86, .95, 1.02], suitCol: '#33485f', poses: ROOK_FLY, flames: ['flmBL', 'flmBR', 'flmDL', 'flmDR'], keep: ['flmBL', 'flmBR', 'flmDL', 'flmDR', 'ringS0', 'ringS1', 'ringW', 'ringF0', 'ringF1', 'ringK0', 'ringK1'], build(k) {
    const u = k.u, P = k.P, o = { leg: .5235, th: .2414, sh: .2103, hipW: .138, shW: .141, shY: .145, ua: .152, fa: .2, sp: .083, ch: .083, nk: .186, hd: .03 };      // fitted to the sheet (H 1.45 with the head spikes): hip joint .73, knee .38, ankle .075, chest 1.0, shoulder (.205, 1.21), elbow .99, wrist .70
    humanoid(k, o);
    ['L', 'R'].forEach(S => { const s = S === 'L' ? 1 : -1; k.by['u' + S].rotation.set(0, 0, s * .22); k.by['f' + S].rotation.set(0, 0, s * .1); });      // the sculpt's arms hang a little away from the body: that is the REST pose legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .075, tr1: .065, kr: .055, sr0: .065, sr1: .06, footL: .16, footW: .09, thighCol: P.ivS, kneeCol: P.suitD });
    k.b('hips', G.ico(u(.11), 1), P.ivS, [0, 0, 0], 0, [1.2, .7, .9]);
    k.b('spine', G.ico(u(.11), 1), P.iv, [0, u(.06), 0], 0, [1.15, .9, .9]); k.g('spine', G.tube([[-u(.05), u(.02), u(.09)], [u(.0), u(.06), u(.1)], [u(.04), u(.1), u(.09)]], u(.006), 8, 4, .5), P.mint, 2.4);
    k.b('chest', G.ico(u(.16), 1), P.iv, [0, u(.08), 0], 0, [1.25, .95, .85]); k.g('chest', G.ico(u(.035), 0), P.core, 3, [0, u(.09), u(.13)]);
    [1, -1].forEach(s => { k.b('chest', G.box(u(.13), u(.1), u(.13)), P.iv, [s * u(.16), u(.15), 0], [0, 0, s * .25]); k.g('chest', G.box(u(.008), u(.08), u(.004)), P.core, 2, [s * u(.08), u(.07), u(.13)], [0, 0, s * .4]); });
    [[0, .2, 1.8], [-.07, .17, 1.3], [.07, .17, 1.3], [-.13, .14, .9], [.13, .14, .9]].forEach(([x, y, L]) => k.g('chest', G.oct(u(.03)), x ? P.mint : P.core, 2.6, [u(x), u(y), -u(.12)], [-.35, 0, -x * 3], [.6, L * 1.8, .6]));
    k.b('head', G.box(u(.1), u(.08), u(.1)), P.ivS, [0, u(.03), u(.03)], [.1, .785 * 0, 0]); k.g('head', G.box(u(.07), u(.012), u(.01)), P.core, 3.2, [0, u(.035), u(.082)]);
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; limb(k, 'u' + S, u(.17), u(.06), u(.05), P.ivS); joint(k, 'f' + S, u(.05), P.suitD); limb(k, 'f' + S, u(.16), u(.06), u(.075), P.iv); k.b('h' + S, G.ico(u(.075), 0), P.iv, [0, -u(.05), 0]); strip(k, 'f' + S, u(.01), u(.1), P.core, 2.2, [s * u(.06), -u(.08), 0]); });
    // the seven gravity rings of the sheet: thin mint hoops with a stone node, round each shoulder, the waist, both forearms and both shins (spun slowly, kept as props)
    [['ringS0', 'uL', 0, .07], ['ringS1', 'uR', 0, .07], ['ringW', 'spine', .0, .15], ['ringF0', 'fL', -.15, .095], ['ringF1', 'fR', -.15, .095], ['ringK0', 'kL', -.09, .11], ['ringK1', 'kR', -.09, .11]].forEach(([nm, par, dy, r], i) => {
      k.bone(nm, par, 0, u(dy), 0); k.g(nm, G.tor(u(r), u(.006), 4, 40), i % 3 ? P.mint : P.core, 2.4, 0, [PI / 2, 0, 0]); k.g(nm, G.ico(u(.014), 0), P.ivS, 1.0, [u(r), 0, 0]); k.spin(nm, 'y', (i % 2 ? -1 : 1) * (.7 + i * .06));
    });
    flame(k, 'flmBL', 'aL', 0, -u(.03), -u(.02), .12, P.mint, .035, .42); flame(k, 'flmBR', 'aR', 0, -u(.03), -u(.02), .12, P.mint, .035, .42);
    flame(k, 'flmDL', 'chest', u(.09), u(.1), -u(.2), 1.75, P.mint, .035, .4); flame(k, 'flmDR', 'chest', -u(.09), u(.1), -u(.2), 1.75, P.mint, .035, .4);
    k.ref('palmL', 'hL', [0, -u(.08), 0]); k.ref('palmR', 'hR', [0, -u(.08), 0]);
    k.ref('blade', 'hR', [0, -u(.06), 0], [0, 0, -PI / 2], u(.08)); k.ref('tip', 'hR', [0, -u(.1), 0]);
  } };
  /* WHITE BISHOP · Mycelial Oracle: a levitating botanist in flowing robes, branching bioluminescent antlers, spore-prism orbs orbiting the hands */
  ARCH['white:bishop'] = { H: 1.68, style: 'caster', loco: 'hover', rimS: .4, specS: 0, inkS: .55, tint: [.92, 1.0, 1.06], tintAll: true, suitCol: '#a9bccc', kcol: { 2: '#e8eef8' }, hoverH: .115, hoverAmp: .024, sway: .018, keep: ['orb0', 'orb1', 'orb2', 'orb3'], orbs: { bones: ['orb0', 'orb1', 'orb2', 'orb3'], r: .2, y: .37, dy: .05, w: .8, zk: .6 }, build(k) {
    const u = k.u, P = k.P, o = { leg: .536, th: .24, sh: .24, hipW: .05, shW: .118, shY: .093, ua: .127, fa: .095, sp: .08, ch: .087, nk: .131, hd: .06 };      // fitted to the sheet (full height 1.8 with the antlers): hips .90 m, shoulder (.20, 1.34), elbow (.22, 1.12), wrist (.34, 1.23)
    humanoid(k, o);
    ['L', 'R'].forEach(S => { const s = S === 'L' ? 1 : -1; k.by['u' + S].rotation.set(0, 0, s * .11); k.by['f' + S].rotation.set(0, 0, s * 2.18); k.by['h' + S].rotation.set(0, 0, s * .47); });      // the sculpt's raised-hand stance is the REST pose: sleeves hang from the elbows, forearms rise, hands open beside the head
    ['L', 'R'].forEach(S => { limb(k, 't' + S, u(.22), u(.045), u(.035), P.suit); limb(k, 'k' + S, u(.2), u(.033), u(.026), P.suit); k.b('a' + S, G.cone(u(.03), u(.06), 8), P.iv, [0, -u(.02), u(.02)], [PI / 2, 0, 0]); });
    k.b('hips', G.lathe([[u(.07), u(.05)], [u(.1), u(-.1)], [u(.15), u(-.3)], [u(.19), u(-.45)], [u(.16), u(-.47)]], 20), P.iv, 0, 0, [1, 1, .85]);
    k.g('hips', G.tor(u(.185), u(.006), 4, 32), P.mint, 2, [0, -u(.44), 0], [PI / 2, 0, 0], [1, .85, 1]); k.b('hips', G.lathe([[u(.06), u(.05)], [u(.09), u(-.1)], [u(.13), u(-.3)], [u(.165), u(-.43)]], 20), P.suit, [0, 0, u(.015)], 0, [1.02, 1, .9]);
    for (let i = 0; i < 3; i++) k.g('hips', G.box(u(.008), u(.12), u(.004)), P.core, 1.8, [u(-.04 + i * .04), -u(.2 - i * .02), u(.12)], [-.3, 0, 0]);
    k.b('spine', G.lathe([[u(.06), 0], [u(.052), u(.06)], [u(.065), u(.13)]]), P.iv, 0, 0, [1, 1, .8]); k.b('chest', G.lathe([[u(.065), 0], [u(.075), u(.06)], [u(.072), u(.12)], [u(.04), u(.145)], [0, u(.15)]]), P.iv, 0, 0, [1, 1, .78]);
    k.g('chest', G.sph(u(.015), 10, 8), P.core, 3, [0, u(.08), u(.06)]); k.b('chest', G.tor(u(.09), u(.02), 6, 20), P.suit, [0, u(.13), 0], [PI / 2, 0, 0], [1, .85, 1]);
    k.b('head', G.sph(u(.05), 14, 12), P.skin, [0, u(.045), u(.004)], 0, [.85, 1, .92]); k.b('head', G.sph(u(.062), 14, 10, 0, TAU, 0, PI * .62), P.suit, [0, u(.045), -u(.01)]); k.g('head', G.box(u(.05), u(.008), u(.008)), P.core, 2.8, [0, u(.05), u(.045)]);
    [1, -1].forEach(s => { k.g('head', G.tube([[s * u(.04), u(.08), 0], [s * u(.07), u(.13), -u(.01)], [s * u(.08), u(.2), -u(.02)], [s * u(.11), u(.25), -u(.02)]], u(.007), 12, 5, .3), P.mint, 1.9); k.g('head', G.tube([[s * u(.07), u(.14), -u(.01)], [s * u(.11), u(.16), 0], [s * u(.14), u(.2), u(.01)]], u(.005), 8, 4, .3), P.mint, 1.9); k.g('head', G.tube([[s * u(.08), u(.2), -u(.02)], [s * u(.06), u(.24), -u(.02)], [s * u(.06), u(.28), -u(.03)]], u(.004), 8, 4, .3), P.core, 2.2); [[.11, .25], [.14, .2], [.06, .28]].forEach(([x, y]) => k.g('head', G.sph(u(.009), 6, 5), P.core, 3, [s * u(x), u(y), -u(.02)])); });
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; k.b('u' + S, G.sph(u(.038), 10, 8), P.iv, [s * u(.01), 0, 0]); k.b('u' + S, G.cyl(u(.03), u(.05), u(.127), 10), P.iv, [0, -u(.064), 0]); k.b('f' + S, G.cyl(u(.03), u(.05), u(.095), 10, true), P.iv, [0, -u(.048), 0]); k.b('h' + S, G.sph(u(.02), 8, 6), P.skin, [0, -u(.01), 0]); });
    clothChain(k, 'cape', 'chest', 4, [0, u(.13), -u(.05)], u(.14), (nm, i) => { k.b(nm, G.panel(u(.2 + i * .035), u(.15), u(.01), .55 + i * .1), P.iv, [0, -u(.07), 0]); if (i === 3) for (let j = 0; j < 4; j++) k.b(nm, G.cone(u(.03), u(.12), 3), P.iv, [u(-.08 + j * .055), -u(.17), 0], [PI, 0, 0], [1, 1, .15]); }, { amp: .15, drag: .45, rx: .08, bend: .05 });      // the robe's trailing hem (also takes the sculpt's sleeve and skirt weights)
    // four spore-prism orbs (faceted pale-cyan crystals, the sheet's arc above the shoulders and hands), each on its own bone so they orbit, converge and whirl independently of the body
    [0, 1, 2, 3].forEach(i => { const nm = 'orb' + i, a = i / 4 * TAU; k.bone(nm, 'hips', Math.cos(a) * u(.21), u(.37) + (i & 2 ? u(.05) : -u(.05)), Math.sin(a) * u(.21)); k.g(nm, G.ico(u(.03)), P.mint, 1.0, 0, [.5, .3, 0]); k.spin(nm, 'y', i % 2 ? 1.6 : -1.3); k.halo(nm, [0, 0, 0], P.core, u(.07)); });
    k.ref('blade', 'hR', [0, -u(.02), 0], [0, 0, -PI / 2], u(.06)); k.ref('tip', 'hR', [0, -u(.05), u(.03)]);
  }, poses: {
    idle: {},
    // the caster works the orbs with ONE hand (the right): the arm lifts and points at the victim, the torso stays upright and every other bone of the shared caster table is zeroed (the tables merge per bone)
    ready: { uL: [0, 0, 0], uR: [-.25, 0, -.05], fL: [0, 0, 0], fR: [-.12, 0, .05], chest: [0, 0, 0], head: [-.04, 0, 0] },
    wind: { uL: [0, 0, 0], uR: [-.75, 0, -.2], fL: [0, 0, 0], fR: [-.25, 0, .3], chest: [0, 0, 0], spine: [0, 0, 0], head: [-.05, 0, 0] },
    strike: { uL: [0, 0, 0], uR: [-1.3, 0, -.1], fL: [0, 0, 0], fR: [-.3, 0, .7], chest: [.03, 0, 0], spine: [0, 0, 0], head: [0, 0, 0] },
    cast: { uL: [0, 0, 0], uR: [-1.15, 0, -.15], fL: [0, 0, 0], fR: [-.5, 0, .5], chest: [0, 0, 0], head: [-.04, 0, 0] },
    alt: { uL: [0, 0, 0], uR: [-.4, 0, -.1] },
    hit: { spine: [-.18, 0, 0], chest: [-.32, 0, .08], neck: [-.12, 0, 0], head: [-.32, .2, 0], uL: [-.3, 0, .3], uR: [-.3, 0, -.3], fL: [-.5, 0, 0], fR: [-.5, 0, 0] }
  } };
  /* WHITE KING · Chronos Regent: cyber-monastic vestments, a floating astrolabe halo, a cosmic staff crowned with a star */
  const WK_REST = { uR: [-.05, 0, -.15], fR: [-.12, 0, .23], wR: [.17, 0, 0], uL: [0, 0, .15], fL: [-.1, 0, -.23] };      // the sculpt's arms hang (side and back views of the sheet); the right hand holds the staff upright
  STYLE.kingW = kingStyle(WK_REST);
  ARCH['white:king'] = { H: 1.72, style: 'kingW', loco: 'hover', hoverH: .13, hoverAmp: .022, sway: .012, kcol: { 4: '#6f9cf0' }, rimS: .4, specS: 0, inkS: .55, tint: [.92, 1.0, 1.06], tintAll: true, suitCol: '#a9bccc', keep: ['wR', 'astro'], build(k) {
    const u = k.u, P = k.P, o = { leg: .57, th: .256, sh: .244, hipW: .064, shW: .145, shY: .093, ua: .19, fa: .15, sp: .07, ch: .10, nk: .163, hd: .04 };      // fitted to the sculpt (full height 1.92): hips .98, knee .52, ankle .10, shoulder 1.43, elbow 1.10, wrist .84
    humanoid(k, o); Object.keys(WK_REST).forEach(n => { if (k.by[n]) k.by[n].rotation.set(...WK_REST[n]); });
    legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .055, tr1: .04, kr: .032, sr0: .036, sr1: .028, footL: .11, footW: .05, kneeCol: P.suit });
    k.b('hips', G.lathe([[u(.07), u(.06)], [u(.09), u(-.05)], [u(.13), u(-.25)], [u(.155), u(-.4)], [u(.14), u(-.42)]], 20), P.iv, 0, 0, [1, 1, .8]); k.b('hips', G.box(u(.06), u(.42), u(.02)), P.suit, [0, -u(.16), u(.11)], [-.2, 0, 0]);
    k.g('hips', G.box(u(.008), u(.36), u(.004)), P.core, 2, [0, -u(.16), u(.122)], [-.2, 0, 0]); k.b('hips', G.tor(u(.08), u(.014), 6, 24), P.gold, [0, u(.05), 0], [PI / 2, 0, 0], [1, .8, 1]);
    k.b('spine', G.lathe([[u(.065), 0], [u(.06), u(.06)], [u(.072), u(.13)]]), P.iv, 0, 0, [1, 1, .8]);
    k.b('chest', G.lathe([[u(.07), 0], [u(.085), u(.06)], [u(.09), u(.11)], [u(.05), u(.155)], [0, u(.16)]]), P.iv, 0, 0, [1, 1, .76]); k.b('chest', G.box(u(.05), u(.16), u(.02)), P.suit, [0, u(.07), u(.07)]); k.g('chest', G.oct(u(.02)), P.core, 3, [0, u(.1), u(.085)], 0, [1, 1.4, .6]);
    [1, -1].forEach(s => { k.b('chest', G.box(u(.09), u(.035), u(.13)), P.iv, [s * u(.09), u(.15), 0], [0, 0, s * .3]); k.b('chest', G.box(u(.09), u(.012), u(.13)), P.gold, [s * u(.1), u(.13), 0], [0, 0, s * .3]); });
    k.b('head', G.sph(u(.05), 14, 12), P.skin, [0, u(.045), u(.004)], 0, [.85, 1, .92]); k.b('head', G.sph(u(.062), 16, 12, 0, TAU, 0, PI * .6), P.iv, [0, u(.045), -u(.012)]); k.g('head', G.box(u(.06), u(.01), u(.008)), P.core, 2.8, [0, u(.052), u(.046)]);
    k.b('head', G.cyl(u(.045), u(.055), u(.03), 8), P.gold, [0, u(.1), 0]); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; k.g('head', G.cone(u(.008), u(.03), 4), P.core, 2.6, [Math.sin(a) * u(.048), u(.125), Math.cos(a) * u(.048)]); }
    clothChain(k, 'cape', 'chest', 4, [0, u(.12), -u(.10)], u(.19), (nm, i) => k.b(nm, G.panel(u(.22 + i * .04), u(.17), u(.012), .55 + i * .1), i ? P.iv : P.ivS, [0, -u(.08), 0]), { amp: .12, drag: .4, rx: .12, bend: .05 });
    k.bone('astro', 'head', 0, u(.05), -u(.1)); k.g('astro', G.tor(u(.15), u(.006), 4, 48), P.gold, 2, 0, [0, 0, 0]); k.g('astro', G.tor(u(.12), u(.005), 4, 40), P.core, 2.6, 0, [0, PI / 2, 0]); k.g('astro', G.tor(u(.1), u(.004), 4, 40), P.mint, 2.4, 0, [PI / 2, .5, 0]); k.g('astro', G.sph(u(.02), 8, 6), P.core, 3.2); k.spin('astro', 'z', .35);
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; limb(k, 'u' + S, u(.16), u(.03), u(.026), P.iv); k.b('u' + S, G.sph(u(.04), 10, 8), P.gold, [s * u(.01), u(.01), 0]); joint(k, 'f' + S, u(.025), P.suit); k.b('f' + S, G.cyl(u(.03), u(.055), u(.14), 10, true), P.iv, [0, -u(.07), 0]); k.b('h' + S, G.box(u(.035), u(.045), u(.022)), P.suitD, [0, -u(.02), 0]); });
    k.bone('wR', 'hR', 0, -u(.025), u(.005)); k.by.wR.rotation.set(...WK_REST.wR); k.b('wR', G.cyl(u(.011), u(.011), u(1.15), 8), P.gold, [0, u(.12), 0]); k.b('wR', G.tor(u(.04), u(.006), 6, 24), P.gold, [0, u(.72), 0]); k.g('wR', G.tor(u(.055), u(.004), 4, 24), P.core, 2.4, [0, u(.72), 0], [PI / 2, 0, 0]); k.g('wR', G.oct(u(.03)), P.core, 3.2, [0, u(.72), 0], 0, [1, 1.4, 1]); k.b('wR', G.cone(u(.012), u(.05), 6), P.gold, [0, -u(.46), 0], [PI, 0, 0]);
    k.ref('blade', 'wR', [0, u(.6), 0], [0, 0, PI / 2], u(.15)); k.ref('tip', 'wR', [0, u(.72), 0]); k.halo('wR', [0, u(.72), 0], P.core, u(.16));
  } };
  /* BLACK PAWN · Void Mite: a four-eyed chitinous skitterer with plasma mandibles on six segmented legs */
  ARCH['black:pawn'] = { H: .78, style: 'mite', loco: 'skitter', build(k) {
    const u = k.u, P = k.P;
    // skeleton fitted to the sculpt (metres, +z forward, full height .78 with the dorsal spikes): abdomen / thorax / head along the spine, three leg pairs of three bones (root, knee, foot)
    k.bone('hips', null, 0, .46, -.14); k.bone('chest', 'hips', 0, .03, .26); k.bone('head', 'chest', 0, -.06, .24); k.bone('jawL', 'head', .04, -.10, .14); k.bone('jawR', 'head', -.04, -.10, .14);
    k.b('hips', G.sph(u(.17), 14, 10), P.iv, [0, u(.02), -u(.06)], 0, [1, .75, 1.3]); for (let i = 0; i < 4; i++) k.b('hips', G.tor(u(.16 - i * .025), u(.02), 5, 16, PI), P.ivS, [0, u(.03), -u(.12 + i * .05)], [0, PI / 2, 0], [1, 1, .9]);
    for (let i = 0; i < 4; i++) k.g('hips', G.box(u(.12 - i * .02), u(.006), u(.006)), P.core, 2.2, [0, u(.135 - i * .01), -u(.08 - i * .06)]);
    k.b('chest', G.sph(u(.11), 12, 8), P.iv, [0, 0, 0], 0, [1, .8, 1]); k.g('chest', G.sph(u(.025), 8, 6), P.mint, 2.8, [0, u(.08), 0]);
    k.b('head', G.sph(u(.1), 12, 10), P.iv, [0, 0, u(.02)], 0, [1.05, .8, 1]); [[.04, .04], [-.04, .04], [.065, .0], [-.065, .0]].forEach(([x, y], i) => k.g('head', G.sph(u(i < 2 ? .022 : .016), 8, 6), P.core, 3.4, [u(x), u(y), u(.09)]));
    k.b('head', G.cone(u(.03), u(.08), 4), P.iv, [0, u(.07), -u(.01)], [-.5, 0, 0], [1.4, 1, .5]);
    [1, -1].forEach(s => { const S = s > 0 ? 'L' : 'R'; k.b('jaw' + S, G.tube([[0, 0, 0], [s * u(.03), -u(.02), u(.06)], [-s * u(.01), -u(.03), u(.12)]], u(.016), 8, 5, .2), P.iv); k.g('jaw' + S, G.tube([[0, -u(.005), u(.04)], [s * u(.024), -u(.02), u(.07)], [-s * u(.008), -u(.03), u(.11)]], u(.007), 8, 4, .3), P.core, 3); });
    const WP = { chest: [0, .49, .12], hips: [0, .46, -.14] };      // world positions of the leg parents
    const LEG = [['1', 'chest', [.23, .40, .17], [.31, .29, .17], [.16, .02, .46]], ['2', 'chest', [.32, .39, -.04], [.31, .27, -.03], [.39, .02, .03]], ['3', 'hips', [.23, .38, -.17], [.23, .17, -.245], [.34, .02, -.24]]];
    LEG.forEach(([n, par, r, kn, ft]) => [1, -1].forEach(s => { const S = s > 0 ? 'L' : 'R', a = 'lg' + n + S, b = 'lk' + n + S, c = 'lf' + n + S, pw = WP[par], d = (p, q) => [s * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]];
      k.bone(a, par, s * r[0] - 0, r[1] - pw[1], r[2] - pw[2]); k.bone(b, a, ...d(kn, r).map((v, i) => i === 0 ? v : v)); k.bone(c, b, ...d(ft, kn));
      k.b(a, G.cyl(u(.02), u(.028), u(.17), 6), P.iv, [0, -u(.085), 0]); joint(k, b, u(.026), P.ivS); k.g(b, G.sph(u(.01), 6, 4), P.core, 2.6, [0, 0, u(.02)]); k.b(b, G.cone(u(.022), u(.24), 6), P.iv, [0, -u(.11), 0], [PI, 0, 0]); }));
    k.ref('blade', 'jawR', [0, -u(.02), u(.06)], [0, -PI / 2, 0], u(.07)); k.ref('tip', 'head', [0, -.09, .2]);
  },
  poses: {
    idle: {}, ready: { chest: [.15, 0, 0], head: [.1, 0, 0], jawL: [0, .4, 0], jawR: [0, -.4, 0] }, wind: { chest: [-.35, 0, 0], head: [-.3, 0, 0], jawL: [0, .7, 0], jawR: [0, -.7, 0], lg1L: [0, 0, -.6], lg1R: [0, 0, .6] },
    strike: { chest: [.4, 0, 0], head: [.35, 0, 0], jawL: [0, -.35, 0], jawR: [0, .35, 0] }, cast: { head: [-.4, 0, 0] }, alt: {}, hit: { chest: [-.4, 0, .2], head: [-.4, 0, 0] }
  } };
  /* BLACK ROOK · Singularity Juggernaut: an obsidian exo-mech with a micro black hole in its chest (accretion ring), exhaust vents, hydraulic fists */
  ARCH['black:rook'] = { H: 1.5, style: 'brawler', loco: 'stomp', legsLock: true, poses: ROOK_FLY, flames: ['flmBL', 'flmBR', 'flmDL', 'flmDR'], keep: ['flmBL', 'flmBR', 'flmDL', 'flmDR', 'ringCore'], build(k) {
    const u = k.u, P = k.P, o = { leg: .52, th: .2267, sh: .2133, hipW: .113, shW: .173, shY: .153, ua: .175, fa: .1887, sp: .08, ch: .08, nk: .187, hd: .03 };      // fitted to the sheet (H 1.5 with the vents): hip joint .75, knee .41, ankle .09, chest 1.02, shoulder (.26, 1.25), elbow (.34, 1.0), wrist (.38, .72)
    humanoid(k, o);
    ['L', 'R'].forEach(S => { const s = S === 'L' ? 1 : -1; k.by['u' + S].rotation.set(0, 0, s * .31); k.by['f' + S].rotation.set(0, 0, -s * .17); });      // the gauntlets hang away from the body: that is the REST pose legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .07, tr1: .06, kr: .055, sr0: .07, sr1: .065, footL: .17, footW: .1, kneeCol: P.suit });
    k.b('hips', G.box(u(.2), u(.09), u(.14)), P.iv, [0, 0, 0]); k.b('spine', G.cyl(u(.09), u(.1), u(.12), 8), P.suitD, [0, u(.05), 0]);
    k.b('chest', G.box(u(.32), u(.2), u(.2), .42), P.iv, [0, u(.09), 0]); k.b('chest', G.box(u(.28), u(.06), u(.22), .4), P.ivS, [0, u(.2), 0]);
    k.b('chest', G.cyl(u(.075), u(.075), u(.04), 18), P.ivS, [0, u(.09), u(.09)], [PI / 2, 0, 0]); k.b('chest', G.sph(u(.05), 14, 10), '#000000', [0, u(.09), u(.11)]);
    k.bone('ringCore', 'chest', 0, u(.09), u(.115)); k.g('ringCore', G.tor(u(.065), u(.008), 4, 32), P.core, 3, 0, [.2, 0, 0], [1, 1, .3]); k.g('ringCore', G.tor(u(.08), u(.004), 4, 32), P.mint, 2.6, 0, [-.3, .2, 0], [1, 1, .3]); k.spin('ringCore', 'z', 2.5); k.halo('ringCore', [0, 0, 0], P.core, u(.34));
    [1, -1].forEach(s => { k.b('chest', G.box(u(.12), u(.12), u(.14)), P.iv, [s * u(.2), u(.17), 0], [0, 0, s * .2]); for (let i = 0; i < 3; i++) { k.b('chest', G.cyl(u(.025), u(.03), u(.14), 8), P.ivS, [s * u(.06 + i * .0), u(.18), -u(.12 + i * .0)].map((v, q) => q === 0 ? s * u(.05 + i * .05) : v), [-.3, 0, 0]); k.g('chest', G.cyl(u(.017), u(.017), u(.02), 8), P.core, 2.6, [s * u(.05 + i * .05), u(.25), -u(.15)], [-.3, 0, 0]); } });
    k.b('head', G.box(u(.1), u(.07), u(.1)), P.iv, [0, u(.02), u(.04)]); k.g('head', G.box(u(.08), u(.01), u(.01)), P.core, 3.4, [0, u(.025), u(.092)]);
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; limb(k, 'u' + S, u(.17), u(.05), u(.045), P.suitD); joint(k, 'f' + S, u(.05), P.iv); k.b('f' + S, G.box(u(.12), u(.17), u(.12)), P.iv, [0, -u(.085), 0]); strip(k, 'f' + S, u(.01), u(.12), P.core, 2.4, [s * u(.062), -u(.085), 0]); k.b('h' + S, G.box(u(.11), u(.1), u(.1)), P.ivS, [0, -u(.06), 0]); });
    flame(k, 'flmBL', 'aL', 0, -u(.03), -u(.02), .12, P.core, .04, .45); flame(k, 'flmBR', 'aR', 0, -u(.03), -u(.02), .12, P.core, .04, .45);
    [1, -1].forEach(sd => { k.b('chest', G.cyl(u(.032), u(.04), u(.09), 10), P.ivS, [sd * u(.09), u(.12), -u(.15)], [-1.35, 0, 0]); });
    flame(k, 'flmDL', 'chest', u(.093), u(.28), -u(.15), 1.75, P.core, .04, .42); flame(k, 'flmDR', 'chest', -u(.093), u(.28), -u(.15), 1.75, P.core, .04, .42);
    k.ref('palmL', 'hL', [0, -u(.07), 0]); k.ref('palmR', 'hR', [0, -u(.07), 0]);
    k.ref('blade', 'hR', [0, -u(.08), 0], [0, 0, -PI / 2], u(.1)); k.ref('tip', 'ringCore', [0, 0, u(.02)]);
  } };
  /* BLACK BISHOP · Entropy Weaver (sheet 3): a tall, hooded void-priest levitating in a tattered cross-draped mantle, horned mitre with a glowing eye slit, magenta edge lines.
     The sculpt's A-pose (arms about 36 degrees off the body) is the REST pose; every pose is a delta from it. Two separate void orbs (a black core in a photon ring, kept procedural) circle
     the body at chest height while it floats, gather in on the wind-up and, on a capture, fly out and converge on the victim (cosmos_moves.js STRIKE.orbs drives a.cOrb / a.orbReach / a.orbY). */
  ARCH['black:bishop'] = { H: 1.7, style: 'caster', loco: 'hover', rimS: .55, hoverH: .115, hoverAmp: .024, sway: .018, kcol: { 3: '#4a1030' }, keep: ['orbA', 'orbB'], orbs: { bones: ['orbA', 'orbB'], r: .27, y: .29, w: 1.05 }, build(k) {
    const u = k.u, P = k.P, o = { leg: .462, th: .203, sh: .205, hipW: .045, shW: .11, shY: .07, ua: .152, fa: .118, sp: .1, ch: .136, nk: .146, hd: .05 };      // fitted to the sheet: hips .79 m, knee .41, ankle .06, shoulder (.18, 1.31), elbow (.34, 1.10), wrist (.47, .94)
    humanoid(k, o);
    ['L', 'R'].forEach(S => { const s = S === 'L' ? 1 : -1; k.by['u' + S].rotation.set(0, 0, s * .625); k.by['f' + S].rotation.set(0, 0, s * .08); k.by['h' + S].rotation.set(0, 0, s * .22); });
    ['L', 'R'].forEach(S => { limb(k, 't' + S, u(.203), u(.035), u(.028), P.iv); limb(k, 'k' + S, u(.19), u(.026), u(.018), P.iv); k.b('a' + S, G.cone(u(.018), u(.06), 5), P.iv, [0, -u(.02), 0], [PI, 0, 0]); });
    k.b('hips', G.lathe([[u(.06), u(.05)], [u(.08), u(-.1)], [u(.11), u(-.3)], [u(.15), u(-.43)]], 18), P.suitD, 0, 0, [1, 1, .85]); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; k.b('hips', G.cone(u(.03), u(.1), 3), P.suit, [Math.sin(a) * u(.14), -u(.46), Math.cos(a) * u(.12)], [PI, a, 0], [1, 1, .2]); }
    for (let i = 0; i < 4; i++) k.b('spine', G.cyl(u(.045 - i * .002), u(.04), u(.03), 8), i % 2 ? P.iv : P.ivS, [0, u(.015 + i * .03), 0]);
    k.b('chest', G.lathe([[u(.05), 0], [u(.07), u(.06)], [u(.07), u(.11)], [u(.04), u(.14)], [0, u(.15)]]), P.iv, 0, 0, [1, 1, .7]); for (let i = 0; i < 4; i++) k.g('chest', G.box(u(.06 - i * .01), u(.005), u(.005)), P.core, 1.8, [0, u(.03 + i * .03), u(.052)]);
    k.b('head', G.cone(u(.06), u(.2), 10), P.suitD, [0, u(.08), -u(.01)], [-.1, 0, 0]); k.b('head', G.sph(u(.04), 10, 8), '#000000', [0, u(.04), u(.02)]); k.g('head', G.box(u(.006), u(.11), u(.006)), P.core, 2.2, [0, u(.12), u(.052)], [-.1, 0, 0]);
    clothChain(k, 'cape', 'chest', 4, [0, u(.13), -u(.05)], u(.13), (nm, i) => { k.b(nm, G.panel(u(.2 + i * .03), u(.14), u(.01), .55 + i * .1), P.suit, [0, -u(.065), 0]); if (i === 3) for (let j = 0; j < 4; j++) k.b(nm, G.cone(u(.03), u(.12), 3), P.suit, [u(-.08 + j * .055), -u(.17), 0], [PI, 0, 0], [1, 1, .15]); }, { amp: .15, drag: .45, rx: .08, bend: .05 });
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; k.b('u' + S, G.sph(u(.035), 8, 6), P.iv, [s * u(.008), 0, 0]); limb(k, 'u' + S, u(.152), u(.024), u(.02), P.iv); joint(k, 'f' + S, u(.02), P.ivS); limb(k, 'f' + S, u(.118), u(.02), u(.016), P.iv); claws(k, 'h' + S, u(.03), P.iv, P.core, 4); });
    // the two void orbs: a black core in a thin photon ring (the sheet's black holes), each on its own bone so it orbits, gathers and strikes independently of the body
    [['orbA', 1], ['orbB', -1]].forEach(([nm, s]) => {
      k.bone(nm, 'hips', s * u(.27), u(.29), 0); k.b(nm, G.sph(u(.046), 14, 10), '#030106');
      k.g(nm, G.tor(u(.058), u(.0036), 4, 40), P.core, 1.9, 0, [PI / 2 + .35, 0, 0]); k.g(nm, G.tor(u(.074), u(.0024), 4, 44), P.mint, 1.6, 0, [PI / 2 - .5, .4, 0]);
      k.spin(nm, 'y', s * 2.2); k.halo(nm, [0, 0, 0], P.core, u(.13));
    });
    k.ref('blade', 'hR', [0, -u(.04), 0], [0, 0, -PI / 2], u(.08)); k.ref('tip', 'hR', [0, -u(.06), u(.02)]);
  }, poses: {
    idle: {},
    // one-handed: the right hand lifts and points, then thrusts at the victim; the torso stays upright and the left arm and spine are zeroed against the shared caster table
    ready: { uL: [0, 0, 0], uR: [-.3, 0, .1], fL: [0, 0, 0], fR: [-.4, 0, 0], chest: [0, 0, 0], head: [-.05, 0, 0] },
    wind: { uL: [0, 0, 0], uR: [-1.0, 0, .1], fL: [0, 0, 0], fR: [-.5, 0, 0], chest: [0, 0, 0], spine: [0, 0, 0], head: [-.06, 0, 0] },
    strike: { uL: [0, 0, 0], uR: [-1.35, 0, .05], fL: [0, 0, 0], fR: [-.15, 0, 0], chest: [.03, 0, 0], spine: [0, 0, 0], head: [0, 0, 0] },
    cast: { uL: [0, 0, 0], uR: [-1.2, 0, .1], fL: [0, 0, 0], fR: [-.3, 0, 0], chest: [0, 0, 0], head: [-.04, 0, 0] },
    alt: { uL: [0, 0, 0], uR: [-.6, 0, .1], fL: [0, 0, 0], fR: [-.4, 0, 0] },
    hit: { spine: [-.18, 0, 0], chest: [-.32, 0, .08], neck: [-.12, 0, 0], head: [-.32, .2, 0], uL: [-.3, 0, .3], uR: [-.3, 0, -.3], fL: [-.5, 0, 0], fR: [-.5, 0, 0] }
  } };
  /* BLACK KING · Oblivion Monarch: a crowned void entity, a nebula cape, an abyssal scepter with a magenta singularity */
  const BK_REST = { uR: [-.34, 0, -.08], fR: [-1.33, 0, 0], wR: [1.67, 0, 0], uL: [0, 0, .22], fL: [-.15, 0, -.4] };
  STYLE.kingB = kingStyle(BK_REST);
  ARCH['black:king'] = { H: 1.76, style: 'kingB', loco: 'hover', hoverH: .13, hoverAmp: .022, sway: .012, keep: ['wR'], build(k) {
    const u = k.u, P = k.P, o = { leg: .545, th: .25, sh: .227, hipW: .075, shW: .15, shY: .10, ua: .176, fa: .136, sp: .068, ch: .097, nk: .142, hd: .045 };      // fitted to the sculpt (full height 1.98): hips .96, knee .50, ankle .10, chest .. shoulder 1.43, elbow 1.12
    humanoid(k, o); Object.keys(BK_REST).forEach(n => { if (k.by[n]) k.by[n].rotation.set(...BK_REST[n]); });
    legs(k, { leg: o.leg, th: o.th, sh: o.sh, tr0: .056, tr1: .042, kr: .034, sr0: .038, sr1: .028, footL: .11, footW: .05, kneeCol: P.suit });
    k.b('hips', G.lathe([[u(.07), u(.06)], [u(.09), u(-.05)], [u(.12), u(-.22)], [u(.14), u(-.36)]], 18), P.iv, 0, 0, [1, 1, .8]); for (let i = 0; i < 6; i++) { const a = (i / 6 - .5) * 2.4; k.b('hips', G.cone(u(.03), u(.12), 3), P.iv, [Math.sin(a) * u(.13), -u(.4), Math.cos(a) * u(.1)], [PI, a, 0], [1, 1, .25]); }
    k.b('spine', G.lathe([[u(.065), 0], [u(.058), u(.06)], [u(.072), u(.13)]]), P.suitD, 0, 0, [1, 1, .8]);
    k.b('chest', G.lathe([[u(.07), 0], [u(.088), u(.06)], [u(.095), u(.11)], [u(.05), u(.155)], [0, u(.16)]]), P.iv, 0, 0, [1, 1, .76]); k.g('chest', G.oct(u(.022)), P.core, 3.2, [0, u(.09), u(.075)], 0, [1, 1.5, .6]); [1, -1].forEach(s => { strip(k, 'chest', u(.005), u(.1), P.mint, 2.2, [s * u(.04), u(.07), u(.065)], [0, 0, s * .5]); for (let i = 0; i < 3; i++) k.b('chest', G.cone(u(.02), u(.08 - i * .015), 4), P.iv, [s * u(.12 + i * .015), u(.16 - i * .01), (i - 1) * u(.03)], [0, 0, -s * (.4 + i * .3)]); });
    k.b('head', G.sph(u(.055), 14, 12), P.iv, [0, u(.045), 0], 0, [.9, 1.05, .95]); [1, -1].forEach(s => k.g('head', G.box(u(.022), u(.008), u(.006)), P.core, 3.4, [s * u(.02), u(.05), u(.05)], [0, s * .3, -s * .2]));
    for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; k.b('head', G.cone(u(.012), u(.07 + (i === 0 ? .06 : (i % 2) * .02)), 4), P.iv, [Math.sin(a) * u(.05), u(.1), Math.cos(a) * u(.05)], [Math.cos(a) * .25, 0, -Math.sin(a) * .25]); if (i % 2 === 0) k.g('head', G.oct(u(.008)), P.core, 3, [Math.sin(a) * u(.06), u(.15 + (i === 0 ? .05 : 0)), Math.cos(a) * u(.06)]); }
    k.b('head', G.tor(u(.055), u(.01), 6, 24), P.iv, [0, u(.09), 0], [PI / 2, 0, 0]);
    clothChain(k, 'cape', 'chest', 4, [0, u(.12), -u(.10)], u(.178), (nm, i) => { k.b(nm, G.panel(u(.26 + i * .04), u(.16), u(.012), .55 + i * .1), i % 2 ? P.suit : P.suitD, [0, -u(.075), 0]); for (let j = 0; j < 5; j++) k.g(nm, G.oct(u(.004 + (j % 3) * .002)), j % 2 ? '#ffffff' : (j % 3 ? P.mint : P.core), 2.4, [u(((j * 29 + i * 17) % 22 - 11) * .012), -u(.02 + (j * 7 % 12) * .011), (j % 2 ? 1 : -1) * u(.007)]); if (i === 3) for (let j = 0; j < 5; j++) k.b(nm, G.cone(u(.035), u(.1), 3), P.suitD, [u(-.12 + j * .06), -u(.18), 0], [PI, 0, 0], [1, 1, .15]); }, { amp: .12, drag: .4, rx: .1, bend: .05 });
    ['L', 'R'].forEach((S, j) => { const s = j ? -1 : 1; k.b('u' + S, G.sph(u(.048), 12, 8, 0, TAU, 0, PI * .6), P.iv, [s * u(.01), u(.01), 0], [0, 0, s * .3]); limb(k, 'u' + S, u(.16), u(.03), u(.026), P.iv); joint(k, 'f' + S, u(.026), P.suit); limb(k, 'f' + S, u(.14), u(.028), u(.032), P.iv); strip(k, 'f' + S, u(.005), u(.08), P.core, 2.2, [s * u(.024), -u(.07), u(.012)]); claws(k, 'h' + S, u(.035), P.iv, P.core, 4); });
    k.bone('wR', 'hR', 0, -u(.04), u(.005)); k.by.wR.rotation.set(...BK_REST.wR); k.b('wR', G.cyl(u(.012), u(.012), u(1.1), 8), P.ivS, [0, u(.12), 0]); k.b('wR', G.tube([[0, u(.62), 0], [u(.06), u(.7), 0], [u(.03), u(.8), 0], [-u(.04), u(.76), 0], [-u(.05), u(.66), 0]], u(.01), 14, 5, .4), P.iv);
    k.b('wR', G.sph(u(.035), 12, 10), '#000000', [0, u(.72), 0]); k.g('wR', G.tor(u(.05), u(.005), 4, 28), P.core, 3, [0, u(.72), 0], [PI / 2 + .3, 0, 0]); k.g('wR', G.tor(u(.06), u(.003), 4, 28), P.mint, 2.8, [0, u(.72), 0], [PI / 2 - .4, .3, 0]); k.b('wR', G.cone(u(.014), u(.06), 6), P.iv, [0, -u(.45), 0], [PI, 0, 0]);
    k.ref('blade', 'wR', [0, u(.6), 0], [0, 0, PI / 2], u(.15)); k.ref('tip', 'wR', [0, u(.72), 0]); k.halo('wR', [0, u(.72), 0], P.core, u(.16));
  } };
  STYLE.mite = { idle: {}, ready: {}, wind: {}, strike: {}, cast: {}, alt: {}, hit: {} };

  /* ======================================================= templates + instances ======================================================= */
  const POSES = ['idle', 'ready', 'wind', 'strike', 'cast', 'hit', 'alt'], CHN = [null, 'cReady', 'cWind', 'cStrike', 'cCast', 'cHit', 'cAlt'];
  const TPL = {};
  function template(type, team) {
    const key = team + ':' + type; if (TPL[key]) return TPL[key];
    DET = (mobile() ? .85 : 1.5) * (type === 'pawn' ? .78 : 1);   // pawns: eight a side, so they get the lightest build
    const A = ARCH[key], k = Kit(A.H, team); k.keep = A.keep; A.build(k); const tp = k.bake(); tp.A = A; tp.key = key;
    const nb = tp.defs.length, names = tp.defs.map(d => d.n), ix = n => names.indexOf(n), table = merge(STYLE[A.style] || STYLE.caster, A.poses);
    const buildP = tb => POSES.map(p => { const arr = new Float32Array(nb * 3), src = tb[p] || {}; Object.keys(src).forEach(b => { const i = ix(b); if (i >= 0) { arr[i * 3] = src[b][0]; arr[i * 3 + 1] = src[b][1]; arr[i * 3 + 2] = src[b][2]; } }); return arr; });
    tp.P = buildP(table);
    tp.rest = new Float32Array(nb * 3); tp.defs.forEach((d, i) => { tp.rest[i * 3] = d.r.x; tp.rest[i * 3 + 1] = d.r.y; tp.rest[i * 3 + 2] = d.r.z; });
    // levitating / gliding pieces (Kings, Queens, Bishops): the pelvis and legs hang and trail, they never stride or lunge, whatever a pose table or the gait asks for, so the lower body is clamped
    // around rest (hips lean / twist, thighs, knees, ankles); an ARCH's own `limits` win over these
    const HOVL = (A.loco === 'hover' || A.loco === 'glide') ? { hips: [[-.1, .1], [-.3, .3], [-.1, .1]], tL: [[-.24, .26], [-.2, .2], [-.2, .2]], tR: [[-.24, .26], [-.2, .2], [-.2, .2]], kL: [[-.05, .32], [-.1, .1], [-.1, .1]], kR: [[-.05, .32], [-.1, .1], [-.1, .1]], aL: [[-.2, .2], [-.1, .1], [-.1, .1]], aR: [[-.2, .2], [-.1, .1], [-.1, .1]] } : null, LIMS = Object.assign({}, HOVL, A.limits);
    tp.lim = (HOVL || A.limits) ? Object.keys(LIMS).map(n => ({ i: ix(n), r: LIMS[n] })).filter(l => l.i >= 0) : null;
    tp.I = {}; ['hips', 'spine', 'chest', 'neck', 'head', 'uL', 'uR', 'fL', 'fR', 'tL', 'tR', 'kL', 'kR', 'aL', 'aR'].forEach(n => { tp.I[n] = ix(n); });
    tp.chains = tp.meta.chains.map(c => Object.assign({}, c, { idx: c.names.map(ix) })); tp.spin = tp.meta.spin.map(s => ({ i: ix(s.name), axis: s.axis, speed: s.speed }));
    tp.orb = A.orbs ? { i: A.orbs.bones.map(ix), r: A.orbs.r, y: A.orbs.y, w: A.orbs.w, dy: A.orbs.dy, zk: A.orbs.zk } : null;      // independent orbiting orbs (Black Bishop): positioned each frame by update()
    tp.flm = A.flames ? A.flames.map(ix).filter(i => i >= 0) : null;      // rocket nozzles (Rooks): bone Y scale = flame length, driven by a.cThr
    tp.mite = []; if (A.loco === 'skitter') ['1', '2', '3'].forEach((n, li) => ['L', 'R'].forEach((S, si) => tp.mite.push({ a: ix('lg' + n + S), b: ix('lk' + n + S), ph: (li + si) % 2 ? PI : 0, s: si ? -1 : 1 })));
    tp.kitHalos = tp.halos; tp.halos = TOTEM ? [] : tp.halos; if (TOTEM) tp.geo = totemGeo(tp);
    if (GLB[key]) { let gg = null; try { gg = fromGLB(GLB[key], tp); } catch (e) { console.warn('[VG.CX] GLB unusable, procedural fallback for', key, e); } if (gg) { if (tp.geo.b) tp.geo.b.dispose(); if (tp.geo.g) tp.geo.g.dispose(); tp.geo = gg; tp.glb = true; tp.prop = tp.kept; tp.halos = tp.kitHalos; tp.anim = convertClips(ANIM[key], GLB[key], tp); if (A.glbPoses) tp.P = buildP(merge(table, A.glbPoses)); } }      // a sculpted model is already modelled in its stance: its own pose deltas replace the procedural rig's
    TPL[key] = tp; return tp;
  }


  /* ======================================================= totem fallback =======================================================
     A clean, sculpted chess-piece silhouette per archetype (lathe bodies, an extruded horse head for the knights, crowns / crenellations / mitres) with the faction's emblem:
       Astral Symbionts: polished alabaster, a mint halo ring at the collar and a cyan core gem;   Abyssal Parasites: obsidian plum with thorn crowns and a magenta rift-eye.
     Two merged SkinnedMeshes per piece (body + glow). The body bends between the hips and chest bones (weights by height), cloth chains become skinned ribbons (scarf / mantle sway),
     and the archetype's spinning ring keeps spinning. Everything is built once per archetype and shared. */
  const tmpC = new T.Color();
  function lathe0(pts, H, sy, rs, seg) { return G0.lathe(pts.map(q => [q[0] * rs * H * sy, q[1] * H * sy]), seg); }
  const PROF = {
    pawn: [[0, 0], [.2, 0], [.215, .012], [.2, .03], [.15, .052], [.1, .1], [.075, .2], [.07, .3], [.11, .34], [.12, .37], [.085, .395], [.1, .42], [.125, .46], [.133, .5], [.125, .54], [.1, .575], [.06, .6], [0, .61]],
    rook: [[0, 0], [.21, 0], [.225, .015], [.2, .04], [.16, .075], [.145, .16], [.135, .46], [.15, .5], [.2, .56], [.205, .64], [.14, .64], [0, .64]],
    knight: [[0, 0], [.21, 0], [.225, .015], [.2, .04], [.15, .07], [.13, .12], [.12, .16], [0, .17]],
    bishop: [[0, 0], [.2, 0], [.215, .015], [.18, .04], [.125, .075], [.09, .13], [.075, .3], [.095, .36], [.12, .4], [.105, .43], [.125, .5], [.13, .58], [.105, .68], [.065, .76], [.025, .82], [0, .84]],
    queen: [[0, 0], [.23, 0], [.245, .015], [.215, .04], [.155, .08], [.105, .14], [.085, .3], [.09, .42], [.145, .5], [.165, .58], [.125, .62], [.15, .66], [.17, .7], [0, .7]],
    king: [[0, 0], [.235, 0], [.25, .015], [.22, .04], [.16, .08], [.11, .14], [.09, .3], [.1, .44], [.15, .53], [.17, .62], [.13, .66], [.155, .7], [.175, .75], [0, .75]]
  };
  const TOP = { pawn: .61, rook: .7, knight: .83, bishop: .87, queen: .86, king: .98 };   // unscaled height of each profile incl. crowns / finials
  function totemGeo(tp) {
    const [team, type] = tp.key.split(':'), H = tp.H, P = PAL[team], white = team === 'white', names = tp.defs.map(d => d.n), ix = n => names.indexOf(n), wp = tp.wp;
    const sy = .97 / TOP[type], rs = Math.min(1, .37 / (Math.max.apply(null, PROF[type].map(q => q[0])) * sy * H)), W = (r, y) => [r * H * sy * rs, y * H * sy];   // world radius / height of a profile unit
    const bLo = ix('hips'), bHi = ix('chest'), yLo = wp[bLo].y, yHi = wp[bHi].y + .3 * H, out = { b: [], g: [] };
    const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    // add a geometry: kind 'b' | 'g'; weights: 'grad' (hips -> chest by height) | a bone index
    const add = (g, kind, col, bind, gk) => {
      g = clean(g); const n = g.attributes.position.count, pos = g.attributes.position, c = tmpC.set(col).multiplyScalar(kind === 'g' ? (gk || 2) : 1), cl = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let v = 0; v < n; v++) {
        cl[v * 3] = c.r; cl[v * 3 + 1] = c.g; cl[v * 3 + 2] = c.b;
        if (bind === 'grad') { const w = sm(yLo, yHi, pos.getY(v)); si[v * 4] = bLo; si[v * 4 + 1] = bHi; sw[v * 4] = 1 - w; sw[v * 4 + 1] = w; } else { si[v * 4] = bind; sw[v * 4] = 1; }
      }
      g.setAttribute('color', new T.BufferAttribute(cl, 3)); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4)); out[kind].push(g); return g;
    };
    const at = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, syy = 1, sz = 1) => { _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, syy, sz)); g.applyMatrix4(_m); return g; };
    const BODY = white ? P.iv : P.iv, TRIM = P.ivS, BASE = white ? '#1e2d34' : P.suit;
    // body of revolution + a dark foot plinth
    add(lathe0(PROF[type], H, sy, rs, 30), 'b', BODY, 'grad');
    { const [r0, y0] = W(.235, .028); add(at(G0.cyl(r0, r0 * 1.04, y0 * 1.1, 30), 0, y0 * .55, 0), 'b', BASE, 'grad'); }
    // collar ring (trim) at the neck of every piece
    { const cy = { pawn: .36, rook: .5, knight: .15, bishop: .4, queen: .5, king: .52 }[type], cr = { pawn: .12, rook: .15, knight: .13, bishop: .115, queen: .15, king: .16 }[type], [R, Y] = W(cr, cy); add(at(G0.tor(R * 1.02, H * .018, 8, 30), 0, Y, 0, PI / 2), 'b', TRIM, 'grad'); }
    let eY = .5, eR = .13;   // emblem height / radius (profile units)
    if (type === 'rook') { for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, [R, Y] = W(.172, .67); add(at(G0.box(H * sy * .075, H * sy * .09, H * sy * .075, .3), Math.sin(a) * R, Y, Math.cos(a) * R, 0, a), 'b', BODY, 'grad'); } eY = .34; eR = .14; }
    if (type === 'pawn') { eY = .5; eR = .133; }
    if (type === 'bishop') { const [, Y] = W(0, .875); add(at(G0.sph(H * sy * .04, 14, 10), 0, Y, 0), 'b', TRIM, 'grad'); eY = .58; eR = .13;
      const [, Y2] = W(0, .62); add(at(G0.box(H * sy * .014, H * sy * .2, H * sy * .02, .5), 0, Y2, W(.115, 0)[0], -.0, 0, .55), 'g', P.core, 'grad', 3.2); }
    if (type === 'queen' || type === 'king') {
      const [Rc, Yc] = W(.15, type === 'king' ? .73 : .7), n = white ? 9 : 7, ch = H * sy * (white ? .11 : .16), cr = H * sy * (white ? .026 : .032);
      for (let i = 0; i < n; i++) { const a = i / n * TAU; add(at(G0.cone(cr, ch, 8), Math.sin(a) * Rc, Yc + ch * .5, Math.cos(a) * Rc, white ? 0 : Math.cos(a) * .35, 0, white ? 0 : -Math.sin(a) * .35), 'b', white ? TRIM : P.ivS, 'grad'); }
      if (type === 'king') { const [, Y] = W(0, .84); add(at(G0.box(H * sy * .038, H * sy * .17, H * sy * .038, .3), 0, Y, 0), 'b', TRIM, 'grad'); add(at(G0.box(H * sy * .11, H * sy * .036, H * sy * .038, .3), 0, Y + H * sy * .03, 0), 'b', TRIM, 'grad'); }
      else { const [, Y] = W(0, .76); add(at(G0.sph(H * sy * .045, 14, 10), 0, Y, 0), 'g', P.mint, 'grad', 1.8); }
      eY = type === 'king' ? .4 : .38; eR = .1;
    }
    if (type === 'knight') {
      // extruded horse head over the plinth, plus a short neck column; swept toward +z
      const U = H * sy, pts = [[-.1, .1], [-.13, .3], [-.1, .45], [-.06, .58], [-.02, .64], [0, .72], [.03, .63], [.08, .6], [.17, .5], [.2, .42], [.185, .37], [.14, .38], [.1, .34], [.09, .25], [.12, .1]];
      const sh = new T.Shape(); pts.forEach((q, i) => { if (i) sh.lineTo(q[0] * U, q[1] * U); else sh.moveTo(q[0] * U, q[1] * U); }); sh.closePath();
      const hd = new T.ExtrudeGeometry(sh, { depth: U * .09, bevelEnabled: true, bevelThickness: U * .035, bevelSize: U * .03, bevelSegments: 3, curveSegments: 6 }); hd.translate(0, 0, -U * .045); hd.rotateY(-PI / 2); hd.translate(0, H * sy * .12, 0);
      add(hd, 'b', BODY, 'grad');
      if (!white) for (let i = 0; i < 5; i++) add(at(G0.cone(U * .025, U * .1, 6), 0, U * (.36 + i * .1) + H * sy * .12 - H * sy * .05, -U * (.14 - i * .012), -.9, 0, 0), 'b', P.ivS, 'grad');
      else add(at(G0.tor(U * .07, U * .012, 6, 24, PI * 1.2), 0, U * .72, -U * .08, 0, PI / 2, 0), 'g', P.mint, 'grad', 1.6);
      eY = .18; eR = .13;
    }
    // faction emblem on the chest (front, +z)
    { const [R, Y] = W(eR, eY), z = R * 1.02;
      if (white) { add(at(G0.oct(H * sy * .034), 0, Y, z, 0, 0, 0, .8, 1.25, .6), 'g', P.core, 'grad', 3);
        add(at(G0.tor(R * 1.06, H * sy * .011, 6, 30), 0, Y + H * sy * .08, 0, PI / 2), 'g', P.mint, 'grad', 1.5); }
      else { add(at(G0.sph(H * sy * .05, 14, 10), 0, Y, z, 0, 0, 0, .34, 1.3, .3), 'g', P.core, 'grad', 3.4);
        for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, [rb] = W(.2, 0); add(at(G0.cone(H * sy * .026, H * sy * .12, 6), Math.sin(a) * rb, H * sy * .07, Math.cos(a) * rb, Math.cos(a) * -.5, 0, Math.sin(a) * .5), 'g', P.mint, 'grad', 2); } }
      tp.halos = [{ bone: 'chest', p: [0, Y - wp[bHi].y, z], col: new T.Color(white ? P.core : P.core), size: H * .2 }]; }
    // cloth chains -> skinned ribbons (scarf / mantle / hair / tail sway with the chain bones)
    const WID = { cape: .2, scf: .075, tail: .035, tdr: .02 };   // (hair chains are left out: on a totem they would float above the crown)
    tp.chains.slice(0, 3).forEach(C => {
      const key = Object.keys(WID).find(k => C.names[0].indexOf(k) === 0); if (!key || C.idx.length < 2) return; const n = C.idx.length, w0 = WID[key] * H, cv = key === 'cape' ? .45 : .2, glow = key === 'scf' || key === 'tdr';
      const gp = [], gi = [], nn = n + 1; gp.length = 0;
      const pos = new Float32Array(nn * 2 * 3), idx = [], si = new Uint16Array(nn * 2 * 4), sw = new Float32Array(nn * 2 * 4), cl = new Float32Array(nn * 2 * 3), col = tmpC.set(glow ? (white ? P.mint : P.core) : (white ? P.ivS : P.suit)).multiplyScalar(glow ? 1.4 : 1);
      for (let i = 0; i < nn; i++) {
        const bi = C.idx[Math.min(i, n - 1)], a = wp[C.idx[Math.min(i, n - 1)]], b = i < n ? a : wp[C.idx[n - 1]], base = i < n ? a : _p.copy(wp[C.idx[n - 1]]).add(_s.copy(wp[C.idx[n - 1]]).sub(wp[C.idx[n - 2]])), f = i / n, w = w0 * (1 - .35 * f);
        for (let sd = 0; sd < 2; sd++) { const v = i * 2 + sd, x = (sd ? 1 : -1) * w / 2; pos[v * 3] = base.x + x; pos[v * 3 + 1] = base.y; pos[v * 3 + 2] = base.z - cv * w * (x / w) * (x / w) * 4 * .5; si[v * 4] = bi; sw[v * 4] = 1; cl[v * 3] = col.r; cl[v * 3 + 1] = col.g; cl[v * 3 + 2] = col.b; }
        if (i < nn - 1) { const v = i * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('color', new T.BufferAttribute(cl, 3)); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
      if (glow) out.g.push(g); else { const g2 = g.clone(); g2.index.array.reverse(); out.b.push(g, g2); }   // dark mantles are lit, so they are drawn as two single-sided sheets
    });
    // the archetype's spinning ring (astrolabe / gravity ring / halo): a thin tilted torus kept on its spin bone
    if (tp.spin.length) { const S0 = tp.spin[0], q = wp[S0.i], Rr = (type === 'rook' ? .26 : type === 'queen' ? .2 : .12) * H; if (S0.i >= 0) add(at(G0.tor(Rr, H * .007, 6, 44), q.x, q.y, q.z, PI / 2 + .35), 'g', white ? P.core : P.mint, S0.i, 2.4); }
    const res = {}; ['b', 'g'].forEach(k => { if (!out[k].length) return; const m = BGU.mergeBufferGeometries(out[k], false); out[k].forEach(g => g.dispose()); m.computeBoundingSphere(); m.boundingSphere.radius *= 1.6; m.computeBoundingBox(); res[k] = m; });
    return res;
  }

  /* ======================================================= glow halos =======================================================
     Every soft additive halo on the board (cores, eyes, weapon tips, the Juggernaut's micro black hole) is ONE THREE.Points draw call. Each rig registers its
     halo anchors (bone + offset) at build and removes them on dispose. Positions are written in scene.onBeforeRender, after three has updated the world matrices
     and before it uploads attributes, so halos never trail a frame behind a dash. No allocation per frame. */
  const HALO = { list: [], pts: null, max: 224 };
  const HALO_V = 'attribute float aSize; attribute vec3 aCol; varying vec3 vC; uniform float uScale; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aSize * uScale / max(-mv.z, .1); vC = aCol; }';
  const HALO_F = 'varying vec3 vC; void main(){ vec2 q = gl_PointCoord * 2.0 - 1.0; float d = dot(q, q); if (d > 1.0) discard; float a = (1.0 - d); a = a * a * .28 + exp(-d * 18.0) * .48; gl_FragColor = vec4(vC * a, 1.0); }';
  const _hv = new T.Vector3(), _hb = new T.Vector2();
  function writeHalos(renderer, camera, scn) {
    const H = HALO.pts; if (!H) return; const g = H.geometry, P = g.attributes.position.array, C = g.attributes.aCol.array, Z = g.attributes.aSize.array, L = HALO.list;
    let n = 0;
    for (let i = 0; i < L.length && n < HALO.max; i++) {
      const e = L[i], r = e.root; if (r.parent !== scn || !r.visible || e.st.d >= .98) continue;
      _hv.copy(e.p).applyMatrix4(e.bone.matrixWorld); const f = 1 - e.st.d, k = e.st.k;
      P[n * 3] = _hv.x; P[n * 3 + 1] = _hv.y; P[n * 3 + 2] = _hv.z; Z[n] = e.size * (.8 + .2 * k) * f;
      const b = .32 * k * f; C[n * 3] = e.col.r * b; C[n * 3 + 1] = e.col.g * b; C[n * 3 + 2] = e.col.b * b; n++;
    }
    g.setDrawRange(0, n); g.attributes.position.needsUpdate = g.attributes.aCol.needsUpdate = g.attributes.aSize.needsUpdate = true;
    renderer.getDrawingBufferSize(_hb);
    H.material.uniforms.uScale.value = _hb.y / (2 * Math.tan((camera.fov || 36) * PI / 360));
    // the ink outline's clip-space width tracks the buffer size and the pixel ratio (1.6 px at 1x)
    U.inkRes.value.set(2 / Math.max(1, _hb.x), 2 / Math.max(1, _hb.y)); U.ink.value = 1.6 * Math.max(1, renderer.getPixelRatio());
  }
  // called by the cosmos container's mount (js/cosmos_env.js): one Points object owned by the container, and the scene hook restored on unmount
  function mountHalos(ctx, c) {
    const g = new T.BufferGeometry(), m = HALO.max;
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(m * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aCol', new T.BufferAttribute(new Float32Array(m * 3), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('aSize', new T.BufferAttribute(new Float32Array(m), 1).setUsage(T.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const mat = new T.ShaderMaterial({ uniforms: { uScale: { value: 400 } }, vertexShader: HALO_V, fragmentShader: HALO_F, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    const pts = new T.Points(g, mat); pts.name = 'cx_halos'; pts.frustumCulled = false; pts.renderOrder = 5; ctx.scene.add(pts); c.own(pts); HALO.pts = pts;
    const sc = ctx.scene, prev = sc.onBeforeRender; sc.onBeforeRender = function (r, s, cam, rt) { prev.call(this, r, s, cam, rt); writeHalos(r, cam, s); };
    c.restore(() => { sc.onBeforeRender = prev; HALO.pts = null; });
  }

  /* ======================================================= sculpted .glb slot =======================================================
     play/assets/cosmos/manifest.json lists the sculpted bodies that exist ({ "models": ["white_queen", ...] }) next to <team>_<type>.glb (the list avoids a 404 per missing file);
     preload() loads them while the theme prepares. Clips in the file (an `idle` loop, or the first clip) are played with an AnimationMixer on our skeleton: name the joints like ours
     (hips, spine, chest, neck, head, uL / fL / hL ...) and the game's pose deltas (strike, wind, hit, cloth sway) are layered on top of the clip.
     A listed GLB replaces the procedural body of that archetype but keeps its skeleton, pose tables, refs and halos, so every move, beat and dissolve still works:
     - scale / pivot normalised: feet on y = 0, centred on the square, height = the archetype's H;
     - skinning: a skinned GLB's joints are matched to our bones by name (an unknown joint falls back to its nearest named ancestor); a static GLB is bound
       rigidly, every vertex to the nearest bone segment of the procedural skeleton;
     - materials: base colour (x vertex colour) goes into our toon + rim + ink material; emissive materials / names with glow|core|emis go to the glow mesh.
     An archetype with no GLB (or a GLB that fails to load) keeps the procedural cel rig. */
  const GLB = {}, ANIM = {}, GLB_DIR = 'assets/cosmos/';
  /* GLB_V is appended to every Theme 3 GLB URL as ?v=, so a browser, the service worker or the PWA picks up a re-packed .glb at once: bump it whenever a .glb in play/assets/cosmos changes.
     Tier-aware: manifest.json may list models under "mobile" ({ "models": [...], "mobile": ["white_bishop"] }); on a phone those load <model>_mobile.glb (a decimated body with 512 px maps),
     and fall back to the full file if the mobile one cannot be fetched. */
  const GLB_V = 3;
  let _glbP = null;
  function preload() {
    if (_glbP) return _glbP;
    if (!T.GLTFLoader || typeof fetch !== 'function') return (_glbP = Promise.resolve());
    return (_glbP = fetch(GLB_DIR + 'manifest.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : { models: [] })).catch(() => ({ models: [] })).then(man => Promise.all((man.models || []).filter(n => /^(white|black)_(pawn|rook|knight|bishop|queen|king)$/.test(n)).map(n => new Promise(res => {
      const get = suf => new T.GLTFLoader().load(GLB_DIR + n + suf + '.glb?v=' + GLB_V, g => { GLB[n.replace('_', ':')] = g.scene; ANIM[n.replace('_', ':')] = g.animations && g.animations.length ? g.animations : null; res(); }, null, e => { if (suf) return get(''); console.warn('[VG.CX] GLB failed, procedural fallback for', n, e); res(); });
      get(mobile() && (man.mobile || []).indexOf(n) >= 0 ? '_mobile' : '');
    })))));
  }
  /* material-slot auto-binding: whatever the artist's colours, a slot lands in the faction palette. Emissive / glow-named slots keep their authored hue (HDR); dark slots (undersuit, joints,
     names with suit / under / joint / skin / dark, or albedo luminance < .22) become the faction's suit colour; everything else becomes the faction armour colour (White alabaster #EAE7E1,
     Black obsidian-plum) with the slot's relative brightness kept, so painted plates still read. The cel ramp then supplies the slate-teal (White) / violet (Black) shadow bands. */
  const lum = c => c.r * .2126 + c.g * .7152 + c.b * .0722, _sc = new T.Color();
  /* extra slots: Metal_Mat / Cloth_Mat / Rubber_Mat / Leather_Mat (names matched below) bind to the material kinds of the cel shader (ramp row, rim, highlight: see NK above) and take a faction colour
     for the kind, scaled by the slot's relative brightness (rubber keeps one flat colour). Anything else lands in the armour / suit rules, as before. */
  const KINDS = [[1, /metal|steel|chrome|alloy|rivet/i], [2, /cloth|fabric|silk|scarf|cape|cowl|sash/i], [3, /rubber|sole|grip|gasket|tire/i], [4, /leather|strap|belt|holster/i]];
  const KCOL = { white: [null, '#a6b1ba', '#bcc6d2', '#1f2d42', '#5d6d83'], black: [null, '#7a566a', '#4a2038', '#1c0f18', '#5a3048'] };
  const slotKind = nm => { for (let i = 0; i < KINDS.length; i++) if (KINDS[i][1].test(nm)) return KINDS[i][0]; return 0; };
  function slotColor(team, mt, glowy, nm, kind) {
    const P = PAL[team]; if (glowy) return (mt.emissive && lum(mt.emissive) > .02 ? mt.emissive : mt.color || _sc.set(P.core)).clone().multiplyScalar(2.4);
    const c = mt.color || _sc.set('#ffffff'), L = lum(c);
    if (kind > 0) return new T.Color(KCOL[team][kind]).multiplyScalar(kind === 3 ? 1 : Math.min(1.15, Math.max(.75, mt.color ? L / .8 : 1)));
    if (L < .22 || /suit|under|joint|skin|dark|inner/i.test(nm)) return new T.Color(P.suit);
    return new T.Color(P.iv).multiplyScalar(Math.min(1.05, Math.max(.72, L / .8)));
  }
  /* foreign rigs: Mixamo / AccuRIG / Rigify-style joint names are mapped onto ours, so an auto-rigged .glb binds without renaming */
  const ALIAS = { hips: 'hips', pelvis: 'hips', spine: 'spine', spine1: 'chest', spine2: 'chest', chest: 'chest', neck: 'neck', head: 'head', leftarm: 'uL', leftforearm: 'fL', lefthand: 'hL', leftupleg: 'tL', leftleg: 'kL', leftfoot: 'aL', rightarm: 'uR', rightforearm: 'fR', righthand: 'hR', rightupleg: 'tR', rightleg: 'kR', rightfoot: 'aR' };
  const canon = n => ALIAS[String(n || '').replace(/^(mixamorig:?|cc_base_|bip001_?)/i, '').replace(/[_\s.:-]/g, '').toLowerCase()] || n;
  /* The clip's quaternions are absolute rotations in the file's own bone frames (Blender / Mixamo bones point along their own axes). Convert each track to ours:
     delta in the file's parent frame -> world rotation -> our parent frame, applied on top of our rest rotation. Position / scale tracks are dropped (our skeleton drives those). */
  const _c1 = new T.Quaternion(), _c2 = new T.Quaternion(), _c3 = new T.Quaternion();
  function convertClips(anims, scene, tp) {
    if (!anims || !anims.length) return null;
    scene.updateMatrixWorld(true);
    const names = tp.defs.map(d => d.n), ours = tp.defs.map(d => new T.Quaternion().setFromEuler(d.r)), wo = [];
    const W = i => wo[i] || (wo[i] = tp.defs[i].parent >= 0 ? W(tp.defs[i].parent).clone().multiply(ours[i]) : ours[i].clone());
    const out = anims.map(clip => {
      const tracks = [];
      clip.tracks.forEach(t => {
        const dot = t.name.lastIndexOf('.'); if (t.name.slice(dot + 1) !== 'quaternion') return;
        const raw = t.name.slice(0, dot), i = names.indexOf(canon(raw)); if (i < 0) return;
        const node = scene.getObjectByName(raw); if (!node) return;
        const q0i = node.quaternion.clone().invert(), wg = node.parent ? node.parent.getWorldQuaternion(new T.Quaternion()) : new T.Quaternion(), wgi = wg.clone().invert();
        const wo_ = tp.defs[i].parent >= 0 ? W(tp.defs[i].parent) : new T.Quaternion(), woi = wo_.clone().invert(), v = new Float32Array(t.values.length);
        for (let k = 0; k < v.length; k += 4) { _c1.fromArray(t.values, k).multiply(q0i); _c2.copy(wg).multiply(_c1).multiply(wgi); _c3.copy(woi).multiply(_c2).multiply(wo_).multiply(ours[i]); _c3.toArray(v, k); }
        tracks.push(new T.QuaternionKeyframeTrack(names[i] + '.quaternion', t.times, v));
      });
      return tracks.length ? new T.AnimationClip(clip.name, clip.duration, tracks) : null;
    }).filter(Boolean);
    return out.length ? out : null;
  }
  const _ga = new T.Vector3(), _gb = new T.Vector3(), _gp = new T.Vector3(), _gbox = new T.Box3();
  function fromGLB(src, tp) {
    const tm = tp.key.split(':')[0];
    const H = tp.H, names = tp.defs.map(d => d.n), wp = tp.wp, kids = names.map(() => []);
    tp.defs.forEach((d, i) => { if (d.parent >= 0) kids[d.parent].push(i); });
    src.updateMatrixWorld(true); _gbox.setFromObject(src); if (_gbox.isEmpty()) return null;
    let own = false; src.traverse(o => { if (o.userData && o.userData.cx_origin) own = true; });      // exported with the body already centred on the skeleton (a long tail would shift the bounding box)
    const sz = _gbox.getSize(_gp), sc = H / Math.max(sz.y, 1e-4), cx = own ? 0 : (_gbox.min.x + _gbox.max.x) / 2, cz = own ? 0 : (_gbox.min.z + _gbox.max.z) / 2, y0 = _gbox.min.y;
    const norm = new T.Matrix4().makeScale(sc, sc, sc).multiply(new T.Matrix4().makeTranslation(-cx, -y0, -cz));
    // nearest bone segment (bone head -> each child head; leaf bones are points)
    const nearest = (x, y, z) => { let best = 0, bd = 1e9; _gp.set(x, y, z); for (let i = 0; i < wp.length; i++) { const ks = kids[i]; if (!ks.length) { const d = _gp.distanceToSquared(wp[i]); if (d < bd) { bd = d; best = i; } continue; } for (let j = 0; j < ks.length; j++) { _ga.copy(_gp).sub(wp[i]); _gb.copy(wp[ks[j]]).sub(wp[i]); const L = _gb.lengthSq() || 1e-9, t = clamp(_ga.dot(_gb) / L, 0, 1); const d = _ga.sub(_gb.multiplyScalar(t)).lengthSq(); if (d < bd) { bd = d; best = i; } } } return best; };
    const out = { b: [], g: [] }; let mask = null, surf = null;
    src.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material], mt = mats[0] || {};
      const glowy = (mt.emissive && (mt.emissive.r + mt.emissive.g + mt.emissive.b) > .3) || /glow|core|emis/i.test((mt.name || '') + ' ' + (o.name || ''));
      if (!glowy && !surf && mt.normalMap && (mt.roughnessMap || mt.aoMap)) surf = { nrm: mt.normalMap, orm: mt.roughnessMap || mt.aoMap, metal: !!(mt.userData && mt.userData.cxMetal) };      // surface maps (tools/cx_pack_surface.py): only a body that carries them takes the gated path in bodyMat
      const g = o.geometry.clone(); g.applyMatrix4(new T.Matrix4().multiplyMatrices(norm, o.matrixWorld));
      const n = g.attributes.position.count, col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), vc = g.attributes.color;
      const snm = (mt.name || '') + ' ' + (o.name || ''), kind = glowy ? 0 : slotKind(snm), base = kind > 0 && tp.A.kcol && tp.A.kcol[kind] ? new T.Color(tp.A.kcol[kind]) : slotColor(tm, mt, glowy, snm, kind);   // per-archetype kind colour (the Queen's mint hair; the shared cloth colour stays the Strider's)
      const skin = o.isSkinnedMesh && o.skeleton && g.attributes.skinIndex ? o.skeleton.bones.map(b => { let q = b; while (q) { const i = names.indexOf(canon(q.name)); if (i >= 0) return i; q = q.parent && q.parent.isBone ? q.parent : null; } return 0; }) : null;
      for (let v = 0; v < n; v++) {
        col[v * 3] = base.r * (vc ? vc.getX(v) : 1); col[v * 3 + 1] = base.g * (vc ? vc.getY(v) : 1); col[v * 3 + 2] = base.b * (vc ? vc.getZ(v) : 1);
        if (skin) { const ia = g.attributes.skinIndex, wa = g.attributes.skinWeight; for (let j = 0; j < 4; j++) { const ii = j === 0 ? ia.getX(v) : j === 1 ? ia.getY(v) : j === 2 ? ia.getZ(v) : ia.getW(v); si[v * 4 + j] = skin[ii] || 0; sw[v * 4 + j] = j === 0 ? wa.getX(v) : j === 1 ? wa.getY(v) : j === 2 ? wa.getZ(v) : wa.getW(v); } }
        else { si[v * 4] = nearest(g.attributes.position.getX(v), g.attributes.position.getY(v), g.attributes.position.getZ(v)); sw[v * 4] = 1; }
      }
      const uv = g.attributes.uv ? new Float32Array(g.attributes.uv.array) : new Float32Array(n * 2); if (!glowy && mt.map && !mask) mask = mt.map;      // a baked mask rides on the first body slot's base-colour map
      Object.keys(g.attributes).forEach(kk => { if (kk !== 'position' && kk !== 'normal') g.deleteAttribute(kk); }); if (!g.attributes.normal) g.computeVertexNormals(); g.setAttribute('aMaskUv', new T.BufferAttribute(uv, 2));
      if (g.index === null) g.setIndex(IDX(n)); g.clearGroups(); g.morphAttributes = {};
      g.setAttribute('aKind', new T.BufferAttribute(new Float32Array(n).fill(kind), 1)); g.setAttribute('color', new T.BufferAttribute(col, 3)); g.setAttribute('skinIndex', new T.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new T.BufferAttribute(sw, 4));
      (glowy ? out.g : out.b).push(g);
    });
    if (!out.b.length) { out.g.forEach(g => g.dispose()); return null; }
    const res = {}; ['b', 'g'].forEach(k => { if (!out[k].length) return; const m = BGU.mergeBufferGeometries(out[k], false); out[k].forEach(g => g.dispose()); m.computeBoundingSphere(); m.boundingSphere.radius *= 1.6; m.computeBoundingBox(); res[k] = m; });
    if (mask) {                                                  // the loader tags a base-colour map as sRGB; the mask is data: read it linearly, clamped, with mipmaps (the gutters in the file keep the mips clean)
      mask.encoding = T.LinearEncoding; mask.wrapS = mask.wrapT = T.ClampToEdgeWrapping; mask.generateMipmaps = true; mask.minFilter = T.LinearMipmapLinearFilter; mask.magFilter = T.LinearFilter; mask.anisotropy = 4; mask.needsUpdate = true; res.mask = mask; if (tp.A.suitCol) mask.userData.suit = tp.A.suitCol; if (tp.A.rimS) mask.userData.rimS = tp.A.rimS; if (tp.A.specS != null) mask.userData.specS = tp.A.specS; if (tp.A.inkS) mask.userData.inkS = tp.A.inkS; if (tp.A.tint) { mask.userData.tint = tp.A.tint; mask.userData.tintAll = !!tp.A.tintAll; }      // per-archetype under-suit colour (the Queen's lighter slate)
    }
    if (mask && surf) {                                          // the maps are data (linear, clamped, mipmapped) and ride on the mask texture, which is already the per-model carrier; bodyMat reads mask.userData.surf
      [surf.nrm, surf.orm].forEach(t => { t.encoding = T.LinearEncoding; t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; });
      mask.userData.surf = surf;
    }
    return res;
  }

  const IDM = new T.Matrix4();
  const inkOn = () => new URLSearchParams(location.search).get('ink') === 'hull';   // the extra inverted-hull mesh is opt-in (?ink=hull); the default outline is drawn in the body shader, so no second mesh per character
  const _w = new Float32Array(7);

  function build(type, team) {
    const tp = template(type, team), A = tp.A, H = tp.H, M = teamMats(team), root = new T.Group(); root.name = 'cx_' + tp.key;
    const bones = tp.defs.map(d => { const b = new T.Bone(); b.name = d.n; b.position.copy(d.p); b.rotation.copy(d.r); return b; });
    tp.defs.forEach((d, i) => { if (d.parent >= 0) bones[d.parent].add(bones[i]); }); root.add(bones[0]); root.updateMatrixWorld(true);
    const sk = new T.Skeleton(bones), glow = M.glow.clone(), meshes = [];
    const add = (geo, mat, o = {}) => { const m = new T.SkinnedMesh(geo, mat); m.bind(sk, IDM); m.castShadow = !!o.cast; m.receiveShadow = !!o.recv && !TOTEM; /* a totem is one smooth closed surface: receiving shadow would only add self-shadow acne */ if (o.ink) { m.userData.ink = true; m.renderOrder = -1; } root.add(m); meshes.push(m); return m; };
    if (!tp.geo.b.attributes.aKind) tp.geo.b.setAttribute('aKind', new T.BufferAttribute(new Float32Array(tp.geo.b.attributes.position.count), 1));
    const mask = tp.geo.mask || null; if (mask && !tp.maskMat) tp.maskMat = bodyMat(team, null, mask);       // a baked-mask model has its own body material (one per template, shared by its pieces)
    const body = add(tp.geo.b, mask ? tp.maskMat : M.body, { cast: !!(VG.theme && VG.theme.shadows), recv: true }); const core = tp.geo.g ? add(tp.geo.g, glow) : null;
    // props the sculpt does not carry (the Queen's glaive) stay procedural: their own two meshes on the plain (mask-less) body / glow materials
    if (tp.prop) { if (tp.prop.b && !tp.prop.b.attributes.aKind) tp.prop.b.setAttribute('aKind', new T.BufferAttribute(new Float32Array(tp.prop.b.attributes.position.count), 1)); }
    const propB = tp.prop && tp.prop.b ? add(tp.prop.b, M.body, { cast: !!(VG.theme && VG.theme.shadows), recv: true }) : null, propG = tp.prop && tp.prop.g ? add(tp.prop.g, glow) : null;
    const ink = inkOn() ? add(tp.geo.b, M.ink, { ink: true }) : null;
    const refs = {}; Object.keys(tp.refs).forEach(n => { const r = tp.refs[n], o = new T.Object3D(); o.position.set(...r.p); o.rotation.set(...r.r); if (r.len) o.scale.setScalar(r.len); bones[tp.defs.findIndex(d => d.n === r.bone)].add(o); refs[n] = o; });
    const I = tp.I, nb = bones.length, P = tp.P, rest = tp.rest, hipsY = bones[0].position.y, hover = A.loco === 'hover' || A.loco === 'glide';
    let glowK = -1, diss = null, trailSet = false, mixer = null; const constI = [], constQ = [], tracked = new Uint8Array(bones.length), trkI = [], trkQ = [];      // trkI / trkQ: the clip-driven bones and their CLEAN clip value (before our pose deltas), see update()
    if (tp.anim) { mixer = new T.AnimationMixer(root); const clip = tp.anim.find(c => /idle/i.test(c.name)) || tp.anim[0]; mixer.clipAction(clip).play(); clip.tracks.forEach(t => { const i = tp.defs.findIndex(d => d.n === t.name.split('.')[0]); if (i < 0) return; if (!tracked[i]) { tracked[i] = 1; trkI.push(i); trkQ.push(bones[i].quaternion.clone()); }
      // a constant track is never rewritten by the mixer (it only writes values that changed), so deltas added to that bone would pile up frame after frame: re-assert the value ourselves each frame
      const v = t.values; let c = v.length >= 4; for (let k = 4; k < v.length && c; k++) if (Math.abs(v[k] - v[k & 3]) > 1e-6) c = false; if (c) { constI.push(i); constQ.push([v[0], v[1], v[2], v[3]]); } }); }
    const hst = { k: 1, d: 0 }, hs = tp.halos.map(h => ({ root, st: hst, bone: bones[tp.defs.findIndex(d => d.n === h.bone)], p: new T.Vector3(h.p[0], h.p[1], h.p[2]), col: h.col, size: h.size })).filter(h => h.bone);
    for (let i = 0; i < hs.length; i++) HALO.list.push(hs[i]);
    const st = { ph: Math.random() * 10, chainV: 0 };
    const ch = {
      group: root, hSq: H, type, team, key: tp.key, loco: A.loco, isSprite: false, cx: true, mask, bones, refs, meshes, mixer,
      weapon: refs.blade ? { blade: refs.blade } : null,
      update(a, dt, t) {
        if (!a) return; if (!trailSet && a.trail) { trailSet = true; a.trail.glow.set(PAL[team].fx); }
        _w[0] = 1; for (let j = 1; j < 7; j++) _w[j] = a[CHN[j]] || 0;
        if (mixer) {
          // three's mixer only writes a track whose value CHANGED since its last write, and our pose deltas are added on top of the bone afterwards. On any frame where the clip value did not change (a flat stretch of the
          // clip, a frame with dt 0 such as the hit-stop, a very short frame) the previous frame's deltas were still on the bone, so they were added a second time: the arms snapped to a bent pose for a few frames
          // and back (the idle "popping"). So every clip-driven bone is put back to its clean clip value first, the mixer writes over it, and the result is kept as the clean value for the next frame.
          for (let k = 0; k < trkI.length; k++) bones[trkI[k]].quaternion.copy(trkQ[k]);
          mixer.update(dt); for (let c = 0; c < constI.length; c++) { const q = constQ[c]; bones[constI[c]].quaternion.set(q[0], q[1], q[2], q[3]); }
          for (let k = 0; k < trkI.length; k++) trkQ[k].copy(bones[trkI[k]].quaternion);
        }   // authored clip first; our pose deltas are then added on top of it (clip-driven joints) or of the rest pose (the others)
        for (let i = 0; i < nb; i++) { let x = 0, y = 0, z = 0; for (let j = 0; j < 7; j++) { const w = _w[j]; if (!w) continue; const p = P[j]; x += p[i * 3] * w; y += p[i * 3 + 1] * w; z += p[i * 3 + 2] * w; } if (tracked[i]) bones[i].rotation.set(bones[i].rotation.x + x, bones[i].rotation.y + y, bones[i].rotation.z + z); else bones[i].rotation.set(rest[i * 3] + x, rest[i * 3 + 1] + y, rest[i * 3 + 2] + z); }
        const sp = Math.min(1.2, a.speed || 0), g = a.gait || 0, br = Math.sin(t * 1.7 + st.ph), act = clamp(_w[1] + _w[2] + _w[3] + _w[4], 0, 1);
        // locomotion
        let lift = 0;
        if (A.loco === 'skitter') { tp.mite.forEach(L => { const s = Math.sin(g * 1.6 + L.ph); bones[L.a].rotation.y += s * .45 * sp * L.s; bones[L.a].rotation.z += Math.max(0, Math.cos(g * 1.6 + L.ph)) * .35 * sp * L.s; }); lift = Math.abs(Math.sin(g * 3.2)) * .012 * H * sp + br * .004 * H; }
        else if (I.tL >= 0) {
          const lockL = hover || A.legsLock, walkK = hover ? .25 : (A.loco === 'prowl' ? 1.2 : A.loco === 'stomp' ? .7 : 1), sw = Math.sin(g), sw2 = Math.sin(g + PI);
          if (lockL) {      // levitating (or a thruster flier, legsLock): the gait phase must not reach the lower body. The legs hang together and trail a little behind the glide (a speed-driven lean, no left/right alternation), with a slow shared drift so they still feel weightless.
            const trail = Math.min(1, sp) * .14, drift = Math.sin(t * .9 + st.ph) * .025;
            bones[I.tL].rotation.x += trail + drift; bones[I.tR].rotation.x += trail + drift * .8; bones[I.kL].rotation.x += trail * .45; bones[I.kR].rotation.x += trail * .45;
          } else {
          bones[I.tL].rotation.x += -sw * .55 * sp * walkK; bones[I.tR].rotation.x += -sw2 * .55 * sp * walkK; bones[I.kL].rotation.x += Math.max(0, Math.sin(g + 1.3)) * .9 * sp * walkK; bones[I.kR].rotation.x += Math.max(0, Math.sin(g + 1.3 + PI)) * .9 * sp * walkK;
          }
          const armK = (1 - act) * sp * (lockL ? .2 : .45); if (I.uL >= 0) { bones[I.uL].rotation.x += sw * armK; bones[I.uR].rotation.x += sw2 * armK; }
          lift = lockL ? 0 : (Math.abs(Math.cos(g)) - .6) * .025 * H * sp * walkK;
          bones[I.spine].rotation.x += .1 * sp * (A.loco === 'prowl' ? 2 : 1); bones[I.chest].rotation.x += br * .025; bones[I.chest].rotation.y += -sw * .08 * sp * (lockL ? .2 : 1);
          if (I.head >= 0) { bones[I.head].rotation.y += clamp(a.gazeYaw || 0, -.7, .7) * .55 * (1 - act); bones[I.head].rotation.x += br * .02; }
          if (A.loco === 'stomp' && !A.legsLock) bones[I.chest].rotation.z += Math.sin(g) * .05 * sp;
        }
        if (tp.lim) for (let q = 0; q < tp.lim.length; q++) { const L = tp.lim[q], b = bones[L.i], o = L.i * 3; b.rotation.set(clamp(b.rotation.x, rest[o] + L.r[0][0], rest[o] + L.r[0][1]), clamp(b.rotation.y, rest[o + 1] + L.r[1][0], rest[o + 1] + L.r[1][1]), clamp(b.rotation.z, rest[o + 2] + L.r[2][0], rest[o + 2] + L.r[2][1])); }
        const crouch = (_w[1] * .03 + _w[2] * .045 + _w[3] * .02) * H * (A.loco === 'prowl' || A.loco === 'leap' ? 1.6 : 1);
        bones[0].position.y = hipsY + lift - (hover ? 0 : crouch);
        root.position.y = hover ? H * ((A.hoverH || .07) + (A.hoverAmp || .018) * Math.sin(t * 1.3 + st.ph)) + (a.hover || 0) * H * .1 : (a.hover || 0) * H * .1;
        if (A.sway) { const calm = 1 - .75 * Math.min(1, sp); bones[0].rotation.z += A.sway * calm * Math.sin(t * .8 + st.ph); bones[0].rotation.x += A.sway * .7 * calm * Math.sin(t * 1.1 + st.ph * 1.7); }      // the hip drift fades while gliding, so the lower body stays composed      // a levitating figure drifts: a slow lean about the hips
        // cloth / tail / tendril chains: lag behind the motion, ripple with time
        const vz = a.vz || 0, vx = a.vx || 0;
        // the robe is one chain hinged at the chest, and on the robed pieces (levitating: the skirt covers the legs) a strike / wind pose or a glide would fold the whole lower body back, so those terms are softened there
        const actK = hover ? .3 : 1, velK = hover ? .45 : 1, capK = hover ? .17 : .36;      // capK: the most one chain bone may turn from its rest, softly (the whole chain of four then bends about 40 degrees on a robe, 80 on a cape / tail)
        for (let c = 0; c < tp.chains.length; c++) { const C = tp.chains[c], n = C.idx.length; for (let i = 0; i < n; i++) { const b = bones[C.idx[i]], f = (i + 1) / n; const dX = (vz * C.drag + sp * C.drag * .6 * velK) * f * (C.rx > 1.5 ? -1 : 1) + Math.sin(t * C.freq - i * .9 + st.ph) * C.amp * f * .5 + (_w[3] * .25 - _w[2] * .15) * f * actK, dZ = (-vx * C.drag * .6 + (C.sway ? Math.sin(t * C.freq * .7 - i * .7 + st.ph) * C.sway * f : 0)) * (C.side || 1);
          b.rotation.x += capK * Math.tanh(dX / capK); b.rotation.z += capK * Math.tanh(dZ / capK); } }      // soft cap: a fast glide used to fold the robe over 5 rad in total along the chain
        for (let s = 0; s < tp.spin.length; s++) { const S = tp.spin[s]; bones[S.i].rotation[S.axis] += t * S.speed * (1 + act * 1.5); }
        if (tp.flm) { const th = a.cThr || 0; for (let q = 0; q < tp.flm.length; q++) { const b = bones[tp.flm[q]], fl = th > .01 ? th * (.86 + .14 * Math.sin(t * 47 + q * 2.3)) * (.9 + .1 * Math.sin(t * 31 + q)) : 0, r = .55 + .45 * Math.min(1, th * 1.4); b.scale.set(r, Math.max(.001, fl), r); } }      // thruster flames: length follows a.cThr, with a fast flicker
        // the orbs (2 on the Black Bishop, 4 on the White): bodies on a tilted ring round the chest. cWind pulls them in and speeds them up; cOrb (0..1, tweened by the strike) flies them out along the facing axis to
        // a.orbReach / a.orbY, swinging wide on the way so they converge from every side. a.orbSwirl (0..1) turns the convergence into a tight fast whirl about that point (the White Bishop's singularity).
        // Hips space: +z is forward, y up (hips sit at root.y + hips.y).
        if (tp.orb) {
          const O = tp.orb, no = O.i.length, ck = a.cOrb || 0, sw = a.orbSwirl || 0, wd = _w[2], ww = O.w * (1 + 2.2 * wd), rr = O.r * H * (1 - .4 * wd), hy = root.position.y + bones[0].position.y;
          st.orbA = (st.orbA || 0) + dt * ww; st.orbS = (st.orbS || 0) + dt * (7 + 9 * sw);
          for (let n = 0; n < no; n++) {
            const ang = st.orbA + n * TAU / no, sd = n % 2 ? -1 : 1, hi = no > 2 ? (n & 2 ? 1 : -1) : 0;
            let x = Math.cos(ang) * rr, y = O.y * H + Math.sin(t * 1.3 + n * 2.1 + st.ph) * .025 * H + Math.sin(ang) * .06 * H + hi * (O.dy || 0) * H, z = Math.sin(ang) * rr * (O.zk || .85);
            if (ck > 0) {
              const ty = (a.orbY || H * .55) - hy, arc = Math.sin(ck * PI) * .32 * H, sa = st.orbS + n * TAU / no, rs = (a.orbRad || .07 * H) * sw, ry = a.orbRad ? rs * .42 : rs;
              x += (sd * .05 * H * (1 - sw) + Math.cos(sa) * rs - x) * ck + sd * arc; y += (ty + Math.sin(sa) * ry - y) * ck + hi * arc * .5; z += ((a.orbReach || 2) + Math.sin(sa) * rs * .8 - z) * ck;
            }
            bones[O.i[n]].position.set(x, y, z);
            bones[O.i[n]].scale.setScalar(1 + (a.orbRad ? 1.5 : .5) * ck);      // flying out they grow, so a circling orb reads at the camera's distance
          }
        }
      },
      anchor(name) {
        const v = new T.Vector3(); root.updateMatrixWorld(true);
        const by = n => bones[tp.defs.findIndex(d => d.n === n)];
        if (refs[name]) return refs[name].getWorldPosition(v);
        if (name === 'muzzle') return (refs.tip || refs.blade || by('head')).getWorldPosition(v);
        if (name === 'hand') return (by('hR') || by('head')).getWorldPosition(v);
        if (name === 'head') return (by('head') || bones[0]).getWorldPosition(v).add(new T.Vector3(0, H * .04, 0));
        if (name === 'chest') return (by('chest') || bones[0]).getWorldPosition(v).add(new T.Vector3(0, H * .06, 0));
        if (name === 'feet') return root.getWorldPosition(v);
        return bones[0].getWorldPosition(v);
      },
      mouth() { return 0; },
      // noise dissolve: 0 = solid, 1 = gone. The first call swaps this piece onto its dissolve twins.
      dissolve(k, col) {
        if (!diss) { const u = { uDiss: { value: 0 }, uDH: { value: H * 1.1 }, uDCol: { value: new T.Color(col || PAL[team].fx).multiplyScalar(1.4) } }; diss = { u, b: bodyMat(team, u, mask), g: glowMat(u), i: inkMat(u) }; diss.g.color.copy(glow.color); body.material = diss.b; if (core) core.material = diss.g; if (propB) { diss.pb = bodyMat(team, u, null); propB.material = diss.pb; propB.castShadow = false; } if (propG) propG.material = diss.g; if (ink) ink.material = diss.i; body.castShadow = false; }
        diss.u.uDiss.value = k; hst.d = k;
      },
      dispose() { if (mixer) mixer.stopAllAction(); for (let i = 0; i < hs.length; i++) { const j = HALO.list.indexOf(hs[i]); if (j >= 0) HALO.list.splice(j, 1); } sk.dispose(); glow.dispose(); if (diss) { diss.b.dispose(); if (diss.pb) diss.pb.dispose(); diss.g.dispose(); diss.i.dispose(); } }
    };
    if (VG.ThemeRuntime) VG.ThemeRuntime.throttle(ch);
    return ch;
  }

  VG.CX = {
    build, PAL, U, ARCH, mats: teamMats, preload, mountHalos, HALO, GLB,
    // the rest-pose skeleton of an archetype (bone name, parent, world head position, chain / spin flags): tools/blender/cx_*.py build their armature from this so a sculpted .glb matches the game's joints exactly
    skeleton(type, team) { const tp = template(type, team); return { key: tp.key, H: tp.H, bones: tp.defs.map((d, i) => ({ n: d.n, parent: d.parent >= 0 ? tp.defs[d.parent].n : null, head: [tp.wp[i].x, tp.wp[i].y, tp.wp[i].z] })), chains: tp.meta.chains.map(c => c.names), spin: tp.meta.spin }; }, bodyMat, glowMat, inkMat,
    // rehearsal for the pre-warm: the dissolve programs on a scratch rig, so no program is built mid-capture
    dissolveTwins(team, mask) { const u = { uDiss: { value: .5 }, uDH: { value: 1 }, uDCol: { value: new T.Color(1, 1, 1) } }; return [bodyMat(team, u, mask), glowMat(u), inkMat(u)]; },
    release() { Object.keys(TPL).forEach(k => { const g = TPL[k].geo; if (g.b) g.b.dispose(); if (g.g) g.g.dispose(); if (TPL[k].maskMat) TPL[k].maskMat.dispose(); delete TPL[k]; }); Object.keys(MATS).forEach(t => { const m = MATS[t]; m.body.dispose(); m.glow.dispose(); m.ink.dispose(); delete MATS[t]; }); HALO.list.length = 0; }
  };
})();
