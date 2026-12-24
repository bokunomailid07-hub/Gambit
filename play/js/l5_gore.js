/* Void Gambit - Level 5 gore for the White Queen's Werewolf kill (VG.L5B). Works on ANY victim piece (Theme 2 rigs, Level 5 rigs), no bones needed.
   - makeFx(parent, low): glossy blue blood (one InstancedMesh of drops with gravity, floor pools that spread) and severed-part props (a head, a hand) with simple tumbling physics.
     `parent` is the scene root: everything is in WORLD coordinates. fx.spray(origin, dir, n, speed, spread, life), fx.head(pos, scale), fx.hand(pos, vel, scale), fx.pool(x, z, r), fx.step(dt), fx.fade(a), fx.dispose().
   - cutVictim(root): clones the materials of every mesh under `root` and patches them (onBeforeCompile) so that fragments are DISCARDED in a head half-space and in two wrist half-cylinders, in world space.
     That removes the victim's head and hands from any skinned or plain mesh without touching its geometry. ctl.head(point, normal, on, radius = 0: the whole half-space; else only within that distance of the neck axis), ctl.hand('L'|'R', point, dir, on, radius), ctl.spare(mesh) (leave one mesh uncut), ctl.restore().
   Cost: one InstancedMesh (160 drops Full / 70 Low), at most six pool discs and a few props; nothing is allocated per frame. */
(function () {
  'use strict';
  const VG = (window.VG = window.VG || {}), T = window.THREE, PI = Math.PI;
  const BLUE = '#1e90ff', GLOW = '#0a3d8f', SKIN = '#cfa688';
  /* the victim team's blood (the standard Level 5 palette): White = neon-cyan, Black = dark royal / cobalt; makeFx(parent, low, team) picks it for every part it builds */
  const TEAM = { white: { c: '#38d9ff', e: '#00aacc', base: '#0099cc', spec: '#bff6ff' }, black: { c: '#1545c2', e: '#0d3b9c', base: '#071c4d', spec: '#7a98ff' } };
  let PALT = null;
  const _o = new T.Object3D(), _v = new T.Vector3(), _q = new T.Quaternion(), _z = new T.Vector3(0, 0, 1);
  const rnd = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

  function bloodMat(extra) { return new T.MeshPhysicalMaterial(Object.assign({ color: PALT ? PALT.c : BLUE, emissive: PALT ? PALT.e : GLOW, emissiveIntensity: .5, roughness: .12, metalness: .25, clearcoat: 1, clearcoatRoughness: .05, specularColor: new T.Color(PALT ? PALT.spec : '#7ce0ff'), transparent: true, opacity: .95 }, extra || {})); }

  function makeFx(parent, low, team) {
    PALT = team ? Object.assign({}, TEAM[team] || TEAM.white) : null;
    const FB = team && VG.L5FX && VG.L5FX.BLOOD && VG.L5FX.BLOOD[team]; if (FB) { PALT.c = FB.drops[1]; PALT.base = FB.base; }   // the same values as l5_fx.js when it is loaded
    const N = low ? 70 : 160, geo = new T.SphereGeometry(.026, 8, 6), mat = bloodMat();
    const drops = new T.InstancedMesh(geo, mat, N); drops.frustumCulled = false; drops.userData.noMerge = true; parent.add(drops);
    const P = new Float32Array(N * 3), V = new Float32Array(N * 3), age = new Float32Array(N), life = new Float32Array(N), sz = new Float32Array(N); let next = 0; life.fill(0); age.fill(9);
    _o.position.set(0, -50, 0); _o.scale.setScalar(0); _o.updateMatrix(); for (let i = 0; i < N; i++) drops.setMatrixAt(i, _o.matrix); drops.instanceMatrix.needsUpdate = true;
    const poolGeo = new T.CircleGeometry(1, 28), pools = [];
    for (let i = 0; i < (low ? 3 : 6); i++) { const m = new T.Mesh(poolGeo, bloodMat({ color: new T.Color(PALT ? PALT.base : '#0b4fb8'), emissiveIntensity: .12, roughness: .05, opacity: .88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.rotation.x = -PI / 2; m.visible = false; m.userData.noMerge = true; m.renderOrder = 6; parent.add(m); pools.push({ m, r: 0, r1: 0, t: 0, on: false }); }
    const parts = [], skin = new T.MeshStandardMaterial({ color: SKIN, roughness: .7 }), hair = new T.MeshStandardMaterial({ color: '#3a2c24', roughness: .9 }), stump = bloodMat({ roughness: .1 });
    const fx = { drops, pools, parts, alpha: 1, _dead: false };

    fx.spray = (o, dir, n, speed, spread, lifeT) => {
      for (let k = 0; k < n; k++) {
        const i = next; next = (next + 1) % N;
        P[i * 3] = o.x; P[i * 3 + 1] = o.y; P[i * 3 + 2] = o.z;
        const sp = speed * (.55 + rnd() * .7);
        V[i * 3] = (dir.x + (rnd() - .5) * spread) * sp; V[i * 3 + 1] = (dir.y + (rnd() - .5) * spread) * sp; V[i * 3 + 2] = (dir.z + (rnd() - .5) * spread) * sp;
        age[i] = 0; life[i] = (lifeT || 1.6) * (.7 + rnd() * .6); sz[i] = .6 + rnd() * 1.1;
      }
    };
    fx.pool = (x, z, r) => { const p = pools.find(q => !q.on) || pools[0]; p.on = true; p.t = 0; p.r1 = r; p.r = 0; p.m.position.set(x, .012, z); p.m.visible = true; };
    function prop(kind, scale) {
      const g = new T.Group();
      if (kind === 'head') {
        const h = new T.Mesh(new T.SphereGeometry(.115, 14, 10), skin); h.scale.set(1, 1.15, 1.05); g.add(h);
        const c = new T.Mesh(new T.SphereGeometry(.122, 14, 8, 0, PI * 2, 0, PI * .48), hair); c.scale.set(1, 1.15, 1.05); c.position.y = .01; c.rotation.x = -.3; g.add(c);
        const s = new T.Mesh(new T.CylinderGeometry(.055, .06, .05, 10), stump); s.position.y = -.14; g.add(s);
      } else {
        const p = new T.Mesh(new T.BoxGeometry(.075, .022, .085), skin); g.add(p);
        for (let i = 0; i < 4; i++) { const f = new T.Mesh(new T.CylinderGeometry(.009, .008, .07, 5), skin); f.rotation.x = PI / 2; f.position.set(-.027 + i * .018, 0, .075); f.rotation.z = (i - 1.5) * .06; g.add(f); }
        const th = new T.Mesh(new T.CylinderGeometry(.01, .009, .055, 5), skin); th.rotation.z = PI / 2.4; th.position.set(.05, 0, .03); g.add(th);
        const s = new T.Mesh(new T.CylinderGeometry(.03, .032, .03, 8), stump); s.rotation.x = PI / 2; s.position.z = -.055; g.add(s);
      }
      g.scale.setScalar(scale || 1); g.traverse(o => { o.userData.noMerge = true; }); parent.add(g); return g;
    }
    function part(kind, pos, vel, scale) {
      const g = prop(kind, scale), q = { kind, g, v: vel ? vel.clone() : new T.Vector3(), w: new T.Vector3((rnd() - .5) * 9, (rnd() - .5) * 9, (rnd() - .5) * 9), follow: null, rest: false, r: (kind === 'head' ? .12 : .03) * (scale || 1) };
      g.position.copy(pos); parts.push(q); return q;
    }
    fx.head = (pos, scale) => part('head', pos, null, scale);
    fx.hand = (pos, vel, scale) => part('hand', pos, vel, scale);
    fx.step = dt => {
      dt = Math.min(dt, .05); let any = false;
      for (let i = 0; i < N; i++) {
        if (age[i] >= life[i]) continue; any = true; age[i] += dt; const j = i * 3; V[j + 1] -= 9.8 * dt; P[j] += V[j] * dt; P[j + 1] += V[j + 1] * dt; P[j + 2] += V[j + 2] * dt;
        if (P[j + 1] <= .02) { P[j + 1] = .02; V[j] = V[j + 1] = V[j + 2] = 0; age[i] = Math.max(age[i], life[i] - .35); }   // lands, lingers as a bead
        const fadeK = Math.min(1, (life[i] - age[i]) / .35) * fx.alpha, sp = Math.sqrt(V[j] * V[j] + V[j + 1] * V[j + 1] + V[j + 2] * V[j + 2]); _o.position.set(P[j], P[j + 1], P[j + 2]);
        if (sp > .05) { _v.set(V[j] / sp, V[j + 1] / sp, V[j + 2] / sp); _q.setFromUnitVectors(_z, _v); _o.quaternion.copy(_q); const k = sz[i] * fadeK; _o.scale.set(k * .8, k * .8, k * (1 + Math.min(5.5, sp * 1.15))); }   // a streak: stretched along its velocity
        else { _o.quaternion.identity(); const k = sz[i] * fadeK * 1.5; _o.scale.set(k, k * .22, k); }   // landed: a flat glossy splat
        _o.updateMatrix(); drops.setMatrixAt(i, _o.matrix);
      }
      if (any || fx._flush) { drops.instanceMatrix.needsUpdate = true; fx._flush = any; }
      pools.forEach(p => { if (!p.on) return; p.t += dt; const u = Math.min(1, p.t / 1.6); p.r = p.r1 * (1 - Math.pow(1 - u, 3)); p.m.scale.set(Math.max(.001, p.r), Math.max(.001, p.r * .86), 1); p.m.material.opacity = .88 * fx.alpha; });
      parts.forEach(q => {
        if (q.follow) { q.follow(q.g.position); return; } if (q.rest) return;
        q.v.y -= 9.8 * dt; q.g.position.addScaledVector(q.v, dt); q.g.rotation.x += q.w.x * dt; q.g.rotation.y += q.w.y * dt; q.g.rotation.z += q.w.z * dt;
        if (q.g.position.y <= q.r) { q.g.position.y = q.r; if (Math.abs(q.v.y) > .8) { q.v.y *= -.32; q.v.x *= .6; q.v.z *= .6; q.w.multiplyScalar(.5); } else { q.v.set(0, 0, 0); q.w.set(0, 0, 0); q.rest = true; q.g.rotation.x = q.kind === 'head' ? q.g.rotation.x : PI / 2 * 0; } }
      });
    };
    fx.release = (q, vel) => { q.follow = null; q.v.copy(vel); };
    fx.fade = a => { fx.alpha = a; mat.opacity = .95 * a; stump.opacity = .95 * a; skin.transparent = hair.transparent = a < 1; skin.opacity = hair.opacity = a; if (a <= .01) { parts.forEach(q => { q.g.visible = false; }); pools.forEach(p => { p.m.visible = false; }); } };
    fx.dispose = () => {
      fx._dead = true; parent.remove(drops); drops.dispose(); geo.dispose(); mat.dispose();
      pools.forEach(p => { parent.remove(p.m); p.m.material.dispose(); }); poolGeo.dispose();
      parts.forEach(q => { parent.remove(q.g); q.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }); skin.dispose(); hair.dispose(); stump.dispose();
    };
    return fx;
  }

  /* ---------- the cut: discard fragments in world-space regions of the victim ---------- */
  const DECL = 'varying vec3 vCutW; uniform vec3 uHp; uniform vec3 uHn; uniform float uHon; uniform float uHr; uniform vec3 uLp; uniform vec3 uLd; uniform float uLon; uniform vec3 uRp; uniform vec3 uRd; uniform float uRon; uniform float uRad;\n';
  const CUT = '\n  if (uHon > .5) { vec3 hd = vCutW - uHp; float hh = dot(hd, uHn); if (hh > 0. && (uHr <= 0. || length(hd - uHn * hh) < uHr)) discard; }\n  if (uLon > .5) { vec3 d = vCutW - uLp; float s = dot(d, uLd); if (s > 0. && length(d - uLd * s) < uRad) discard; }\n  if (uRon > .5) { vec3 d = vCutW - uRp; float s = dot(d, uRd); if (s > 0. && length(d - uRd * s) < uRad) discard; }\n';
  function patch(m, U) {
    m.onBeforeCompile = sh => {
      if (sh.vertexShader.indexOf('#include <project_vertex>') < 0 || sh.fragmentShader.indexOf('void main() {') < 0) return;   // not a stock-chunk shader: leave it alone
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'varying vec3 vCutW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vCutW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = DECL + sh.fragmentShader.replace('void main() {', 'void main() {' + CUT);
    };
    m.customProgramCacheKey = () => 'l5cut'; m.needsUpdate = true;
  }
  function cutVictim(root) {
    const U = { uHp: { value: new T.Vector3() }, uHn: { value: new T.Vector3(0, 1, 0) }, uHon: { value: 0 }, uHr: { value: 0 }, uLp: { value: new T.Vector3() }, uLd: { value: new T.Vector3(1, 0, 0) }, uLon: { value: 0 }, uRp: { value: new T.Vector3() }, uRd: { value: new T.Vector3(-1, 0, 0) }, uRon: { value: 0 }, uRad: { value: .11 } };
    const saved = [], inks = [];
    root.traverse(o => {
      if (!o.isMesh || !o.material) return; if (o.userData.ink || /^ink/.test(o.name)) { inks.push([o, o.visible]); return; }
      const arr = Array.isArray(o.material), ms = arr ? o.material : [o.material], cl = ms.map(m => { const c = m.clone(); patch(c, U); return c; });
      saved.push([o, o.material, cl]); o.material = arr ? cl : cl[0];
    });
    const ctl = {
      U,
      head(p, n, on, r) { U.uHp.value.copy(p); U.uHn.value.copy(n).normalize(); U.uHon.value = on ? 1 : 0; U.uHr.value = r || 0; if (on) inks.forEach(([o]) => { o.visible = false; }); },
      hand(side, p, d, on, rad) { const k = side === 'L' ? 'uL' : 'uR'; U[k + 'p'].value.copy(p); U[k + 'd'].value.copy(d).normalize(); U[k + 'on'].value = on ? 1 : 0; if (rad) U.uRad.value = rad; },
      spare(o) { const e = saved.find(x => x[0] === o); if (!e) return; e[2].forEach(c => c.dispose()); const ms = Array.isArray(e[1]) ? e[1] : [e[1]]; e[2] = ms.map(m => m.clone()); o.material = Array.isArray(e[1]) ? e[2] : e[2][0]; },   // leave this mesh uncut (plain clones, so a fade on it does not touch the originals; restore() puts those back)
      restore() { saved.forEach(([o, orig, cl]) => { o.material = orig; cl.forEach(c => c.dispose()); }); inks.forEach(([o, v]) => { o.visible = v; }); saved.length = 0; inks.length = 0; }
    };
    return ctl;
  }

  VG.L5B = { makeFx, cutVictim, BLUE, SKIN };
})();
