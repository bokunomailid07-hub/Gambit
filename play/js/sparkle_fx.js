/* Void Gambit - Theme 2 effects (VG.SPK): all-ages sparkle bursts instead of gore. Gold / amber / cyan / magenta star particles, muzzle flashes, bullet tracers,
   slash ribbons that follow a blade tip, high-contrast impact rings and starbursts (anime impact frames), flash-step afterimages, a rocket with a smoke trail,
   a victim stagger and a clean sparkle-dissolve. Built on the effect helpers of scene3d.js (VG.S3). */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, T = X.T, v3 = X.v3, rnd = X.rnd, lerp = X.lerp, clamp = X.clamp, TAU = X.TAU, ease = X.ease;
  const hdr = (c, k) => new T.Color(c).multiplyScalar(k);
  const COLS = ['#ffd36a', '#ffab3a', '#5be7ff', '#ff59d6', '#fff4c8'];
  let _star = null;
  const starTex = () => _star || (_star = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 22); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    x.fillStyle = '#fff'; x.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU - Math.PI / 2, r = i % 2 ? 6 : 30; x.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } x.closePath(); x.fill();
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
  })());
  const group = () => X.scene.children.find(o => o.isGroup && o.userData.fx) || (() => { const g = new T.Group(); g.userData.fx = 1; X.scene.add(g); return g; })();
  const add = o => group().add(o), rem = o => group().remove(o);

  /* sparkle fountain: n star particles in a mix of colours; spread = sideways speed, up = lift speed */
  function burst(pos, o = {}) {
    const PL = VG.ThemeRuntime && VG.ThemeRuntime.fx.sparkle;   // the mounted theme's pooled Points (one draw call for every sparkle, nothing allocated per burst)
    if (PL) return PL.emit(pos, { n: o.n || 40, cols: o.cols || COLS, spread: o.spread, up: o.up, life: o.life || 1.1, size: o.size || .17, r: o.r || .08, g: o.g, k: 2.2 });
    const n = o.n || 40, cols = o.cols || COLS, g = new T.BufferGeometry(), p = new Float32Array(n * 3), c = new Float32Array(n * 3), vel = [];
    for (let i = 0; i < n; i++) {
      p.set([pos.x + rnd(-1, 1) * (o.r || .08), pos.y + rnd(-1, 1) * (o.r || .08), pos.z + rnd(-1, 1) * (o.r || .08)], i * 3); const col = new T.Color(cols[Math.floor(Math.random() * cols.length)]).multiplyScalar(2.2); c.set([col.r, col.g, col.b], i * 3);
      const a = rnd(0, TAU), s = (o.spread == null ? 2.2 : o.spread) * rnd(.25, 1); vel.push(v3(Math.cos(a) * s, (o.up == null ? 2.6 : o.up) * rnd(.3, 1.15), Math.sin(a) * s));
    }
    g.setAttribute('position', new T.BufferAttribute(p, 3)); g.setAttribute('color', new T.BufferAttribute(c, 3));
    const m = new T.Points(g, new T.PointsMaterial({ size: o.size || .17, map: starTex(), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); m.frustumCulled = false; add(m);
    const life = o.life || 1.1, grav = o.g == null ? 3.2 : o.g;
    X.addFx({ max: life, upd: (dt, k) => { const a = g.attributes.position; for (let i = 0; i < n; i++) { vel[i].y -= grav * dt; vel[i].multiplyScalar(1 - dt * .9); a.setXYZ(i, a.getX(i) + vel[i].x * dt, Math.max(.02, a.getY(i) + vel[i].y * dt), a.getZ(i) + vel[i].z * dt); } a.needsUpdate = true; m.material.opacity = Math.min(1, (1 - k) * 1.6) * (.75 + .25 * Math.sin(S.time * 40 + k * 9)); }, done: () => { rem(m); g.dispose(); m.material.dispose(); } });
  }
  /* muzzle flash: a hot sprite plus a short forward cone, and a few sparks */
  function muzzle(pos, dir, col = '#ffd27a', k = 1) {
    X.flash(pos, 'white', .85 * k, .09, true); X.flash(pos, 'white', 1.5 * k, .13); const cone = new T.Mesh(new T.ConeGeometry(.07 * k, .42 * k, 8, 1, true), new T.MeshBasicMaterial({ color: hdr(col, 3.4), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    cone.position.copy(pos).addScaledVector(dir, .21 * k); cone.quaternion.setFromUnitVectors(v3(0, 1, 0), dir); add(cone); X.addFx({ max: .07, upd: (dt, q) => { cone.material.opacity = 1 - q; cone.scale.setScalar(1 + q * .6); }, done: () => { rem(cone); cone.geometry.dispose(); cone.material.dispose(); } });
    burst(pos.clone().addScaledVector(dir, .1), { n: 8, cols: ['#fff4c8', '#ffab3a'], spread: 1.2, up: .5, life: .3, size: .07, g: 1 });
  }
  /* bullet tracer */
  function tracer(p0, p1, col = '#ffe7a0', w = .035) { const o = S.fxCol; S.fxCol = col; try { X.beam(p0, p1, 'white', .09, w); } finally { S.fxCol = o; } }
  /* a brass casing flipping out of the weapon */
  function casing(pos, side = 1) {
    const m = new T.Mesh(new T.CylinderGeometry(.012, .012, .04, 6), new T.MeshBasicMaterial({ color: '#e0b040' })); m.position.copy(pos); add(m); const vel = v3(side * rnd(.6, 1.2), rnd(1.2, 2), rnd(-.4, .4));
    X.addFx({ max: .7, upd: dt => { vel.y -= 9 * dt; m.position.addScaledVector(vel, dt); if (m.position.y < .03) { m.position.y = .03; vel.y *= -.35; vel.x *= .6; vel.z *= .6; } m.rotation.x += dt * 14; m.rotation.z += dt * 9; }, done: () => { rem(m); m.geometry.dispose(); m.material.dispose(); } });
  }
  /* anime-style impact frame: a white starburst over a dark one, two rings and a ring of lines, plus a camera nudge */
  function impact(pos, col = '#ffd36a', size = 1, o = {}) {
    const star = (r, ri, n) => { const sh = new T.Shape(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * TAU, rr = i % 2 ? ri : r; i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); } sh.closePath(); return new T.ShapeGeometry(sh); };
    const dark = new T.Mesh(star(1.0, .32, 9), new T.MeshBasicMaterial({ color: '#08060a', transparent: true, opacity: .85, depthWrite: false, side: T.DoubleSide })), lite = new T.Mesh(star(.82, .22, 9), new T.MeshBasicMaterial({ color: hdr('#fff6dc', 3.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    const gr = new T.Group(); gr.add(dark, lite); gr.position.copy(pos); add(gr); const rot = rnd(0, TAU);
    X.addFx({ max: o.dur || .22, upd: (dt, k) => { gr.quaternion.copy(X.camera.quaternion); gr.rotateZ(rot + k * .25); gr.scale.setScalar(size * (.35 + 1.2 * ease.o(k))); dark.material.opacity = .85 * (1 - k * k); lite.material.opacity = 1 - k; }, done: () => { rem(gr); dark.geometry.dispose(); lite.geometry.dispose(); dark.material.dispose(); lite.material.dispose(); } });
    S.fxCol = col; try { X.ring(pos.clone().setY(.03), 'white', .15, 2.4 * size, .45, .1); X.ring(pos.clone().setY(.03), 'white', .1, 1.5 * size, .32, .05, true); } finally { S.fxCol = null; }
    X.flash(pos, 'white', 2.6 * size, .2, true); S.shake = Math.max(S.shake, o.shake == null ? .45 : o.shake);
  }
  /* slash ribbon following a blade tip: ch.anchor('tipR') / ('baseR'); runs for dur seconds */
  function ribbon(a, side, col = '#ffe9a8', dur = .45, width = 1) {
    const N = 22, geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3)); geo.setAttribute('color', new T.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const idx = []; for (let i = 0; i < N - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } geo.setIndex(idx);
    const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); m.frustumCulled = false; add(m); const pts = [], c = new T.Color(col);
    X.addFx({ max: dur + .25, upd: (dt, k) => {
      if (k * (dur + .25) < dur) { pts.unshift({ t: a.ch.anchor('tip' + side), b: a.ch.anchor('base' + side) }); if (pts.length > N) pts.pop(); } else if (pts.length > 2) pts.pop();
      const P = geo.attributes.position, C = geo.attributes.color; for (let i = 0; i < N; i++) { const q = pts[Math.min(i, pts.length - 1)]; if (!q) continue; const f = (1 - i / N) * (pts.length > 2 ? 1 : 0), mid = q.b.clone().lerp(q.t, 1 - .55 * width); P.setXYZ(i * 2, q.t.x, q.t.y, q.t.z); P.setXYZ(i * 2 + 1, mid.x, mid.y, mid.z); C.setXYZ(i * 2, c.r * f * 2.4, c.g * f * 2.4, c.b * f * 2.4); C.setXYZ(i * 2 + 1, c.r * f * .3, c.g * f * .3, c.b * f * .3); } P.needsUpdate = C.needsUpdate = true;
    }, done: () => { rem(m); geo.dispose(); m.material.dispose(); } });
  }
  /* flash-step afterimages: translucent copies of the figure left behind along a dash */
  function afterimage(a, col = '#7fe9ff', n = 4, life = .32) {
    for (let i = 0; i < n; i++) setTimeout(() => {
      if (a.dead) return; const g = a.ch && a.ch.glb && T.SkeletonUtils ? T.SkeletonUtils.clone(a.group) : a.group.clone(true), mt = ghostMaterial(col);
      g.traverse(o => { if (o.isMesh) { o.material = mt; o.castShadow = false; } else if (o.isSprite) o.visible = false; }); g.position.copy(a.group.position); g.quaternion.copy(a.group.quaternion); X.scene.add(g);
      X.addFx({ max: life, upd: (dt, k) => { mt.opacity = .5 * (1 - k); g.scale.setScalar(1 + k * .03); }, done: () => { X.scene.remove(g); mt.dispose(); g.traverse(o => { if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose(); }); } });
    }, i * 55);
  }
  /* rocket: a stick with a flame, a smoke trail, flying a shallow arc */
  function rocket(p0, p1, dur, cb) {
    const g = new T.Group(), body = new T.Mesh(new T.CylinderGeometry(.03, .035, .26, 8), new T.MeshStandardMaterial({ color: '#d9d2c2', roughness: .5, metalness: .4 })), tip = new T.Mesh(new T.ConeGeometry(.032, .09, 8), new T.MeshStandardMaterial({ color: '#c0392b', roughness: .5 }));
    body.rotation.x = Math.PI / 2; tip.rotation.x = Math.PI / 2; tip.position.z = .17; g.add(body, tip); add(g); const fl = new T.Sprite(new T.SpriteMaterial({ map: X.S._glow || starTex(), color: hdr('#ffb040', 3), blending: T.AdditiveBlending, transparent: true, depthWrite: false })); fl.scale.set(.5, .5, 1); fl.position.z = -.2; g.add(fl); let acc = 0, last = p0.clone();
    X.addFx({ max: dur, upd: (dt, k) => { const q = ease.i(k * .8 + .2 * k), p = p0.clone().lerp(p1, q); p.y += Math.sin(k * Math.PI) * .45; g.position.copy(p); g.lookAt(p.clone().add(p.clone().sub(last).add(v3(0, .001, 0)))); last.copy(p); acc += dt; if (acc > .028) { acc = 0; VG.SFX.dust(p.clone(), { n: 1, size: .35, up: .1, spread: .05, life: .6 }); burst(p, { n: 2, cols: ['#ffd36a', '#ffab3a'], spread: .3, up: .1, life: .3, size: .08, g: 0 }); } fl.scale.setScalar(.4 + Math.random() * .25); }, done: () => { rem(g); body.geometry.dispose(); tip.geometry.dispose(); cb && cb(); } });
  }
  /* the victim reels back from the hit */
  function stagger(V, from, dist = .45, dur = .3) {
    const dir = V.pos.clone().sub(from).setY(0).normalize(), p0 = V.pos.clone(); return X.tween(dur, p => { const e = ease.o(p); V.pos.x = p0.x + dir.x * dist * e; V.pos.z = p0.z + dir.z * dist * e; V.stag = Math.sin(Math.min(1, p * 1.3) * Math.PI * .5); V.lean = -.0; });
  }
  /* the see-through twin of a piece material (same shader hooks, so it shares the rim / toon program family); also used by the theme pre-warm to compile these variants before the first capture */
  function fadeClone(old) { const c = old.clone(); c.onBeforeCompile = old.onBeforeCompile; c.customProgramCacheKey = old.customProgramCacheKey; c.transparent = true; c.userData.rtOwned = true; return c; }
  const ghostMaterial = (col = '#7fe9ff') => new T.MeshBasicMaterial({ color: hdr(col, 1.6), transparent: true, opacity: .5, blending: T.AdditiveBlending, depthWrite: false });
  /* clean knock-out: the figure fades top-down in a shower of stars. Resolves when finished; the actor stays hidden afterwards */
  function dissolve(V, o = {}) {
    const meshes = [], cl = fadeClone;
    V.group.traverse(m => { if (m.isMesh) { m.material = Array.isArray(m.material) ? m.material.map(cl) : cl(m.material); meshes.push(m); } else if (m.isSprite) m.visible = false; });
    const box = new T.Box3().setFromObject(V.group), h = Math.max(.5, box.max.y - box.min.y), dur = o.dur || 1.0, cols = o.cols || COLS; let acc = 0;
    return new Promise(res => X.addFx({ max: dur, upd: (dt, k) => {
      const front = box.max.y - k * 1.3 * h;   // the dissolve front sweeps from the head down to the boots
      // o.obliterate (Theme 2 kings / bishops): the whole figure bursts to light at once instead of sweeping down; the default sweep above is unchanged
      meshes.forEach(m => { m.getWorldPosition(_p); const op = o.obliterate ? clamp(1 - Math.max(0, k - .1) * 2.4, 0, 1) : clamp(1 - (_p.y - front) / (h * .25), 0, 1); if (Array.isArray(m.material)) m.material.forEach(q => { q.opacity = op; }); else m.material.opacity = op; });
      acc += dt; if (acc > (o.obliterate ? .012 : .03) && k < .95) { acc = 0; const m = meshes[Math.floor(Math.random() * meshes.length)]; if (m) { m.getWorldPosition(_p); burst(_p.clone(), o.obliterate ? { n: 12, cols, spread: 2.2, up: 2.2, life: 1.1, size: .16, r: .12, g: .8 } : { n: 6, cols, spread: .8, up: 1.2, life: .9, size: .13, r: .06, g: 1.4 }); } }
      V.group.scale.setScalar(1 + k * (o.obliterate ? .2 : .04));
    }, done: () => { V.group.visible = false; res(); } }));
  }
  const _p = v3(0, 0, 0);
  VG.SPK = { burst, muzzle, tracer, casing, impact, ribbon, afterimage, rocket, stagger, dissolve, fadeClone, ghostMaterial, COLS };
})();
