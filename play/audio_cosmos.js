/* Void Gambit - Theme 3 (Multiverse Cosmos) sound set: VG.audioC = { start, stop, sfx(name, gain, delay), tension(k), ready }.
   - SFX: every short sound is rendered ONCE into an AudioBuffer (a plain Float32 synth, no OfflineAudioContext) and kept in a map; playing one is a BufferSource + Gain that
     disconnect themselves on 'ended'. Nothing is synthesized node-by-node at capture time, so a capture costs two nodes per sound.
   - Ambience: ONE persistent graph while the theme is mounted: two seamless looping buffers (a detuned nebula pad + a filtered 'space wind') -> one low-pass whose cutoff is swept by an
     OscillatorNode LFO -> one gain -> the master. No setInterval / setTimeout anywhere: start() / stop() are driven by the theme lifecycle (js/cosmos_env.js mount / dispose), the
     sound toggle (VG.audio.enable / disable are wrapped) and page visibility. stop() ramps down and schedules the sources to stop on the audio clock, then every node is disconnected.
   - tension(k): the check reactivity of the arena (0..1) opens the filter and lifts the pad; it only touches the AudioParams when k has moved. */
(function () {
  const VG = window.VG = window.VG || {}, AU = VG.audio, K = () => AU && AU._k;
  if (!AU) return;
  const BUF = {}; let built = false, amb = null, mounted = false, tens = 0;

  /* ---------------- buffer synthesis (deterministic, mono) ---------------- */
  function render(c, dur, fn) { const sr = c.sampleRate, n = Math.max(1, Math.floor(sr * dur)), b = c.createBuffer(1, n, sr), d = b.getChannelData(0); fn(d, sr, n); let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); if (pk > 1) for (let i = 0; i < n; i++) d[i] /= pk; return b; }
  let seed = 7; const rn = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 * 2 - 1; };
  const env = (t, a, dur) => (t < a ? t / a : Math.pow(Math.max(0, 1 - (t - a) / (dur - a)), 2));
  // a swept sine (phase-accumulated), a one-pole filtered noise source
  function sweep(d, sr, n, f0, f1, g, a, curve = 1, shape = 'sin') { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = Math.pow(i / n, curve), f = f0 * Math.pow(f1 / f0, k); ph += f / sr; const s = shape === 'sq' ? Math.sign(Math.sin(ph * 6.2832)) * .6 : shape === 'saw' ? ((ph % 1) * 2 - 1) * .7 : Math.sin(ph * 6.2832); d[i] += s * g * env(t, a, n / sr); } }
  function hiss(d, sr, n, cut0, cut1, g, a, hp) { let y = 0, yh = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = i / n, cut = cut0 + (cut1 - cut0) * k, al = Math.min(1, 6.2832 * cut / sr); y += (rn() - y) * al; const o = hp ? y - (yh += (y - yh) * .02) : y; d[i] += o * g * env(t, a, n / sr); } }
  function build(c) {
    if (built) return; built = true; seed = 7;
    BUF.charge = render(c, .8, (d, sr, n) => { sweep(d, sr, n, 160, 980, .35, .7, 1.4); sweep(d, sr, n, 240, 1470, .15, .7, 1.4); hiss(d, sr, n, 2000, 7000, .12, .7, true); });
    BUF.dash = render(c, .38, (d, sr, n) => { hiss(d, sr, n, 600, 4200, .9, .12); sweep(d, sr, n, 300, 120, .25, .05); });
    BUF.slash = render(c, .32, (d, sr, n) => { hiss(d, sr, n, 6000, 2500, .8, .01, true); sweep(d, sr, n, 2600, 1300, .3, .005, 1); sweep(d, sr, n, 3900, 2100, .12, .005, 1); });
    BUF.bolt = render(c, .32, (d, sr, n) => { sweep(d, sr, n, 1900, 260, .45, .004, .6, 'sq'); hiss(d, sr, n, 5000, 900, .3, .004); });
    BUF.beam = render(c, .7, (d, sr, n) => { let ph = 0, ph2 = 0; for (let i = 0; i < n; i++) { const t = i / sr, e = env(t, .03, .7); ph2 += 7.3 / sr; ph += (220 + 40 * Math.sin(ph2 * 6.28) + 90 * Math.sin(t * 6.28 * 55)) / sr; d[i] += (((ph % 1) * 2 - 1) * .35 + Math.sin(ph * 12.566) * .2) * e; } hiss(d, sr, n, 3000, 1500, .25, .02, true); });
    BUF.impact = render(c, .55, (d, sr, n) => { sweep(d, sr, n, 110, 38, .9, .002, .5); hiss(d, sr, n, 3500, 400, .7, .001); });
    BUF.boom = render(c, 1.3, (d, sr, n) => { sweep(d, sr, n, 70, 26, 1, .004, .6); hiss(d, sr, n, 900, 120, .6, .01); sweep(d, sr, n, 140, 60, .3, .004, .6); });
    BUF.zap = render(c, .3, (d, sr, n) => { for (let i = 0; i < n; i++) { const t = i / sr; if (rn() > .93) d[i] += rn() * env(t, .002, .3) * .9; } sweep(d, sr, n, 3200, 900, .18, .002); });
    BUF.dissolve = render(c, 1.3, (d, sr, n) => { hiss(d, sr, n, 4000, 9000, .16, .2, true); for (let j = 0; j < 26; j++) { const st = Math.floor((j / 26) * n * .85 + rn() * 900 + 900), f = 1400 + (rn() + 1) * 1600, L = Math.floor(sr * .09); let ph = 0; for (let i = 0; i < L && st + i < n; i++) { ph += f / sr; d[st + i] += Math.sin(ph * 6.2832) * .2 * Math.pow(1 - i / L, 3) * (1 - j / 30); } } });
    BUF.step = render(c, .14, (d, sr, n) => { sweep(d, sr, n, 160, 70, .5, .002, .5); hiss(d, sr, n, 1800, 600, .15, .002); });
    BUF.stomp = render(c, .4, (d, sr, n) => { sweep(d, sr, n, 90, 34, 1, .002, .5); hiss(d, sr, n, 1200, 200, .5, .002); });
    BUF.chitter = render(c, .18, (d, sr, n) => { for (let k = 0; k < 6; k++) { const st = Math.floor(k * n / 6.5), L = Math.floor(sr * .012); for (let i = 0; i < L && st + i < n; i++) d[st + i] += rn() * .7 * (1 - i / L); } sweep(d, sr, n, 2400, 1800, .1, .002); });
    BUF.hover = render(c, .7, (d, sr, n) => { hiss(d, sr, n, 300, 2200, .5, .35); sweep(d, sr, n, 180, 330, .15, .3); });
    BUF.blink = render(c, .28, (d, sr, n) => { sweep(d, sr, n, 500, 3200, .45, .01, 1.5); hiss(d, sr, n, 5000, 9000, .15, .01, true); });
    BUF.land = render(c, .3, (d, sr, n) => { sweep(d, sr, n, 140, 50, .7, .002, .5); sweep(d, sr, n, 1760, 1720, .12, .002); });
    BUF.settle = render(c, .5, (d, sr, n) => { sweep(d, sr, n, 880, 880, .18, .004); sweep(d, sr, n, 1320, 1318, .12, .004); });
    BUF.callout = render(c, .3, (d, sr, n) => { sweep(d, sr, n, 1568, 1568, .15, .004); for (let i = Math.floor(n * .3); i < n; i++) d[i] += Math.sin(i / sr * 6.2832 * 2093) * .12 * Math.pow(1 - (i - n * .3) / (n * .7), 2); });
    BUF.heavy = render(c, .5, (d, sr, n) => { sweep(d, sr, n, 75, 30, .9, .003, .5); hiss(d, sr, n, 2600, 300, .6, .002); for (let i = 0; i < n; i++) if (rn() > .97) d[i] += rn() * .3 * (1 - i / n); });
    BUF.chrono = render(c, .9, (d, sr, n) => { for (let k = 0; k < 6; k++) { const st = Math.floor(k * sr * .09), L = Math.floor(sr * .02); for (let i = 0; i < L && st + i < n; i++) d[st + i] += rn() * .5 * (1 - i / L); } const b = Math.floor(sr * .5); for (let i = b; i < n; i++) { const t = (i - b) / sr; d[i] += (Math.sin(t * 6.2832 * 1046) * .25 + Math.sin(t * 6.2832 * 2093) * .1) * Math.exp(-t * 5); } });
    // ambience loops: frequencies are whole multiples of 1/L Hz so the loop point is seamless
    const L = 8; BUF.pad = render(c, L, (d, sr, n) => { [[55, .2], [82.5, .14], [110.125, .1], [164.75, .07], [220.25, .05], [329.625, .035], [261.75, .03]].forEach(([f, g], j) => { const ff = Math.round(f * L) / L, lf = (j + 1) / L; for (let i = 0; i < n; i++) { const t = i / sr; d[i] += Math.sin(6.2832 * ff * t + Math.sin(6.2832 * lf * t) * .8) * g * (.75 + .25 * Math.sin(6.2832 * lf * t + j)); } }); });
    BUF.wind = render(c, L, (d, sr, n) => { let y = 0, y2 = 0; const tmp = new Float32Array(n); for (let i = 0; i < n; i++) { y += (rn() - y) * .03; y2 += (y - y2) * .05; tmp[i] = y2 * (1 + .6 * Math.sin(6.2832 * (2 / L) * i / sr)); } const X = Math.floor(sr * .5); for (let i = 0; i < n; i++) { const k = i < X ? i / X : 1; d[i] = tmp[i] * k + (i < X ? tmp[n - X + i] * (1 - k) : 0); } });
  }

  /* ---------------- one-shots ---------------- */
  function sfx(name, gain = 1, delay = 0) {
    const k = K(); if (!AU.isOn() || !k || !k.ctx || !mounted) return; const c = k.ctx; if (!built) build(c); const b = BUF[name]; if (!b) return;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = 1 + (Math.random() - .5) * .08; g.gain.value = .55 * gain; s.connect(g); g.connect(k.bus);
    s.onended = () => { s.disconnect(); g.disconnect(); }; s.start(c.currentTime + delay + .005);
  }

  /* ---------------- the persistent ambience ---------------- */
  function start() {
    mounted = true; const k = K(); if (!AU.isOn() || !k || !k.ctx || document.hidden) return; const c = k.ctx; if (!built) build(c); if (amb) return;
    const t = c.currentTime, out = c.createGain(), lp = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain(), pad = c.createBufferSource(), wind = c.createBufferSource(), wg = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = .7; lfo.frequency.value = .045; lg.gain.value = 450; lfo.connect(lg); lg.connect(lp.frequency);
    pad.buffer = BUF.pad; pad.loop = true; wind.buffer = BUF.wind; wind.loop = true; wg.gain.value = k.lite ? .5 : .8;
    pad.connect(lp); wind.connect(wg); wg.connect(lp); lp.connect(out); out.connect(k.dry);
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(.16, t + 2.5);
    pad.start(t); wind.start(t, 3.1); lfo.start(t); amb = { out, lp, lfo, lg, pad, wind, wg }; tens = -1; tension(0);
  }
  function stop() {
    mounted = false; halt();
  }
  function halt() {
    const k = K(), a = amb; amb = null; if (!a || !k || !k.ctx) return; const c = k.ctx, t = c.currentTime;
    try { a.out.gain.cancelScheduledValues(t); a.out.gain.setValueAtTime(a.out.gain.value, t); a.out.gain.linearRampToValueAtTime(0.0001, t + .9); } catch (e) { }
    a.pad.onended = () => { [a.pad, a.wind, a.lfo, a.lg, a.wg, a.lp, a.out].forEach(n => { try { n.disconnect(); } catch (e) { } }); };
    try { a.pad.stop(t + 1); a.wind.stop(t + 1); a.lfo.stop(t + 1); } catch (e) { }
  }
  function tension(k) {
    if (!amb || Math.abs(k - tens) < .04) return; tens = k; const c = K().ctx, t = c.currentTime;
    amb.lp.frequency.setTargetAtTime(900 + 1500 * k, t, .4); amb.lg.gain.setTargetAtTime(450 + 600 * k, t, .4); amb.out.gain.setTargetAtTime(.16 + .08 * k, t, .5); amb.lfo.frequency.setTargetAtTime(.045 + .5 * k, t, .5);
  }
  // the sound toggle and page visibility drive the loop (no polling timer)
  const en = AU.enable, dis = AU.disable;
  AU.enable = function () { const r = en.apply(this, arguments); if (mounted) start(); return r; };
  AU.disable = function () { halt(); return dis.apply(this, arguments); };
  document.addEventListener('visibilitychange', () => { if (!mounted) return; if (document.hidden) halt(); else start(); });

  VG.audioC = { start, stop, sfx, tension, get ready() { return built; }, get on() { return !!amb; }, buffers: BUF };
})();
