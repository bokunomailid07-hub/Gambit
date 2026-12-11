/* Level 5 lens (VG.L5LENS): impact camera effects for the finishers.
   - fisheye pulse: barrel distortion that spikes on the hit and relaxes (with a faint radial colour split on the Full tier)
   - smear: a short directional blur along the attacker -> victim line on screen
   - punch-in: the field of view narrows a few degrees for a beat
   One extra full-screen pass, inserted before the final tone-map pass and DISABLED while idle, so it costs nothing between hits.
   Every effect is a pure function of the time since impact(); nothing is allocated per frame after the pass exists.
   Level 5 only: tick(dt, on) is called from the theme dispatcher every frame; on = false switches everything off and restores the lens. */
(function (G) {
  'use strict';
  const VG = G.VG = G.VG || {}, T = G.THREE;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), sm = x => x * x * (3 - 2 * x);
  const FX = { pass: null, comp: null, fov0: 0, ev: [], tmpA: null, tmpB: null, low: false };
  /* an event: age t, strength k (0..1), screen dir (dx, dy) for the smear. Envelope: .05 s attack, then exponential decay. */
  const ATT = .05, DEC = { lens: .32, smear: .16, fov: .42 };
  const env = (t, d) => t < ATT ? sm(t / ATT) : Math.exp(-(t - ATT) / d);

  function shader(low) {
    const N = low ? 4 : 7;
    return {
      uniforms: { tDiffuse: { value: null }, uK: { value: 0 }, uM: { value: 0 }, uDir: { value: new T.Vector2(1, 0) }, uCA: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform sampler2D tDiffuse; uniform float uK, uM, uCA; uniform vec2 uDir; varying vec2 vUv;\n' +
        'void main(){ vec2 c = vUv - .5; float r2 = dot(c, c);\n' +
        '  vec2 uv = .5 + c * (1. + uK * r2 * 2.) / (1. + uK);          // barrel; the corner (r2 = .5) maps back to the edge, so nothing outside the frame is sampled\n' +
        '  vec3 acc = vec3(0.); vec2 ca = c * uCA;\n' +
        '  for (int i = 0; i < ' + N + '; i++) { float t = float(i) / ' + (N - 1) + '. - .5; vec2 p = uv + uDir * uM * t;\n' +
        '    acc.r += texture2D(tDiffuse, p + ca).r; acc.g += texture2D(tDiffuse, p).g; acc.b += texture2D(tDiffuse, p - ca).b; }\n' +
        '  gl_FragColor = vec4(acc / ' + N + '., 1.); }'
    };
  }
  function ensure() {
    const RT = VG.ThemeRuntime, ctx = RT && RT.ctx, comp = ctx && ctx.composer; if (!comp || !comp.passes.length) return false;
    if (FX.pass && FX.comp === comp) return true;
    FX.low = !!(RT.profile && RT.profile.mobile);
    FX.pass = new T.ShaderPass(shader(FX.low)); FX.pass.enabled = false; FX.comp = comp;
    comp.insertPass(FX.pass, comp.passes.length - 1);   // before the final (tone-map) pass
    FX.tmpA = new T.Vector3(); FX.tmpB = new T.Vector3(); return true;
  }
  /* world-space attacker and victim positions -> a normalised screen direction for the smear */
  function screenDir(a, b) {
    const cam = VG.S3 && VG.S3.camera; if (!cam || !a || !b) return [.56, 0];
    FX.tmpA.copy(a).project(cam); FX.tmpB.copy(b).project(cam);
    const asp = cam.aspect || 1.78; let px = (FX.tmpB.x - FX.tmpA.x) * asp, py = FX.tmpB.y - FX.tmpA.y; const l = Math.hypot(px, py) || 1; px /= l; py /= l;   // direction in pixel units ...
    return [px / asp, py];   // ... as a uv offset, so the blur has the same pixel length at any window shape
  }
  /* impact({ k, from, to, smear, fov }): k scales the lens pulse; from / to are world positions (Vector3) that set the smear direction */
  function impact(o) {
    o = o || {}; if (!ensure()) return;
    const d = screenDir(o.from, o.to), k = clamp(o.k == null ? 1 : o.k, 0, 1.5);
    FX.ev.push({ t: 0, k, dx: d[0], dy: d[1], smear: o.smear == null ? .7 : o.smear, fov: o.fov == null ? 1 : o.fov });
    if (FX.ev.length > 4) FX.ev.shift();
  }
  function restore() {
    const cam = VG.S3 && VG.S3.camera; if (FX.fov0 && cam && cam.fov !== FX.fov0) { cam.fov = FX.fov0; cam.updateProjectionMatrix(); } FX.fov0 = 0;
    if (FX.pass) FX.pass.enabled = false;
  }
  function tick(dt, on) {
    if (!FX.ev.length || !on) { if (FX.ev.length) FX.ev.length = 0; if (FX.pass && FX.pass.enabled || FX.fov0) restore(); return; }
    const cam = VG.S3.camera, u = FX.pass.uniforms; let lens = 0, smear = 0, fov = 0, dx = 0, dy = 0, w = 0;
    for (let i = FX.ev.length - 1; i >= 0; i--) {
      const e = FX.ev[i]; e.t += dt;
      if (e.t > 1.6) { FX.ev.splice(i, 1); continue; }
      lens = Math.max(lens, e.k * env(e.t, DEC.lens)); fov = Math.max(fov, e.k * e.fov * env(e.t, DEC.fov));
      const s = e.k * e.smear * env(e.t, DEC.smear); if (s > smear) { smear = s; dx = e.dx; dy = e.dy; }
    }
    if (!FX.ev.length) { restore(); return; }
    if (!FX.fov0) FX.fov0 = cam.fov;
    cam.fov = FX.fov0 - 5.5 * fov; cam.updateProjectionMatrix();   // a 5.5 degree punch-in at full strength
    u.uK.value = .4 * lens; u.uM.value = .035 * smear; u.uDir.value.set(dx, dy); u.uCA.value = FX.low ? 0 : .008 * lens;
    FX.pass.enabled = lens > .004 || smear > .004;
  }
  function dispose() { restore(); FX.ev.length = 0; if (FX.pass && FX.comp) { try { FX.comp.removePass(FX.pass); } catch (e) {} if (FX.pass.fsQuad) FX.pass.fsQuad.material.dispose(); } FX.pass = null; FX.comp = null; }
  VG.L5LENS = { impact, tick, dispose, _fx: FX };
})(window);
