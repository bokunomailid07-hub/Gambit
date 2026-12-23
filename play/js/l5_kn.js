/* Void Gambit - Level 5, the White Knight (VG.L5WK: white-titanium / cracked-ceramic exoskeleton, magma seams, vented shoulder exhausts, an open crown that burns) and the
   Black Knight (VG.L5BK: battered carbon-titanium plate, cryo spine, frost-crusted claws, a blackened stag skull with black-ice antlers). Needs VG.L5 (l5_rigs.js).

   Poses (same contract as l5_da.js: PURE FUNCTIONS of (rig, t[, ...]) written through VG.L5.solve; the .glb body follows because solve() ends in rig.glbSync):
     stand / idle / walk     heavy armoured stance and stride (White: wide, servo-stiff, fists half closed; Black: claws hooked forward, a stalking lean)
     beam(rig, t, k)         White kill: braced feet, chest back, chin down onto the target, fists clenched (k 0..1 blends it in)
     grab(rig, t, k, dy)     Black kill: BOTH claws locked on the victim's neck; dy = neck height minus shoulder height (rig units), clamped, so a Pawn is gripped low and a tall piece level
   Ambient fx (makeFx / fxStep / fxDispose, pure functions of time, pooled):
     White: a three-layer fire plume from the open crown and the two shoulder exhausts (white-yellow incandescent core, turbulent orange-amber body, deep-red tips that cool to soot,
            buoyant curl, the head's motion drags it), soot wisps, and on the Full tier one flickering orange PointLight at the crown (created with the piece, so the scene's light count
            never changes mid-game). `boost` 0..1 makes the crown roar and the seams surge during the kill.
     Black: cold vapour that SINKS off both claws and the antler tips (chilled air is denser than the night air) and an #00d9ff halo round each #b8f3ff eye.
   Kill fx (killFx(scene, low), pumped until everything is finished, then every geometry / material / texture is freed):
     beams(n)                collimated plasma beams: a white-yellow core, a scrolling turbulent magma sheath and a soft halo (shader cylinders), emitter flares
     victim(root, kind, ...) injects a 'melt' or 'freeze' program into CLONES of the victim's materials (restored and freed after). Both are driven in world space:
        melt   : blackbody ramp spreading from the impact (white-yellow -> orange -> cherry -> char #141212) and a top-down structural collapse (the front of failure descends,
                 what is above piles onto it, the base widens into the pool, a slow viscous wobble)
        freeze : a dendritic frost front spreading from the neck (noise-warped distance), pale glacier ice with a Fresnel rim and an inner cyan glow, crack lines that flash
                 white-blue at peak stress, a rigid high-frequency micro-jitter
     drops(p, n)             viscous slag droplets (instanced): incandescent streaks while falling, they flatten into cooling splats on the tile
     pool(x, z, r)           the molten pool: an orange-yellow core under an obsidian crust with hairline glowing cracks; spreads with the slump, cools, fades
     shatter(c, h, dir, team) 25-40 irregular crystalline shards (tetrahedra, prisms, wedges) with momentum: heavy chunks drop steeply and bounce once with low restitution,
                 splinters fly faster and further; frozen blood flecks in the victim's team colour; a condensation patch that sublimates away
     smoke / mist / sparkle  soot and steam (rising), cold mist (sinking), ice-dust shimmer and sparks (one normal and one additive Points pool) */
(function () {
  'use strict';
  const T = window.THREE, VG = (window.VG = window.VG || {}), L5 = VG.L5, PI = Math.PI;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), sm = u => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); }, mixn = (a, b, u) => a + (b - a) * u;
  const foot = (u, S, lift) => { if (u < .5) return { z: mixn(S, -S, u / .5), y: 0, toe: clamp((u - .38) * 2.2, 0, .3) }; const v = (u - .5) / .5; return { z: mixn(-S, S, sm(v)), y: Math.sin(PI * v) * lift, toe: .3 * (1 - sm(v * 1.6)) - .15 * Math.sin(PI * v) }; };

  /* ================================================================ poses */
  function make(id) {
    const W = id === 'white_knight', FY = W ? .011 : .012, ARM = W ? .47 : .46,   /* FY: the soles' lowest vertices sat 9 mm into the tile with the ankle at 0 */
      HX = W ? .27 : .25, WALK_T = W ? 2.1 : 1.9, STRIDE = W ? .30 : .31, WALK_V = 4 * STRIDE / WALK_T, LIFT = W ? .09 : .11;
    const S = () => ({ hip: { p: [0, -.02, 0], r: [0, 0, 0] }, spine: [W ? 0 : .04, 0, 0], chest: [W ? -.02 : .03, 0, 0], neck: [.02, 0, 0], head: [W ? .06 : .10, 0, 0],
      footL: { p: [W ? .16 : .14, FY, 0], yaw: -.10, toe: 0 }, footR: { p: [W ? -.16 : -.14, FY, 0], yaw: .10, toe: 0 },
      handL: { p: [HX, -ARM, W ? .07 : .13], q: [0, 0, 0], pole: [.10, -.5, -.85] }, handR: { p: [-HX, -ARM, W ? .07 : .13], q: [0, 0, 0], pole: [-.10, -.5, -.85] },
      curlL: W ? .55 : .75, curlR: W ? .55 : .75, thumbL: .3, thumbR: .3 });
    const sway = (rig, t, speed, k) => { rig.wind = new T.Vector3(.035 * Math.sin(t * .8) * k, 0, .03 * Math.sin(t * .55 + 1) * k - speed * .025); };
    function stand(rig, t) { const P = S(); L5.solve(rig, P); sway(rig, t, 0, 0); return P; }
    function idle(rig, t) {
      const P = S(), b = Math.sin(t * (W ? 1.25 : 1.45)), g = Math.sin(t * .55);
      P.chest[0] += .016 * b; P.spine[0] += .008 * b; P.head[1] = (W ? .05 : .09) * Math.sin(t * (W ? .35 : .5)); P.head[2] = .015 * g; P.hip.p[1] += -.003 * (1 - b);
      P.handL.p[1] += .010 * b; P.handR.p[1] += .010 * b; P.handL.p[0] += .006 * g; P.handR.p[0] -= .006 * g;
      if (!W) { const f = .5 + .5 * Math.sin(t * 2.3); P.curlL = .6 + .25 * f; P.curlR = .6 + .25 * (1 - f); }   // the claws flex, out of step
      L5.solve(rig, P); sway(rig, t, 0, 1); return P;
    }
    function walk(rig, t) {
      const P = S(), ph = (t / WALK_T) % 1, ph2 = (ph + .5) % 1, cyc = 2 * PI * ph, fl = foot(ph, STRIDE, LIFT), fr = foot(ph2, STRIDE, LIFT), sx = W ? .15 : .12;
      P.footL = { p: [sx, fl.y + FY, fl.z], yaw: -.06, toe: fl.toe }; P.footR = { p: [-sx, fr.y + FY, fr.z], yaw: .06, toe: fr.toe };
      P.hip = { p: [0, (W ? -.022 : -.014) * Math.cos(2 * cyc) - .05, 0], r: [W ? 0 : .05, .06 * Math.sin(cyc), (W ? .035 : .02) * Math.sin(cyc)] };   // the mech drops hard on each step and rolls; the Black stalks, leaning in
      P.spine = [W ? .03 : .09, -.05 * Math.sin(cyc), -.02 * Math.sin(cyc)]; P.chest = [W ? 0 : .04, -.05 * Math.sin(cyc), 0]; P.head = [W ? .06 : .05, .03 * Math.sin(cyc), 0];
      P.handL = { p: [HX, -ARM, (W ? .06 : .14) - (W ? .10 : .07) * Math.sin(cyc)], q: [0, 0, 0], pole: [.10, -.5, -.85] }; P.handR = { p: [-HX, -ARM, (W ? .06 : .14) + (W ? .10 : .07) * Math.sin(cyc)], q: [0, 0, 0], pole: [-.10, -.5, -.85] };
      L5.solve(rig, P); sway(rig, t, WALK_V, .5); return P;
    }
    function beam(rig, t, k) {
      k = clamp(k, 0, 1); const P = S(), tr = .006 * Math.sin(t * 47) * k;
      P.footL.p[0] += .05 * k; P.footR.p[0] -= .05 * k; P.footL.p[2] += .06 * k; P.footR.p[2] -= .08 * k; P.hip.p[1] -= .05 * k; P.hip.r[0] = -.05 * k;
      P.spine[0] -= .06 * k; P.chest[0] -= .06 * k + tr; P.neck[0] += .05 * k; P.head[0] += .10 * k + tr;
      P.handL.p = [mixn(HX, HX + .06, k), mixn(-ARM, -ARM + .08, k), mixn(.07, -.02, k)]; P.handR.p = [mixn(-HX, -HX - .06, k), mixn(-ARM, -ARM + .08, k), mixn(.07, -.02, k)]; P.curlL = P.curlR = mixn(.55, 1, k);
      L5.solve(rig, P); sway(rig, t, 0, 1); return P;
    }
    function grab(rig, t, k, dy) {
      k = clamp(k, 0, 1); dy = clamp(dy == null ? -.05 : dy, -.48, .12); const P = S(), sq = .003 * Math.sin(t * 41) * k;
      P.footR.p[2] -= .12 * k; P.footL.p[2] += .06 * k; P.hip.p[1] -= .03 * k + Math.max(0, -dy - .25) * .25 * k; P.spine[0] += (.06 + Math.max(0, -dy - .15) * .35) * k; P.chest[0] += .04 * k; P.head[0] += .08 * k;
      const y = mixn(-ARM, dy, k) + sq, z = mixn(.13, .50, k);
      P.handR = { p: [mixn(-HX, -.075, k), y, z], q: [mixn(0, -.35, k), mixn(0, .5, k), mixn(0, .25, k)], pole: [mixn(-.10, -.75, k), mixn(-.5, -.25, k), mixn(-.85, -.15, k)] };
      P.handL = { p: [mixn(HX, .075, k), y, z], q: [mixn(0, -.35, k), mixn(0, -.5, k), mixn(0, -.25, k)], pole: [mixn(.10, .75, k), mixn(-.5, -.25, k), mixn(-.85, -.15, k)] };
      P.curlL = P.curlR = mixn(.75, 1, k);
      L5.solve(rig, P); sway(rig, t, 0, 1); return P;
    }
    return { WALK_T, WALK_V, STRIDE, STAND: S, stand, idle, walk, beam, grab };
  }

  /* ================================================================ shared bits */
  const _p = new T.Vector3(), _q = new T.Vector3(), _v = new T.Vector3(), _w = new T.Vector3(), _o = new T.Object3D(), _m = new T.Matrix4(), _y = new T.Vector3(0, 1, 0);
  const soft = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.4, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return new T.CanvasTexture(c); })();
  const h1 = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
  function pointsLayer(holder, n, size, additive, opacity) {
    const geo = new T.BufferGeometry(), pos = new Float32Array(n * 3), col = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos[i * 3 + 1] = -50;
    geo.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage)); geo.setAttribute('color', new T.BufferAttribute(col, 3).setUsage(T.DynamicDrawUsage));
    const mat = new T.PointsMaterial({ size, map: soft, vertexColors: true, transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending, sizeAttenuation: true, opacity: opacity == null ? (additive ? 1 : .55) : opacity });
    const pts = new T.Points(geo, mat); pts.frustumCulled = false; pts.userData.noMerge = true; holder.add(pts); return { pts, geo, mat, pos, col, n };
  }
  const node = (rig, name) => { const G = rig.glb; return G && G.byName ? G.byName[name] : null; };
  function wpos(rig, name, holder, out) { const n = node(rig, name) || (rig.anchors && rig.anchors[name]) || (rig.J && rig.J[name]); if (!n) return false; n.getWorldPosition(out); if (holder) holder.worldToLocal(out); return true; }

  /* ================================================================ ambient fx */
  function makeFx(holder, low, id) {
    const W = id === 'white_knight', f = low ? .5 : 1, fx = { id, W, holder, low, prev: {}, ok: false };
    fx.add = pointsLayer(holder, Math.round((W ? 150 : 28) * f), low ? .11 : .085, true);
    fx.mist = pointsLayer(holder, Math.round((W ? 40 : 72) * f), low ? .24 : .19, false, W ? .5 : .42);
    if (W && !low) { fx.light = new T.PointLight('#ff7a2a', .9, 2.6, 2); fx.light.userData.noMerge = true; holder.add(fx.light); }   // one light, created with the piece (the light count never changes mid-game)
    if (!W) { fx.halo = ['L', 'R'].map(() => { const s = new T.Sprite(new T.SpriteMaterial({ map: soft, color: '#00d9ff', transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: .75 })); s.scale.setScalar(.075); s.userData.noMerge = true; holder.add(s); return s; }); }
    return fx;
  }
  /* the fire colour of a flame particle of normalised age a (0 = the root, 1 = the tip): core white-yellow -> amber -> deep red -> soot (dark: it fades to nothing additively) */
  function fireCol(a, hot) {
    const c = a < .18 ? [1, .96, mixn(.84, .55, a / .18)] : a < .5 ? [1, mixn(.78, .42, (a - .18) / .32), mixn(.42, .08, (a - .18) / .32)] : [mixn(1, .45, (a - .5) / .5), mixn(.42, .06, (a - .5) / .5), .03];
    const k = Math.pow(1 - a, 1.15) * hot; return [c[0] * k, c[1] * k, c[2] * k];
  }
  function fxStep(fx, rig, t, dt, boost) {
    if (!fx) return; const H = fx.holder, A = fx.add, M = fx.mist, b = clamp(boost || 0, 0, 1); dt = Math.max(1e-3, dt || .016); let ia = 0, im = 0;
    const lag = (key, p) => { const pv = fx.prev[key] || (fx.prev[key] = p.clone()); _v.copy(p).sub(pv).divideScalar(dt); if (!fx.ok) _v.set(0, 0, 0); pv.copy(p); _v.clampScalar(-2, 2); return _v; };
    const putA = (x, y, z, c) => { if (ia >= A.n) return; const k = ia++ * 3; A.pos[k] = x; A.pos[k + 1] = y; A.pos[k + 2] = z; A.col[k] = c[0]; A.col[k + 1] = c[1]; A.col[k + 2] = c[2]; };
    const putM = (x, y, z, r, g, bl) => { if (im >= M.n) return; const k = im++ * 3; M.pos[k] = x; M.pos[k + 1] = y; M.pos[k + 2] = z; M.col[k] = r; M.col[k + 1] = g; M.col[k + 2] = bl; };
    if (fx.W) {
      const plume = (key, p, n, R, Hh, rate, seed, hot) => {   // n particles, a root radius R, a height Hh: buoyant tongues that narrow, curl and cool
        const v = lag(key, p);
        for (let i = 0; i < n; i++) {
          const a = (t * rate * (1 + .25 * h1(i, seed + 3)) + i / n) % 1, ph = h1(i, seed) * 6.283, rr = R * (1 - .65 * a) * Math.sqrt(h1(i, seed + 1)), curl = .5 + a * 2.2;
          const x = p.x + Math.cos(ph + a * curl) * rr + .018 * Math.sin(t * 7 + i) * a - v.x * a * .22, z = p.z + Math.sin(ph + a * curl) * rr - v.z * a * .22 - a * .03, y = p.y + Hh * a * (1 + .15 * Math.sin(t * 9 + i * 1.7)) - v.y * a * .2;
          putA(x, y, z, fireCol(a, hot * (.85 + .15 * Math.sin(t * 23 + i * 2.1))));
          if (a > .72 && i % 5 === 0) putM(x, y + .04, z, .07, .06, .06);   // soot leaving the tips
        }
      };
      const roar = 1 + .9 * b, nC = Math.round(A.n * .56), nV = Math.round(A.n * .22) >> 1 << 1;
      if (wpos(rig, 'crown_fire', H, _p)) {
        plume('crown', _p, nC, .06 * roar, (.26 + .16 * b), 1.5 + .9 * b, 1, 1 + .4 * b);
        if (fx.light) { fx.light.position.copy(_p).y += .08; fx.light.intensity = (.75 + .25 * Math.sin(t * 17) * Math.sin(t * 7.3 + 1) + .1 * Math.sin(t * 41)) * (1 + 1.6 * b); }
      }
      for (const S of ['L', 'R']) { if (wpos(rig, 'exhaust_' + S, H, _q)) plume('ex' + S, _q, nV >> 1, .028, .16 + .06 * b, 1.9, S === 'L' ? 11 : 17, .8 + .3 * b); }
      for (const S of ['L', 'R']) {   // the lower thrusters: heat sparks
        if (!wpos(rig, 'exhaustB_' + S, H, _q)) continue; const nE = Math.max(2, Math.round(A.n * .06));
        for (let i = 0; i < nE; i++) { const a = (t * 2.4 + i / nE + (S === 'L' ? .3 : .8)) % 1; putA(_q.x + (h1(i, 8) - .5) * .03, _q.y - a * .07, _q.z - a * .09, fireCol(.3 + .6 * a, .6 + .4 * b)); }
      }
      if (wpos(rig, 'crown_fire', H, _p)) {   // a slow soot column above the crown
        const nS = M.n - im;
        for (let i = 0; i < nS; i++) { const a = (t * .35 + i / nS) % 1, g = .09 * Math.sin(PI * a); putM(_p.x + (h1(i, 31) - .5) * .12 * (1 + 2 * a), _p.y + .25 + a * .55, _p.z + (h1(i, 32) - .5) * .12 * (1 + 2 * a) - a * .1, g, g * .95, g * .92); }
      }
    } else {
      const srcs = [['handL', .5], ['handR', .5], ['antler_L', .25], ['antler_R', .25]].filter(s => wpos(rig, s[0], null, _p));
      const tot = M.n; let used = 0;
      srcs.forEach(([key, share], si) => {   // cold vapour: pours DOWN off the claws and antler tips, spreading as it sinks (denser than the night air), a little lag behind the motion
        if (!wpos(rig, key, H, _p)) return; const v = lag(key, _p), n = si === srcs.length - 1 ? tot - used : Math.round(tot * share / srcs.reduce((s, x) => s + x[1], 0)); used += n; const ant = key.startsWith('antler');
        for (let i = 0; i < n; i++) { const a = (t * (ant ? .45 : .55) + i / n + si * .21) % 1, sp = (ant ? .04 : .06) * (1 + a * 2.6), o = Math.sin(PI * a) * (.75 + .45 * b) * (ant ? .7 : 1);
          putM(_p.x + (h1(i, 11 + si) - .5) * sp - v.x * a * .3 + .02 * Math.sin(a * 7 + i), _p.y - a * (ant ? .32 : .36) * (1 + .3 * b) - v.y * a * .2, _p.z + (h1(i, 12 + si) - .5) * sp - v.z * a * .3, .60 * o, .80 * o, .93 * o); }
      });
      ['L', 'R'].forEach((S, e) => {
        if (!wpos(rig, 'eye_' + S, H, _p)) { if (fx.halo) fx.halo[e].visible = false; return; }
        if (fx.halo) { fx.halo[e].visible = true; fx.halo[e].position.copy(_p); fx.halo[e].scale.setScalar((.07 + .03 * b) * (.92 + .08 * Math.sin(t * 5.3 + e))); }
        const v = lag('eye' + S, _p), nE = A.n >> 1;
        for (let i = 0; i < nE; i++) { const a = (t * .8 + i / nE + e * .37) % 1, o = Math.pow(1 - a, 1.6) * (.7 + .5 * b); putA(_p.x + (h1(i, 21 + e) - .5) * .02 * (1 + a) - v.x * a * .25, _p.y + a * .06 - v.y * a * .25, _p.z - a * .10 - v.z * a * .25, [o * .45, o * .85, o]); }
      });
    }
    for (let k = ia; k < A.n; k++) A.pos[k * 3 + 1] = -50; for (let k = im; k < M.n; k++) M.pos[k * 3 + 1] = -50;
    fx.ok = true; A.geo.attributes.position.needsUpdate = A.geo.attributes.color.needsUpdate = true; M.geo.attributes.position.needsUpdate = M.geo.attributes.color.needsUpdate = true;
  }
  function fxDispose(fx) {
    if (!fx) return; [fx.add, fx.mist].forEach(L => { L.pts.parent && L.pts.parent.remove(L.pts); L.geo.dispose(); L.mat.dispose(); });
    if (fx.light && fx.light.parent) fx.light.parent.remove(fx.light); if (fx.halo) fx.halo.forEach(s => { s.parent && s.parent.remove(s); s.material.dispose(); });
  }

  /* ================================================================ victim programs (melt / freeze) */
  const NOISE = `
    float knH(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float knN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
      return mix(mix(mix(knH(i), knH(i + vec3(1,0,0)), f.x), mix(knH(i + vec3(0,1,0)), knH(i + vec3(1,1,0)), f.x), f.y), mix(mix(knH(i + vec3(0,0,1)), knH(i + vec3(1,0,1)), f.x), mix(knH(i + vec3(0,1,1)), knH(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
  const V_DECL = `uniform vec3 kB; uniform float kS, kTop, kT, kJ; varying vec3 vKW;\n`;
  const V_BODY = `
    { vec4 kw = modelMatrix * vec4(transformed, 1.0); vec3 p = kw.xyz;
      if (kS > 0.0) {   // structural thermal failure: the failure front descends from the top, what is above it piles onto it, the base widens into the pool
        float h = max(p.y - kB.y, 0.0), front = kTop * (1.0 - kS);
        float hn = h < front ? h : front + (h - front) * 0.10; hn *= 1.0 - 0.55 * kS * kS;
        vec2 r = p.xz - kB.xz; float low = 1.0 - clamp(hn / max(kTop, 0.01), 0.0, 1.0);
        float droop = smoothstep(0.55, 1.0, h / max(kTop, 0.01)) * smoothstep(0.0, 0.35, kS);   // head and shoulders sag first
        vec2 rw = r * (1.0 + kS * 1.7 * low * low) + normalize(r + 1e-4) * droop * 0.06; float rl = length(rw);   // the base widens into the pool, soft-capped so the slump stays inside its own tile (tiles are 1 m)
        if (rl > 0.30) rw *= (0.30 + 0.12 * (1.0 - exp(-(rl - 0.30) / 0.12))) / rl;
        p.xz = kB.xz + rw;
        p.y = kB.y + max(hn - droop * 0.05 + 0.025 * kS * sin(p.x * 15.0 + p.z * 11.0 + kT * 2.6) * (1.0 - low), 0.004);
      }
      p += kJ * 0.0035 * vec3(sin(kT * 173.0 + p.y * 41.0), sin(kT * 191.0 + p.x * 37.0), sin(kT * 157.0 + p.z * 43.0));   // the rigid frozen tremor
      vKW = p; mvPosition = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition; }`;
  const F_DECL = `uniform vec3 kC; uniform float kR, kH, kCr, kT, kMode, kS; varying vec3 vKW;\n` + NOISE + `
    vec3 knBB(float t){ vec3 c = mix(vec3(.078,.071,.071), vec3(.62,.05,.03), smoothstep(.12,.38,t)); c = mix(c, vec3(1.,.40,.05), smoothstep(.38,.64,t)); return mix(c, vec3(1.,.96,.84), smoothstep(.70,.95,t)); }\n`;
  const F_BODY = `
    { vec3 kN = normalize(cross(dFdx(vKW), dFdy(vKW))), kV = normalize(cameraPosition - vKW); float fr = pow(1.0 - abs(dot(kN, kV)), 3.0);
      float d = distance(vKW, kC); vec3 lit = gl_FragColor.rgb; float L = dot(lit, vec3(.3, .59, .11));
      if (kMode < 0.5) {   // melt: the heat TINTS the lit armour (shading, seams and plate edges stay); white heat only on a thin front travelling out from kC, cherry-red and char behind it, glowing cracks in a dark crust
        float n = knN(vKW * 9.0 + vec3(0.0, -kT * 1.3, 0.0)), R = max(kR, 1e-3), dn = d + 0.10 * (n - 0.5), fl = 0.9 + 0.1 * sin(kT * 31.0 + n * 6.0);
        float inside = smoothstep(R + 0.02, R - 0.02, dn), behind = clamp((R - dn) / 0.28, 0.0, 1.0);   // behind: 0 at the front, 1 some 28 cm back
        float band = smoothstep(R - 0.07, R - 0.015, dn) * (1.0 - smoothstep(R - 0.015, R + 0.02, dn));   // the front: a ring a few cm wide
        float rg = 1.0 - abs(2.0 * knN(vKW * vec3(11.0, 7.0, 11.0) + vec3(0.0, -kT * 0.2, 0.0)) - 1.0), rg2 = 1.0 - abs(2.0 * knN(vKW * vec3(23.0, 15.0, 23.0) + 3.1) - 1.0);
        float crack = max(smoothstep(0.93, 0.988, rg), smoothstep(0.95, 0.992, rg2) * 0.6) * inside * smoothstep(0.05, 0.3, behind);
        float temp = max(inside * mix(0.92, 0.34, behind), band) * kH * fl;   // white-yellow at the front -> cherry -> towards char
        vec3 bb = knBB(temp);
        vec3 c = lit * mix(vec3(1.0), bb * 1.5 + 0.12, inside * min(kH * 1.4, 1.0) * 0.85);   // multiply towards the blackbody colour, never replace
        float ch = inside * smoothstep(0.2, 0.85, behind) * min(kH * 1.6, 1.0);
        c = mix(c, c * vec3(.32, .27, .25) + vec3(.012, .010, .010), ch * (1.0 - crack) * 0.65);   // dark crust between the cracks
        vec3 E = (bb * (band * 0.42 + inside * 0.05) + knBB(0.62 + 0.3 * (1.0 - behind)) * crack * (0.55 - 0.2 * behind)) * kH;
        float hot = smoothstep(0.08, 0.0, d) * kH * (1.0 - smoothstep(0.0, 0.02, kS));   // the beam's hit point: the only place allowed past the bloom threshold
        gl_FragColor.rgb = c + min(E, vec3(0.62)) + vec3(1.0, .96, .84) * hot * 1.4;
      } else {   // freeze: a dendritic front (noise-warped distance), glacier ice with a rim and an inner glow, crack lines that flash at peak stress
        float br = knN(vKW * 14.0) * 0.6 + knN(vKW * 31.0) * 0.4, dd = d + 0.11 * (br - 0.5) - 0.05 * knN(vKW * 6.0);
        float f = smoothstep(kR, kR - 0.08, dd), edge = smoothstep(kR - 0.16, kR - 0.03, dd) * (1.0 - smoothstep(kR - 0.03, kR + 0.02, dd));
        float rg = 1.0 - abs(2.0 * knN(vKW * vec3(8.0, 5.0, 8.0)) - 1.0), rg2 = 1.0 - abs(2.0 * knN(vKW * vec3(17.0, 11.0, 17.0) + 3.1) - 1.0), crack = max(smoothstep(0.90, 0.985, rg), smoothstep(0.93, 0.99, rg2) * 0.7) * f;
        vec3 ice = vec3(.70, .88, 1.0) * (0.30 + 1.25 * L) * (1.0 - 0.35 * crack * (1.0 - kCr));
        gl_FragColor.rgb = mix(lit, ice, f * 0.88) + f * (vec3(0.0, .55, .75) * 0.16 + vec3(.0, .85, 1.0) * fr * 0.85) + edge * vec3(.75, .93, 1.0) * 1.3 + crack * kCr * vec3(.85, .95, 1.0) * 3.2;
      } }`;
  function victimProgram(root, kind) {
    const U = { kB: { value: new T.Vector3() }, kS: { value: 0 }, kTop: { value: 1.7 }, kT: { value: 0 }, kJ: { value: 0 }, kC: { value: new T.Vector3() }, kR: { value: 0 }, kH: { value: 0 }, kCr: { value: 0 }, kMode: { value: kind === 'freeze' ? 1 : 0 } };
    const undo = [], clones = [];
    root.traverse(o => {
      if (!o.isMesh || !o.material) return;
      if (o.userData.ink || /^ink/.test(o.name || '')) { undo.push(() => { o.visible = vis; }); const vis = o.visible; o.visible = false; return; }   // the outline hull would not deform: hidden for the effect
      const one = m => {
        const c = m.clone(), prev = m.onBeforeCompile, key = m.customProgramCacheKey && m.customProgramCacheKey !== T.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null;
        c.onBeforeCompile = (sh, r) => {
          if (prev && prev !== T.Material.prototype.onBeforeCompile) prev.call(c, sh, r);
          Object.assign(sh.uniforms, U);
          if (!sh.vertexShader.includes('#include <project_vertex>') || !sh.fragmentShader.includes('#include <dithering_fragment>')) return;   // both halves or neither (the varying must exist in both shaders)
          sh.vertexShader = V_DECL + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>' + V_BODY);
          sh.fragmentShader = F_DECL + sh.fragmentShader.replace('#include <dithering_fragment>', F_BODY + '\n#include <dithering_fragment>');
        };
        c.customProgramCacheKey = () => (key ? key() : '') + '|knv';
        clones.push(c); return c;
      };
      const old = o.material; o.material = Array.isArray(old) ? old.map(one) : one(old); undo.push(() => { o.material = old; });
    });
    return { U, dispose() { undo.forEach(f => f()); clones.forEach(c => c.dispose()); undo.length = clones.length = 0; } };
  }

  /* ================================================================ kill fx */
  let crackTex = null;
  function crustTex() {   // the cooling slag crust: dark obsidian plates split by hairline glowing cracks (emissive map; drawn once)
    if (crackTex) return crackTex; const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, n, n);
    const seeds = []; for (let i = 0; i < 34; i++) seeds.push([h1(i, 1) * n, h1(i, 2) * n]);
    const img = g.getImageData(0, 0, n, n), d = img.data;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let a = 1e9, b = 1e9; for (const s of seeds) { const dx = Math.min(Math.abs(x - s[0]), n - Math.abs(x - s[0])), dy = Math.min(Math.abs(y - s[1]), n - Math.abs(y - s[1])), q = dx * dx + dy * dy; if (q < a) { b = a; a = q; } else if (q < b) b = q; }
      const e = Math.sqrt(b) - Math.sqrt(a), r = Math.hypot(x - n / 2, y - n / 2) / (n / 2), line = Math.max(0, 1 - e / 2.2), core = Math.max(0, 1 - r / .55);
      const cc = Math.max(0, 1 - r / .32), k = Math.min(1, line * (1 - .7 * r) * (.75 + .25 * core) + cc * cc * .85), i = (y * n + x) * 4; d[i] = 255 * k; d[i + 1] = 255 * k * (.55 + .4 * core); d[i + 2] = 255 * k * .25 * core; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0); crackTex = new T.CanvasTexture(c); return crackTex;
  }
  const BEAM_V = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
  const BEAM_F = `uniform float uT, uA, uLayer; uniform vec3 uCol; varying vec2 vUv;` + NOISE + `
    void main(){ float a = abs(vUv.x - 0.5) * 2.0;   // across the tube (the cylinder's u wraps: 0 / 1 at the back, .5 in front)
      float rim = 1.0 - a; float n = knN(vec3(vUv.y * 18.0 - uT * 26.0, vUv.x * 6.0, uT * 3.0)) * 0.65 + knN(vec3(vUv.y * 47.0 - uT * 61.0, vUv.x * 13.0, 1.7)) * 0.35;
      float s = uLayer < 0.5 ? (0.85 + 0.15 * n) : uLayer < 1.5 ? smoothstep(0.25, 0.85, n) * (0.55 + 0.45 * rim) : 0.35 * (0.6 + 0.4 * n);
      float ends = smoothstep(0.0, 0.03, vUv.y) * smoothstep(1.0, 0.97, vUv.y); gl_FragColor = vec4(uCol * s * uA * ends, 1.0); }`;
  function killFx(scene, low) {
    const f = low ? .5 : 1, g = new T.Group(); g.name = 'l5_kn_kill'; scene.add(g);
    const K = { g, t: 0, _dead: false, _pump: false, hold: false, items: [], own: [] };
    const own = x => { K.own.push(x); return x; };
    const hot = pointsLayer(g, Math.round(140 * f), low ? .09 : .065, true), fog = pointsLayer(g, Math.round(120 * f), low ? .3 : .24, false, .6);
    const P = [hot, fog].map(L => ({ L, v: new Float32Array(L.n * 3), age: new Float32Array(L.n).fill(9), life: new Float32Array(L.n), c: new Float32Array(L.n * 3), gr: new Float32Array(L.n), next: 0 }));
    const emit = (w, p, v, life, col, grav) => { const B = P[w], i = B.next, j = i * 3; B.next = (i + 1) % B.L.n; B.L.pos[j] = p.x; B.L.pos[j + 1] = p.y; B.L.pos[j + 2] = p.z; B.v[j] = v.x; B.v[j + 1] = v.y; B.v[j + 2] = v.z; B.age[i] = 0; B.life[i] = life; B.c[j] = col[0]; B.c[j + 1] = col[1]; B.c[j + 2] = col[2]; B.gr[i] = grav; };
    const R = Math.random;
    K.sparks = (p, n, dir, col) => { for (let k = 0; k < n; k++) emit(0, p, _v.set((R() - .5) * 2.4 + (dir ? dir.x * 1.5 : 0), R() * 2.2, (R() - .5) * 2.4 + (dir ? dir.z * 1.5 : 0)), .25 + R() * .35, col || [1, .75 + R() * .2, .35], 6); };
    K.sparkle = (p, n, r) => { for (let k = 0; k < n; k++) { _w.set(p.x + (R() - .5) * r, p.y + (R() - .5) * r, p.z + (R() - .5) * r); emit(0, _w, _v.set((R() - .5) * .9, (R() - .3) * .9, (R() - .5) * .9), .6 + R() * .6, [.75, .92, 1], .35); } };   // ice dust: hangs in the air, twinkling
    K.smoke = (p, n, steam) => { for (let k = 0; k < n; k++) { _w.set(p.x + (R() - .5) * .3, p.y + R() * .15, p.z + (R() - .5) * .3); emit(1, _w, _v.set((R() - .5) * .18, .35 + R() * .45, (R() - .5) * .18), 1.4 + R(), steam ? [.55, .55, .56] : [.16, .15, .14], -.22); } };
    K.mist = (p, n, r) => { for (let k = 0; k < n; k++) { _w.set(p.x + (R() - .5) * (r || .3), p.y + (R() - .5) * .1, p.z + (R() - .5) * (r || .3)); emit(1, _w, _v.set((R() - .5) * .35, -.12 - R() * .2, (R() - .5) * .35), 1.3 + R() * .8, [.72, .88, 1], .12); } };   // cold mist sinks and spreads
    /* -------- beams */
    K.beams = n => {
      const geo = own(new T.CylinderGeometry(1, 1, 1, 14, 1, true)); geo.translate(0, .5, 0);
      const mk = (layer, col, r) => { const m = own(new T.ShaderMaterial({ uniforms: { uT: { value: 0 }, uA: { value: 0 }, uLayer: { value: layer }, uCol: { value: new T.Color(col) } }, vertexShader: BEAM_V, fragmentShader: BEAM_F, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide })); const me = new T.Mesh(geo, m); me.frustumCulled = false; me.userData.r = r; me.renderOrder = 9; return me; };
      const B = []; for (let i = 0; i < n; i++) { const grp = new T.Group(); const L = [mk(0, '#fff3d0', .011), mk(1, '#ff7a1a', .026), mk(2, '#ff4a10', .06)]; L.forEach(x => grp.add(x)); const fl = new T.Sprite(own(new T.SpriteMaterial({ map: soft, color: '#ffd28a', transparent: true, depthWrite: false, blending: T.AdditiveBlending }))); fl.scale.setScalar(.12); grp.add(fl); grp.visible = false; g.add(grp); B.push({ grp, L, fl }); }
      return {
        set(i, from, to, head, alpha, t) {
          const b = B[i]; if (!b) return; b.grp.visible = alpha > .01 && head > .001; if (!b.grp.visible) return;
          _v.copy(to).sub(from); const len = _v.length() * head; _v.normalize();
          b.L.forEach(m => { m.position.copy(from); m.quaternion.setFromUnitVectors(_y, _v); const w = m.userData.r * (1 + .12 * Math.sin(t * 60 + i)); m.scale.set(w, Math.max(.001, len), w); m.material.uniforms.uT.value = t; m.material.uniforms.uA.value = alpha; });
          b.fl.position.copy(from); b.fl.scale.setScalar((.10 + .03 * Math.sin(t * 50 + i * 2)) * alpha); b.fl.material.opacity = alpha;
        },
        off() { B.forEach(b => { b.grp.visible = false; }); }
      };
    };
    /* -------- slag droplets (instanced): stretched along their speed while falling, flattened splats on the tile that cool */
    const ND = Math.round(46 * f), dGeo = own(new T.SphereGeometry(1, 6, 4)), dMat = own(new T.MeshStandardMaterial({ color: '#1a1412', emissive: '#ffffff', emissiveIntensity: 1, roughness: .5, vertexColors: false })), dIM = new T.InstancedMesh(dGeo, dMat, ND);
    dIM.instanceMatrix.setUsage(T.DynamicDrawUsage); dIM.frustumCulled = false; dIM.instanceColor = new T.InstancedBufferAttribute(new Float32Array(ND * 3), 3); dIM.instanceColor.setUsage(T.DynamicDrawUsage); g.add(dIM);
    dMat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance = vColor * 1.4;\n diffuseColor.rgb = vec3(.06);\n#endif'); }; dMat.customProgramCacheKey = () => 'knDrop';
    const D = Array.from({ length: ND }, () => ({ on: false, p: new T.Vector3(), v: new T.Vector3(), s: 0, age: 0, land: -1 })); let dNext = 0;
    K.drops = (p, n, r) => { for (let k = 0; k < n; k++) { const d = D[dNext]; dNext = (dNext + 1) % ND; d.on = true; d.age = 0; d.land = -1; d.s = .010 + R() * .016; d.p.set(p.x + (R() - .5) * (r || .2), p.y, p.z + (R() - .5) * (r || .2)); d.v.set((R() - .5) * .25, -.15 - R() * .3, (R() - .5) * .25); } };
    /* -------- the molten pool */
    K.pool = (x, z, r) => {
      const mat = own(new T.MeshStandardMaterial({ color: '#141212', emissive: '#ffffff', emissiveMap: crustTex(), emissiveIntensity: 1.5, roughness: .38, metalness: .55, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      const geo = own(new T.CircleGeometry(1, 40)); const pa = geo.attributes.position; for (let i = 1; i < pa.count; i++) { const a = Math.atan2(pa.getY(i), pa.getX(i)), k = 1 + .14 * Math.sin(a * 5 + 1) + .08 * Math.sin(a * 9 + 2); pa.setXY(i, pa.getX(i) * k, pa.getY(i) * k); }
      const m = new T.Mesh(geo, mat); m.rotation.x = -PI / 2; m.position.set(x, .018, z); m.scale.setScalar(.001); g.add(m);
      const gl = new T.Sprite(own(new T.SpriteMaterial({ map: soft, color: '#ff7a1a', transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 }))); gl.position.set(x, .12, z); g.add(gl);
      const it = { kind: 'pool', m, mat, gl, r, t: 0, spread: 0, heat: 1, life: 6.5 }; K.items.push(it); return it;
    };
    /* -------- the ice shatter */
    const shardGeos = () => {
      const tet = new T.BufferGeometry(), pv = []; const v = [[0, 1, 0], [.9, -.3, .2], [-.5, -.35, .8], [-.4, -.4, -.85]].map(a => a.map(x => x * (.8 + .4 * R())));
      [[0, 1, 2], [0, 2, 3], [0, 3, 1], [1, 3, 2]].forEach(fc => fc.forEach(i => pv.push(...v[i]))); tet.setAttribute('position', new T.Float32BufferAttribute(pv, 3)); tet.computeVertexNormals();
      const pr = new T.CylinderGeometry(.55, .45, 2, 3, 1).toNonIndexed(); const pp = pr.attributes.position; for (let i = 0; i < pp.count; i++) pp.setX(i, pp.getX(i) * (pp.getY(i) > 0 ? 1.25 : .8)); pr.computeVertexNormals();   // a skewed triangular prism (a splinter)
      const wd = new T.CylinderGeometry(.0, .7, 1.3, 4, 1).toNonIndexed(); const wp = wd.attributes.position; for (let i = 0; i < wp.count; i++) wp.setZ(i, wp.getZ(i) * .45); wd.computeVertexNormals();   // a flattened wedge (a chunk)
      return [tet, pr, wd].map(own);
    };
    K.shatter = (c, h, dir, team) => {
      const n = low ? 26 : 38, geos = shardGeos(), mat = own(new T.MeshStandardMaterial({ color: '#d4f0ff', emissive: '#4fb8ff', emissiveIntensity: .35, roughness: .08, metalness: .0, transparent: true, opacity: .86, flatShading: true }));
      const per = [Math.ceil(n * .4), Math.ceil(n * .35), n - Math.ceil(n * .4) - Math.ceil(n * .35)], ims = geos.map((ge, i) => { const im = new T.InstancedMesh(ge, mat, per[i]); im.instanceMatrix.setUsage(T.DynamicDrawUsage); im.frustumCulled = false; g.add(im); return im; });
      const S = []; let idx = [0, 0, 0];
      for (let k = 0; k < n; k++) {
        const kind = k < per[0] ? 0 : k < per[0] + per[1] ? 1 : 2, big = kind === 2 || R() < .18, s = big ? .05 + R() * .05 : .016 + R() * .03, mass = s * s * s, sp = clamp(.0045 / Math.sqrt(mass) * .06, .8, 4.2);   // momentum: v ~ 1 / sqrt(m) (same impulse share), heavy chunks slow
        const y = .12 + R() * h * .9, a = R() * PI * 2, rr = .04 + R() * .14;
        S.push({ im: ims[kind], i: idx[kind]++, p: new T.Vector3(c.x + Math.cos(a) * rr, y, c.z + Math.sin(a) * rr), v: new T.Vector3(Math.cos(a) * sp + dir.x * sp * .4, (big ? .2 : .9) + R() * (big ? .6 : 1.8), Math.sin(a) * sp + dir.z * sp * .4),
          r: new T.Euler(R() * 6, R() * 6, R() * 6), w: new T.Vector3(R() - .5, R() - .5, R() - .5).multiplyScalar(big ? 6 : 16), s, sc: new T.Vector3(.6 + R() * .8, .6 + R() * .9, .6 + R() * .8), e: big ? .18 : .34, bounced: false, rest: false, glint: R() * 6 });
      }
      const B = (VG.L5FX && VG.L5FX.BLOOD && VG.L5FX.BLOOD[team]) || { drops: ['#1545c2'] }, fm = own(new T.MeshStandardMaterial({ color: B.drops[0], emissive: B.drops[0], emissiveIntensity: .35, roughness: .1, transparent: true, opacity: .9, flatShading: true })),
        NF = low ? 10 : 22, fl = new T.InstancedMesh(own(new T.OctahedronGeometry(1, 0)), fm, NF); fl.instanceMatrix.setUsage(T.DynamicDrawUsage); fl.frustumCulled = false; g.add(fl);
      const F = Array.from({ length: NF }, () => ({ p: new T.Vector3(c.x + (R() - .5) * .2, h * (.5 + R() * .35), c.z + (R() - .5) * .2), v: new T.Vector3((R() - .5) * 3, R() * 2, (R() - .5) * 3).addScaledVector(dir, 1.2), s: .006 + R() * .008, rest: false }));
      const wm = own(new T.MeshBasicMaterial({ map: soft, color: '#bfe6ff', transparent: true, depthWrite: false, opacity: 0 })), wd = new T.Mesh(own(new T.CircleGeometry(1, 28)), wm); wd.rotation.x = -PI / 2; wd.position.set(c.x, .016, c.z); wd.scale.setScalar(.01); g.add(wd);
      const it = { kind: 'ice', ims, mat, fm, fl, S, F, wd, wm, t: 0, life: 3.4 }; K.items.push(it); return it;
    };
    K.step = dt => {
      K.t += dt; let any = false;
      for (const B of P) { const L = B.L; for (let i = 0; i < L.n; i++) { if (B.age[i] >= B.life[i]) { L.pos[i * 3 + 1] = -50; continue; } any = true; const j = i * 3; B.age[i] += dt; B.v[j + 1] -= B.gr[i] * dt; if (L === fog) { B.v[j] *= 1 - .6 * dt; B.v[j + 2] *= 1 - .6 * dt; } L.pos[j] += B.v[j] * dt; L.pos[j + 1] += B.v[j + 1] * dt; L.pos[j + 2] += B.v[j + 2] * dt; if (L.pos[j + 1] < .03) { L.pos[j + 1] = .03; B.v[j + 1] = 0; } const u = B.age[i] / B.life[i], a = L === fog ? Math.sin(PI * u) : Math.pow(1 - u, 1.4) * (B.gr[i] < 1 ? .6 + .4 * Math.sin(B.age[i] * 30 + i) : 1); L.col[j] = B.c[j] * a; L.col[j + 1] = B.c[j + 1] * a; L.col[j + 2] = B.c[j + 2] * a; } L.geo.attributes.position.needsUpdate = L.geo.attributes.color.needsUpdate = true; }
      let dLive = false;
      D.forEach((d, i) => {
        if (!d.on) { _o.scale.setScalar(0); _o.updateMatrix(); dIM.setMatrixAt(i, _o.matrix); return; } d.age += dt; dLive = any = true;
        if (d.land < 0) { d.v.y -= 7.5 * dt; d.p.addScaledVector(d.v, dt); if (d.p.y <= .02) { d.p.y = .02; d.land = d.age; } }
        const cool = d.land < 0 ? 0 : clamp((d.age - d.land) / 1.6, 0, 1), sp = d.v.length();
        if (d.land < 0) { _o.position.copy(d.p); _o.quaternion.setFromUnitVectors(_y, _v.copy(d.v).normalize()); _o.scale.set(d.s, d.s * (1 + sp * 1.0), d.s); }   // a viscous streak while falling (orange, not white: it reads as slag, not sparks)
        else { const fl = sm((d.age - d.land) / .12); _o.position.set(d.p.x, .018, d.p.z); _o.quaternion.identity(); _o.scale.set(d.s * (1 + 1.8 * fl), d.s * (1 - .8 * fl), d.s * (1 + 1.8 * fl)); }   // flattens on impact
        _o.updateMatrix(); dIM.setMatrixAt(i, _o.matrix); const c = fireCol(.3 + .62 * cool, 1 - cool * .85); dIM.instanceColor.setXYZ(i, c[0], c[1], c[2]);
        if (d.land >= 0 && d.age - d.land > 2.6) d.on = false;
      });
      dIM.instanceMatrix.needsUpdate = dIM.instanceColor.needsUpdate = true; dIM.visible = dLive;
      for (const it of K.items) {
        if (it.done) continue; it.t += dt; any = true;
        if (it.kind === 'pool') {
          const cool = clamp((it.t - .6) / 3.2, 0, 1), fade = 1 - sm((it.t - (it.life - 1.6)) / 1.6), s = it.r * (.25 + .95 * sm(it.spread));
          it.m.scale.setScalar(s); it.mat.emissiveIntensity = 1.5 * Math.pow(1 - cool, 1.4) * (.92 + .08 * Math.sin(it.t * 11)) + .12 * (1 - cool);   // molten metal: a dark sheen crust, bright only in the cracks and the centre it.mat.emissive.setRGB(1, .55 - .3 * cool, .2 - .15 * cool); it.mat.opacity = fade;
          it.gl.scale.setScalar(s * 2.2); it.gl.material.opacity = .32 * sm(it.spread * 3) * (1 - cool) * fade;
          if (it.t > it.life) it.done = true;
        } else {
          const fade = 1 - sm((it.t - (it.life - 2.6)) / 2.6);   // the shards sublimate over the last ~2.6 s
          it.S.forEach(s => {
            if (!s.rest) { s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); s.r.x += s.w.x * dt; s.r.y += s.w.y * dt; s.r.z += s.w.z * dt; if (s.p.y < s.s * .45) { s.p.y = s.s * .45; if (!s.bounced && s.v.y < -.8) { s.bounced = true; s.v.y *= -s.e; s.v.x *= .5; s.v.z *= .5; s.w.multiplyScalar(.35); } else { s.v.set(s.v.x * .2, 0, s.v.z * .2); if (s.v.lengthSq() < .01) s.rest = true; } } }
            const k = s.s * (s.rest ? .25 + .75 * fade : 1); _o.position.copy(s.p); _o.rotation.copy(s.r); _o.scale.set(k * s.sc.x, k * s.sc.y, k * s.sc.z); _o.updateMatrix(); s.im.setMatrixAt(s.i, _o.matrix);
            if (s.rest && fade > .3 && Math.sin(it.t * 7 + s.glint) > .985) K.sparkle(s.p, 1, .02);   // a specular glint now and then
          });
          it.ims.forEach(im => { im.instanceMatrix.needsUpdate = true; }); it.mat.opacity = .86 * fade; it.mat.emissiveIntensity = .35 + 1.6 * Math.max(0, 1 - it.t / .25);
          it.F.forEach((q, i) => { if (!q.rest) { q.v.y -= 9.8 * dt; q.p.addScaledVector(q.v, dt); if (q.p.y < .01) { q.p.y = .01; q.rest = true; } } _o.position.copy(q.p); _o.rotation.set(i, i * 2, 0); _o.scale.setScalar(q.s * fade); _o.updateMatrix(); it.fl.setMatrixAt(i, _o.matrix); }); it.fl.instanceMatrix.needsUpdate = true; it.fm.opacity = .9 * fade;
          it.wd.scale.setScalar(.15 + .6 * sm(it.t / 1.0)); it.wm.opacity = .3 * sm(it.t / .4) * fade;
          if (it.t > it.life) it.done = true;
        }
      }
      K._busy = any;
    };
    K.busy = () => K.hold || K._busy;
    K.pump = async () => {
      if (K._pump) return; K._pump = true; const X = VG.S3;   // stepped on the SCENE clock (the tween's progress), like the finisher itself, so the pool / shards keep in step at any frame rate and through the hit-stop
      try { do { let lp = 0; await X.tween(.1, p => { K.step(Math.max(0, p - lp) * .1); lp = p; }, X.ease.lin); } while (K.busy() && !K._dead); } finally { K._pump = false; K.dispose(); }
    };
    K.dispose = () => {
      if (K._dead) return; K._dead = true; g.parent && g.parent.remove(g);
      g.traverse(o => { if (o.isInstancedMesh && o.dispose) o.dispose(); }); [hot, fog].forEach(L => { L.geo.dispose(); L.mat.dispose(); }); K.own.forEach(x => x.dispose && x.dispose()); K.own.length = 0; dGeo.dispose(); dMat.dispose();
    };
    K.victim = victimProgram;
    return K;
  }

  VG.L5WK = Object.assign(make('white_knight'), { makeFx, fxStep, fxDispose });
  VG.L5BK = Object.assign(make('black_knight'), { makeFx, fxStep, fxDispose });
  VG.L5KN = { killFx, victimProgram, fireCol };
})();
