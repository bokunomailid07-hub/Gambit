/* Void Gambit - Level 5 atmosphere audio (VG.L5AUDIO): the soundscape of the Gothic Castle Storm & Graveyard arena. Procedural Web Audio, nothing to download.
   - Bed: ONE persistent graph while the arena is mounted: looping rain (hiss + droplet patter) and a brown-noise wind swept by an LFO; the wind swells with VG.WIND.gust.
   - Thunder: crack + roll buffers rendered once; each lightning strike (VG.L5ENV.strike) calls thunder({ delay, pan, close }) -> played 0.4-1.8 s later, panned to the sky sector it struck, close = sharp crack, far = rumble.
   - Creature calls: on an independent randomised 120-180 s timer (tick(dt), no setInterval): a distant werewolf howl (formant-filtered, pitch-gliding, echoing), a bat swarm (chittering chirps panning across the stereo field) or both layered.
   - Optional recordings: play/assets/audio/l5/manifest.json lists files per kind ({ thunder: [...], howl: [...], bats: [...] }, empty today); when a list has files they replace the synthesis for that kind. The manifest exists, so there is no 404 per missing file.
   - Lifecycle: start() / stop() are driven by the level5 container (js/l5_env.js mount / dispose), the sound toggle (VG.audio.enable / disable are wrapped) and page visibility. Everything disconnects on stop.
   - Debug: VG.L5AUDIO.debug.thunder() / howl() / batCall(); the ?l5debug panel has buttons for each. VG.L5AUDIO.duck(k) lowers the bed (voice lines). */
(function () {
  'use strict';
  const VG = window.VG = window.VG || {}, AU = VG.audio, K = () => AU && AU._k;
  if (!AU) return;
  const BUF = {}, OPT = { thunder: [], howl: [], bats: [] }; let built = false, mounted = false, bed = null, live = new Set(), timer = 140, nextKind = 0, duckK = 1, optTried = false, optBase = 'assets/audio/l5/';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------------- buffer synthesis (deterministic, mono) ---------------- */
  let sd = 11; const rn = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 * 2 - 1; }, rp = () => (rn() + 1) / 2;
  function render(c, dur, fn) { const sr = c.sampleRate, n = Math.max(1, Math.floor(sr * dur)), b = c.createBuffer(1, n, sr), d = b.getChannelData(0); fn(d, sr, n); let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(d[i])); if (pk > 0) for (let i = 0; i < n; i++) d[i] /= pk; return b; }
  function build(c) {
    BUF.rain = render(c, 6, (d, sr, n) => { let lp = 0; for (let i = 0; i < n; i++) { const w = rn(); lp += (w - lp) * .55; d[i] = (w - lp) * .9 + w * .15; } });                                              // a steady shower of hiss
    BUF.patter = render(c, 5, (d, sr, n) => { const rate = 520; for (let i = 0; i < n; i++) d[i] = 0; for (let k = 0; k < rate * 5; k++) { const at = Math.floor(rp() * (n - 400)), amp = .25 + rp() * .75, f = 2200 + rp() * 3200; for (let j = 0; j < 220; j++) d[at + j] += Math.sin(j / sr * TAU * f) * Math.exp(-j / 38) * amp * .6; } });   // droplets on stone and leaves
    BUF.wind = render(c, 10, (d, sr, n) => { let b = 0, b2 = 0; for (let i = 0; i < n; i++) { b = (b + rn() * .02) / 1.02; b2 += (b - b2) * .08; d[i] = b2; } const x = 2 * sr; for (let i = 0; i < x; i++) { const t = i / x; d[n - x + i] = d[n - x + i] * (1 - t) + d[i] * t; } });   // brown noise, loop seam crossfaded
    const crack = (d, sr, n, len, f) => { for (let i = 0; i < len; i++) { const t = i / sr; d[i] += rn() * Math.exp(-t * f) * .9; } };
    BUF.thunderClose = render(c, 5.5, (d, sr, n) => { crack(d, sr, n, Math.floor(sr * .5), 22); let lp = 0, ph = 0; for (let i = 0; i < n; i++) { const t = i / sr, a = Math.exp(-t * .75) * (.55 + .45 * Math.sin(t * 7 + Math.sin(t * 2.3) * 3)); lp += (rn() - lp) * .035; d[i] += lp * 9 * a; ph += 2 * Math.PI * (48 + 18 * Math.sin(t * 1.3)) / sr; d[i] += Math.sin(ph) * a * .6; } });
    BUF.thunderMid = render(c, 7, (d, sr, n) => { let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, a = Math.min(1, t * 5) * Math.exp(-t * .5) * (.5 + .5 * Math.sin(t * 5.2 + Math.sin(t * 1.7) * 4)); lp += (rn() - lp) * .03; d[i] = lp * 11 * a; } crack(d, sr, n, Math.floor(sr * .25), 14); });
    BUF.thunderFar = render(c, 9, (d, sr, n) => { let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, a = Math.min(1, t * 1.6) * Math.exp(-t * .38) * (.55 + .45 * Math.sin(t * 3.1 + Math.sin(t * .9) * 5)); lp += (rn() - lp) * .018; d[i] = lp * 14 * a; } });
    BUF.bats = render(c, 3.4, (d, sr, n) => {                                                                                                                 // a bat swarm: chirps (down-swept high tones) over a wing-flutter wash
      for (let k = 0; k < 150; k++) { const u = rp(), at = Math.floor((.12 + .76 * (u * u * (3 - 2 * u))) * n * .94), f0 = 6200 + rp() * 4200, dur = .02 + rp() * .045, amp = .25 + rp() * .75, len = Math.floor(dur * sr); let ph = 0; for (let j = 0; j < len && at + j < n; j++) { const t = j / len, f = f0 * (1 - .45 * t); ph += TAU * f / sr; d[at + j] += Math.sin(ph) * Math.sin(Math.PI * t) * amp * .35; } }
      let lp = 0; for (let i = 0; i < n; i++) { const t = i / sr, a = Math.sin(Math.PI * clamp(t / 3.2, 0, 1)); lp += (rn() - lp) * .25; d[i] += (rn() - lp) * (.5 + .5 * Math.sin(t * 150)) * .07 * a; }
    });
    built = true;
  }
  const TAU = Math.PI * 2;

  /* ---------------- helpers ---------------- */
  function tidy(src, nodes) { live.add(src); src.onended = () => { live.delete(src); nodes.forEach(n => { try { n.disconnect(); } catch (e) { } }); }; }
  function ready() { const k = K(); return !!(AU.isOn() && k && k.ctx && k.ctx.state !== 'closed' && !document.hidden && mounted); }
  function out(k) { const g = k.ctx.createGain(); g.gain.value = duckK; g.connect(k.dry); return g; }
  async function loadOptional(c) {
    if (optTried) return; optTried = true;
    try { const r = await fetch(optBase + 'manifest.json'); if (!r.ok) return; const m = await r.json(); for (const kind of ['thunder', 'howl', 'bats']) for (const f of (m[kind] || [])) { try { const ab = await (await fetch(optBase + f)).arrayBuffer(); OPT[kind].push(await c.decodeAudioData(ab)); } catch (e) { } } } catch (e) { }
  }

  /* ---------------- the bed ---------------- */
  function start() {
    mounted = true; const k = K(); if (!AU.isOn() || !k || !k.ctx || document.hidden) return; const c = k.ctx; if (!built) build(c); loadOptional(c); if (bed) return;
    const t = c.currentTime, lite = k.lite, master = c.createGain(), duck = c.createGain(), rain = c.createBufferSource(), rhp = c.createBiquadFilter(), rg = c.createGain(), wind = c.createBufferSource(), wlp = c.createBiquadFilter(), wg = c.createGain(), lfo = c.createOscillator(), lg = c.createGain(), gl = c.createOscillator(), gg = c.createGain();
    rain.buffer = BUF.rain; rain.loop = true; rhp.type = 'highpass'; rhp.frequency.value = 900; rg.gain.value = lite ? .36 : .3; rain.connect(rhp); rhp.connect(rg); rg.connect(master);
    let patter = null, pg = null; if (!lite) { patter = c.createBufferSource(); pg = c.createGain(); patter.buffer = BUF.patter; patter.loop = true; pg.gain.value = .22; patter.connect(pg); pg.connect(master); patter.start(t, 1.3); }
    wind.buffer = BUF.wind; wind.loop = true; wlp.type = 'lowpass'; wlp.frequency.value = 420; wlp.Q.value = .8; wg.gain.value = .5; lfo.frequency.value = .06; lg.gain.value = 260; lfo.connect(lg); lg.connect(wlp.frequency); wind.connect(wlp); wlp.connect(wg); wg.connect(master);
    gl.frequency.value = .11; gg.gain.value = .16; gl.connect(gg); gg.connect(wg.gain);          // a slow swell on the wind
    master.gain.setValueAtTime(.0001, t); master.gain.linearRampToValueAtTime(.34, t + 3); master.connect(duck); duck.gain.value = duckK; duck.connect(k.dry);
    rain.start(t); wind.start(t, 2.3); lfo.start(t); gl.start(t); bed = { master, duck, rain, rhp, rg, patter, pg, wind, wlp, wg, lfo, lg, gl, gg };
  }
  function halt() {
    const k = K(), a = bed; bed = null; live.forEach(s => { try { s.stop(); } catch (e) { } }); live.clear(); if (!a || !k || !k.ctx) return; const c = k.ctx, t = c.currentTime;
    try { a.master.gain.cancelScheduledValues(t); a.master.gain.setValueAtTime(a.master.gain.value, t); a.master.gain.linearRampToValueAtTime(.0001, t + .8); } catch (e) { }
    a.rain.onended = () => { Object.values(a).forEach(n => { try { n.disconnect(); } catch (e) { } }); };
    try { a.rain.stop(t + .9); a.wind.stop(t + .9); a.lfo.stop(t + .9); a.gl.stop(t + .9); if (a.patter) a.patter.stop(t + .9); } catch (e) { }
  }
  function stop() { mounted = false; halt(); }
  function duck(v) { duckK = clamp(v, .1, 1); if (bed) bed.duck.gain.setTargetAtTime(duckK, K().ctx.currentTime, .12); }

  /* ---------------- thunder: crack + roll, delayed by the distance and panned to the sector ---------------- */
  function thunder(o) {
    o = o || {}; if (!ready()) return; const k = K(), c = k.ctx, delay = o.delay == null ? .8 : o.delay, close = clamp(o.close == null ? .5 : o.close, 0, 1), pan = clamp(o.pan || 0, -1, 1);
    const opt = OPT.thunder.length ? OPT.thunder[(Math.random() * OPT.thunder.length) | 0] : null, buf = opt || (close > .66 ? BUF.thunderClose : close > .3 ? BUF.thunderMid : BUF.thunderFar);
    const s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain(), o2 = out(k); s.buffer = buf; s.playbackRate.value = .94 + Math.random() * .12; lp.type = 'lowpass'; lp.frequency.value = 500 + close * 4200; g.gain.value = .5 + close * .55;
    let nodes = [s, lp, g, o2]; s.connect(lp); lp.connect(g); if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan * .85; g.connect(p); p.connect(o2); nodes.push(p); } else g.connect(o2);
    tidy(s, nodes); s.start(c.currentTime + delay);
  }

  /* ---------------- creature calls ---------------- */
  function howl() {
    if (!ready()) return; const k = K(), c = k.ctx, t = c.currentTime + .05, lite = k.lite, dur = 7.2, opt = OPT.howl.length ? OPT.howl[(Math.random() * OPT.howl.length) | 0] : null, o2 = out(k);
    if (opt) { const s = c.createBufferSource(), g = c.createGain(); s.buffer = opt; g.gain.value = .5; s.connect(g); g.connect(o2); tidy(s, [s, g, o2]); s.start(t); return; }
    const gain = c.createGain(), f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), mix = c.createGain(), lp = c.createBiquadFilter(), pan = c.createStereoPanner ? c.createStereoPanner() : null, o1 = c.createOscillator(), oB = c.createOscillator(), vib = c.createOscillator(), vg = c.createGain(), vg2 = c.createGain();
    const f0 = 205 + Math.random() * 30; [o1, oB].forEach((o, i) => { o.type = i ? 'triangle' : 'sawtooth'; const fr = i ? 2 : 1; o.frequency.setValueAtTime(f0 * fr, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.95 * fr, t + 1.7); o.frequency.setValueAtTime(f0 * 1.95 * fr, t + 1.7); o.frequency.linearRampToValueAtTime(f0 * 2.04 * fr, t + 3.6); o.frequency.exponentialRampToValueAtTime(f0 * 1.15 * fr, t + dur - .4); });
    vib.frequency.value = 5.3; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(5, t + 2.2); vg2.gain.value = 9; vib.connect(vg); vg.connect(o1.frequency); vib.connect(vg2); vg2.connect(oB.frequency);
    f1.type = 'bandpass'; f1.Q.value = 6; f1.frequency.setValueAtTime(620, t); f1.frequency.linearRampToValueAtTime(900, t + 2.2); f1.frequency.linearRampToValueAtTime(560, t + dur);        // the "oo" opening to "aw" and closing
    f2.type = 'bandpass'; f2.Q.value = 8; f2.frequency.setValueAtTime(1050, t); f2.frequency.linearRampToValueAtTime(1350, t + 2.2); f2.frequency.linearRampToValueAtTime(950, t + dur);
    const og = c.createGain(); og.gain.value = .6; const og2 = c.createGain(); og2.gain.value = .28; o1.connect(og); oB.connect(og2); og.connect(f1); og2.connect(f1); og.connect(f2); og2.connect(f2); f1.connect(mix); f2.connect(mix);
    mix.gain.value = 1; lp.type = 'lowpass'; lp.frequency.value = 2300; gain.gain.setValueAtTime(.0001, t); gain.gain.linearRampToValueAtTime(.55, t + .7); gain.gain.setValueAtTime(.55, t + dur - 2.2); gain.gain.exponentialRampToValueAtTime(.0001, t + dur);
    mix.connect(lp); lp.connect(gain); const nodes = [o1, oB, vib, vg, vg2, og, og2, f1, f2, mix, lp, gain, o2]; let tail = gain;
    if (!lite) { const dl = c.createDelay(1), fb = c.createGain(), dlp = c.createBiquadFilter(), wet = c.createGain(); dl.delayTime.value = .46; fb.gain.value = .38; dlp.type = 'lowpass'; dlp.frequency.value = 1700; wet.gain.value = .5; gain.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(wet); nodes.push(dl, fb, dlp, wet); const sum = c.createGain(); gain.connect(sum); wet.connect(sum); nodes.push(sum); tail = sum; }
    const dist = c.createGain(); dist.gain.value = .26; tail.connect(dist); nodes.push(dist); if (pan) { const p0 = -.55 + Math.random() * 1.1; pan.pan.setValueAtTime(p0, t); pan.pan.linearRampToValueAtTime(clamp(-p0 * .5, -.6, .6), t + dur); dist.connect(pan); pan.connect(o2); nodes.push(pan); } else dist.connect(o2);
    tidy(o1, nodes); o1.start(t); oB.start(t); vib.start(t); [o1, oB, vib].forEach(o => o.stop(t + dur + 2.6));
  }
  function batCall() {
    if (!ready()) return; const k = K(), c = k.ctx, t = c.currentTime + .05, opt = OPT.bats.length ? OPT.bats[(Math.random() * OPT.bats.length) | 0] : null, o2 = out(k), s = c.createBufferSource(), g = c.createGain(), hp = c.createBiquadFilter();
    s.buffer = opt || BUF.bats; hp.type = 'highpass'; hp.frequency.value = 2200; g.gain.value = .55; s.connect(hp); hp.connect(g); const nodes = [s, hp, g, o2], dir = Math.random() < .5 ? -1 : 1;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.setValueAtTime(.9 * dir, t); p.pan.linearRampToValueAtTime(-.9 * dir, t + (s.buffer.duration || 3.4)); g.connect(p); p.connect(o2); nodes.push(p); } else g.connect(o2); tidy(s, nodes); s.start(t);
  }
  /* the calls run on their own clock while the arena is up: 120-180 s apart, alternating wolf / bats, now and then both at once */
  function tick(dt) {
    if (!mounted || !bed) return; const w = VG.WIND; if (w && bed) bed.wg.gain.setTargetAtTime(.45 + .55 * (w.gust || 0), K().ctx.currentTime, .6);
    timer -= dt; if (timer > 0) return; timer = 120 + Math.random() * 60; const r = Math.random(), which = r < .22 ? 2 : nextKind; nextKind = 1 - nextKind;
    if (which === 0 || which === 2) howl(); if (which === 1 || which === 2) setTimeout(batCall, which === 2 ? 1800 : 0);
    document.dispatchEvent(new CustomEvent('vg-l5-call', { detail: { kind: which === 0 ? 'wolf' : which === 1 ? 'bats' : 'both' } }));
  }
  const en = AU.enable, dis = AU.disable;
  AU.enable = function () { const r = en.apply(this, arguments); if (mounted) start(); return r; };
  AU.disable = function () { halt(); return dis.apply(this, arguments); };
  document.addEventListener('visibilitychange', () => { if (!mounted) return; if (document.hidden) halt(); else start(); });
  VG.L5AUDIO = { start, stop, tick, thunder, duck, get ready() { return built; }, debug: { thunder: () => thunder({ delay: .15, close: Math.random(), pan: Math.random() * 2 - 1 }), howl, batCall, state: () => ({ mounted, bed: !!bed, timer, optional: { thunder: OPT.thunder.length, howl: OPT.howl.length, bats: OPT.bats.length } }) } };
})();
