/* Void Gambit - stone shatter + impact effects (VG.SFX).
   shatter(actor): the defeated statue vanishes and bursts into 15-25 chiselled stone chunks (cut from the piece's own marble / basalt) that fly outward,
   tumble under gravity, bounce on the board, settle, then shrink away. dust(): soft stone-dust puffs. impactSparks(): metal-on-stone sparks. thud(): camera thud. */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, T = X.T, v3 = X.v3, rnd = X.rnd, lerp = X.lerp, AU = VG.audio;
  const GRAV = -10, FLOOR = 0, LIMIT = 4.3;

  let _dust = null;
  const dustTex = () => { if (_dust) return _dust; const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.5, 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); _dust = new T.CanvasTexture(c); _dust.encoding = T.sRGBEncoding; return _dust; };

  /* soft puffs of stone dust that billow outward, rise and thin out */
  function dust(pos, o = {}) {
    const n = o.n || 6, size = o.size || .5, life = o.life || .9, spread = o.spread || .35, up = o.up == null ? .5 : o.up, col = o.col || '#b7b0a3', ps = [];
    for (let i = 0; i < n; i++) {
      const s = new T.Sprite(new T.SpriteMaterial({ map: dustTex(), color: col, transparent: true, opacity: 0, depthWrite: false }));
      s.position.set(pos.x + rnd(-.12, .12), pos.y + rnd(0, .1), pos.z + rnd(-.12, .12)); X.scene.add(s);
      const a = rnd(0, Math.PI * 2), sp = rnd(.2, 1) * spread * 2; ps.push({ s, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, vy: rnd(.15, 1) * up, g: rnd(.6, 1.3), d: rnd(.75, 1.15) });
    }
    X.addFx({ max: life, upd: (dt, k) => ps.forEach(p => { p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += p.vy * dt; p.vx *= 1 - 1.8 * dt; p.vz *= 1 - 1.8 * dt; p.vy *= 1 - 1.2 * dt; p.s.scale.setScalar(size * p.g * (.5 + 1.3 * Math.min(1, k * 1.6))); p.s.material.opacity = (k < .12 ? k / .12 : 1 - (k - .12) / .88) * .5 * p.d; }), done: () => ps.forEach(p => { X.scene.remove(p.s); p.s.material.dispose(); }) });
  }

  /* metal-on-stone sparks: white-hot streaks thrown off the contact point */
  function impactSparks(pos, team, dir) {
    X.sparks(pos, 22, team, 5.5, .55, .1, { white: true, dir: dir || v3(0, 1, 0), spread: 1.1, g: 7 });
    X.sparks(pos, 12, team, 3.2, .7, .09, { g: 5 });
    X.flash(pos, team, 1.5, .18, true);
  }
  const thud = k => { S.shake = Math.max(S.shake, k); };

  /* a jittered rock: a low-poly stone with every vertex pushed by a noise that depends only on its position (so the faces stay closed) */
  const hsh = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
  const geos = [];
  function chunkGeo(i) {
    if (geos[i]) return geos[i]; const g = i % 3 === 0 ? new T.IcosahedronGeometry(1, 0) : i % 3 === 1 ? new T.DodecahedronGeometry(1, 0) : new T.BoxGeometry(1.5, .8, 1.1, 1, 1, 1), p = g.attributes.position;
    for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k), f = .75 + hsh(x * 9 + i, y * 9, z * 9) * .5; p.setXYZ(k, x * f, y * f, z * f); }
    g.computeVertexNormals(); return (geos[i] = g);
  }

  /* the defeated piece bursts into stone */
  function shatter(a, o = {}) {
    if (a.shattered) return; a.shattered = true; const ch = a.ch, team = o.team || a.team, M = ch.M, mat = (M && M.stone) || new T.MeshStandardMaterial({ color: '#999' });
    a.group.updateMatrixWorld(true); const box = new T.Box3().setFromObject(a.group), size = box.getSize(v3(0, 0, 0)), from = (o.from || a.pos.clone().add(v3(0, size.y * .5, 0))).clone();
    const N = 15 + Math.floor(Math.random() * 11), unit = Math.max(.6, size.y) / 1.4, chunks = [], center = box.getCenter(v3(0, 0, 0));
    for (let i = 0; i < N; i++) {
      const big = i < 4, r = (big ? rnd(.08, .14) : rnd(.04, .085)) * unit, m = new T.Mesh(chunkGeo(i), mat);
      m.scale.set(r * rnd(.8, 1.4), r * rnd(.6, 1.2), r * rnd(.8, 1.4));
      const y = box.min.y + (size.y * Math.pow(Math.random(), .8)), w = .5 * (1 - Math.abs(y - center.y) / (size.y * .75 + .01));
      m.position.set(center.x + rnd(-1, 1) * size.x * .4 * Math.max(.4, w + .5), Math.max(.05, y), center.z + rnd(-1, 1) * size.z * .4 * Math.max(.4, w + .5)); m.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); X.scene.add(m);
      const out = m.position.clone().sub(from); out.y = Math.max(out.y, 0) * .3; if (out.lengthSq() < 1e-4) out.set(rnd(-1, 1), 0, rnd(-1, 1)); out.normalize();
      const pw = o.power || 1, sp = rnd(1.6, 4.4) * (big ? .7 : 1) * pw;
      chunks.push({ m, r, vel: out.multiplyScalar(sp).add(v3(0, rnd(1.8, 5) * pw, 0)), spin: v3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)), rest: false, bounces: 0 });
    }
    a.group.visible = false; a.dead = true; a.broken = true; if (a.trail) a.trail.mesh.visible = false;
    dust(a.pos.clone().add(v3(0, .15, 0)), { n: 14, size: .9, life: 1.6, spread: .55, up: .7 }); dust(a.pos.clone().add(v3(0, size.y * .5, 0)), { n: 8, size: .7, life: 1.2, spread: .4, up: .4, col: '#d3cdc0' });
    impactSparks(from, team, from.clone().sub(a.pos).setY(.4).normalize()); thud(.5); if (AU && AU.stoneShatter) AU.stoneShatter();
    const LIFE = 3.4, FADE = .9; let ticks = 0;
    X.addFx({ max: LIFE, upd: (dt, k) => { const t = k * LIFE;
      chunks.forEach(c => { const m = c.m;
        if (!c.rest) {
          c.vel.y += GRAV * dt; m.position.addScaledVector(c.vel, dt); m.rotation.x += c.spin.x * dt; m.rotation.y += c.spin.y * dt; m.rotation.z += c.spin.z * dt;
          const lim = LIMIT; if (Math.abs(m.position.x) > lim) { m.position.x = Math.sign(m.position.x) * lim; c.vel.x *= -.3; } if (Math.abs(m.position.z) > lim) { m.position.z = Math.sign(m.position.z) * lim; c.vel.z *= -.3; }
          const floor = FLOOR + c.r * .55;
          if (m.position.y < floor) { m.position.y = floor; if (Math.abs(c.vel.y) > 1.2) { c.bounces++; if (c.bounces < 3 && c.r > .06) dust(m.position.clone().setY(.04), { n: 2, size: .3, life: .6, spread: .2, up: .25 }); if (AU && AU.stoneTick && ticks < 9 && c.r > .06) { ticks++; setTimeout(() => AU.stoneTick(Math.min(1, c.r * 7)), 0); } }
            c.vel.y *= -.36; c.vel.x *= .72; c.vel.z *= .72; c.spin.multiplyScalar(.6); if (Math.abs(c.vel.y) < .7) { c.vel.y = 0; if (Math.hypot(c.vel.x, c.vel.z) < .5) c.rest = true; } }
        } else { c.vel.multiplyScalar(1 - 4 * dt); m.position.x += c.vel.x * dt; m.position.z += c.vel.z * dt; }
        if (t > LIFE - FADE) { const f = Math.max(.001, (LIFE - t) / FADE); m.scale.multiplyScalar(1 - (1 - f) * dt * 2.2); m.position.y -= dt * .02; }
      }); },
      done: () => { chunks.forEach(c => X.scene.remove(c.m)); X.removeActor(a); } });
  }

  /* a laser-blast explosion: white flash, a rolling fireball, shockwaves, a burst of sparks, embers and dark smoke */
  function explode(pos, team, k = 1) {
    const hot = c => new T.Color(c).multiplyScalar(2.4), ball = (col, size, life, grow) => { const s = new T.Sprite(new T.SpriteMaterial({ map: dustTex(), color: hot(col), transparent: true, blending: T.AdditiveBlending, depthWrite: false })); s.position.copy(pos); X.scene.add(s); X.addFx({ max: life, upd: (dt, q) => { s.scale.setScalar(size * k * (.6 + grow * Math.pow(q, .5))); s.material.opacity = (1 - q) * (1 - q); }, done: () => { X.scene.remove(s); s.material.dispose(); } }); };
    ball('#ff6a14', 1.4, .8, 3.2); ball('#ffd27a', 1.0, .5, 2.4); ball('#ffffff', .8, .28, 1.6);
    X.flash(pos, team, 6 * k, .5, true); X.ring(pos, team, .3, 5 * k, .75, .16); X.ring(pos, team, .15, 3 * k, .5, .08, true);
    X.sparks(pos, 56, team, 9 * k, .95, .13, { g: 5 }); X.sparks(pos, 30, team, 6 * k, 1.1, .1, { white: true, g: 4 }); X.embers(pos, 46, team, 2.8, .9);
    dust(pos, { n: 14, size: 1.7 * k, life: 2.4, spread: 1, up: .9, col: '#2d2926' }); dust(pos.clone().setY(.05), { n: 12, size: 1.2 * k, life: 1.8, spread: .9, up: .35 });
    thud(1.4 * k); if (AU && AU.explosion) AU.explosion();
  }
  /* a forked thunderbolt from the sky: a jagged main bolt (three jitter variants that flicker), side forks, a ground flash and a white-out glow */
  const _UP = v3(0, 1, 0);
  function bolt(top, bot, col, life = .5) {
    const root = new T.Group(); X.scene.add(root), variants = [];
    var variants; const halo = new T.Color(col).multiplyScalar(2.8), core = new T.Color('#ffffff').multiplyScalar(3.4);
    const jag = (a, b, depth, amp) => { let pts = [a.clone(), b.clone()]; for (let d = 0; d < depth; d++) { const n = [pts[0]]; for (let i = 0; i < pts.length - 1; i++) { const m = pts[i].clone().lerp(pts[i + 1], .5), s = pts[i].distanceTo(pts[i + 1]) * amp; m.add(v3(rnd(-s, s), rnd(-s, s) * .4, rnd(-s, s))); n.push(m, pts[i + 1]); } pts = n; } return pts; };
    const seg = (g, a, b, w, color) => { const m = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 5, 1, true), new T.MeshBasicMaterial({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })); const d = b.clone().sub(a), L = Math.max(d.length(), 1e-3); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(_UP, d.normalize()); m.scale.set(w, L, w); g.add(m); };
    for (let v = 0; v < 3; v++) {
      const g = new T.Group(), main = jag(top, bot, 5, .22);
      for (let i = 0; i < main.length - 1; i++) { seg(g, main[i], main[i + 1], .1, halo); seg(g, main[i], main[i + 1], .035, core); }
      for (let f = 0; f < 4; f++) { const k = 3 + Math.floor(Math.random() * (main.length - 8)), a = main[k], e = a.clone().add(v3(rnd(-2.5, 2.5), -rnd(1.5, 4.5), rnd(-2.5, 2.5))), br = jag(a, e, 3, .25); for (let i = 0; i < br.length - 1; i++) { seg(g, br[i], br[i + 1], .05, halo); seg(g, br[i], br[i + 1], .017, core); } }
      g.visible = v === 0; root.add(g); variants.push(g);
    }
    X.addFx({ max: life, upd: (dt, k) => { const vi = Math.floor(k * 18) % 3; variants.forEach((g, i) => { g.visible = i === vi && (k < .12 || Math.random() > .18 * k * 2); }); const f = k < .08 ? 1 : Math.max(0, 1 - (k - .08) / .92); root.traverse(o => { if (o.material) o.material.opacity = f; }); },
      done: () => { X.scene.remove(root); root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } });
  }
  /* the target melts under a laser: its stone glows white-orange then red, sags, spreads into a glowing pool, drips and steams, then is gone */
  function melt(a, o = {}) {
    if (a.shattered) return; a.shattered = true; const dur = o.dur || 2.4, team = o.team || a.team, col = new T.Color(o.col || '#ff7a1c'), mats = []; a.dead = true; a.broken = true; if (a.trail) a.trail.mesh.visible = false;
    a.group.traverse(m => { if (m.isMesh && m.material && m.material.isMeshStandardMaterial) { m.material = m.material.clone(); m.material.userData.c0 = m.material.color.clone(); mats.push(m.material); } });
    const base = a.pos.clone(), pool = new T.Mesh(new T.CircleGeometry(.5, 28), new T.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.2), transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0 })); pool.rotation.x = -Math.PI / 2; pool.position.set(base.x, .02, base.z); X.scene.add(pool);
    let acc = 0, accS = 0; const h0 = a.ch.hSq;
    X.addFx({ max: dur, upd: (dt, k) => {
      const heat = Math.min(1, k * 1.6), sag = Math.pow(k, 1.15), wob = Math.sin(k * 40) * .015 * (1 - k);
      mats.forEach(m => { m.emissive.copy(col).multiplyScalar(heat * 1.8); m.emissiveIntensity = 1; m.color.copy(m.userData.c0).lerp(new T.Color('#2a0c04'), Math.min(1, k * 1.3)); });
      a.group.scale.set(1 + .45 * sag + wob, Math.max(.05, 1 - .95 * sag), 1 + .45 * sag - wob);
      pool.scale.setScalar(.4 + 2.4 * Math.pow(k, .7)); pool.material.opacity = Math.min(1, k * 3) * (k > .8 ? (1 - k) / .2 : 1) * .9;
      acc += dt; if (acc > .05) { acc = 0; const p = base.clone().add(v3(rnd(-.3, .3), Math.max(.1, h0 * (1 - sag) * rnd(.2, 1)), rnd(-.3, .3))); X.sparks(p, 2, team, 1.2, .5, .06, { g: 6 }); }
      accS += dt; if (accS > .14) { accS = 0; dust(base.clone().add(v3(rnd(-.3, .3), h0 * (1 - sag) * .8 + .1, rnd(-.3, .3))), { n: 2, size: .7, life: 1.2, spread: .15, up: .8, col: '#8a8078' }); }
    }, done: () => { X.scene.remove(pool); pool.material.dispose(); X.removeActor(a); } });
    thud(.3); if (AU && AU.melt) AU.melt(dur);
  }
  VG.SFX = { dust, shatter, impactSparks, thud, explode, bolt, melt };
})();
