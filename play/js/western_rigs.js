/* Void Gambit - Theme 2 characters (VG.W): articulated stylised live-action figures for the Amber Canyon set.
   Hierarchy: root > hips > (thigh > shin > foot) x2, torso > chest > (neck > head, upper arm > forearm > hand) x2, plus weapon pivots in chest space and spring-driven cloth chains
   (coats, capes, scarves, sashes, hoods). Legs and arms are solved with a two-bone IK. The stride is driven by the DISTANCE walked (feet are planted, never slide): weight transfer
   with hip drop and sway, knee bend, push-off, a counter-twisting torso, counter-swinging arms and a footstep event on every heel strike. Cloth is driven by speed, acceleration
   (a start snaps it back, a stop swings it forward), turning, torso twist and combat "snap" impulses. Weapons live in chest space; both hands IK onto their grips, so one pose
   table (rest / ready / aim / wind / hit ...) drives every stance and strike. The choreography (western_moves.js) tweens those poses and the body channels.
   Surfaces: lathe-profile torsos with a tapered waist and wide shoulder yoke, tapered limbs, capped joints, layered coats, real hats; a warm shader adds height-based ambient
   darkening, sand bounce at the boots and a crimson-to-gold sunset rim so nothing reads chalky or flat.
   White = Swordsmen (ivory base, silver trim), Black = Gunmen (charcoal base, gunmetal trim); every archetype has its own accent colour.
   Body channels read from the actor: stance, lunge, crouch, lean, twist, aimTwist, twistLegs, flare, flareSide, kick, recR, recL, pump, hop, stag, glare, look, chestPitch, noRun,
   sheathed, gazeYaw, elbowR, elbowL, snap, nock, strung, draw, glow, puff, talk, hatTip. */
(function () {
  const VG = window.VG, T = THREE, PI = Math.PI, TAU = PI * 2;
  const v3 = (x, y, z) => new T.Vector3(x, y, z), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, t) => a + (b - a) * t, sm = t => t * t * (3 - 2 * t), rnd = (a, b) => a + Math.random() * (b - a);
  const angDiff = (a, b) => { let d = b - a; while (d > PI) d -= TAU; while (d < -PI) d += TAU; return d; };
  const W = VG.W = VG.W || {}; W.onStep = null;
  const DOWN = v3(0, -1, 0), ZERO = v3(0, 0, 0), UP = v3(0, 1, 0);

  /* ---------- materials: standard PBR plus height-based darkening, sand bounce and a crimson-to-gold sunset rim ---------- */
  const RIM = { value: new T.Color('#ffa457') }, RIM2 = { value: new T.Color('#ff3b4e') }, RIMK = { value: 1 }, mcache = {};
  /* 3-step cel ramp for MeshToonMaterial (NearestFilter, 3 texels): deep sunset shadow -> warm mid shadow -> lit base. r147's toon chunk only reads the .r channel, so rimify() widens it to .rgb and the
     shadow bands carry colour (plum-crimson, then warm amber-brown) instead of just darkening. */
  const TOON_G = (() => { const t = new T.DataTexture(new Uint8Array([112, 72, 94, 255, 192, 142, 122, 255, 255, 247, 236, 255]), 3, 1, T.RGBAFormat); t.minFilter = t.magFilter = T.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
  const TOON_CHUNK = T.ShaderChunk.lights_toon_pars_fragment.replace(/vec3\(\s*texture2D\(\s*gradientMap,\s*coord\s*\)\.r\s*\)/, 'texture2D( gradientMap, coord ).rgb');
  function rimify(m) {
    const toon = !!m.isMeshToonMaterial;
    m.onBeforeCompile = sh => {
      sh.uniforms.uRim = RIM; sh.uniforms.uRim2 = RIM2; sh.uniforms.uRimK = RIMK;
      if (toon) sh.fragmentShader = sh.fragmentShader.replace('#include <lights_toon_pars_fragment>', TOON_CHUNK);
      // height is taken after skinning so GLB (skinned) bodies darken / rim by their POSED height, exactly like the rigid procedural parts
      sh.vertexShader = 'varying float vHy;\n' + sh.vertexShader.replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvHy = (modelMatrix * vec4(transformed, 1.0)).y;');
      sh.fragmentShader = 'uniform vec3 uRim; uniform vec3 uRim2; uniform float uRimK; varying float vHy;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', [
        'float rimf = pow(1.0 - clamp(dot(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), normalize(vViewPosition)), 0.0, 1.0), 2.6);',
        toon ? 'rimf = smoothstep(0.30, 0.36, rimf) * 0.62;' : '',   // toon: a crisp, quantised sunset rim line instead of a soft PBR glow
        'float aoh = mix(0.46, 1.0, smoothstep(0.0, 0.95, vHy));',
        'gl_FragColor.rgb *= aoh;',
        'vec3 rc = mix(uRim2, uRim, smoothstep(0.05, 0.8, vHy));',
        'gl_FragColor.rgb += rc * rimf * uRimK * 0.62 * (0.55 + 0.45 * aoh);',
        'gl_FragColor.rgb += vec3(0.30, 0.12, 0.04) * (1.0 - smoothstep(0.0, 0.3, vHy)) * 0.2;',
        '#include <dithering_fragment>'].join('\n'));
    };
    m.customProgramCacheKey = () => toon ? 'wrim3t' : 'wrim3'; return m;
  }
  /* skin / cloth / hair / leather / wood -> MeshToonMaterial + the 3-step ramp. Only metal (weapon steel, buckles: metalness >= .3) stays PBR, with its highlight kept subtle (capped metalness, rough, low env). */
  const metalP = o => (o.m || 0) >= .3;
  function toonOrMetal(col, o, rDef) {
    const e = o.e || '#000000', ei = o.ei || 1, side = o.two ? T.DoubleSide : T.FrontSide;
    if (metalP(o)) return new T.MeshStandardMaterial({ color: col, roughness: Math.max(o.r == null ? rDef : o.r, .52), metalness: Math.min(o.m, .55), emissive: e, emissiveIntensity: ei, envMapIntensity: o.env == null ? .35 : o.env, side });
    return new T.MeshToonMaterial({ color: col, gradientMap: TOON_G, emissive: e, emissiveIntensity: ei, side });
  }
  function mat(col, o = {}) { const k = col + '|' + (o.r == null ? .85 : o.r) + '|' + (o.m || 0) + '|' + (o.e || '') + '|' + (o.two ? 'D' : ''); return mcache[k] || (mcache[k] = rimify(toonOrMetal(col, o, .85))); }
  const fresh = (col, o = {}) => { const m = rimify(toonOrMetal(col, o, .6)); m.userData.rtOwned = true; return m; };   // per-instance material (glows are animated); rtOwned = freed with the piece (ch.dispose)
  /* the inverted-hull ink line (the 'ink' mesh baked into every body .glb by wg_toon.py): flat charcoal, unlit, front-faces only (the hull's winding is flipped, so only its far side shows = the outline) */
  let _ink = null; const inkMat = () => _ink || (_ink = new T.MeshBasicMaterial({ color: '#15100f', side: T.FrontSide, fog: true }));
  let _pin = null, _wood = null;
  const pinMat = () => _pin || (_pin = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#25262c'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#80869a'; [10, 42].forEach(i => x.fillRect(i, 0, 3, 64)); const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 2); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return rimify(new T.MeshStandardMaterial({ map: t, roughness: .78 })); })());
  const woodMat = () => _wood || (_wood = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#b9854c'; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 46; i++) { x.strokeStyle = i % 3 ? 'rgba(110,68,30,.35)' : 'rgba(235,190,120,.25)'; x.lineWidth = 1 + Math.random() * 2; x.beginPath(); const y0 = Math.random() * 128; x.moveTo(0, y0); for (let q = 1; q <= 4; q++) x.lineTo(q * 32, y0 + Math.sin(q * 1.7 + i) * 6); x.stroke(); } const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.encoding = T.sRGBEncoding; return rimify(new T.MeshStandardMaterial({ map: t, roughness: .55 })); })());

  /* ---------- geometry (cached and shared) ---------- */
  const gcache = {}, gk = (n, a) => n + a.map(x => Math.round(x * 10000)).join(','), G_ = (k, f) => gcache[k] || (gcache[k] = f());
  const box = (w, h, d) => G_(gk('b', [w, h, d]), () => new T.BoxGeometry(w, h, d));
  const cyl = (rt, rb, h, s = 10) => G_(gk('c', [rt, rb, h, s]), () => new T.CylinderGeometry(rt, rb, h, s));
  const sph = (r, ws = 12, hs = 9, ps = 0, pl = TAU, ts = 0, tl = PI) => G_(gk('s', [r, ws, hs, ps, pl, ts, tl]), () => new T.SphereGeometry(r, ws, hs, ps, pl, ts, tl));
  const cone = (r, h, s = 8) => G_(gk('n', [r, h, s]), () => new T.ConeGeometry(r, h, s));
  const tor = (r, t, s = 16, arc = TAU) => G_(gk('t', [r, t, s, arc]), () => new T.TorusGeometry(r, t, 6, s, arc));
  const lathe = (pts, seg = 16) => G_(gk('l', pts.reduce((a, p) => a.concat(p), [seg])), () => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg));
  // a hat brim: a flat ring curled up at the sides and dipped front and back
  const brimGeo = (ri, ro, curl, seg = 32) => G_(gk('r', [ri, ro, curl, seg]), () => { const g = new T.RingGeometry(ri, ro, seg, 3); g.rotateX(-PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), f = clamp((Math.hypot(x, z) - ri) / (ro - ri), 0, 1); p.setY(i, f * f * curl * (Math.cos(2 * Math.atan2(z, x)) - .15)); } g.computeVertexNormals(); return g; });
  function mk(geo, m, x, y, z, parent, o = {}) { const s = new T.Mesh(geo, m); s.position.set(x, y, z); if (o.rx) s.rotation.x = o.rx; if (o.ry) s.rotation.y = o.ry; if (o.rz) s.rotation.z = o.rz; if (o.sx != null || o.sy != null || o.sz != null) s.scale.set(o.sx == null ? 1 : o.sx, o.sy == null ? 1 : o.sy, o.sz == null ? 1 : o.sz); s.castShadow = !!W.shadows; if (parent) parent.add(s); return s; }

  /* ---------- poses: weapon pivot position p (chest space, units of figure height), aim direction d, roll r, two = left hand also on the weapon ---------- */
  const P = (px, py, pz, dx, dy, dz, r = 0, two = 0) => ({ p: v3(px, py, pz), d: v3(dx, dy, dz).normalize(), r, two });
  const mir = p => ({ p: v3(-p.p.x, p.p.y, p.p.z), d: v3(-p.d.x, p.d.y, p.d.z), r: -p.r, two: p.two });
  const mirT = t => { const o = {}; Object.keys(t).forEach(k => { o[k] = mir(t[k]); }); return o; };
  const RP = { // right-hand tables per weapon style (rest = the idle weapon-ready guard)
    pistol: { rest: P(-.15, -.27, .06, 0, -.92, .38), ready: P(-.12, -.1, .2, 0, .1, 1), aim: P(-.08, -.015, .275, .02, .02, 1), wind: P(-.17, -.24, -.03, 0, -.3, .95), up: P(-.13, .03, .18, 0, .9, .45) },
    pistolUp: { rest: P(-.15, .06, .16, 0, .92, .4), ready: P(-.12, -.1, .2, 0, .1, 1), aim: P(-.08, -.015, .275, .02, .02, 1), wind: P(-.17, -.24, -.03, 0, -.3, .95), up: P(-.13, .03, .18, 0, .9, .45) },
    rifle: { rest: P(-.15, -.25, .07, .05, -.72, .69), ready: P(-.07, -.1, .13, .1, .1, 1, 0, 1), aim: P(-.05, -.045, .14, 0, .02, 1, 0, 1), wind: P(-.08, -.2, .06, .3, .1, .95, 0, 1), up: P(-.07, -.05, .1, .2, .8, .6, 0, 1) },
    rifle1: { rest: P(-.16, -.24, .05, 0, -.72, .69), ready: P(-.12, -.08, .2, 0, .05, 1), aim: P(-.08, -.02, .275, 0, .02, 1), wind: P(-.14, -.2, .05, .1, 0, .98), up: P(-.12, .0, .15, .2, .8, .6) },
    launcher: { rest: P(-.13, -.19, .08, 0, -.55, .83, 0, 1), ready: P(-.115, .065, -.005, 0, .05, 1, 0, 1), aim: P(-.115, .07, -.01, 0, .03, 1, 0, 1), wind: P(-.115, .055, .0, 0, .15, 1, 0, 1) },
    rapier: { rest: P(-.15, -.26, .04, 0, -.82, .57), ready: P(-.12, -.07, .24, .02, .08, 1), wind: P(-.14, -.04, .06, 0, .04, 1), hit: P(-.07, -.015, .3, 0, .02, 1), low: P(-.1, -.22, .16, .1, -.5, .85), cutUp: P(-.1, .15, .22, .1, .75, .62), hi: P(-.2, .16, .0, -.4, .78, .2), cross: P(.08, -.17, .24, .6, -.55, .55), salute: P(-.1, .14, .16, .0, .95, .3) },
    katana: { rest: P(-.02, -.2, .15, .45, -.72, -.52, 0, 1), wind: P(.09, -.25, .04, .6, -.25, -.75), draw: P(-.02, -.1, .2, .2, -.05, .98), hit: P(-.09, -.03, .25, -.7, 0, .75, 0, 1), after: P(-.12, -.08, .22, -.8, -.2, .6, 0, 1), raise: P(-.1, .12, .18, -.2, .85, .5, 0, 1), ready: P(-.07, -.06, .24, 0, .08, 1, 0, 1) },
    ninja: { rest: P(-.16, -.25, -.02, -.1, -.55, -.83), ready: P(-.12, -.1, .2, 0, .05, 1), wind: P(-.16, -.2, -.06, 0, 0, .98), hit: P(-.09, -.02, .27, 0, 0, 1), raise: P(-.12, .16, .1, 0, .85, .5), chop: P(-.08, -.14, .25, 0, -.5, .85) },
    spear: { rest: P(-.15, -.25, .05, .05, -.8, .6), ready: P(-.1, -.1, .14, 0, .12, 1), wind: P(-.14, -.02, -.02, 0, .1, 1), hit: P(-.06, -.03, .26, 0, -.1, 1), leap: P(-.08, .1, .2, 0, -.5, .85) },
    arrow: { rest: P(-.15, -.25, .03, 0, -.3, .95), quiv: P(-.08, .1, -.12, 0, .55, .85), ready: P(.135, 0, .075, .35, 0, .94), draw: P(.09, .07, -.002, .95, 0, .31), release: P(-.01, .08, -.04, .95, 0, .31) },
    mob: { rest: P(-.15, -.25, .06, 0, -.85, .52), ready: P(-.12, -.1, .2, 0, .1, 1), aim: P(-.08, -.015, .275, .02, .02, 1), wind: P(-.17, -.24, -.03, 0, -.3, .95), side: P(-.4, .05, .1, -.95, 0, .31, -.9) }
  };
  const FREE = { rest: P(.14, -.25, .03, 0, 0, 1), ready: P(.15, -.15, .06, 0, 0, 1), guard: P(.17, .06, -.12, 0, 0, 1), balance: P(.2, -.02, -.06, 0, 0, 1), aim: P(.08, -.015, .27, 0, 0, 1), hip: P(.12, -.24, .0, 0, 0, 1), hat: P(.075, .16, .09, 0, 0, 1) };
  const LP = { // left-hand tables (weapon in the left hand, or a free hand: only p matters)
    pistol: mirT(RP.pistol),
    dagger: { rest: P(.15, -.25, .03, 0, -.85, .5), ready: P(.13, -.09, .18, 0, .1, 1), hit: P(.08, -.02, .26, 0, .05, 1), cross: P(-.02, -.12, .22, -.6, -.3, .7), guard: P(.15, .0, .14, -.1, .2, 1) },
    shield: { rest: P(.15, -.1, .16, .25, 0, 1), brace: P(.11, -.03, .2, 0, 0, 1), hit: P(.12, -.04, .22, 0, 0, 1), up: P(.13, .02, .2, 0, .15, 1) },
    bow: { rest: P(.15, -.26, .05, 0, -.45, .9), ready: P(.16, 0, .15, .35, 0, .94), aim: P(.385, .05, .09, .95, 0, .31) },
    free: FREE,
    duel: Object.assign({}, FREE, { rest: P(.15, -.25, .02, 0, 0, 1) })
  };
  const STAG = { R: P(-.27, -.04, .03, -.7, .45, .3), L: P(.27, -.04, .03, .7, .45, .3) };

  /* ---------- the figure ---------- */
  const LS = { L1: .245, L2: .235, AL1: .165, AL2: .15, ankle: .04 };
  function ik2(up, lo, tgt, pole, L1, L2) {
    const s = up.position, d = _d.copy(tgt).sub(s); let r = d.length(); const rm = (L1 + L2) * .997; if (r > rm) { d.multiplyScalar(rm / r); r = rm; } if (r < .03) { r = .03; if (d.lengthSq() < 1e-8) d.set(0, -1, 0); d.setLength(r); }
    const dn = _dn.copy(d).normalize(), a = (L1 * L1 - L2 * L2 + r * r) / (2 * r), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)), pp = _pp.copy(pole); pp.addScaledVector(dn, -pp.dot(dn)); if (pp.lengthSq() < 1e-6) pp.set(0, 0, 1); pp.normalize();
    const el = _el.copy(s).addScaledVector(dn, a).addScaledVector(pp, h), end = _en.copy(s).add(d);
    up.quaternion.setFromUnitVectors(DOWN, _t.copy(el).sub(s).normalize()); lo.quaternion.setFromUnitVectors(DOWN, _t.copy(end).sub(el).normalize().applyQuaternion(_q.copy(up.quaternion).invert()));
  }
  const _d = v3(0, 0, 0), _dn = v3(0, 0, 0), _pp = v3(0, 0, 0), _el = v3(0, 0, 0), _en = v3(0, 0, 0), _t = v3(0, 0, 0), _q = new T.Quaternion(), _q2 = new T.Quaternion(), _m = new T.Matrix4(), _m2 = new T.Matrix4(), _m3 = new T.Matrix4(), _tg = v3(0, 0, 0), _g2 = v3(0, 0, 0), _pl = [v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 1)];
  const lookQ = (d, roll, out) => { const up = Math.abs(d.y) > .97 ? v3(0, 0, 1) : UP; _m.lookAt(ZERO, _t.copy(d).negate(), up); out.setFromRotationMatrix(_m); if (roll) out.multiply(_q2.setFromAxisAngle(v3(0, 0, 1), roll)); return out; };

  /* ---------- cloth: a chain of 3-4 panels hanging from `parent`; each segment is a spring-damped hinge (back + sideways) driven by speed, acceleration, turning, body twist, gusts and combat snaps ---------- */
  function chain(parent, x, y, z, w, len, thick, m, m2, o = {}) {
    const root = new T.Group(); root.position.set(x, y, z); parent.add(root); const segs = [], n = o.n || 3, fl = o.flare == null ? .12 : o.flare; let par = root;
    for (let i = 0; i < n; i++) {
      const sg = new T.Group(); if (i) sg.position.y = -len; par.add(sg); const ww = w * (1 + fl * i), mesh = new T.Mesh(box(ww, len, thick), m2 ? [m, m, m, m, m2, m] : m); mesh.position.y = -len / 2; mesh.castShadow = !!W.shadows; sg.add(mesh);
      if (o.pointed && i === n - 1) { const tail = new T.Mesh(cone(ww * .7071, len * .95, 4), m); tail.rotation.set(PI, PI / 4, 0); tail.scale.z = .1; tail.position.y = -len - len * .46; tail.castShadow = !!W.shadows; sg.add(tail); }
      segs.push(sg); par = sg;
    }
    return { root, segs, ang: segs.map(() => 0), vel: segs.map(() => 0), side: segs.map(() => 0), sv: segs.map(() => 0), k: o.k || 36, c: o.c || 5.2, gain: o.gain == null ? 1 : o.gain, rest: o.rest == null ? .05 : o.rest, accG: o.accG == null ? 1.15 : o.accG, turnG: o.turnG == null ? 1 : o.turnG, snapG: o.snapG == null ? 1 : o.snapG, ph: Math.random() * 6 };
  }
  function chainUpdate(c, dt, D, t) {
    if (!dt) return; const n = c.segs.length;
    for (let i = 0; i < n; i++) {
      const f = (i + 1) / n, kk = c.k * (1 - .3 * f), cc = c.c * (1 - .12 * f);
      const wg = c.windG == null ? 1 : c.windG;   // per-chain wind gain (CLOTH table): capes / bandanas catch more, coat skirts less
      const tgt = (c.rest + D.back * (.42 + .58 * f) + (D.flare * .5 + .04) * f + (D.wind * wg + Math.sin(t * 1.3 + c.ph + i * .8) * .035) * f) * c.gain, tl = ((D.lat + (D.wlat || 0) * wg) * f + Math.sin(t * 1.1 + c.ph) * .02 * f) * c.gain;
      if (D.kick) { c.vel[i] += D.kick * c.snapG * (.45 + .55 * f) * 7; c.sv[i] += D.kick * c.snapG * (i & 1 ? -1 : 1) * 3.2 * f; }
      c.vel[i] += (D.acc * c.accG * f * f * .55 + ((tgt - c.ang[i]) * kk - c.vel[i] * cc)) * dt; c.ang[i] += c.vel[i] * dt;
      c.sv[i] += (-D.yr * c.turnG * f * f * .5 + ((tl - c.side[i]) * kk - c.sv[i] * cc)) * dt; c.side[i] += c.sv[i] * dt;
      c.segs[i].rotation.x = clamp(c.ang[i], -.5, 1.55) * (i === 0 ? 1 : .88); c.segs[i].rotation.z = clamp(c.side[i], -.7, .7);
    }
  }

  /* ---------- weapons: built along +Z in pivot space, origin = the right-hand grip. Sizes in absolute units (H already applied) ---------- */
  function weapons(H, C) {
    const u = n => n * H, metal = mat(C.metal || '#707680', { m: .8, r: .4 }), dark = mat('#222126', { m: .6, r: .5 }), wood = mat(C.wood || '#5b3a22', { r: .8 }), brass = mat('#c89a3c', { m: .85, r: .35 }), acc = mat(C.accent, { r: .6 }), steel = mat('#d8dde6', { m: .95, r: .22 }), accE = mat(C.accent, { r: .4, e: C.accent, ei: .9 });
    // a blade built from 6 short boxes, each tilted a little more so the whole blade curves (curve = total bend in radians, tip rises)
    const blade = (g, len, w, curve = 0, z0 = .03, m = steel) => { const n = 6, L = u(len) / n; let par = g, z = u(z0); for (let i = 0; i < n; i++) { const seg = new T.Group(); seg.position.z = z; seg.rotation.x = -curve / n; par.add(seg); mk(box(u(w), u(.004 + .004 * (1 - i / n)), L * 1.03), m, 0, 0, L / 2, seg); par = seg; z = L; } return { last: par, L: u(len) }; };
    return {
      revolver() { const g = new T.Group(); mk(box(u(.02), u(.03), u(.1)), metal, 0, u(.012), u(.065), g); mk(cyl(u(.027), u(.027), u(.05), 10), metal, 0, u(.01), u(.02), g, { rx: PI / 2 }); mk(box(u(.026), u(.07), u(.032)), wood, 0, -u(.04), -u(.025), g, { rx: -.35 }); mk(box(u(.01), u(.016), u(.02)), dark, 0, u(.03), -u(.03), g); mk(cyl(u(.012), u(.012), u(.012), 8), brass, 0, u(.012), u(.118), g, { rx: PI / 2 }); mk(tor(u(.028), u(.004), 12), accE, 0, u(.01), u(.045), g); return { g, gripR: [0, 0, 0], muzzle: [0, u(.012), u(.125)], eject: [u(.01), u(.01), u(.01)] }; },
      carbine() { const g = new T.Group(); mk(box(u(.032), u(.056), u(.17)), wood, 0, -u(.01), -u(.15), g); mk(box(u(.034), u(.05), u(.16)), dark, 0, 0, u(.0), g); mk(cyl(u(.012), u(.012), u(.3), 8), metal, 0, u(.012), u(.23), g, { rx: PI / 2 }); mk(box(u(.03), u(.03), u(.14)), wood, 0, 0, u(.14), g); mk(box(u(.014), u(.022), u(.02)), dark, 0, u(.036), u(.07), g); mk(box(u(.026), u(.07), u(.03)), wood, 0, -u(.045), -u(.02), g, { rx: -.3 }); mk(tor(u(.016), u(.004), 10), accE, 0, u(.012), u(.34), g, {}); mk(cyl(u(.013), u(.013), u(.12), 8), metal, 0, u(.05), u(.05), g, { rx: PI / 2 }); return { g, gripR: [0, -u(.02), 0], gripL: [0, -u(.012), u(.11)], muzzle: [0, u(.012), u(.385)], eject: [u(.02), u(.02), 0] }; },
      shotgun() { const g = new T.Group(); mk(box(u(.036), u(.062), u(.19)), wood, 0, -u(.012), -u(.16), g); mk(box(u(.04), u(.055), u(.15)), dark, 0, 0, u(.0), g); mk(cyl(u(.017), u(.017), u(.42), 8), metal, 0, u(.014), u(.26), g, { rx: PI / 2 }); mk(cyl(u(.014), u(.014), u(.34), 8), metal, 0, -u(.014), u(.22), g, { rx: PI / 2 }); const pump = new T.Group(); pump.position.set(0, -u(.012), u(.19)); g.add(pump); mk(box(u(.04), u(.036), u(.1)), wood, 0, 0, 0, pump); mk(box(u(.042), u(.01), u(.104)), acc, 0, u(.02), 0, pump); mk(box(u(.026), u(.07), u(.03)), wood, 0, -u(.05), -u(.02), g, { rx: -.3 }); mk(cyl(u(.02), u(.02), u(.01), 8), brass, 0, u(.014), u(.475), g, { rx: PI / 2 }); return { g, pump, gripR: [0, -u(.02), 0], gripL: [0, -u(.02), u(.19)], muzzle: [0, u(.014), u(.48)], eject: [u(.02), u(.02), u(.02)] }; },
      launcher() { const g = new T.Group(); mk(cyl(u(.046), u(.046), u(.5), 12), mat('#4a4f45', { m: .4, r: .6 }), 0, 0, u(.05), g, { rx: PI / 2 }); mk(cyl(u(.056), u(.046), u(.08), 12), dark, 0, 0, -u(.22), g, { rx: PI / 2 }); mk(cyl(u(.05), u(.052), u(.04), 12), accE, 0, 0, u(.29), g, { rx: PI / 2 }); mk(cyl(u(.02), u(.036), u(.1), 8), mat('#cfc7b2', { m: .4, r: .5 }), 0, 0, u(.32), g, { rx: PI / 2 }); mk(cone(u(.022), u(.06), 8), mat('#c0392b'), 0, 0, u(.4), g, { rx: PI / 2 }); mk(box(u(.026), u(.07), u(.03)), wood, 0, -u(.06), u(.0), g); mk(box(u(.024), u(.06), u(.03)), wood, 0, -u(.055), u(.17), g); mk(box(u(.02), u(.03), u(.06)), dark, 0, u(.055), u(.05), g); mk(cyl(u(.03), u(.03), u(.1), 8), acc, 0, u(.04), -u(.1), g, { rx: PI / 2 }); return { g, gripR: [0, -u(.16), u(.0)], gripL: [0, -u(.11), u(.17)], muzzle: [0, 0, u(.42)], back: [0, 0, -u(.28)], eject: [0, 0, 0] }; },
      rapier(curve = 0, handleLen = .07) { const g = new T.Group(); mk(cyl(u(.011), u(.012), u(handleLen), 8), mat(C.accent, { r: .5 }), 0, 0, -u(handleLen) / 2, g, { rx: PI / 2 }); mk(sph(u(.017), 8, 6), brass, 0, 0, -u(handleLen) - u(.005), g); mk(sph(u(.034), 12, 6, 0, TAU, 0, PI / 2), brass, 0, 0, u(.022), g, { rx: PI / 2 }); mk(box(u(.1), u(.007), u(.007)), brass, 0, 0, u(.028), g); const b = blade(g, .56, .012, curve, .03); const tip = new T.Group(); tip.position.z = b.L * .05; b.last.add(tip); return { g, gripR: [0, 0, 0], tipObj: tip, baseObj: g, tip: [0, 0, u(.59)], base: [0, 0, u(.04)], muzzle: [0, 0, u(.59)] }; },
      katana() { const g = new T.Group(); mk(cyl(u(.013), u(.013), u(.15), 8), mat('#1c1a1c', { r: .8 }), 0, 0, -u(.075), g, { rx: PI / 2 }); mk(cyl(u(.0145), u(.0145), u(.04), 8), acc, 0, 0, -u(.05), g, { rx: PI / 2 }); mk(cyl(u(.0145), u(.0145), u(.04), 8), acc, 0, 0, -u(.115), g, { rx: PI / 2 }); mk(cyl(u(.034), u(.034), u(.006), 14), brass, 0, 0, u(.01), g, { rx: PI / 2 }); const bl = new T.Group(); g.add(bl); const b = blade(bl, .55, .014, .28, .02); const sheath = new T.Group(); g.add(sheath); const sc = mat('#15101a', { r: .35, m: .2 }); mk(box(u(.03), u(.026), u(.52)), sc, 0, 0, u(.28), sheath); mk(box(u(.034), u(.03), u(.025)), acc, 0, 0, u(.03), sheath); mk(box(u(.034), u(.03), u(.025)), acc, 0, 0, u(.56), sheath); const tip = new T.Group(); tip.position.z = b.L * .03; b.last.add(tip); const o = { g, bl, sheath, gripR: [0, 0, 0], gripL: [0, 0, -u(.1)], tipObj: tip, baseObj: g, tip: [0, 0, u(.57)], base: [0, 0, u(.03)] }; o.setSheathed = s => { bl.visible = !s; sheath.visible = s; }; o.setSheathed(true); return o; },
      ninjato() { const g = new T.Group(); mk(cyl(u(.012), u(.012), u(.1), 8), mat('#17151a'), 0, 0, -u(.05), g, { rx: PI / 2 }); mk(box(u(.05), u(.05), u(.008)), dark, 0, 0, u(.01), g); const b = blade(g, .3, .016, 0, .02, mat('#cdd3dc', { m: .9, r: .3 })); const tip = new T.Group(); b.last.add(tip); tip.position.z = b.L * .05; return { g, gripR: [0, 0, 0], tipObj: tip, baseObj: g, tip: [0, 0, u(.33)], base: [0, 0, u(.03)] }; },
      dagger(kunai) { const g = new T.Group(); mk(cyl(u(.01), u(.01), u(.07), 8), mat('#17151a'), 0, 0, -u(.035), g, { rx: PI / 2 }); if (kunai) mk(tor(u(.018), u(.004), 10), metal, 0, 0, -u(.08), g); mk(box(u(.03), u(.012), u(.008)), brass, 0, 0, u(.005), g); const b = blade(g, .16, .018, 0, .01); const tip = new T.Group(); b.last.add(tip); tip.position.z = b.L * .05; return { g, gripR: [0, 0, 0], tipObj: tip, baseObj: g, tip: [0, 0, u(.17)], base: [0, 0, u(.02)] }; },
      spear() { const g = new T.Group(); mk(cyl(u(.012), u(.012), u(1.0), 8), wood, 0, 0, u(.12), g, { rx: PI / 2 }); mk(cone(u(.026), u(.17), 4), steel, 0, 0, u(.7), g, { rx: PI / 2 }); mk(cyl(u(.02), u(.02), u(.03), 8), brass, 0, 0, u(.6), g, { rx: PI / 2 }); mk(cone(u(.03), u(.1), 8), acc, 0, 0, u(.57), g, { rx: -PI / 2 }); mk(cyl(u(.014), u(.012), u(.02), 8), brass, 0, 0, -u(.38), g, { rx: PI / 2 }); const tip = new T.Group(); tip.position.z = u(.79); g.add(tip); return { g, gripR: [0, 0, 0], tipObj: tip, baseObj: g, tip: [0, 0, u(.79)], base: [0, 0, u(.6)], muzzle: [0, 0, u(.79)] }; },
      shield() { const g = new T.Group(), rm = mat(C.accent, { m: .7, r: .4 }); mk(cyl(u(.125), u(.125), u(.022), 22), mat(C.trim || '#b9bfca', { m: .7, r: .45 }), 0, 0, u(.02), g, { rx: PI / 2 }); mk(tor(u(.122), u(.012), 24), rm, 0, 0, u(.032), g); mk(sph(u(.034), 10, 6), rm, 0, 0, u(.035), g, { sz: .6 }); mk(box(u(.02), u(.15), u(.008)), rm, 0, 0, u(.034), g); mk(box(u(.15), u(.02), u(.008)), rm, 0, 0, u(.034), g); return { g, gripR: [0, 0, -u(.0)], tip: [0, 0, u(.04)], base: [0, 0, u(.04)] }; },
      // recurve bow (held in the left hand): bendable limbs and a string that follows the drawing hand
      bow(riser) {   // riser = the machined GLB riser (weapons.glb), else the old wooden grip; the limbs + string stay procedural so they can flex
        const g = new T.Group(), wd = riser ? mat('#8a5a2e', { r: .5 }) : mat('#7a5230', { r: .5 }), wd2 = mat('#4a301a', { r: .6 }), ell = u(.05), bd = [.13, .12, .1, .02, -.3], SEG = 5;
        if (riser) g.add(riser.g); else { mk(box(u(.026), u(.11), u(.03)), wd2, 0, 0, 0, g); mk(box(u(.03), u(.05), u(.034)), mat('#23201a', { r: .8 }), 0, 0, 0, g); mk(box(u(.008), u(.012), u(.05)), brass, 0, u(.03), u(.02), g); }
        const limbs = [1, -1].map(sd => { const root = new T.Group(); root.position.y = sd * u(.055); g.add(root); const segs = []; let par = root; for (let i = 0; i < SEG; i++) { const sg = new T.Group(); if (i) sg.position.y = sd * ell; par.add(sg); mk(box(u(.03 - .0048 * i), ell * 1.05, u(.018 - .0022 * i)), i === SEG - 1 ? acc : wd, 0, sd * ell / 2, 0, sg); segs.push(sg); par = sg; } mk(sph(u(.008), 6, 5), accE, 0, sd * ell, 0, par); return { segs, sd }; });
        const sm_ = mat('#efe8d0', { r: .5 }), s1 = mk(box(u(.0035), u(.0035), 1), sm_, 0, 0, 0, g), s2 = mk(box(u(.0035), u(.0035), 1), sm_, 0, 0, 0, g), tips = [v3(0, 0, 0), v3(0, 0, 0)], nock = v3(0, 0, 0), _a = v3(0, 0, 0);
        const place = (m, a, b) => { m.position.copy(a).add(b).multiplyScalar(.5); _a.copy(b).sub(a); const L = Math.max(1e-4, _a.length()); m.scale.set(1, 1, L); m.quaternion.setFromUnitVectors(v3(0, 0, 1), _a.divideScalar(L)); };
        const upd = (draw, nockL, vib = 0) => {
          limbs.forEach((lb, li) => { let th = 0, y = lb.sd * u(.055), z = 0; lb.segs.forEach((sg, i) => { const b = bd[i] * (i < 3 ? 1 + .55 * draw : 1 + .2 * draw); sg.rotation.x = -lb.sd * b; th += b; y += lb.sd * ell * Math.cos(th); z -= ell * Math.sin(th); }); tips[li].set(0, y, z); });
          const brace = (tips[0].z + tips[1].z) / 2; if (nockL) nock.set(0, clamp(nockL.y, -u(.06), u(.06)), Math.min(nockL.z, brace)); else nock.set(0, 0, brace + vib);
          place(s1, tips[0], nock); place(s2, nock, tips[1]);
        };
        upd(0, null); g.traverse(m => { if (m.isMesh) m.userData.gw = true; }); return { g, gripR: [0, 0, 0], update: upd, tip: [0, u(.3), 0], base: [0, -u(.3), 0] };
      },
      // an emerald-tipped arrow; origin = the nock end where the right hand holds it. The head glows (animated per instance)
      arrow() {
        const g = new T.Group(), shaft = mat('#d9c7a0', { r: .6 }), tm = fresh(C.accent, { r: .3, e: C.accent, ei: 1.2 }), fl = mat(C.accent, { r: .6, two: true });
        mk(cyl(u(.0065), u(.0065), u(.4), 6), shaft, 0, 0, u(.2), g, { rx: PI / 2 }); mk(cone(u(.014), u(.055), 6), tm, 0, 0, u(.4275), g, { rx: PI / 2 }); mk(sph(u(.008), 6, 5), brass, 0, 0, u(.004), g);
        for (let i = 0; i < 3; i++) { const f = new T.Group(); f.rotation.z = i * TAU / 3; g.add(f); mk(box(u(.002), u(.024), u(.06)), fl, 0, u(.014), u(.045), f); }
        return { g, gripR: [0, 0, u(.014)], tip: [0, 0, u(.455)], base: [0, 0, 0], muzzle: [0, 0, u(.455)], back: [0, 0, 0], glow: k => { tm.emissiveIntensity = .7 + 3.4 * k; } };
      },
      // compact drum-magazine submachine pistol: a mobster's "tommy"
      tommy() { const g = new T.Group(), drum = mat('#3a3c42', { m: .7, r: .4 }); mk(box(u(.03), u(.045), u(.13)), dark, 0, u(.006), u(.05), g); mk(cyl(u(.011), u(.011), u(.075), 8), metal, 0, u(.012), u(.14), g, { rx: PI / 2 }); mk(cyl(u(.017), u(.017), u(.07), 10), dark, 0, u(.012), u(.1), g, { rx: PI / 2 }); mk(box(u(.026), u(.02), u(.02)), metal, 0, u(.012), u(.178), g); mk(box(u(.026), u(.05), u(.03)), wood, 0, -u(.04), u(.09), g, { rx: .1 }); mk(box(u(.026), u(.07), u(.032)), wood, 0, -u(.045), -u(.02), g, { rx: -.3 }); mk(cyl(u(.042), u(.042), u(.028), 14), drum, 0, -u(.055), u(.045), g, { rz: PI / 2 }); mk(tor(u(.034), u(.005), 14), accE, u(.016), -u(.055), u(.045), g, { ry: PI / 2 }); mk(box(u(.012), u(.014), u(.012)), brass, 0, u(.036), u(.0), g); return { g, gripR: [0, 0, 0], muzzle: [0, u(.012), u(.185)], eject: [u(.018), u(.02), u(.04)] }; }
    };
  }

  /* ---------- the roster: white = swordsmen, black = gunmen ---------- */
  const BASE = {
    white: { coat: '#b6ac96', coatD: '#8a826d', pants: '#a59c87', boots: '#5d5040', leather: '#5f4f3a', metal: '#aab0ba', trim: '#c2c7d0', wood: '#8a6a48' },
    black: { coat: '#2e2f35', coatD: '#1a1b20', pants: '#222328', boots: '#17130f', leather: '#4a382c', metal: '#6f747c', trim: '#7a7f88', wood: '#4a2f1c' }
  };
  const DEFS = {
    'white:king': { name: 'Gothic Noble Duelist', H: 1.6, skin: '#dfc3a6', hair: '#7a5a3c', accent: '#b01e34', accent2: '#c9cdd6', coat: 'frock', cape: 1, hat: 'tricorn', feather: '#ece8dc', hair_: 'long', pauld: 1, bracers: 1, greaves: 1, collar: 1, weapon: 'rapier', ws: 1.22, R: RP.rapier, Lt: LP.duel, gait: { step: .44, lift: .034, hipYaw: .09, sway: .6, swing: .2, lean: .05, bounce: 0, wt: 1.0, bend: .05 }, lead: 0, sash: 0, shoulder: 1.08, idle: { stance: .95, crouch: .34, lean: .07, twist: .36 } },
    'white:queen': { name: 'Masked Cape Vigilante', gw: { R: 'saber', L: 'parry' }, H: 1.6, skin: '#e3c9b0', hair: '#231c28', accent: '#8c1f3e', accent2: '#d8c8a0', coat: 'jacket', cape: 2, hat: 'wide', hatCol: '#cfc6b2', feather: '#f1eee4', mask: 'domino', collar: 1, bracers: 1, greaves: 1, weapon: 'rapier+dagger', ws: 1.2, R: RP.rapier, Lt: LP.dagger, gait: { step: .41, lift: .032, hipYaw: .08, sway: .5, swing: .18, lean: .06, bounce: .006, wt: .9, bend: .06 }, lead: 0, sash: 0, idle: { stance: 1.0, crouch: .38, lean: .08, twist: .4 } },
    'white:rook': { name: 'Frontier Marshal', gw: { R: 'xiphos' }, H: 1.392, skin: '#d0ae8c', hair: '#4a3020', accent: '#b07a34', accent2: '#e0b66a', coat: 'tabard', cape: 1, hat: 'wide', bracers: 1, weapon: 'broad blade', ws: 1.25, R: RP.spear, Lt: LP.free, gait: { step: .38, lift: .032, hipYaw: .06, sway: .8, swing: .16, lean: 0, bounce: .01, wt: 1.4, bend: .05 }, lead: 1, bulk: 1.14, shoulder: 1.1, idle: { stance: 1.0, crouch: .42, lean: .03, twist: .22 } },
    'white:bishop': { name: 'Silver-Filigree Officer Duelist', gw: { R: 'officer_saber' }, H: 1.488, skin: '#d0ae8a', hair: '#2a2018', accent: '#b01e34', accent2: '#c9cdd6', coat: 'frock', cape: 1, hat: 'none', pauld: 1, bracers: 1, weapon: 'rapier', ws: 1.22, R: RP.rapier, Lt: LP.free, gait: { step: .41, lift: .03, hipYaw: .055, sway: .4, swing: .09, lean: .04, bounce: .002, wt: 1.1, crouch: .05, bend: .06 }, lead: 1, sash: 1, idle: { stance: 1.0, crouch: .44, lean: .06, twist: .32 } },
    'white:knight': { name: 'Silver-Hood Stealth Shinobi', gw: { R: 'shinobi_blade', L: 'shinobi_blade_s' }, H: 1.488, skin: '#c8a684', hair: '#101018', accent: '#2a4aa0', accent2: '#9ec4ff', col: { pants: '#2b2b32' }, coat: 'jacket', cape: 0, hat: 'none', scarf: 0, pauld: 1, bracers: 1, greaves: 1, weapon: 'ninjato+kunai', ws: 1.25, R: RP.ninja, Lt: LP.dagger, gait: { step: .43, lift: .03, hipYaw: .07, sway: .4, swing: .22, lean: .1, bounce: .005, wt: .6, crouch: .08, bend: .07 }, lead: 0, sash: 1, idle: { stance: 1.0, crouch: .5, lean: .15, twist: .42 } },
    'white:pawn': { name: 'Hooded Elf Archer', gw: { R: 'arrow', bow: 'bow_riser' }, H: 1.12, skin: '#efd8be', hair: '#e9e4c8', accent: '#1fbf70', accent2: '#ffd36a', coat: 'tunic', cloak: 1, hat: 'none', ears: 1, quiver: 1, sash: 1, bracers: 1, weapon: 'bow', ws: 1.3, R: RP.arrow, Lt: LP.bow, bulk: .94, gait: { step: .38, lift: .04, hipYaw: .07, sway: .6, swing: .22, lean: .1, bounce: .02, wt: .6, bend: .07 }, lead: 0, idle: { stance: .75, crouch: .32, lean: .11, twist: .3 } },
    'black:king': { name: 'Twin-Revolver Gunslinger', H: 1.6, skin: '#cfae8c', hair: '#2a2018', accent: '#c8262a', accent2: '#c9902a', coat: 'duster', cape: 0, hat: 'wide', hatBand: '#c9902a', mask: 'bandana', collar: 1, bandolier: 1, weapon: 'twin', ws: 1.3, R: RP.pistol, Lt: LP.pistol, gait: { step: .46, lift: .034, hipYaw: .1, sway: .7, swing: .18, lean: -.02, bounce: .006, wt: 1.1, spur: 1, bend: .05 }, lead: 0, sash: 0, shoulder: 1.1, idle: { stance: .95, crouch: .34, lean: .0, twist: .28 } },
    'black:queen': { name: 'Cold-Precision Marksman', gw: { R: 'sniper' }, H: 1.6, skin: '#dcc0a4', hair: '#2b2420', accent: '#4fd0ff', accent2: '#cfd6e0', coat: 'frock', cape: 0, hat: 'none', scarf: 2, collar: 1, bracers: 1, greaves: 1, weapon: 'carbine+pistol', ws: 1.25, R: RP.rifle1, Lt: LP.pistol, gait: { step: .41, lift: .03, hipYaw: .055, sway: .25, swing: .07, lean: .03, bounce: 0, wt: .9, bend: .06 }, lead: 0, idle: { stance: 1.0, crouch: .38, lean: .06, twist: .42 } },
    'black:rook': { name: 'Tactical Shotgun Enforcer', gw: { R: 'shotgun' }, H: 1.392, skin: '#b48868', hair: '#1c1612', accent: '#e0701a', accent2: '#ffb060', coat: 'duster', cape: 0, hat: 'none', fur: 1, bracers: 1, bandolier: 1, weapon: 'shotgun', ws: 1.28, R: RP.rifle, Lt: LP.free, gait: { step: .37, lift: .034, hipYaw: .055, sway: .85, swing: .1, lean: .05, bounce: .012, wt: 1.6, bend: .05 }, lead: 1, bulk: 1.18, shoulder: 1.12, idle: { stance: 1.0, crouch: .42, lean: .07, twist: .3 } },
    'black:bishop': { name: 'Weathered Cowboy Heavy Enforcer', gw: { R: 'pump_gun' }, H: 1.488, skin: '#d6b496', hair: '#2a1a12', accent: '#d2681e', accent2: '#ffb060', coat: 'duster', cape: 0, hat: 'none', fur: 1, bracers: 1, greaves: 1, weapon: 'shotgun', ws: 1.28, R: RP.rifle, Lt: LP.free, gait: { step: .38, lift: .03, hipYaw: .06, sway: .5, swing: .22, lean: .06, bounce: .008, wt: 1.0, scan: 1, bend: .06 }, lead: 0, sash: 0, idle: { stance: .9, crouch: .36, lean: .08, twist: .36 } },
    'black:knight': { name: 'Chaotic Demo-Wildcard', cigar: 1, gw: { R: 'launcher' }, H: 1.488, skin: '#c4a07e', hair: '#1a1420', accent: '#7a35b8', accent2: '#2fa04a', coat: 'duster', cape: 0, hat: 'none', collar: 1, scarf: 0, bracers: 1, greaves: 1, weapon: 'launcher', ws: 1.45, R: RP.launcher, Lt: LP.free, gait: { step: .42, lift: .04, hipYaw: .09, sway: .7, swing: .26, lean: .06, bounce: .015, wt: 1.0, bend: .07 }, lead: 1, sash: 0, idle: { stance: .9, crouch: .4, lean: .08, twist: .36 } },
    'black:pawn': { name: 'Living Wooden Mobster Dummy', gw: { R: 'tommy' }, H: 1.12, skin: '#b27b43', hair: '#2a1c10', accent: '#2f5bff', accent2: '#7fe8ff', col: { coat: '#2a2b31', coatD: '#16226a', pants: '#2a2b31', boots: '#0f0e10', leather: '#2b1d14' }, pin: 1, wood: 1, dummy: 1, coat: 'suit', cape: 0, hat: 'none', weapon: 'tommy', ws: 1.2, R: RP.mob, Lt: LP.free, bulk: 1.06, headScale: 1.22, headTilt: -.09, gait: { step: .32, lift: .024, hipYaw: .12, sway: .9, swing: .22, lean: -.03, bounce: .008, wt: .95, bend: .02, snap: 1, tilt: .07 }, lead: 0, idle: { stance: .75, crouch: .26, lean: -.02, twist: .3 } }
  };
  const WTYPE = { 'rapier': 'rapier', 'rapier+dagger': 'rapier', 'spear+shield': 'spear', 'katana': 'katana', 'ninjato+kunai': 'ninjato', 'bow': 'arrow', 'twin': 'revolver', 'carbine': 'carbine', 'carbine+pistol': 'carbine', 'shotgun': 'shotgun', 'revolver+blaster': 'revolver', 'carbine+blaster': 'carbine', 'launcher': 'launcher', 'revolver': 'revolver', 'tommy': 'tommy' };

  /* ---------- GLB bodies (Blender pipeline, tools/blender/wg_*.py): a sculpted skinned body + weapon replaces the procedural meshes of an archetype.
     The procedural driver groups (hips, legs, torso, chest, neck, head, arms) still run the IK / stride / pose tables; every frame each bone copies its driver's
     root-space rotation on top of its own rest rotation. Cloth / hair bones (kind[_tag]_NN) get their own spring chains. Missing file or loader = procedural fallback. ---------- */
  const GLB_SRC = { 'white:king': 'models/western/white_king.glb?v=14', 'black:king': 'models/western/black_king.glb?v=12', 'white:queen': 'models/western/white_queen.glb?v=13', 'black:queen': 'models/western/black_queen.glb?v=14', 'white:rook': 'models/western/white_rook.glb?v=12', 'black:rook': 'models/western/black_rook.glb?v=13', 'white:bishop': 'models/western/white_bishop.glb?v=6', 'black:bishop': 'models/western/black_bishop.glb?v=6', 'white:knight': 'models/western/white_knight.glb?v=10', 'black:knight': 'models/western/black_knight.glb?v=12', 'white:pawn': 'models/western/white_pawn.glb?v=8', 'black:pawn': 'models/western/black_pawn.glb?v=6', _weapons: 'models/western/weapons.glb?v=4' }, GLB = {}; let _glbP = null;
  /* the roster weapon library (tools/blender/wg_weapon_lib.py): node W_<name> = one weapon at unit height, +z forward, origin = pivot; childless empties are sockets
     (grip = right hand, gripL = support hand, muzzle/tip/base/eject/back); 'pump' / 'blade' / 'saya' are sub-nodes the rig animates. null = use the procedural kind. */
  function glbW(name, H, C) {
    const lib = GLB._weapons, src = lib && lib.getObjectByName('W_' + name); if (!src) return null;
    const inner = src.clone(true); inner.position.set(0, 0, 0); inner.quaternion.identity(); inner.scale.setScalar(H);
    const g = new T.Group(); g.add(inner); const o = { g, nodes: {}, gripR: [0, 0, 0] }; let glowM = null;
    const wmat = m => {
      const n = (m.name || '').replace(/\.\d+$/, ''), e = m.userData || {};
      if (n === 'glow') return glowM || ((glowM = fresh(C.accent, { r: .3, e: C.accent, ei: 1.2 })).userData.rtOwned = true, glowM);
      if (n === 'accent') return mat(C.accent, { r: .55 }); if (n === 'accent_two') return mat(C.accent, { r: .6, two: true });
      return e.hex ? mat(e.hex, { r: e.r, m: e.m, two: !!e.two, e: e.e, ei: e.ei }) : m;
    };
    const clean = s => s.replace(/[._]?\d+$/, '');
    inner.traverse(x => {
      if (x === inner) return;
      if (x.isMesh) { x.material = Array.isArray(x.material) ? x.material.map(wmat) : wmat(x.material); x.castShadow = !!W.shadows && (!VG.ThemeRuntime || VG.ThemeRuntime.shadowAllowed(x)); x.userData.gw = true; }
      else if (!x.children.length) o[clean(x.name)] = [x.position.x * H, x.position.y * H, x.position.z * H];
      else o.nodes[clean(x.name)] = x;
    });
    if (o.grip) o.gripR = o.grip;
    if (o.nodes.pump) { o.pump = o.nodes.pump; o.pumpZ = o.pump.position.z; o.pumpT = .05; }
    if (o.nodes.blade && o.nodes.saya) { const bl = o.nodes.blade, sy = o.nodes.saya; o.setSheathed = s => { bl.visible = !s; sy.visible = s; }; o.setSheathed(true); }
    if (name === 'arrow' && glowM) o.glow = k => { glowM.emissiveIntensity = .7 + 3.4 * k; };
    return o;
  }
  W.preload = () => _glbP || (_glbP = !T.GLTFLoader || !T.SkeletonUtils ? Promise.resolve() : Promise.all(Object.keys(GLB_SRC).map(k => new Promise(res => {
    new T.GLTFLoader().load(GLB_SRC[k], g => { GLB[k] = g.scene; res(); }, null, e => { console.warn('[VG.W] GLB failed, procedural fallback for', k, e); res(); });
  }))));
  W.hasGLB = k => !!GLB[k];
  /* theme unmount: free the GPU side of everything the Western rigs cache (source GLB geometries, toon / PBR palette materials, the cel ramp, ink + pin + wood materials, procedural geometry); CPU copies stay, three.js re-uploads on the next mount */
  W.release = () => {
    const RT = VG.ThemeRuntime; if (!RT) return; let n = 0; const dm = m => { if (m) { ['map', 'gradientMap'].forEach(k => m[k] && m[k].dispose && m[k].dispose()); m.dispose(); n++; } };
    Object.keys(GLB).forEach(k => { if (GLB[k]) RT.disposeTree(GLB[k]); }); Object.keys(mcache).forEach(k => dm(mcache[k])); Object.keys(vcache).forEach(k => dm(vcache[k])); [_ink, _pin, _wood].forEach(dm); TOON_G.dispose(); Object.keys(gcache).forEach(k => gcache[k].dispose());
  };
  /* cloth / hair spring chains found in a GLB body by bone name <kind>[_tag]_NN. windG = how strongly that kind catches the shared arena wind (VG.WIND).
     Hair (ribbon clumps from wg_kings.hair_volume) hangs on hair_L_NN / hair_NN / hair_R_NN chains: each is a spring chain fed by VG.WIND through windG (hair 1.25) plus its own gust flutter, so the outer hair layer follows the live arena wind and the cloth turn/accel dynamics. Wind-sway anchors for new batches: name a chain cape_, hair_, scarf_, bandana_, mask_, plume_, sash_, tassel_, tail_, skirt_ or fall_ in the rig builder and it is driven automatically. */
  const CLOTH = { cape: { gain: 1.15, k: 30, c: 4.4, snapG: 1.2, windG: 1.3 }, hair: { gain: 1.4, k: 20, c: 3.0, windG: 1.25 }, bandana: { gain: 1.7, k: 20, c: 2.8, turnG: 1.4, windG: 1.5 }, scarf: { gain: 1.6, k: 20, c: 3.0, turnG: 1.4, windG: 1.5 },
    mask: { gain: 1.5, k: 20, c: 2.8, windG: 1.4 }, plume: { gain: 1.2, k: 26, c: 3.2, windG: 1.2 }, sash: { gain: 1.2, k: 28, c: 3.6, windG: 1.1 }, tassel: { gain: 1.4, k: 24, c: 3, windG: 1.2 }, tail: { gain: 1.05, k: 34, windG: .8 }, skirt: { gain: .85, k: 38, windG: .55 }, fall: { gain: .7, k: 40, windG: .5 } };
  /* A body .glb ships ~28 skinned meshes (one per palette slot / part) and SkeletonUtils.clone gives every one its OWN Skeleton: ~940 skeletons + bone textures + draw calls for 32 pieces. For each piece:
     (1) ONE skeleton is shared by all its skinned meshes (bone matrices + bone texture are computed once per piece per frame);
     (2) every plain colour part (toon / PBR without maps or emissive) is baked into ONE SkinnedMesh with a per-vertex colour attribute + one shared vertex-colour toon material (per side / roughness / metalness),
         so a piece draws as ~5 meshes instead of ~28 (parts with an emissive glow, ink, and different shadow flags stay separate buckets).
     The merged geometry is built once per piece type; all 8 pawns of a side share the same geometry and the same toon / ink material instances. */
  const MERGED = {}, vcache = {};
  const vcKey = x => { if (!(x.isMeshToonMaterial || (x.isMeshStandardMaterial && !x.map)) || x.map || x.emissiveMap || x.alphaMap || x.transparent || x.wireframe || (x.emissive && x.emissive.getHex() !== 0)) return null; return [x.type, x.side, x.roughness, x.metalness, x.envMapIntensity].join('|'); };
  const vcMat = (x, k) => vcache[k] || (vcache[k] = (() => { const n = x.isMeshToonMaterial ? new T.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: TOON_G, side: x.side }) : new T.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: x.roughness, metalness: x.metalness, envMapIntensity: x.envMapIntensity, side: x.side }); n.name = 'vc'; return rimify(n); })());
  function mergeSkinned(key, skinned) {
    const BGU = T.BufferGeometryUtils; if (skinned.length < 2) return; const first = skinned[0], sk = first.skeleton; first.updateMatrixWorld(true);
    const sameSk = m => m === first || (m.skeleton.bones.length === sk.bones.length && m.skeleton.bones.every((b, i) => b === sk.bones[i]) && m.skeleton.boneInverses.every((q, i) => q.equals(sk.boneInverses[i])));
    const ok = skinned.map(m => m === first || (sameSk(m) && !Array.isArray(m.material) && m.bindMatrix.equals(first.bindMatrix) && m.parent === first.parent && (m.updateMatrixWorld(true), m.matrixWorld.equals(first.matrixWorld))));
    skinned.forEach(m => { if (m !== first && sameSk(m)) m.bind(sk, m.bindMatrix); });   // (1) one shared skeleton
    if (!BGU || !BGU.mergeBufferGeometries || Array.isArray(first.material)) return;
    let plan = MERGED[key];
    if (!plan) {   // (2) decide + build the merged geometries once per piece type
      const buckets = new Map(); skinned.forEach((m, i) => { if (!ok[i]) return; const vk = vcKey(m.material), k = (vk ? 'vc|' + vk : 'm|' + m.material.uuid) + '|' + (m.castShadow ? 1 : 0) + (m.userData.ink ? 1 : 0) + '|' + m.renderOrder; (buckets.get(k) || buckets.set(k, []).get(k)).push({ i, vk }); });
      plan = MERGED[key] = []; buckets.forEach(items => {
        const ids = items.map(o => o.i), vk = items[0].vk; if (ids.length < 2) return; const geos = ids.map(i => skinned[i].geometry), idxd = !!geos[0].index;
        const base = Object.keys(geos[0].attributes).filter(n => n !== 'color' && geos.every(g => g.attributes[n])), common = vk || geos.every(g => g.attributes.color) ? base.concat('color') : base;
        if (!common.includes('skinIndex') || !common.includes('skinWeight') || geos.some(g => !!g.index !== idxd)) return;
        const cl = ids.map(i => { const m = skinned[i], c = m.geometry.clone(); Object.keys(c.attributes).forEach(n => { if (!common.includes(n)) c.deleteAttribute(n); }); c.morphAttributes = {};
          if (vk) { const n = c.attributes.position.count, col = new Float32Array(n * 3), cc = m.material.color; for (let q = 0; q < n; q++) { col[q * 3] = cc.r; col[q * 3 + 1] = cc.g; col[q * 3 + 2] = cc.b; } c.setAttribute('color', new T.BufferAttribute(col, 3)); } return c; });
        const mg = BGU.mergeBufferGeometries(cl, false); cl.forEach(c => c.dispose());
        if (mg) plan.push({ ids, geo: mg, mat: vk ? vcMat(skinned[ids[0]].material, vk) : skinned[ids[0]].material });
      });
    }
    plan.forEach(b => {
      const src = skinned[b.ids[0]], nm = new T.SkinnedMesh(b.geo, b.mat); nm.name = 'merged_' + (src.userData.ink ? 'ink' : b.mat.name || 'mat'); nm.frustumCulled = false; nm.castShadow = src.castShadow; nm.renderOrder = src.renderOrder; nm.userData = Object.assign({}, src.userData, { merged: true });
      src.parent.add(nm); nm.position.copy(src.position); nm.quaternion.copy(src.quaternion); nm.scale.copy(src.scale); nm.updateMatrixWorld(true); nm.bind(sk, first.bindMatrix);
      b.ids.forEach(i => { const m = skinned[i]; if (m.parent) m.parent.remove(m); });
    });
  }
  function glbBody(key, root, drv, chains) {
    const src = GLB[key]; if (!src) return null;
    const sc = T.SkeletonUtils.clone(src); sc.updateMatrixWorld(true);
    const order = [], bones = {}, R0 = {}, meshes = [], mm = {}; let wpn = null;
    sc.traverse(o => { if (o.isBone) { order.push(o); bones[o.name] = o; } if (o.isMesh) meshes.push(o); if (o.name === 'weapon_R') wpn = o; });
    if (!bones.hips) return null;
    order.forEach(b => { R0[b.name] = b.getWorldQuaternion(new T.Quaternion()); });
    // palette slots -> the shared warm-rim materials (sRGB hex / roughness / metalness travel as material extras)
    const fix = x => { const e = x.userData || {}; if (/^ink(\.\d+)?$/.test(x.name || '')) return inkMat(); if (!e.hex) return x; const k = x.name + e.hex; return mm[k] || (mm[k] = mat(e.hex, { r: e.r, m: e.m, two: !!e.two, e: e.e, ei: e.ei })); };
    const RT = VG.ThemeRuntime;   // shadow policy (js/theme_runtime.js): never ink hulls, hair, lashes / eyes or tiny parts
    meshes.forEach(m => { const mn = Array.isArray(m.material) ? '' : (m.material.name || ''), isInk = /^ink/.test(m.name) || /^ink(\.\d+)?$/.test(mn); m.material = Array.isArray(m.material) ? m.material.map(fix) : fix(m.material); m.frustumCulled = false; if (isInk) m.userData.ink = true; m.castShadow = !!W.shadows && (RT ? RT.shadowAllowed(m, mn) : !isInk); m.userData.part = true; m.userData.glb = true; });
    if (RT && !RT.flags.noSkinMerge) mergeSkinned(key, meshes.filter(m => m.isSkinnedMesh));
    // spring chains for every cloth / hair chain in the file
    const seg = {}, groups = {};
    order.forEach(b => { const mt = /^(.*)_(\d\d)$/.exec(b.name); if (mt && !drv[b.name]) (groups[mt[1]] = groups[mt[1]] || []).push(b.name); });
    Object.keys(groups).forEach(g => { const names = groups[g].sort(), o = CLOTH[g.split('_')[0]] || {}, segs = names.map(() => new T.Object3D());
      chains.push({ root: null, segs, ang: segs.map(() => 0), vel: segs.map(() => 0), side: segs.map(() => 0), sv: segs.map(() => 0), k: o.k || 34, c: o.c || 5, gain: o.gain == null ? 1 : o.gain, rest: .05, accG: 1.15, turnG: o.turnG || 1, snapG: o.snapG || 1, windG: o.windG == null ? 1 : o.windG, ph: Math.random() * 6 });
      names.forEach((n, i) => { seg[n] = segs[i]; }); });
    const Qg = {}, Qw = {}, _a = new T.Quaternion(), _e = new T.Euler(), I = new T.Quaternion();
    const rq = (g, out) => { out.identity(); const st = []; for (let o = g; o && o !== root; o = o.parent) st.push(o); for (let i = st.length - 1; i >= 0; i--) out.multiply(st[i].quaternion); return out; };
    function sync() {
      for (let i = 0; i < order.length; i++) {
        const b = order[i], n = b.name, par = b.parent && b.parent.isBone ? b.parent.name : null, q = Qg[n] || (Qg[n] = new T.Quaternion()), w = Qw[n] || (Qw[n] = new T.Quaternion());
        if (drv[n]) rq(drv[n], q); else if (seg[n]) q.copy(par ? Qg[par] : I).multiply(_a.setFromEuler(_e.set(seg[n].rotation.x, 0, seg[n].rotation.z))); else q.copy(par ? Qg[par] : I);
        w.copy(q).multiply(R0[n]); b.quaternion.copy(par ? _a.copy(Qw[par]).invert().multiply(w) : w);
      }
      bones.hips.position.copy(drv.hips.position);
    }
    // weapon sockets in the right weapon pivot's frame: the wrist sits on the pivot's grip point and the hand copies the pivot's rotation
    const sockets = (w, hb) => { const o = {}; if (!w || !hb) return o; const h0 = hb.getWorldPosition(v3(0, 0, 0)); w.children.forEach(c => { if (!c.isMesh && !c.children.length) o[c.name.replace(/[._]?\d+$/, '')] = c.getWorldPosition(v3(0, 0, 0)).sub(h0); /* the 2nd weapon's empties carry Blender's .001 suffix */ }); return o; };
    const wpnL = sc.getObjectByName('weapon_L') || null;
    root.traverse(m => { if (m.isMesh && !(m.userData.gw && !wpn && !wpnL)) m.visible = false; });   // (a body file without weapon sockets keeps the library weapons visible) the procedural figure stays as the (invisible) driver
    root.add(sc); return { sc, sync, sock: sockets(wpn, bones.hand_R), sockL: sockets(wpnL, bones.hand_L), weapon: wpn, weaponL: wpnL };
  }

  W.build = function (type, team) {
    const def = DEFS[team + ':' + type], H = def.H, u = n => n * H, B = BASE[team], bulk = def.bulk || 1, K = def.col || {}, I = {}; Object.keys(def.idle || {}).forEach(k => { I[k] = def.idle[k] * ({ stance: .3, crouch: .2, lean: .5, twist: .25 }[k] || 1); });   /* disengaged: a relaxed stand, never a combat stance */
    const C = { coat: K.coat || B.coat, coatD: K.coatD || B.coatD, pants: K.pants || B.pants, boots: K.boots || B.boots, leather: K.leather || B.leather, metal: B.metal, trim: B.trim, wood: B.wood, accent: def.accent, accent2: def.accent2, skin: def.skin, hair: def.hair };
    const pin = def.pin ? pinMat() : null;
    const M = { coat: pin || mat(C.coat, { r: .88 }), coatD: mat(C.coatD, { r: .9 }), coatD2: mat(C.coatD, { r: .9, two: true }), pants: pin || mat(C.pants, { r: .88 }), boots: mat(C.boots, { r: .6 }), leather: mat(C.leather, { r: .62 }), metal: mat(C.metal, { m: .8, r: .38 }), skin: def.wood ? woodMat() : mat(C.skin, { r: .68 }), hair: mat(C.hair, { r: .7 }), acc: mat(C.accent, { r: .55 }), acc2: mat(C.accent2, { r: .4, m: .5 }), accE: mat(C.accent, { r: .4, e: C.accent, ei: 1.1 }), dark: mat('#17161a', { r: .8 }), brass: mat('#c89a3c', { m: .85, r: .32 }) };
    const root = new T.Group(), hips = new T.Group(); root.add(hips);
    const hw = u(.062) * bulk, sw = u(.152) * bulk * (def.shoulder || 1), L1 = u(LS.L1), L2 = u(LS.L2), AL1 = u(LS.AL1), AL2 = u(LS.AL2), ankle = u(LS.ankle), legLen = L1 + L2;
    // pelvis, belt
    mk(sph(u(.092) * bulk, 14, 9), M.pants, 0, u(.004), 0, hips, { sy: .62, sz: .72 }); mk(box(u(.16) * bulk, u(.07), u(.095)), M.pants, 0, 0, 0, hips);
    mk(cyl(u(.088) * bulk, u(.088) * bulk, u(.028), 14), M.leather, 0, u(.034), 0, hips, { sz: .78 }); mk(box(u(.032), u(.03), u(.012)), M.brass, 0, u(.034), u(.07), hips);
    // legs: tapered thigh and shin, capped knee, boot with a rolled cuff, heel and rounded toe
    const legs = [-1, 1].map(sd => {
      const th = new T.Group(); th.position.set(sd * hw, 0, 0); hips.add(th); const kn = new T.Group(); kn.position.y = -L1; th.add(kn); const ft = new T.Group(); ft.position.y = -L2; kn.add(ft);
      mk(cyl(u(.06) * bulk, u(.04) * bulk, L1, 12), M.pants, 0, -L1 / 2, 0, th); mk(sph(u(.044) * bulk, 10, 8), M.pants, 0, -L1, 0, th); mk(cyl(u(.042) * bulk, u(.03) * bulk, L2 * .86, 12), M.pants, 0, -L2 * .42, 0, kn);
      if (def.greaves) { mk(cyl(u(.047) * bulk, u(.037) * bulk, L2 * .78, 12), M.metal, 0, -L2 * .45, u(.004), kn); mk(sph(u(.05) * bulk, 10, 7), M.metal, 0, 0, u(.02), kn, { sy: .8, sz: .9 }); }
      mk(cyl(u(.047) * bulk, u(.038) * bulk, u(.16), 12), M.boots, 0, -L2 + u(.09), 0, kn); mk(cyl(u(.054) * bulk, u(.048) * bulk, u(.028), 12), M.leather, 0, -L2 + u(.17), 0, kn); mk(cyl(u(.05) * bulk, u(.05) * bulk, u(.012), 12), M.acc, 0, -L2 + u(.152), 0, kn);
      mk(box(u(.064) * bulk, u(.038), u(.13)), M.boots, 0, -u(.016), u(.032), ft); mk(sph(u(.036) * bulk, 10, 8), M.boots, 0, -u(.014), u(.1), ft, { sy: .62, sz: 1.15 }); mk(box(u(.068) * bulk, u(.014), u(.17)), M.dark, 0, -u(.036), u(.048), ft); mk(box(u(.058) * bulk, u(.026), u(.034)), M.dark, 0, -u(.03), -u(.022), ft);
      return { th, kn, ft };
    });
    // torso (lathe: tapered waist, broad chest), shoulder yoke, collar
    const torso = new T.Group(); torso.position.y = u(.045); hips.add(torso); const chest = new T.Group(); chest.position.y = u(.255); torso.add(chest);
    const tprof = [[.092, -.02], [.076, .0], [.062, .04], [.076, .09], [.104, .15], [.128, .2], [.14, .235], [.124, .262], [.084, .282], [.046, .294]].map(([r, y]) => [u(r) * bulk, u(y)]);
    mk(lathe(tprof, 18), M.coat, 0, 0, 0, torso, { sz: .66 }); mk(box(u(.115) * bulk, u(.19), u(.012)), M.coatD, 0, u(.15), u(.07), torso);   // shirt / vest front
    mk(cyl(u(.042) * bulk, u(.042) * bulk, sw * 2, 10), M.coat, 0, u(.004), 0, chest, { rz: PI / 2, sz: .82 }); mk(sph(u(.07) * bulk, 10, 7), M.coat, 0, u(.02), -u(.004), chest, { sx: 1.55, sy: .5, sz: .9 });
    mk(cyl(u(.08) * bulk, u(.08) * bulk, u(.016), 14), M.acc, 0, u(.033), 0, torso, { sz: .72 });   // accent waist band under the belt
    const neck = new T.Group(); neck.position.y = u(.015); chest.add(neck); mk(cyl(u(.024), u(.028), u(.05), 10), M.skin, 0, u(.02), 0, neck); const head = new T.Group(); head.position.y = u(.04); neck.add(head); head.scale.setScalar(def.headScale || 1.16);
    mk(cyl(u(.048), u(.056), u(.034), 12), M.coat, 0, u(.012), -u(.004), neck, { sz: .92 });   // collar
    // head: skull, jaw, brows, ears (the dummy carves its own)
    let jaw = null, ember = null, emberMesh = null, cigarTip = null, hatG = null;
    if (!def.dummy) {
      mk(sph(u(.054), 16, 12), M.skin, 0, u(.056), 0, head, { sy: 1.12, sz: .98 }); mk(sph(u(.04), 10, 8), M.skin, 0, u(.03), u(.01), head, { sy: .8, sz: .95 }); mk(box(u(.014), u(.022), u(.014)), M.skin, 0, u(.05), u(.054), head);
      [-1, 1].forEach(sd => { mk(box(u(.014), u(.006), u(.006)), M.dark, sd * u(.02), u(.066), u(.05), head); mk(box(u(.02), u(.004), u(.006)), M.hair, sd * u(.02), u(.076), u(.05), head, { rz: sd * .18 }); if (!def.ears) mk(sph(u(.012), 6, 5), M.skin, sd * u(.054), u(.056), 0, head, { sx: .5 }); });
      if (def.ears) [-1, 1].forEach(sd => { mk(cone(u(.013), u(.07), 4), M.skin, sd * u(.062), u(.066), -u(.006), head, { rz: -sd * (PI / 2 - .5), rx: -.25 }); mk(sph(u(.0075), 6, 5), M.accE, sd * u(.047), u(.066), u(.045), head); });   // pointed elf ears (+ emerald eyes)
      if (def.cigar) { const cgk = new T.Group(); cgk.position.set(u(.03), u(.022), u(.124)); head.add(cgk); cigarTip = cgk; ember = fresh('#ff6a1a', { r: .5, e: '#ff5a10', ei: 1.2 }); emberMesh = mk(sph(u(.004), 6, 5), ember, 0, 0, 0, cgk); }   // a cigar for the GLB outlaw: only the glow + smoke anchor (the mesh itself is in the body file)
    } else {
      mk(sph(u(.054), 16, 12), M.skin, 0, u(.058), -u(.002), head, { sy: 1.08, sz: .98 });
      jaw = new T.Group(); jaw.position.set(0, u(.034), -u(.012)); head.add(jaw);
      mk(box(u(.074), u(.032), u(.066)), M.skin, 0, -u(.014), u(.036), jaw); mk(box(u(.05), u(.02), u(.028)), M.skin, 0, -u(.03), u(.062), jaw); mk(box(u(.062), u(.005), u(.006)), M.dark, 0, u(.006), u(.071), jaw); mk(box(u(.05), u(.007), u(.004)), mat('#f1e6c8'), 0, u(.0), u(.07), jaw);
      [-1, 1].forEach(sd => {
        mk(box(u(.004), u(.04), u(.005)), M.dark, sd * u(.037), u(.036), u(.05), head); mk(cyl(u(.007), u(.007), u(.008), 8), M.brass, sd * u(.04), u(.0), -u(.004), jaw, { rz: PI / 2 });   // marionette line, jaw hinge
        mk(sph(u(.0115), 8, 6), mat('#f4efe0'), sd * u(.022), u(.072), u(.046), head); mk(sph(u(.0055), 6, 5), M.dark, sd * u(.022), u(.072), u(.056), head); mk(box(u(.026), u(.006), u(.008)), M.dark, sd * u(.022), u(.087), u(.05), head, { rz: sd * .22 });   // painted eyes, brows
      });
      mk(cone(u(.014), u(.034), 6), M.skin, 0, u(.056), u(.062), head, { rx: PI / 2 });   // carved nose
      const cg = new T.Group(); cg.position.set(u(.024), u(.0), u(.066)); cg.rotation.x = -.3; jaw.add(cg);   // cigar in the corner of the mouth
      mk(cyl(u(.0085), u(.0085), u(.07), 8), mat('#6b4423', { r: .8 }), 0, 0, u(.035), cg, { rx: PI / 2 }); mk(cyl(u(.0092), u(.0092), u(.01), 8), mat('#8d8d8a', { r: .9 }), 0, 0, u(.07), cg, { rx: PI / 2 });
      ember = fresh('#ff6a1a', { r: .5, e: '#ff5a10', ei: 1.2 }); const em = mk(sph(u(.0095), 8, 6), ember, 0, 0, u(.078), cg); cigarTip = new T.Group(); cigarTip.position.set(0, 0, u(.082)); cg.add(cigarTip); emberMesh = em; /* kept out of userData: material.clone() JSON-copies userData and a mesh there recurses forever */
      [-1, 1].forEach(sd => mk(sph(u(.02), 8, 6), M.skin, 0, u(.006), 0, null));   // (unused helper geometry kept for a stable cache)
    }
    // arms: deltoid, tapered sleeve, elbow cap, bracer, hand
    const arms = [-1, 1].map(sd => {
      const up = new T.Group(); up.position.set(sd * sw, 0, 0); chest.add(up); const lo = new T.Group(); lo.position.y = -AL1; up.add(lo); const hd = new T.Group(); hd.position.y = -AL2; lo.add(hd);
      mk(sph(u(.056) * bulk, 10, 8), M.coat, 0, 0, 0, up); mk(cyl(u(.04) * bulk, u(.03) * bulk, AL1 * .96, 12), M.coat, 0, -AL1 / 2, 0, up); mk(sph(u(.033) * bulk, 8, 6), M.coat, 0, -AL1, 0, up);
      mk(cyl(u(.032) * bulk, u(.024) * bulk, AL2 * .92, 12), M.coat, 0, -AL2 / 2 + u(.005), 0, lo); mk(cyl(u(.036) * bulk, u(.03) * bulk, u(.07), 10), def.bracers ? M.metal : M.leather, 0, -AL2 + u(.055), 0, lo); mk(cyl(u(.037) * bulk, u(.037) * bulk, u(.012), 10), M.acc, 0, -AL2 + u(.095), 0, lo);
      mk(box(u(.036), u(.05), u(.03)), M.skin, 0, -u(.018), 0, hd); mk(box(u(.038), u(.012), u(.032)), M.leather, 0, u(.012), 0, hd); if (def.dummy) mk(sph(u(.02), 8, 6), M.skin, 0, u(.01), 0, hd); return { up, lo, hd };
    });
    arms.forEach(A => { mk(box(u(.04), u(.045), u(.034)), def.dummy ? M.skin : M.leather, 0, -u(.016), 0, A.hd); });
    // coats, capes, sashes, scarves (cloth chains)
    const chains = [], hair = M.hair, pole = [v3(-.7, -.5, -.3), v3(.7, -.5, -.3)];
    const panel = (x, z, w, len, m2, n = 3) => chains.push(chain(hips, x, -u(.03), z, w, len, u(.012), M.coat, m2 || M.coatD, { n, flare: .1 }));
    if (def.coat === 'duster') { panel(u(.065), -u(.05), u(.095), u(.12), M.acc, 4); panel(-u(.065), -u(.05), u(.095), u(.12), M.acc, 4); panel(u(.088), u(.052), u(.065), u(.11), null, 3); panel(-u(.088), u(.052), u(.065), u(.11), null, 3); }
    else if (def.coat === 'frock') { panel(u(.058), -u(.05), u(.085), u(.1), null, 3); panel(-u(.058), -u(.05), u(.085), u(.1), null, 3); panel(u(.088), u(.045), u(.05), u(.085)); panel(-u(.088), u(.045), u(.05), u(.085)); }
    else if (def.coat === 'tabard') { chains.push(chain(hips, 0, -u(.03), u(.056), u(.12), u(.1), u(.012), M.acc, M.coat, { n: 3, flare: .06 })); chains.push(chain(hips, 0, -u(.03), -u(.056), u(.12), u(.1), u(.012), M.coat, M.acc, { n: 3, flare: .06 })); }
    else if (def.coat === 'tunic') { chains.push(chain(hips, 0, -u(.03), u(.056), u(.045), u(.12), u(.012), M.acc, M.acc, { n: 3, flare: .05 })); panel(u(.06), u(.04), u(.07), u(.1)); panel(-u(.06), u(.04), u(.07), u(.1)); panel(u(.05), -u(.05), u(.09), u(.11)); panel(-u(.05), -u(.05), u(.09), u(.11)); }
    else if (def.coat === 'suit') { panel(u(.045), -u(.052), u(.075), u(.1), M.coat); panel(-u(.045), -u(.052), u(.075), u(.1), M.coat); panel(u(.08), u(.03), u(.04), u(.07), M.coat); panel(-u(.08), u(.03), u(.04), u(.07), M.coat); }
    else { panel(u(.05), -u(.052), u(.07), u(.08)); panel(-u(.05), -u(.052), u(.07), u(.08)); }
    if (def.sash) { mk(cyl(u(.092) * bulk, u(.092) * bulk, u(.04), 14), M.acc, 0, u(.0), 0, torso, { sz: .72 }); chains.push(chain(hips, u(.085), -u(.01), u(.04), u(.03), u(.085), u(.008), M.acc, M.acc, { n: 4, flare: .1, gain: 1.25, k: 26, c: 3.6 })); chains.push(chain(hips, u(.095), -u(.01), u(.03), u(.025), u(.075), u(.008), M.acc, M.acc, { n: 4, flare: .1, gain: 1.45, k: 24, c: 3.4 })); }
    if (def.cape) { const w = u(def.cape === 1 && type === 'king' ? .23 : .21); chains.push(chain(chest, 0, u(.0), -u(.078), w, u(.17), u(.012), M.coatD, M.acc, { n: 4, flare: .13, gain: 1.15, k: 30, c: 4.4, pointed: 1, snapG: 1.2 })); [-1, 1].forEach(sd => mk(sph(u(.036), 10, 7), M.metal, sd * sw * 1.0, u(.015), 0, chest, { sy: .7 })); mk(cyl(u(.012), u(.012), u(.2), 6), M.brass, 0, u(.004), -u(.062), chest, { rz: PI / 2 }); }
    if (def.cloak) { chains.push(chain(chest, 0, u(.0), -u(.078), u(.2), u(.15), u(.014), M.coatD, M.coat, { n: 4, flare: .15, gain: 1.1, k: 28, pointed: 1 })); chains.push(chain(chest, u(.1), u(.0), u(.0), u(.05), u(.14), u(.014), M.coatD, M.coat, { n: 3, gain: .9 })); chains.push(chain(chest, -u(.1), u(.0), u(.0), u(.05), u(.14), u(.014), M.coatD, M.coat, { n: 3, gain: .9 })); }
    if (def.scarf) { mk(tor(u(.03), u(.014), 12), M.acc, 0, u(.025), 0, neck, { rx: PI / 2 }); chains.push(chain(neck, u(.0), u(.01), -u(.04), u(.045), u(.11), u(.01), M.acc, M.acc, { n: 4, flare: .12, gain: 1.6, k: 20, c: 3.0, turnG: 1.4 })); }
    if (def.collar && (def.coat === 'duster' || def.cape)) { [-1, 1].forEach(sd => mk(box(u(.04), u(.06), u(.012)), M.coatD, sd * u(.04), u(.045), -u(.012), chest, { rz: sd * .35, rx: -.1 })); }
    if (def.pauld) { [-1, 1].forEach(sd => { mk(sph(u(.054), 12, 8, 0, TAU, 0, PI * .55), M.metal, sd * sw * 1.02, u(.018), 0, chest, { rz: -sd * .25, sy: .8 }); mk(tor(u(.048), u(.008), 14), M.acc, sd * sw * 1.02, u(.012), 0, chest, { rx: PI / 2 + .1, rz: -sd * .25 }); }); }
    if (def.vest) { mk(box(u(.19) * bulk, u(.2), u(.12)), M.leather, 0, u(.12), 0, torso, { sx: 1, sz: 1.0 }); mk(box(u(.04), u(.2), u(.125)), M.acc, u(.07), u(.12), 0, torso); [-1, 1].forEach(sd => mk(box(u(.04), u(.045), u(.02)), M.dark, sd * u(.05), u(.08), u(.07), torso)); }
    if (def.bandolier) { mk(box(u(.026), u(.32), u(.012)), M.leather, 0, u(.15), u(.074), torso, { rz: .62 }); for (let i = -3; i <= 3; i++) mk(cyl(u(.0075), u(.0075), u(.026), 6), i % 2 ? M.brass : M.acc, -Math.sin(.62) * i * u(.04) + 0, u(.15) + Math.cos(.62) * i * u(.04), u(.084), torso, { rz: .62 }); }
    if (def.pack) { mk(box(u(.14), u(.17), u(.07)), M.leather, 0, u(.14), -u(.095), torso); mk(cyl(u(.035), u(.035), u(.15), 10), M.brass, u(.05), u(.2), -u(.115), torso); mk(cyl(u(.035), u(.035), u(.15), 10), M.brass, -u(.05), u(.2), -u(.115), torso); mk(tor(u(.04), u(.008), 10), M.accE, 0, u(.1), -u(.134), torso); }
    if (def.quiver) {
      const q = new T.Group(); q.position.set(-u(.045), u(.2), -u(.1)); q.rotation.set(-.12, 0, .32); torso.add(q); const shaft = mat('#d9c7a0', { r: .6 });
      mk(cyl(u(.034), u(.028), u(.24), 12), M.leather, 0, 0, 0, q); mk(cyl(u(.037), u(.037), u(.02), 12), M.acc, 0, u(.11), 0, q); mk(cyl(u(.03), u(.03), u(.018), 12), M.brass, 0, -u(.115), 0, q);
      for (let i = 0; i < 4; i++) { const sx = (i - 1.5) * u(.011), sz = (i % 2 ? .006 : -.006) * H; mk(cyl(u(.004), u(.004), u(.13), 5), shaft, sx, u(.17), sz, q); mk(box(u(.002), u(.03), u(.016)), M.accE, sx, u(.226), sz, q); }
      mk(box(u(.022), u(.34), u(.01)), M.leather, 0, u(.14), u(.07), torso, { rz: -.62 }); mk(box(u(.03), u(.03), u(.012)), M.brass, -u(.06), u(.24), u(.074), torso);   // chest strap + buckle
    }
    if (def.dummy) {
      [-1, 1].forEach(sd => mk(box(u(.045), u(.17), u(.01)), M.coat, sd * u(.05), u(.15), u(.068), torso, { rz: sd * .28 }));   // lapels
      mk(box(u(.024), u(.13), u(.008)), M.acc, 0, u(.145), u(.072), torso); mk(box(u(.03), u(.028), u(.012)), M.acc, 0, u(.215), u(.072), torso); mk(box(u(.03), u(.016), u(.008)), M.acc2, u(.07), u(.19), u(.071), torso, { rz: .3 }); [-1, 1].forEach(sd => mk(sph(u(.006), 6, 5), M.brass, sd * u(.02), u(.06), u(.07), torso));   // tie, pocket square, buttons
    }
    if (def.crest === 'crown') { mk(cyl(u(.058), u(.062), u(.03), 14), M.brass, 0, u(.095), 0, head); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; mk(cone(u(.01), u(.034), 4), M.brass, Math.cos(a) * u(.058), u(.12), Math.sin(a) * u(.058), head); } mk(sph(u(.012), 6, 5), M.accE, 0, u(.11), u(.062), head); }
    // hair, hats, masks
    const hairStyle = def.hair_ || 'short', bareHead = !['helm', 'hood', 'goggles', 'kasa', 'elfhood', 'fedora'].includes(def.hat);
    if (def.hat !== 'helm' && def.hat !== 'hood' && def.hat !== 'goggles' && def.hat !== 'kasa' && !def.dummy) { if (hairStyle === 'long') { mk(sph(u(.058), 14, 9, 0, TAU, 0, PI * .62), hair, 0, u(.062), -u(.004), head, { sy: 1.1 }); chains.push(chain(head, 0, u(.05), -u(.05), u(.07), u(.1), u(.02), hair, hair, { n: 4, flare: .1, gain: 1.4, k: 22, c: 3.2 })); } else if (def.hat === 'none' || def.hat === 'cap' || def.hat === 'cap2' || def.hat === 'wide' || def.hat === 'elfhood') mk(sph(u(.057), 14, 9, 0, TAU, 0, PI * .5), hair, 0, u(.064), -u(.003), head, { sy: 1.05 }); }
    if (def.hair_ !== 'long' && def.hat === 'none') { const spike = [[0, .12, .01], [-.025, .115, .02], [.025, .116, .0], [.0, .112, -.03]]; if (type === 'knight') spike.forEach(([x, y, z]) => mk(cone(u(.016), u(.05), 5), hair, u(x), u(y), u(z), head, { rz: x * 4 })); }
    if (def.hat === 'wide') { hatG = new T.Group(); hatG.position.y = u(.084); hatG.rotation.x = -.06; head.add(hatG); mk(brimGeo(u(.056), u(.125), u(.05)), M.coatD2, 0, 0, 0, hatG); mk(lathe([[0, .066], [.032, .068], [.048, .058], [.057, .03], [.061, 0]].map(([r, y]) => [u(r), u(y)]), 16), M.coatD, 0, 0, 0, hatG); mk(cyl(u(.0625), u(.0625), u(.016), 16), M.acc, 0, u(.009), 0, hatG); if (type === 'king' && team === 'black') mk(sph(u(.012), 6, 5), M.brass, 0, u(.014), u(.066), hatG); }
    if (def.hat === 'fedora') { const felt = mat('#17171c', { r: .95 }), feltD = mat('#17171c', { r: .95, two: true }); hatG = new T.Group(); hatG.position.set(0, u(.092), 0); hatG.rotation.set(.1, 0, .17); head.add(hatG); mk(brimGeo(u(.056), u(.102), u(.03)), feltD, 0, 0, 0, hatG); mk(lathe([[0, .056], [.022, .062], [.044, .06], [.055, .038], [.06, 0]].map(([r, y]) => [u(r), u(y)]), 16), felt, 0, 0, 0, hatG); mk(box(u(.028), u(.01), u(.07)), felt, 0, u(.058), 0, hatG); mk(cyl(u(.0618), u(.0618), u(.018), 16), M.acc, 0, u(.01), 0, hatG); mk(box(u(.014), u(.022), u(.006)), M.acc2, u(.056), u(.018), u(.0), hatG, { ry: PI / 2 }); }
    if (def.hat === 'cap') { mk(sph(u(.06), 14, 9, 0, TAU, 0, PI * .5), M.coatD, 0, u(.07), 0, head, { sy: .9 }); mk(box(u(.09), u(.008), u(.05)), M.coatD, 0, u(.075), u(.06), head, { rx: .1 }); mk(cyl(u(.062), u(.062), u(.012), 14), M.acc, 0, u(.075), 0, head); }
    if (def.hat === 'cap2') { mk(cyl(u(.062), u(.06), u(.034), 14), M.coatD, 0, u(.095), 0, head); mk(box(u(.1), u(.007), u(.05)), M.coatD, 0, u(.08), u(.06), head, { rx: .08 }); mk(cyl(u(.064), u(.064), u(.01), 14), M.acc, 0, u(.082), 0, head); }
    if (def.hat === 'hood') { mk(sph(u(.066), 14, 10), M.coatD, 0, u(.058), -u(.006), head, { sy: 1.1, sz: 1.08 }); chains.push(chain(head, 0, u(.03), -u(.058), u(.09), u(.1), u(.02), M.coatD, M.coatD, { n: 4, gain: 1.2, pointed: 1 })); mk(box(u(.07), u(.022), u(.012)), M.dark, 0, u(.064), u(.056), head); }
    if (def.hat === 'elfhood') {
      mk(sph(u(.067), 16, 11, PI / 2 + .9, TAU - 1.8, 0, PI * .74), M.coatD2, 0, u(.056), -u(.004), head, { sy: 1.1 }); mk(tor(u(.052), u(.0065), 18), M.acc, 0, u(.057), u(.038), head); mk(tor(u(.06), u(.006), 18), M.acc, 0, u(.0), -u(.004), head, { rx: PI / 2 });
      mk(cone(u(.036), u(.1), 8), M.coatD, 0, u(.108), -u(.05), head, { rx: -2.0 }); chains.push(chain(head, 0, u(.04), -u(.064), u(.08), u(.075), u(.02), M.coatD, M.acc, { n: 4, gain: 1.3, k: 24, c: 3.6, pointed: 1 }));
    }
    if (def.hat === 'helm') { mk(sph(u(.064), 14, 10, 0, TAU, 0, PI * .62), M.acc2 || M.brass, 0, u(.06), 0, head, { sy: 1.1 }); mk(box(u(.012), u(.03), u(.008)), M.dark, 0, u(.056), u(.058), head); mk(box(u(.05), u(.008), u(.008)), M.dark, 0, u(.066), u(.058), head); [-1, 1].forEach(sd => mk(box(u(.008), u(.05), u(.05)), M.acc2, sd * u(.06), u(.04), u(.01), head)); mk(box(u(.012), u(.07), u(.1)), M.acc, 0, u(.14), 0, head); chains.push(chain(head, 0, u(.1), -u(.04), u(.014), u(.08), u(.06), M.acc, M.acc, { n: 4, gain: 1.6, k: 24, c: 3 })); }
    if (def.hat === 'kasa') { mk(cone(u(.14), u(.06), 22), mat('#c9ad6a', { r: .9 }), 0, u(.11), 0, head); mk(tor(u(.1), u(.004), 22), M.acc, 0, u(.09), 0, head, { rx: PI / 2 }); mk(tor(u(.06), u(.003), 18), M.acc, 0, u(.12), 0, head, { rx: PI / 2 }); mk(sph(u(.052), 12, 8, 0, TAU, 0, PI * .5), hair, 0, u(.064), 0, head); }
    if (def.hat === 'goggles') { mk(sph(u(.06), 14, 9, 0, TAU, 0, PI * .55), mat('#5a3a22', { r: .8 }), 0, u(.062), -u(.004), head); mk(cyl(u(.0605), u(.0605), u(.014), 14), M.leather, 0, u(.082), 0, head); [-1, 1].forEach(sd => { mk(cyl(u(.024), u(.024), u(.022), 14), M.brass, sd * u(.03), u(.075), u(.046), head, { rx: PI / 2 }); mk(cyl(u(.018), u(.018), u(.012), 14), M.accE, sd * u(.03), u(.075), u(.058), head, { rx: PI / 2 }); }); }
    if (def.mask === 'half') { mk(sph(u(.056), 14, 8, 0, TAU, 0, PI * .35), M.acc, 0, u(.06), 0, head, { rx: PI * .32, sy: 1.1 }); mk(box(u(.07), u(.022), u(.012)), M.dark, 0, u(.064), u(.056), head); [-1, 1].forEach(sd => mk(box(u(.014), u(.007), u(.006)), M.accE, sd * u(.02), u(.064), u(.058), head)); }
    if (def.mask === 'full') { mk(sph(u(.056), 14, 8, 0, TAU, PI * .4, PI * .6), M.coatD, 0, u(.056), 0, head, { sy: 1.12 }); mk(box(u(.07), u(.02), u(.012)), M.skin, 0, u(.066), u(.052), head); [-1, 1].forEach(sd => mk(box(u(.012), u(.006), u(.006)), M.accE, sd * u(.02), u(.066), u(.058), head)); }
    if (def.mask === 'bandana') { mk(sph(u(.056), 14, 8, 0, TAU, PI * .5, PI * .5), M.acc, 0, u(.05), u(.002), head, { sy: .95 }); chains.push(chain(head, 0, u(.03), -u(.05), u(.035), u(.06), u(.01), M.acc, M.acc, { n: 4, gain: 1.7, k: 20, c: 2.8, turnG: 1.4 })); }
    if (def.mask === 'grin') { mk(box(u(.06), u(.012), u(.008)), mat('#fff6e0'), 0, u(.032), u(.054), head); for (let i = -2; i <= 2; i++) mk(box(u(.004), u(.012), u(.006)), M.dark, i * u(.011), u(.032), u(.058), head); [-1, 1].forEach(sd => mk(sph(u(.008), 6, 5), M.accE, sd * u(.02), u(.068), u(.05), head)); mk(box(u(.1), u(.012), u(.012)), M.acc, 0, u(.095), u(.0), head, { rz: .2 }); }
    if (def.tatter) { chains.push(chain(hips, u(.06), -u(.03), -u(.05), u(.05), u(.09), u(.012), M.acc, M.acc, { n: 4, flare: .3, gain: 1.5, pointed: 1 })); chains.push(chain(chest, u(.07), u(.01), -u(.05), u(.05), u(.12), u(.012), M.coatD, M.acc, { n: 4, gain: 1.5, pointed: 1 })); }

    /* weapons */
    const WP = weapons(H, C), wt = WTYPE[def.weapon], mkW = (kind, ...a) => WP[kind](...a);
    const GW = def.gw || {}, mkG = (name, ...fb) => (name && glbW(name, H, C)) || mkW(...fb);   // detailed GLB weapon first, procedural kind as the fallback
    const rW = mkG(GW.R, wt, wt === 'rapier' && type === 'king' ? .08 : 0), wR = new T.Group(); wR.add(rW.g); chest.add(wR);
    let lW = null, wL = null;
    const LK = { twin: ['revolver'], 'rapier+dagger': ['dagger'], 'ninjato+kunai': ['dagger', true], 'spear+shield': ['shield'], bow: ['bow', GW.bow && glbW(GW.bow, H, C)] }[def.weapon];
    if (LK) lW = LK[0] === 'bow' ? mkW(...LK) : mkG(GW.L, ...LK);
    if (lW) { wL = new T.Group(); wL.add(lW.g); chest.add(wL); }
    // shinobi: two empty scabbards slung crossed on the back
    if (GW.back) [-1, 1].forEach(sd => { const s = glbW(GW.back, H, C); if (!s) return; const x = new T.Group(); x.position.set(sd * u(.045), u(.27), -u(.085)); x.rotation.z = sd * .42; torso.add(x); s.g.rotation.x = PI / 2 + .14; x.add(s.g); });
    // revolver holsters on the hips for the gunmen with a pistol; scabbard for blades is part of the katana
    if (team === 'black' && type === 'king') { [-1, 1].forEach(sd => { mk(box(u(.04), u(.08), u(.05)), M.leather, sd * u(.115), -u(.04), u(.0), hips); }); }
    // tinker's wrist blaster is fixed to the left forearm
    let blaster = null; if (/blaster/.test(def.weapon)) { blaster = new T.Group(); blaster.position.set(0, -u(.07), u(.0)); arms[1].lo.add(blaster); mk(box(u(.05), u(.09), u(.045)), M.metal, 0, 0, u(.0), blaster); mk(cyl(u(.012), u(.012), u(.08), 8), M.brass, 0, -u(.07), 0, blaster); mk(tor(u(.02), u(.005), 10), M.accE, 0, -u(.03), 0, blaster, { rx: PI / 2 }); blaster.userData.muzzle = v3(0, -u(.115), 0); }

    /* ---- state, poses, update ---- */
    const S0 = { phase: Math.random() * TAU, prev: null, v: 0, w: 0, lastU: [0, 0], foot: [{ z: 0, y: 0 }, { z: 0, y: 0 }], hy: u(.5), run: 0, bob: Math.random() * 10, headScan: 0, breath: Math.random() * 6, lastPose: null, pvz: 0, pyaw: null, acc: 0, yr: 0, ptw: 0, tr: 0, smk: rnd(1.5, 4), vib: 0, wasStrung: 0 };
    const clonePose = t => ({ p: t.p.clone(), d: t.d.clone(), r: t.r || 0, two: t.two || 0 });
    const rTab = def.R, lTab = def.Lt, gp = (tab, name) => tab[name] || tab.ready || tab.rest, isBow = def.weapon === 'bow';
    const ch = {
      group: root, hSq: H, isSprite: false, M, mode: 'ground', baseY: 0, reach: u(.9), type, team, def, W: { R: rW, L: lW }, S0, poseTables: { R: rTab, L: lTab }, STAG,
      getPose(side, name) { return gp(side === 'R' ? rTab : lTab, name); },
      anchor(name) {
        root.updateWorldMatrix(true, true);
        switch (name) {
          case 'muzzleR': case 'muzzle': { const o = rW.muzzle || rW.tip; return rW.g.localToWorld(v3(o[0], o[1], o[2])); }
          case 'muzzleL': { if (blaster && blaster.userData.muzzle) return blaster.localToWorld(blaster.userData.muzzle.clone()); if (lW && lW.muzzle) return lW.g.localToWorld(v3(...lW.muzzle)); return arms[1].hd.localToWorld(v3(0, -u(.05), u(.06))); }
          case 'tipR': case 'tip': return rW.g.localToWorld(v3(...rW.tip)); case 'baseR': case 'base': return rW.g.localToWorld(v3(...rW.base));
          case 'tipL': return lW && lW.tip ? lW.g.localToWorld(v3(...lW.tip)) : arms[1].hd.localToWorld(v3(0, 0, 0)); case 'baseL': return lW && lW.base ? lW.g.localToWorld(v3(...lW.base)) : arms[1].hd.localToWorld(v3(0, 0, 0));
          case 'backR': return rW.g.localToWorld(v3(...(rW.back || [0, 0, -u(.2)])));
          case 'handR': return arms[0].hd.localToWorld(v3(0, 0, 0)); case 'handL': return arms[1].hd.localToWorld(v3(0, 0, 0));
          case 'cigar': return cigarTip ? cigarTip.getWorldPosition(v3(0, 0, 0)) : head.localToWorld(v3(0, u(.04), u(.07)));
          case 'hat': return head.localToWorld(v3(0, u(.12), 0));
          case 'eye': case 'mouth': case 'head': return head.localToWorld(v3(0, u(.06), u(.04)));
          case 'chest': return chest.localToWorld(v3(0, u(.08), u(.05)));
          case 'feet': return root.localToWorld(v3(0, .03, 0));
          default: return root.localToWorld(v3(0, H * .55, 0));
        }
      },
      mouth() { return ch.anchor('mouth'); },
      muzzle(side) { return ch.anchor(side === 'L' ? 'muzzleL' : 'muzzleR'); },
      update(a, dt, t) {
        a = a || {}; const gkk = k => a[k] || 0, G = def.gait; if (!a.pose) a.pose = { R: clonePose(gp(rTab, 'rest')), L: clonePose(gp(lTab, 'rest')) };
        const pos = a.pos; let d = 0;
        if (pos) { if (!S0.prev) S0.prev = v3(pos.x, 0, pos.z); d = Math.hypot(pos.x - S0.prev.x, pos.z - S0.prev.z); if (d > 1.5) d = 0; S0.prev.set(pos.x, 0, pos.z); }
        const v = dt > 0 ? d / dt : 0; S0.v += (v - S0.v) * Math.min(1, dt * 12); const w = sm(clamp(S0.v / .28, 0, 1)), run = clamp((S0.v - 1.7) / 1.0, 0, 1) * (a.noRun ? 0 : 1); S0.w = w; S0.run = run;
        const step = u(G.step) * (1 + .55 * run) * (1 + (G.skip ? .08 * Math.sin(t * 2.3) : 0)); const oldPh = S0.phase; S0.phase += d * PI / step;
        // footstep on every heel strike (phase crossing a multiple of PI)
        if (w > .35 && Math.floor(S0.phase / PI) !== Math.floor(oldPh / PI)) { const side = Math.floor(S0.phase / PI) % 2; W.onStep && W.onStep(a, ch, side, G.wt || 1, run); }
        const ib = 1 - .72 * w;   // the archetype's idle posture fades while walking
        const stance = gkk('stance') + (I.stance || 0) * ib, lunge = gkk('lunge'), crouch = gkk('crouch') + (I.crouch || 0) * ib + (G.crouch || 0) * w, Ahalf = step / 2, lead = def.lead, ease2 = G.snap ? (s => sm(sm(s))) : sm;
        // feet: planted stance offsets blended into the walking cycle
        const tgtF = [0, 1].map(i => {
          const sd = i ? 1 : -1, isLead = i === lead, ph = S0.phase + (i ? PI : 0), uu = (((ph / TAU) % 1) + 1) % 1; let wz, wy = 0; const Aa = Ahalf * (G.skip ? (i ? 1.18 : .82) : 1);
          if (uu < .5) wz = Aa * (1 - 4 * uu); else { const s = (uu - .5) * 2; wz = -Aa + 2 * Aa * ease2(s); wy = u(G.lift) * (1 + .5 * run) * Math.sin(PI * s) + (run > 0 ? u(.05) * run * Math.sin(PI * s) : 0); }
          const sz = (isLead ? u(.1) * stance + u(.5) * lunge : -u(.05) * stance - u(.2) * lunge), x = sd * hw * (1 + 2.3 * stance + .35 * lunge);
          S0.foot[i].z = lerp(sz, wz + sz * .2, w); S0.foot[i].y = lerp(0, wy, w); return { x, z: S0.foot[i].z, y: S0.foot[i].y, wz };
        });
        // defeat poses (driven by the capture aftermath): kneel = both knees on the boards (shins trailing behind), prone = sunk forward onto the chest, legs laid out behind
        const kn = clamp(gkk('kneel'), 0, 1), pr = clamp(gkk('prone'), 0, 1);
        if (kn > 0) tgtF.forEach(f => { f.z = lerp(f.z, -u(.36 + .16 * pr), kn); f.y = lerp(f.y, 0, kn); });
        // hip height: as high as the most stretched leg allows (less with knee bend), lowered by crouch and lunge; a little hop for skippers
        const Lm = legLen * (.99 - (G.bend == null ? .035 : G.bend) * w); let hy = 1e9; tgtF.forEach(f => { hy = Math.min(hy, Math.sqrt(Math.max(Lm * Lm - f.z * f.z - (f.x - (f.x > 0 ? hw : -hw)) ** 2, (Lm * .5) ** 2))); });
        hy += ankle - u(.2) * Math.min(crouch, .75) - u(.1) * lunge + (G.skip ? Math.abs(Math.sin(S0.phase * .5 + .3)) * u(G.bounce) * w : Math.abs(Math.sin(S0.phase)) * u(G.bounce) * w) + gkk('hop') * u(.1) - gkk('stag') * u(.06);
        if (kn > 0) hy = lerp(hy, lerp(u(.262) + ankle * .4, u(.125), pr), kn);
        S0.hy += (hy - S0.hy) * Math.min(1, dt * 22); const hyy = S0.hy, sway = G.sway * w, ph = S0.phase, shift = Math.sin(t * .55 + S0.breath) * (1 - w);   // shift = idle weight transfer
        const zl = tgtF[1].wz / Math.max(1e-4, Ahalf), zr = tgtF[0].wz / Math.max(1e-4, Ahalf), lean = (G.lean || 0) * w + (I.lean || 0) * ib + .22 * run + gkk('lean') + crouch * .18 - gkk('kick') * .3 + gkk('stag') * -.4 + pr * 1.2;
        // weight transfer: the pelvis slides over the standing foot and drops on the swing side
        hips.position.set(Math.sin(ph) * u(.02) * sway + shift * u(.012), hyy - Math.abs(Math.cos(ph)) * u(.004) * sway, 0); hips.rotation.set(gkk('stag') * .12, -w * G.hipYaw * zl * .5 + gkk('twistLegs') + (I.twist || 0) * ib * .35, Math.sin(ph) * .07 * sway + shift * .03); hips.updateMatrix(); _m2.copy(hips.matrix).invert();
        // legs
        legs.forEach((L, i) => { const f = tgtF[i]; _tg.set(f.x, ankle + f.y, f.z).applyMatrix4(_m2); L.th.position.set((i ? 1 : -1) * hw, 0, 0); _pl[2].set((i ? 1 : -1) * Math.min(.7, stance * .45), 0, 1); ik2(L.th, L.kn, _tg, _pl[2], L1, L2); _q.copy(hips.quaternion).multiply(L.th.quaternion).multiply(L.kn.quaternion).invert(); const toe = (f.y > 0 ? -.35 * Math.min(1, f.y / u(.04)) : (S0.foot[i].z < -Ahalf * .6 ? .3 : 0) * w); const toeT = kn > 0 ? lerp(toe, 1.15, kn) : toe; if (!S0.toe) S0.toe = [toeT, toeT]; const toeK = S0.toe[i] = dt > 0 ? S0.toe[i] + (toeT - S0.toe[i]) * Math.min(1, dt * 26) : S0.toe[i]; _q2.setFromEuler(new T.Euler(toeK, (i ? 1 : -1) * .08, 0)); L.ft.quaternion.copy(_q).multiply(_q2); });
        // torso: counter-twist to the hips, forward lean, breathing, recoil kick, shoulder tilt
        const br = Math.sin(t * 1.9 + S0.breath), tw = gkk('twist') + (I.twist || 0) * ib * .65 + w * G.hipYaw * zl * .6 * 1.4, ttw = tw + gkk('aimTwist') + gkk('twistLegs');
        torso.rotation.set(lean - lunge * .1, tw + gkk('aimTwist'), -Math.sin(ph) * .05 * sway + (G.tilt || 0) - shift * .02); chest.rotation.x = br * .014 + gkk('chestPitch'); chest.position.y = u(.255) + br * u(.003);
        // head: look at the enemy (engine gaze), counter the aimed torso twist, scan for tinkers
        const gz = clamp(gkk('gazeYaw'), -1.2, 1.2), glare = gkk('glare'); if (G.scan) S0.headScan = Math.sin(t * 1.3) * .35 * (1 - glare); head.rotation.set(gkk('look') - lean * .5 - gkk('stag') * -.2 + pr * .55, clamp(gz * (.6 + .4 * glare) - tw * .6 - (gkk('aimTwist') + gkk('twistLegs')) * .9 + S0.headScan, -1.1, 1.1), (def.headTilt || 0) - shift * .03); neck.rotation.x = br * .006;
        if (jaw) { const idleT = Math.max(0, Math.sin(t * .8 + S0.breath * 2) - .55) * 2.2, flap = Math.abs(Math.sin(t * 17 + S0.breath * 3)); jaw.rotation.x = (gkk('talk') * .36 + idleT * .26) * flap + (S0.v > .3 ? .03 * Math.abs(Math.sin(ph * 2)) : 0); }
        if (hatG && def.dummy) hatG.rotation.x = .1 - gkk('hatTip') * .26;
        // weapons + arms
        const rp = a.pose.R, lp = a.pose.L; let R = rp, Lp = lp, sg = gkk('stag'); const poseOut = [{}, {}];
        [[R, 0], [Lp, 1]].forEach(([pp, i]) => { const base = pp, st = i ? STAG.L : STAG.R; poseOut[i] = { p: _poseP[i].copy(base.p).lerp(st.p, sg), d: _poseD[i].copy(base.d).lerp(st.d, sg).normalize(), r: base.r, two: base.two * (1 - sg) }; });
        const swR = (G.swing * w) * -zr * .11, swL = (G.swing * w) * -zl * .11;   // free-arm swing: opposite to the same-side leg
        const place = (pv, pose, rec, hasW, swing, side) => { const pp = pose.p; pv.position.set(pp.x * H, pp.y * H, pp.z * H + (hasW ? swing * .35 : 0)); lookQ(pose.d, pose.r, pv.quaternion); if (rec) { pv.position.addScaledVector(_t.set(0, 0, -1).applyQuaternion(pv.quaternion), rec * u(.05)); pv.quaternion.multiply(_q2.setFromAxisAngle(v3(1, 0, 0), -rec * .22)); } };
        place(wR, poseOut[0], gkk('recR'), true, swR, 0); if (wL) place(wL, poseOut[1], gkk('recL'), true, swL, 1);
        wR.updateMatrix(); if (wL) wL.updateMatrix();
        // the bow: limbs flex with the draw, the string follows the drawing hand and hums when released
        if (isBow && lW) { let nk = null; if (a.strung) { _tg.set(0, 0, 0).applyMatrix4(wR.matrix); _m3.copy(wL.matrix).invert(); nk = _tg.applyMatrix4(_m3); } if (S0.wasStrung && !a.strung) S0.vib = 1; S0.wasStrung = a.strung ? 1 : 0; S0.vib *= Math.exp(-dt * 8); lW.update(gkk('draw'), nk, Math.sin(t * 95) * S0.vib * u(.022) + (VG.WIND && VG.WIND.on && !a.strung ? Math.sin(t * 17 + 1.3) * VG.WIND.gust * u(.004) : 0)); }   // a loose string flutters faintly in the gusts
        const gripWorld = (pv, g, out) => out.set(g[0], g[1], g[2]).applyMatrix4(pv.matrix);
        // right hand -> grip of the right weapon (elbowR lifts the elbow out and back, as when drawing a bow)
        const eR = gkk('elbowR'), eL = gkk('elbowL'); _pl[0].set(lerp(pole[0].x, -.85, eR), lerp(pole[0].y, .4, eR), pole[0].z); _pl[1].set(lerp(pole[1].x, .85, eL), lerp(pole[1].y, .3, eL), pole[1].z);
        gripWorld(wR, rW.gripR, _tg); arms[0].up.position.set(-sw, 0, 0); ik2(arms[0].up, arms[0].lo, _tg, _pl[0], AL1, AL2); _q.copy(arms[0].up.quaternion).multiply(arms[0].lo.quaternion).invert(); arms[0].hd.quaternion.copy(_q).multiply(wR.quaternion);
        // left hand: grip of the left weapon, or the foregrip of a two-handed weapon, or a free hand
        const two = poseOut[0].two; let lt, lq = null;
        if (wL) { gripWorld(wL, lW.gripR, _tg); lt = _tg; lq = wL.quaternion; }
        else { const free = poseOut[1]; _g2.set(free.p.x * H, free.p.y * H, free.p.z * H + swL); lt = _g2; }
        if (two > 0 && rW.gripL) { gripWorld(wR, rW.gripL, _tg); lt = two >= 1 ? _tg : _g2.lerp(_tg, two); lq = wR.quaternion; }
        arms[1].up.position.set(sw, 0, 0); ik2(arms[1].up, arms[1].lo, lt, _pl[1], AL1, AL2); if (lq) { _q.copy(arms[1].up.quaternion).multiply(arms[1].lo.quaternion).invert(); arms[1].hd.quaternion.copy(_q).multiply(lq); } else arms[1].hd.quaternion.identity();
        if (rW.pump) rW.pump.position.z = rW.pumpZ != null ? rW.pumpZ - gkk('pump') * rW.pumpT : u(.19) - gkk('pump') * u(.06);
        if (rW.glow) rW.glow(gkk('glow'));
        if (rW.setSheathed && a.sheathed != null) rW.setSheathed(!!a.sheathed);
        // cigar: the ember breathes, flares when puffed, and a thin curl of smoke drifts up now and then
        if (ember) { const pf = gkk('puff'); ember.emissiveIntensity = .9 + .35 * Math.sin(t * 4 + S0.breath) + 4.2 * pf; emberMesh.scale.setScalar(1 + .7 * pf); S0.smk -= dt; if (S0.smk <= 0 && dt > 0 && !a.dead && VG.SFX && VG.SFX.dust) { S0.smk = rnd(2.4, 5); VG.SFX.dust(ch.anchor('cigar'), { n: 2, size: .2, up: .42, spread: .03, life: 1.7, col: '#d8dbe6' }); } }
        // cloth: speed, acceleration, turning, torso twist and combat snaps
        const vz = a.vz || 0, vx = a.vx || 0, yaw = a.yaw || 0; if (dt > 0) { S0.acc += (clamp((vz - S0.pvz) / dt, -14, 14) - S0.acc) * Math.min(1, dt * 9); S0.yr += ((S0.pyaw == null ? 0 : clamp(angDiff(S0.pyaw, yaw) / dt, -14, 14)) - S0.yr) * Math.min(1, dt * 9); S0.tr += (clamp((ttw - S0.ptw) / dt, -14, 14) - S0.tr) * Math.min(1, dt * 9); } S0.pvz = vz; S0.pyaw = yaw; S0.ptw = ttw;
        const kick = gkk('snap'); if (kick) a.snap = 0;
        // the shared arena wind (VG.WIND, js/western_env.js) in this piece's frame: wb = blow toward its back (cloth swings back), wl = toward its left (+x)
        const WD = VG.WIND && VG.WIND.on ? VG.WIND : null, wk = WD ? WD.k : .05, wb = WD ? clamp(-(WD.dir.x * Math.sin(yaw) + WD.dir.z * Math.cos(yaw)), -.35, 1) * wk : 0, wl = WD ? (WD.dir.x * Math.cos(yaw) - WD.dir.z * Math.sin(yaw)) * wk : 0;
        const flut = Math.sin(t * (2.1 + wk * 6) + S0.breath) * .03 * (.4 + wk * 3) + Math.sin(t * 5.3 + S0.breath * 2) * .012 * (.3 + wk * 4);
        const D = { back: clamp(S0.v * .3 + run * .28, 0, 1.1) + gkk('flare') * .5, lat: clamp(-vx * .09 + gkk('flareSide') * .4 - S0.yr * .04 - S0.tr * .035, -.6, .6), flare: gkk('flare') + w * .08 + sg * .6, acc: S0.acc, yr: S0.yr + S0.tr * .6, wind: wb * .9 + flut, wlat: wl * .8, kick };
        for (let i = 0; i < chains.length; i++) chainUpdate(chains[i], dt || 0, D, t);
        if (isBow) rW.g.visible = !!a.nock; else rW.g.visible = !a.gunHide;
      }
    };
    const _poseP = [v3(0, 0, 0), v3(0, 0, 0)], _poseD = [v3(0, 0, 1), v3(0, 0, 1)];
    ch.update({}, 0, 0);
    root.traverse(m => { if (m.isMesh) m.userData.part = true; });
    // sculpted GLB body (when loaded): same drivers, new skin; the weapon anchors move to the file's sockets
    const body = glbBody(team + ':' + type, root, { hips, spine: torso, chest, neck, head, thigh_R: legs[0].th, shin_R: legs[0].kn, foot_R: legs[0].ft, thigh_L: legs[1].th, shin_L: legs[1].kn, foot_L: legs[1].ft, upper_arm_R: arms[0].up, forearm_R: arms[0].lo, hand_R: arms[0].hd, upper_arm_L: arms[1].up, forearm_L: arms[1].lo, hand_L: arms[1].hd }, chains);
    if (body) {
      const at = (wp, s, k) => s[k] ? [wp.gripR[0] + s[k].x, wp.gripR[1] + s[k].y, wp.gripR[2] + s[k].z] : null;
      ['tip', 'muzzle', 'base', 'eject'].forEach(k => { const p = at(rW, body.sock, k); if (p) rW[k] = p; if (lW) { const q = at(lW, body.sockL, k); if (q) lW[k] = q; } }); ch.glb = body;
      const upd = ch.update; ch.update = (a, dt, t) => { upd(a, dt, t); body.sync(); if (body.weapon) body.weapon.visible = rW.g.visible; if (body.weaponL && lW) body.weaponL.visible = lW.g.visible; };
      body.sync();
    }
    // GPU hygiene (VG.ThemeRuntime): a removed piece frees its skeleton bone-textures and any dissolve-cloned materials; geometries and toon materials are shared and stay cached
    ch.dispose = () => { root.traverse(o => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); if (o.isMesh && o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.userData && m.userData.rtOwned) m.dispose(); }); }); };
    // CPU: a piece that is standing still only re-solves its cloth / hair / breathing chains at ~30 Hz, staggered; active pieces keep the full rate (theme_runtime.js)
    if (VG.ThemeRuntime) VG.ThemeRuntime.throttle(ch);
    return ch;
  };
  /* all roster entries (names) for the page */
  W.roster = Object.keys(DEFS).map(k => ({ key: k, name: DEFS[k].name, accent: DEFS[k].accent }));
  W.def = (type, team) => DEFS[team + ':' + type];
})();
