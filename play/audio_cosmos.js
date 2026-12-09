/* Void Gambit - Theme 3 (Multiverse Cosmos) sound set: VG.audioC = { start, stop, sfx(name, gain, delay), tension(k), ready }.
   - SFX: every short sound is rendered ONCE into an AudioBuffer (a plain Float32 synth, no OfflineAudioContext) and kept in a map; playing one is a BufferSource + Gain that
     disconnect themselves on 'ended'. Nothing is synthesized node-by-node at capture time, so a capture costs two nodes per sound.
   - Ambience: ONE persistent graph while the theme is mounted: two seamless looping buffers (a detuned nebula pad + a filtered 'space wind') -> one low-pass whose cutoff is swept by an
     OscillatorNode LFO -> one gain -> the master. No setInterval / setTimeout anywhere: start() / stop() are driven by the theme lifecycle (js/cosmos_env.js mount / dispose), the
     sound toggle (VG.audio.enable / disable are wrapped) and page visibility. stop() ramps down and schedules the sources to stop on the audio clock, then every node is disconnected.
   - Voice: recorded one-liners for the kill-shot finishers (VG.audioC.voice: cue / impact / hush / preload), one voice channel with priorities, ambience + SFX ducking and top-centre captions.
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
  let sfxB = null;
  function sfxBus(c, k) { if (!sfxB || sfxB.context !== c) { sfxB = c.createGain(); sfxB.connect(k.bus); } return sfxB; }   // every one-shot goes through this gain so a voice line can duck them
  function sfx(name, gain = 1, delay = 0) {
    const k = K(); if (!AU.isOn() || !k || !k.ctx || !mounted) return; const c = k.ctx; if (!built) build(c); const b = BUF[name]; if (!b) return;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = 1 + (Math.random() - .5) * .08; g.gain.value = .55 * gain; s.connect(g); g.connect(sfxBus(c, k)); 
    s.onended = () => { s.disconnect(); g.disconnect(); }; s.start(c.currentTime + delay + .005);
  }

  /* ---------------- the score: "Event Horizon" (procedural, original) ----------------
     A modal cosmic score in D that borrows the DNA of three scores, never their notes:
       - relentless pulse (Terminator 2): a syncopated 3 + 3 + 2 bass ostinato, cold metallic anvil hits, a stoic analog saw bass;
       - ancient scale (Dune): a D1 / A1 sub drone under everything, breathing vowel-formant pads (two moving band-pass formants on detuned saws), dark modal chords over the pedal;
       - heroic lift (Avengers: Endgame): synthesized horn phrases that rise by step and fifth, a parallel fifth and an octave added as the energy climbs, a brass-and-timpani stinger on a big capture;
       - starlight: sparse glass-shimmer notes (sines with a bright inharmonic partial) high in the D dorian scale, through the reverb, so the board and the skybox stay airy.
     Structure: an 8-bar loop at 92 BPM (Dm, Dm, Bb, C, Gm, Gm, A, Asus4) over the D pedal. Everything is scheduled on the audio clock by a look-ahead scheduler (schedule(until), called every frame from tick()):
     no timers. Energy 0..1 drives the arrangement: calm drift (about .16) = drone + formant pad + a thin pulse + a lonely horn call every 16 bars + shimmer; check (k, the skybox's crimson shift)
     adds a tritone / minor-second layer and a denser pulse; a capture (hit()) fires a stinger and lifts the energy, which then decays back (3.5 s time constant) into the drift.
     makeScore(ctx, { dry, wet, lite, energy(t), check(t), volume }) is a factory so the same code renders offline (tools preview) and live. */
  const BPM = 92, mf = m => 440 * Math.pow(2, (m - 69) / 12);
  const PROG = [{ pad: [50, 57, 65], root: 38 }, { pad: [50, 57, 65], root: 38 }, { pad: [58, 62, 65], root: 34 }, { pad: [60, 64, 67], root: 36 }, { pad: [55, 58, 62], root: 31 }, { pad: [55, 58, 62], root: 31 }, { pad: [57, 61, 64], root: 33 }, { pad: [57, 62, 64], root: 33 }];
  const HORN = [[[0, 62, 8], [8, 69, 6]], [[0, 70, 6], [6, 72, 4], [10, 74, 6]], [[0, 70, 8], [8, 74, 8]], [[0, 72, 6], [6, 76, 4], [10, 74, 6]], [[0, 74, 8], [8, 70, 8]], [[0, 67, 6], [8, 69, 8]], [[0, 73, 8], [8, 76, 8]], [[0, 74, 16]]];   // [step, midi, length in steps] per bar
  const VOWEL = [[730, 1090], [570, 840], [300, 870], [660, 1720]];   // "ah", "oh", "oo", "eh": the two formants of each, one per bar
  const GLASS = [74, 76, 77, 81, 83, 86, 88, 93];
  const PULSE = [[0, 1, 0], [6, .8, 0], [11, .7, .25], [8, .75, .5], [3, .55, .5], [14, .6, .5], [2, .5, 'k'], [10, .5, 'k']];   // [step, accent, min energy ('k' = only under check)]
  function makeScore(c, o) {
    o = o || {}; const lite = !!o.lite, spb = 60 / BPM, stp = spb / 4, T0 = o.t0 != null ? o.t0 : c.currentTime + .05; let sd = 20241209; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
    const G = (v, d) => { const g = c.createGain(); g.gain.value = v; if (d) g.connect(d); return g; };
    const mixD = G(1), mixW = G(1), dD = G(1), dW = G(1), trimD = G(0.0001, mixD), trimW = G(0.0001, mixW); mixD.connect(dD); mixW.connect(dW); if (o.dry) dD.connect(o.dry); if (o.wet) dW.connect(o.wet);
    const bus = (d, w) => { const g = G(1); g.connect(G(d, trimD)); g.connect(G(w, trimW)); return g; };
    const bDrone = bus(.9, .06), bPulse = bus(.85, .04), bMetal = bus(.35, .55), bPad = bus(.6, .35), bHorn = bus(.45, .4), bGlass = bus(.15, .9), bTens = bus(.6, .2);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;
    const vol = () => (o.volume != null ? o.volume : 1) * .4;
    const ramp0 = (g, t, v, tc) => g.gain.setTargetAtTime(v, t, tc);
    const die = (src, ...ns) => { src.onended = () => { try { src.disconnect(); ns.forEach(n => n.disconnect()); } catch (e) { } }; };
    const sine = (f, t, d, v, dest, type) => { const x = c.createOscillator(), g = c.createGain(); x.type = type || 'sine'; x.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + d); x.connect(g); g.connect(dest); x.start(t); x.stop(t + d + .05); die(x, g); };
    const noise = (t, d, v, dest, type, f0, f1, q) => { const s2 = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s2.buffer = nb; f.type = type; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d); s2.connect(f); f.connect(g); g.connect(dest); s2.start(t, rnd() * 1.2); s2.stop(t + d + .05); die(s2, f, g); };

    /* persistent layers */
    const live = [];
    const osc = (type, f, d, det) => { const x = c.createOscillator(); x.type = type; x.frequency.value = f; if (det) x.detune.value = det; x.connect(d); x.start(T0); live.push(x); return x; };
    // sub drone: D1 + a beating twin + A1 + a D2 saw through a low-pass (so a phone speaker hears the harmonics, not just 37 Hz); a slow breath
    const drG = G(.0001, bDrone), drLP = c.createBiquadFilter(); drLP.type = 'lowpass'; drLP.frequency.value = 170; drLP.connect(G(.3, drG));
    osc('sine', 36.71, G(.55, drG)); osc('sine', 36.78, G(.4, drG)); osc('triangle', 55, G(.3, drG)); osc('sawtooth', 73.42, drLP);
    const lfo = c.createOscillator(), lg = G(.12, drG.gain); lfo.frequency.value = .07; lfo.connect(lg); lfo.start(T0); live.push(lfo);
    // formant pad: detuned saws -> two parallel band-pass formants (moved every bar, "ah / oh / oo / eh") -> breathing gain
    const padSum = G(.28), padLP = c.createBiquadFilter(), fA = c.createBiquadFilter(), fB = c.createBiquadFilter(), padOut = G(.0001, bPad); padLP.type = 'lowpass'; padLP.frequency.value = 2600; padSum.connect(padLP);
    fA.type = fB.type = 'bandpass'; fA.Q.value = 6; fB.Q.value = 8; fA.frequency.value = 730; fB.frequency.value = 1090; padLP.connect(fA); padLP.connect(fB); fA.connect(G(1.6, padOut)); fB.connect(G(1.1, padOut)); const pBody = c.createBiquadFilter(); pBody.type = 'lowpass'; pBody.frequency.value = 800; padSum.connect(pBody); pBody.connect(G(.35, padOut));
    const padO = []; for (let i = 0; i < 3; i++) { padO.push(osc('sawtooth', mf(PROG[0].pad[i]), padSum, -7)); if (!lite) padO.push(osc('sawtooth', mf(PROG[0].pad[i]), padSum, 7)); }
    // check layer: a tritone (Ab) and a minor second (Eb) over the D pedal, only audible while the king is in check
    const tnG = G(.0001, bTens), tnLP = c.createBiquadFilter(); tnLP.type = 'lowpass'; tnLP.frequency.value = 520; tnLP.connect(tnG); osc('sawtooth', 103.83, tnLP); osc('sine', 311.13, G(.45, tnG), 4);

    /* one-shots */
    const thud = (t, root, v) => { const x = c.createOscillator(), g = c.createGain(); x.frequency.setValueAtTime(125, t); x.frequency.exponentialRampToValueAtTime(42, t + .2); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.85 * v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .32); x.connect(g); g.connect(bPulse); x.start(t); x.stop(t + .34); die(x, g);
      const b = c.createOscillator(), f = c.createBiquadFilter(), g2 = c.createGain(); b.type = 'sawtooth'; b.frequency.value = mf(root); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(420, t); f.frequency.exponentialRampToValueAtTime(130, t + .26); g2.gain.setValueAtTime(.0001, t); g2.gain.linearRampToValueAtTime(.3 * v, t + .006); g2.gain.exponentialRampToValueAtTime(.0001, t + .34); b.connect(f); f.connect(g2); g2.connect(bPulse); b.start(t); b.stop(t + .36); die(b, f, g2); };
    const clank = (t, v, f0) => { [[1, .6, .5], [2.76, .38, .3], [5.4, .22, .2], [8.93, .12, .12]].slice(0, lite ? 2 : 4).forEach(([r, g, d]) => sine(f0 * r, t, d, g * v * .5, bMetal)); noise(t, .05, .25 * v, bMetal, 'bandpass', 3400, 2400, 2); };
    const tick = (t, v) => noise(t, .03, .12 * v, bMetal, 'highpass', 7000, 6000, .7);
    const boom = (t, v) => { noise(t, 1.1, .5 * v, bMetal, 'lowpass', 1500, 70, .8); sine(58, t, 1.2, .7 * v, bPulse); sine(97, t, .5, .3 * v, bPulse); };
    const horn = (t, m, dur, v, thin) => { const f = c.createBiquadFilter(), g = c.createGain(), a = Math.min(.22, dur * .4); f.type = 'lowpass'; f.Q.value = 2.2; f.frequency.setValueAtTime(350, t); f.frequency.linearRampToValueAtTime(700 + 2600 * v, t + a); f.frequency.setTargetAtTime(520 + 900 * v, t + a + .1, Math.max(.2, dur * .4));
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.3 * v, t + .1); g.gain.setValueAtTime(.3 * v, t + Math.max(.12, dur - .3)); g.gain.linearRampToValueAtTime(.0001, t + dur + .15); f.connect(g); g.connect(bHorn); const xs = [[mf(m), 'sawtooth', -8], [mf(m), 'sawtooth', 8]]; if (!thin) xs.push([mf(m - 12), 'square', 0]);
      xs.forEach(([fr, ty, de], i) => { const x = c.createOscillator(); x.type = ty; x.frequency.value = fr; x.detune.value = de; if (i === 2) { const q = c.createGain(); q.gain.value = .45; x.connect(q); q.connect(f); die(x, q); } else { x.connect(f); } x.start(t); x.stop(t + dur + .2); if (i === 0) die(x, f, g); }); };
    const glass = (t, m, v) => { sine(mf(m), t, 1.9, .06 * v, bGlass); sine(mf(m) * 2.76, t, .5, .014 * v, bGlass); if (!lite) sine(mf(m) * 5.4, t, .25, .006 * v, bGlass); };

    /* arrangement */
    const energy = t => Math.min(1, Math.max(0, o.energy ? o.energy(t) : .2)), check = t => Math.min(1, Math.max(0, o.check ? o.check(t) : 0));
    let step = 0, curBi = 0, breath = 1, alive = true; const padLvl = E => .2 + .22 * E;
    function levels(E, K, t, tc) {
      tc = tc || .5; ramp0(drG, t, .45 + .45 * E, tc); ramp0(padOut, t, padLvl(E) * breath, tc); ramp0(tnG, t, .22 * K, tc); ramp0(bPulse, t, .55 + .45 * E, tc); ramp0(bHorn, t, .6 + .4 * E, tc);
    }
    function barStart(b, t) {
      const bi = b % 8, E = energy(t), K = check(t), ch = PROG[bi], vw = VOWEL[b % 4]; curBi = bi; breath = bi % 2 ? .6 : 1;
      padO.forEach((x, i) => x.frequency.setTargetAtTime(mf(ch.pad[Math.floor(i / (lite ? 1 : 2)) % 3]), t, .4)); fA.frequency.setTargetAtTime(vw[0], t, .9); fB.frequency.setTargetAtTime(vw[1], t, .9); levels(E, K, t, .7);
      if (E >= .28 || (bi === 0 && b % 16 === 0)) { const v = E >= .28 ? .35 + .65 * E : .22; HORN[bi].forEach(([st, m, len]) => { const tt = t + st * stp, d = len * stp * .96; horn(tt, m, d, v); if (E >= .6) horn(tt, m - 7, d, v * .8, true); if (E >= .85 && !lite) horn(tt, m - 12, d, v * .7, true); }); }
      if (E >= .35 && b % 2 === 0) boom(t, .45 + .4 * E);
      const n = Math.max(1, Math.round((lite ? 1.5 : 2.6) * (1.1 - E) + rnd())); for (let i = 0; i < n; i++) glass(t + Math.floor(rnd() * 16) * stp + (rnd() * .04), GLASS[Math.floor(rnd() * GLASS.length)], .6 + .6 * rnd());
    }
    function stepAt(n, t) {
      const s = n % 16, b = Math.floor(n / 16), E = energy(t), K = check(t); if (s === 0) barStart(b, t);
      const root = PROG[b % 8].root; PULSE.forEach(([st, acc, min]) => { if (st === s && (min === 'k' ? K > .4 : E >= min || (min === .5 && K > .25))) thud(t, root, acc * (.7 + .3 * E)); });
      if (s === 8) clank(t, .35 + .5 * E, 620); if (s === 2 && E >= .45) clank(t, .3 + .4 * E, 760); if (s === 14 && E >= .7) clank(t, .5, 540); if (E >= .6 && s % 2) tick(t, .5 + .5 * E);
    }
    function schedule(until) { if (!alive) return; while (T0 + step * stp < until) { stepAt(step, T0 + step * stp); step++; } }
    // a big capture: timpani boom, a metal hit, a rising brass chord over the current harmony, a glass sparkle cluster
    function stinger(t, w) {
      w = Math.min(1.4, Math.max(.3, w || 1)); const ch = PROG[curBi]; boom(t, .6 * w); clank(t, .6 * w, 500); ch.pad.forEach((m, i) => horn(t + i * .05, m + 12, 1.9, Math.min(1, .5 + .4 * w))); horn(t, ch.root + 24, 1.9, .7 * w, true); if (!lite) horn(t + .1, ch.root + 31, 1.7, .55 * w, true);
      for (let i = 0; i < (lite ? 3 : 5); i++) glass(t + .12 + i * .07, GLASS[3 + i % 5], 1.3 * w);
    }
    function setVolume(v) { const t = c.currentTime; trimD.gain.setTargetAtTime((v != null ? v : vol()) * .85, t, .15); trimW.gain.setTargetAtTime((v != null ? v : vol()) * .85, t, .15); }
    const duck = k2 => { const t = c.currentTime, tc = k2 < 1 ? .05 : .5; dD.gain.setTargetAtTime(k2, t, tc); dW.gain.setTargetAtTime(k2, t, tc); };
    // start: fade in; dispose: fade out, stop every source and disconnect everything
    trimD.gain.setValueAtTime(.0001, T0); trimW.gain.setValueAtTime(.0001, T0); trimD.gain.linearRampToValueAtTime(vol(), T0 + (o.fade != null ? o.fade : 3)); trimW.gain.linearRampToValueAtTime(vol(), T0 + (o.fade != null ? o.fade : 3));
    drG.gain.setValueAtTime(.0001, T0); levels(energy(T0), check(T0), T0, .8);
    function dispose() {
      if (!alive) return; alive = false; const t = c.currentTime; try { trimD.gain.cancelScheduledValues(t); trimW.gain.cancelScheduledValues(t); trimD.gain.setTargetAtTime(0, t, .2); trimW.gain.setTargetAtTime(0, t, .2); } catch (e) { }
      live.forEach(x => { try { x.stop(t + 1.2); } catch (e) { } }); setTimeout(() => { [mixD, mixW, dD, dW, trimD, trimW, drG, padOut, tnG, padSum, padLP, fA, fB, pBody, bDrone, bPulse, bMetal, bPad, bHorn, bGlass, bTens].forEach(n => { try { n.disconnect(); } catch (e) { } }); live.forEach(x => { try { x.disconnect(); } catch (e) { } }); }, 1500);
    }
    return { schedule, stinger, levels, duck, setVolume, dispose, stp, bar: stp * 16, get step() { return step; }, get alive() { return alive; }, T0 };
  }
  let score = null, boost = 0; const MUSKEY = 'vg-music', MVKEY = 'vg-music-vol';
  const musicOn = () => { try { return localStorage.getItem(MUSKEY) !== 'off'; } catch (e) { return true; } };
  const musicVol = () => { try { const v = parseFloat(localStorage.getItem(MVKEY)); return isFinite(v) ? Math.min(1, Math.max(0, v)) : 1; } catch (e) { return 1; } };
  const energyNow = () => Math.min(1, .16 + .5 * Math.max(0, tens) + boost);
  function scoreStart(k) {
    if (score || !musicOn() || !amb) return; const c = k.ctx; boost = 0;
    score = makeScore(c, { dry: k.dry, wet: k.bus, lite: !!k.lite, volume: musicVol(), energy: energyNow, check: () => Math.max(0, tens) });
    if (voice.playing) score.duck(DUCK_SCORE);
  }
  function scoreStop() { if (score) { const s2 = score; score = null; s2.dispose(); } }
    // per frame (VG.CENV.update): keep the schedule ahead of the audio clock; the energy decays back into the drift
  function tick(dt) {
    if (!score) return; const k = K(); if (!k || !k.ctx) return; boost *= Math.exp(-dt / 3.5); score.schedule(k.ctx.currentTime + 1.4); score.levels(energyNow(), Math.max(0, tens), k.ctx.currentTime, .5);
  }
  // a capture lands (hit-stop): stinger + a lift of the energy; w ~ .6 (pawn) .. 1.2 (king / rook)
  function hit(w) { const k = K(); if (!score || !k || !k.ctx) return; boost = Math.min(.8, boost + .45 * (w || 1)); score.stinger(k.ctx.currentTime + .02, w || 1); }
  function setMusic(v) {
    try { localStorage.setItem(MUSKEY, v ? 'on' : 'off'); } catch (e) { } const k = K(); if (v) { if (mounted && amb && k && k.ctx) scoreStart(k); } else scoreStop();
    const b = document.getElementById('bgmTog'); if (b) { b.setAttribute('aria-pressed', String(!!v)); b.textContent = v ? 'Music on' : 'Music off'; } const o2 = document.getElementById('opMusic'); if (o2) { o2.setAttribute('aria-pressed', String(!!v)); o2.textContent = v ? 'On' : 'Off'; }
  }
  function setMusicVolume(v) { v = Math.min(1, Math.max(0, +v || 0)); try { localStorage.setItem(MVKEY, String(v)); } catch (e) { } if (score) score.setVolume(v); }
  function bgmHud() {   // a "Music on/off" chip next to the "Voices" chip (Theme 3 only; css in the voice block)
    if (typeof document.querySelector !== 'function') return; const right = document.querySelector('.vx-right'); if (!right || document.getElementById('bgmTog')) return; const b = document.createElement('button'); b.id = 'bgmTog'; b.type = 'button'; b.className = 'chip vx-tog bgm-tog'; b.title = 'Multiverse Cosmos background score'; b.onclick = () => setMusic(!musicOn()); right.appendChild(b); setMusic(musicOn());
  }

  /* ---------------- the persistent ambience ---------------- */
  function start() {
    mounted = true; const k = K(); if (!AU.isOn() || !k || !k.ctx || document.hidden) return; const c = k.ctx; if (!built) build(c); if (amb) return;
    const t = c.currentTime, duck = c.createGain(), out = c.createGain(), lp = c.createBiquadFilter(), lfo = c.createOscillator(), lg = c.createGain(), pad = c.createBufferSource(), wind = c.createBufferSource(), wg = c.createGain();
    lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = .7; lfo.frequency.value = .045; lg.gain.value = 450; lfo.connect(lg); lg.connect(lp.frequency);
    pad.buffer = BUF.pad; pad.loop = true; wind.buffer = BUF.wind; wind.loop = true; wg.gain.value = k.lite ? .5 : .8;
    pad.connect(lp); wind.connect(wg); wg.connect(lp); lp.connect(out); out.connect(duck); duck.connect(k.dry);
    out.gain.setValueAtTime(0.0001, t); out.gain.linearRampToValueAtTime(.16, t + 2.5);
    pad.start(t); wind.start(t, 3.1); lfo.start(t); amb = { out, duck, lp, lfo, lg, pad, wind, wg }; tens = -1; tension(0); scoreStart(k);
  }
  function stop() {
    mounted = false; halt(); voice.hush();
  }
  function halt() {
    scoreStop(); const k = K(), a = amb; amb = null; if (!a || !k || !k.ctx) return; const c = k.ctx, t = c.currentTime;
    try { a.out.gain.cancelScheduledValues(t); a.out.gain.setValueAtTime(a.out.gain.value, t); a.out.gain.linearRampToValueAtTime(0.0001, t + .9); } catch (e) { }
    a.pad.onended = () => { [a.pad, a.wind, a.lfo, a.lg, a.wg, a.lp, a.out, a.duck].forEach(n => { try { n.disconnect(); } catch (e) { } }); };
    try { a.pad.stop(t + 1); a.wind.stop(t + 1); a.lfo.stop(t + 1); } catch (e) { }
  }
  function tension(k) {
    if (!amb || Math.abs(k - tens) < .04) return; tens = k; const c = K().ctx, t = c.currentTime;
    amb.lp.frequency.setTargetAtTime(900 + 1500 * k, t, .4); amb.lg.gain.setTargetAtTime(450 + 600 * k, t, .4); amb.out.gain.setTargetAtTime(.16 + .08 * k, t, .5); amb.lfo.frequency.setTargetAtTime(.045 + .5 * k, t, .5);
  }
  // the sound toggle and page visibility drive the loop (no polling timer)
  const en = AU.enable, dis = AU.disable;
  AU.enable = function () { const r = en.apply(this, arguments); if (mounted) start(); return r; };
  AU.disable = function () { halt(); voice.hush(); return dis.apply(this, arguments); };
  document.addEventListener('visibilitychange', () => { if (!mounted) return; if (document.hidden) halt(); else start(); });

  /* ---------------- voice: recorded one-liners for the kill-shot finishers ----------------
     Same idea as Amber Canyon's (js: audio_western.js) but its own module: one voice channel, a recorded .mp3 per piece, a top-centre caption card, no text-to-speech.
     Flow, driven by js/cosmos_moves.js playCap():
       cue(A)     at the start of the anticipation: the clip starts (after its own cold beat, `lag`) and its caption pops in. Resolves with the seconds from now until the STRIKE beat (the moment in the
                  file that must land on the kill, default = the end of the last spoken word), so the choreography can hold the wind-up until the last word lands on the hit-stop.
       impact(A)  at the hit-stop: the caption fades as the strike lands (a tail such as "Nani?!" keeps it up until the clip ends and is never cut). Returns true when a line was voiced (the callout badge is then skipped).
     Priority / anti-overlap: only ONE clip plays. cue(A, prio) with prio 2 (a kill-shot, the default) cuts whatever is playing; a lower priority (a future check / event line) never interrupts a playing line
     and waits GAP seconds after the last one. Sound off (the global mute) or Voices off (the shared HUD toggle, VG.vox.on) = no voice, the capture runs on SFX + badge as before.
     Ducking: while a clip plays the ambience drops to DUCK_AMB (-50 %, the score too) and the SFX bus to DUCK_SFX; both ease back .5 s after the clip ends.
     A piece with no clip in CLIPS (the White Bishop / White Rook / Black Knight / Black Queen... until their files arrive) simply keeps its existing SFX + badge.
     Clip entries: file; dir (a folder under assets/audio/, default 'cosmos/'); caps: [[seconds into the FILE, 'exact spoken words'], ...] in Latin letters (transliterated, never translated);
     start / end (seconds of the file to play), strike, lag (cold beat before the clip starts), gain. Transcripts: Whisper (small / medium) checked against the clip's own timing. */
  const CLIP_DIR = 'assets/audio/', GAP = 1.5, DUCK_AMB = .5, DUCK_SCORE = .5, DUCK_SFX = .75, MAX_STANDOFF = 8.8;
  const VOICE = {
    'white:king': { name: 'Chronos Regent', col: '#3d86ff' }, 'white:queen': { name: 'Nova Sovereign', col: '#5aa2ff' }, 'white:rook': { name: 'Monolith Warden', col: '#1560ff' },
    'white:bishop': { name: 'Mycelial Oracle', col: '#6fd4ff' }, 'white:knight': { name: 'Phase Strider', col: '#2f7bff' }, 'white:pawn': { name: 'Sporeling Scout', col: '#7ff0d0' },
    'black:king': { name: 'Oblivion Monarch', col: '#ff1a53' }, 'black:queen': { name: 'Eclipse Empress', col: '#ff3a78' }, 'black:rook': { name: 'Singularity Juggernaut', col: '#e6004c' },
    'black:bishop': { name: 'Entropy Weaver', col: '#ff5a8a' }, 'black:knight': { name: 'Rift Stalker', col: '#ff1a53' }, 'black:pawn': { name: 'Void Mite', col: '#ff4d7d' }
  };
  const CLIPS = {
    // reused from Amber Canyon (assets/audio/western/): the same recordings, new owners
    'white:king':  [{ dir: 'western/', file: 'gunslinger_2.mp3', caps: [[0, 'I like the way you die, boy.']] }],
    // the line ends ~2.9 s and lands on the strike; "Nani?!" (3.35-4.0 s) is a tail that plays through the hit
    'black:king':  [{ dir: 'western/', file: 'ronin_1.mp3', caps: [[0, 'Omae wa mou shindeiru...'], [3.35, 'Nani?!']], strike: 2.95 }],
    // three phrases: "Kneel." (.3 s)  "Beg your pardon?" (1.2 s)  "Kneel before your queen." (3.4 s)
    'black:queen': [{ dir: 'western/', file: 'bandicam 2026-12-02 17-55-11-920.mp3', caps: [[.3, 'Kneel.'], [1.2, 'Beg your pardon?'], [3.4, 'Kneel before your queen.']] }],
    // new Multiverse Cosmos recordings: assets/audio/cosmos/
    // Japanese, written the way it sounds: "Ara ara... sayounara." (0-1.9 s, lands on the strike)  then a laugh and "Hehe... subarashii." (2.1-3.8 s, a tail). [the laugh word is unsure]
    'white:queen': [{ file: 'WhiteQueen.mp3', caps: [[0, 'Ara ara...'], [1.1, 'Sayounara.'], [2.1, 'Hehe... subarashii.']], start: 0, strike: 1.95 }],
    // "I have a tight deadline." (0-1.8 s)  "Emphasis on dead." (2.4-3.25 s); the last word lands on the strike
    'white:pawn':  [{ file: 'WhitePawn.mp3', caps: [[0, 'I have a tight deadline.'], [2.4, 'Emphasis on dead.']], start: 0, end: 3.45, strike: 3.25 }],
    // "One can appreciate in others' words without dissecting them." (0-3.3 s)  "So, on occasion, dissection is the only thing that will do." (4.55-7.85 s)
    'white:knight': [{ file: 'WhiteKnight.mp3', caps: [[0, "One can appreciate in others' words without dissecting them."], [4.55, 'So, on occasion, dissection is the only thing that will do.']], start: 0, end: 8.0, strike: 7.9 }],
    // "See, madness, as you know, is like gravity." (0-4.8 s)  "All it takes is a little push." (5.85-8.2 s); the file then holds a laugh (9.2-11.8 s) that is cut
    'black:bishop': [{ file: 'BlackBishop.mp3', caps: [[0, 'See, madness, as you know, is like gravity.'], [5.85, 'All it takes is a little push.']], start: 0, end: 8.4, strike: 8.25 }],
    // BlackPawn.mp3 holds three takes; the rotation never repeats the last one
    'black:pawn': [
      { file: 'BlackPawn.mp3', caps: [[.68, 'The first course, of course, will be your hands and feet sizzling on a Promethean barbecue.']], start: .55, end: 5.5, strike: 5.35 },
      { file: 'BlackPawn.mp3', caps: [[5.68, 'It makes a clear ringing sound when struck.']], start: 5.55, end: 8.75, strike: 8.6 },
      { file: 'BlackPawn.mp3', caps: [[11.04, "You've thought of everything."]], start: 10.9, end: 12.15, strike: 12.05 }]
  };
  const VLOG = (() => { try { return /[?&]voxlog\b/.test(location.search) || localStorage.getItem('vg-voxlog') === 'on'; } catch (e) { return false; } })();
  const vlog = (...a) => { if (VLOG) try { console.log('[vox:cosmos]', ...a); } catch (e) { } };
  const clipUrl = c => new URL(CLIP_DIR + (c.dir || 'cosmos/') + encodeURIComponent(c.file), document.baseURI).href;   // encoded: safe for spaces in a file name
  const CACHE = {}; let decoder = null, vBus = null, curSrc = null, curOut = null, token = 0, tag = null, tagTimer = 0, capTimers = [], plan = null, lastEnd = -9, relT = 0, curPrio = 0; const lastIdx = {};
  function loadClip(c) {
    const url = clipUrl(c); if (CACHE[url]) return CACHE[url];
    const p = (async () => {
      let stage = 'fetch';
      try {
        const r = await fetch(url); vlog('fetch', c.file, '->', r.status); if (!r.ok) throw new Error('HTTP ' + r.status); const ab = await r.arrayBuffer(); stage = 'decode';
        const k = K(), ctx = (k && k.ctx) || decoder || (decoder = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100));
        const buf = await new Promise((res, rej) => { const q = ctx.decodeAudioData(ab, res, rej); if (q && q.then) q.then(res, rej); });
        stage = 'analyse'; const d = buf.getChannelData(0), W = Math.max(1, Math.round(buf.sampleRate * .05)), env = []; let pk = 0, sp = 0;
        for (let i = 0; i < d.length; i += W) { let s = 0; const e = Math.min(d.length, i + W); for (let j = i; j < e; j++) { s += d[j] * d[j]; const a = Math.abs(d[j]); if (a > sp) sp = a; } const v = Math.sqrt(s / (e - i)); env.push(v); pk = Math.max(pk, v); }
        const th = pk * .12, raw = []; let st = -1, last = -1;
        env.forEach((v, i) => { if (v >= th) { if (st < 0) st = i; last = i; } else if (st >= 0 && i - last > 5) { raw.push([st, last + 1]); st = -1; } }); if (st >= 0) raw.push([st, last + 1]);
        const segs = raw.filter(g => (g[1] - g[0]) * .05 >= .15).map(g => [+(g[0] * .05).toFixed(2), +(g[1] * .05).toFixed(2)]); if (!segs.length) segs.push([0, +buf.duration.toFixed(2)]);
        let ss = 0, sn = 0; segs.forEach(g => { for (let i = Math.round(g[0] / .05); i < Math.round(g[1] / .05) && i < env.length; i++) { ss += env[i] * env[i]; sn++; } });
        const rms = Math.sqrt(ss / Math.max(1, sn)); return { buf, dur: buf.duration, segs, s: segs[0][0], e: segs[segs.length - 1][1], norm: Math.min(4, .12 / Math.max(.02, rms), 1.8 * .95 / Math.max(.05, sp)) };
      } catch (e) { vlog('FAILED at', stage, c.file, e && e.message || e); delete CACHE[url]; return null; }
    })();
    return (CACHE[url] = p);
  }
  function preload() { const ps = []; Object.values(CLIPS).forEach(l => l.forEach(c => ps.push(loadClip(c)))); return Promise.all(ps); }
  const voicesOn = () => { const v = VG.vox; if (v && typeof v.on === 'boolean') return v.on; try { return localStorage.getItem('vg-voices') !== 'off'; } catch (e) { return true; } };   // the one HUD toggle (shared with Amber Canyon)
  function duck(on) {
    const k = K(), c = k && k.ctx; if (!c) return; const t = c.currentTime;
    if (amb && amb.duck) { const g = amb.duck.gain; g.cancelScheduledValues(t); g.setTargetAtTime(on ? DUCK_AMB : 1, t, on ? .05 : .5); }
    if (score) score.duck(on ? DUCK_SCORE : 1);
    if (sfxB) { const g = sfxB.gain; g.cancelScheduledValues(t); g.setTargetAtTime(on ? DUCK_SFX : 1, t, on ? .05 : .4); }
  }
  function css() {
    if (document.getElementById('vc-css')) return; const s = document.createElement('style'); s.id = 'vc-css';
    s.textContent = `.vc-tag{position:absolute;left:50%;top:13%;z-index:6;pointer-events:none;width:max-content;max-width:min(88%,400px);transform:translateX(-50%)}
.vc-b{display:flex;align-items:center;gap:9px;padding:7px 16px 8px 12px;border-radius:6px;border:1px solid var(--vc);background:linear-gradient(135deg,rgba(8,10,28,.9),rgba(14,8,26,.92));color:#eef2ff;box-shadow:0 0 22px color-mix(in srgb,var(--vc) 45%,transparent),0 3px 14px rgba(0,0,0,.5);animation:vc-pop .15s ease-out both}
.vc-black .vc-b{background:linear-gradient(135deg,rgba(26,6,16,.92),rgba(12,4,12,.94));color:#ffe8ef}
.vc-i{flex:none;width:5px;align-self:stretch;border-radius:2px;background:var(--vc);box-shadow:0 0 10px var(--vc)}
.vc-t{display:block;font:700 italic 16px/1.15 var(--f-disp,system-ui),sans-serif;letter-spacing:.02em;overflow-wrap:anywhere}
.vc-tag.out .vc-b{animation:vc-out .2s ease-in both}
@keyframes vc-pop{0%{transform:translateY(-8px) scale(.94);opacity:0}100%{transform:none;opacity:1}}
@keyframes vc-out{to{transform:translateY(-4px) scale(.97);opacity:0}}
@media (prefers-reduced-motion:reduce){.vc-b,.vc-tag.out .vc-b{animation:none}.vc-tag.out{opacity:0}}
@media (max-width:560px){.vc-t{font-size:13px}.vc-b{padding:6px 12px 7px 9px}}
html[data-vg-theme="cosmos"] .vx-tog{display:inline-block}`;
    document.head.appendChild(s);
  }
  function dropTag() { clearTimeout(tagTimer); if (tag) { tag.remove(); tag = null; } }
  function clearTag() { capTimers.forEach(clearTimeout); capTimers = []; dropTag(); }
  const say = (V, t) => { const live = document.getElementById('vx-live'); if (live) live.textContent = V.name + ': ' + t; };
  function showTag(A, V, t, life) {
    const box = document.getElementById('stageBox'); if (!box) return null; css(); dropTag();
    const el = document.createElement('div'); el.className = 'vc-tag ' + (A.team === 'white' ? 'vc-white' : 'vc-black'); el.style.setProperty('--vc', V.col); el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="vc-b"><i class="vc-i"></i><span class="vc-t"></span></div>'; el.querySelector('.vc-t').textContent = t; box.appendChild(el); tag = el; say(V, t);
    tagTimer = setTimeout(() => fadeTag(el), life * 1000); return el;
  }
  function setTagText(el, V, t) { if (tag !== el || !el.isConnected) return; el.querySelector('.vc-t').textContent = t; say(V, t); }
  function fadeTag(el) { if (tag !== el) return; clearTimeout(tagTimer); el.classList.add('out'); tagTimer = setTimeout(() => { if (tag === el) clearTag(); }, 220); }
  function hush() {
    token++; const k = K(); if (curOut && k && k.ctx) { try { curOut.gain.cancelScheduledValues(k.ctx.currentTime); curOut.gain.setTargetAtTime(0, k.ctx.currentTime, .02); } catch (e) { } } curOut = null;
    if (curSrc) { const s = curSrc; curSrc = null; setTimeout(() => { try { s.stop(); } catch (e) { } }, 120); }
    clearTag(); clearTimeout(relT); duck(false); plan = null; curPrio = 0;
  }
  function playClip(c, data, d) {
    const k = K(); if (!AU.isOn() || !k || !k.ctx) return null; const ctx = k.ctx; if (ctx.state !== 'running' && ctx.resume) ctx.resume();
    if (!vBus || vBus.context !== ctx) { vBus = ctx.createGain(); const cp = ctx.createDynamicsCompressor(); cp.threshold.value = -14; cp.knee.value = 8; cp.ratio.value = 10; cp.attack.value = .003; cp.release.value = .15; vBus.connect(cp); cp.connect(k.bus); }
    const off = Math.min(Math.max(0, c.start != null ? c.start : Math.max(0, data.s - .12)), Math.max(0, data.dur - .3)), end = Math.min(data.dur, c.end != null ? c.end : data.e + .18), len = end - off, strikeIn = Math.max(0, (c.strike != null ? c.strike : data.e) - off);
    if (len <= .05) return null;
    const out = ctx.createGain(); out.connect(vBus); curOut = out; const src = ctx.createBufferSource(); src.buffer = data.buf; src.connect(out); curSrc = src;
    const t0 = ctx.currentTime + d, g = (c.gain || 1) * data.norm * .95;
    out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(g, t0 + .02); out.gain.setValueAtTime(g, t0 + Math.max(.04, len - .16)); out.gain.linearRampToValueAtTime(0, t0 + len);
    src.onended = () => { try { src.disconnect(); out.disconnect(); } catch (e) { } if (curSrc === src) curSrc = null; }; src.start(t0, off, len + .05);
    vlog('PLAY', JSON.stringify({ file: c.file, off: +off.toFixed(2), end: +end.toFixed(2), len: +len.toFixed(2), strikeIn: +strikeIn.toFixed(2), gain: +g.toFixed(2) }));
    return { len, strikeIn, off, t0 };
  }
  const pick = (key, n) => { let i = Math.floor(Math.random() * n); if (n > 1 && i === lastIdx[key]) i = (i + 1) % n; lastIdx[key] = i; return i; };
  async function cue(A, prio = 2) {
    const key = A && (A.team + ':' + A.type), V = VOICE[key], pool = CLIPS[key], k = K(); plan = null; if (!V || !pool || !pool.length) return 0;
    if (!(mounted && AU.isOn() && voicesOn() && k && k.ctx)) { vlog('voice not played (sound / voices off)', key); return 0; }
    const now = k.ctx.currentTime;
    if (curPrio && prio < curPrio && curSrc) { vlog('skipped (a higher-priority line is playing)', key); return 0; }   // a lower priority never interrupts a playing line
    if (prio < 2 && now - lastEnd < GAP) { vlog('skipped (cooldown)', key); return 0; }
    hush(); const my = token, c = pool[pick(key, pool.length)], data = await Promise.race([loadClip(c), new Promise(r => setTimeout(() => r(null), 350))]); if (my !== token) return 0;   // a clip still undecoded after 350 ms is skipped: the capture never waits on a fetch
    if (!data) { vlog('clip unavailable', c.file); return 0; }
    const lag = c.lag || 0, r = playClip(c, data, .05 + lag); if (!r) return 0; curPrio = prio; duck(true);
    plan = { key, A, V, c, len: r.len, strikeIn: r.strikeIn + lag, c0: k.ctx.currentTime, token: my, caps: !!(c.caps && c.caps.length), tail: false, el: null };
    const total = r.len + lag + .05; relT = setTimeout(() => { if (token === my) { lastEnd = K().ctx.currentTime; duck(false); curPrio = 0; } }, (total + .1) * 1000);
    if (plan.caps) {
      const life = r.len + lag + .35, startAt = at => Math.max(0, at - r.off) + lag + .05; let el = null;
      c.caps.forEach(([at, text]) => {
        if (at >= r.off + r.strikeIn - .05) plan.tail = true;
        capTimers.push(setTimeout(() => { if (token !== my) return; if (!el) el = showTag(A, V, text, life); else setTagText(el, V, text); if (plan && plan.token === my) plan.el = el; }, startAt(at) * 1000));
      });
    }
    return Math.min(MAX_STANDOFF, r.strikeIn + lag + .05);
  }
  function impact(A) {
    const key = A && (A.team + ':' + A.type), live = plan && plan.key === key && plan.token === token ? plan : null; if (!live) return false;
    { const k = K(), el = k && k.ctx ? k.ctx.currentTime - live.c0 - .05 : 0; vlog('IMPACT', key, JSON.stringify({ voiceElapsed: +el.toFixed(2), strikeAt: +live.strikeIn.toFixed(2), offBy: +(el - live.strikeIn).toFixed(2) + 's (+ = the line ended before the hit, - = still speaking)' })); }
    if (live.caps && !live.tail && live.el && live.el.isConnected) fadeTag(live.el);   // the caption fades as the strike lands; a tail ("Nani?!") stays until the clip ends
    plan = null; return live.caps;
  }
  async function selfTest() {
    const rows = []; for (const [key, l] of Object.entries(CLIPS)) for (const c of l) { const d = await loadClip(c); const off = d ? (c.start != null ? c.start : Math.max(0, d.s - .12)) : 0, end = d ? Math.min(d.dur, c.end != null ? c.end : d.e + .18) : 0;
      rows.push({ key, file: (c.dir || 'cosmos/') + c.file, captions: (c.caps || []).map(x => x[0] + 's: ' + x[1]), ok: !!d, duration: d ? +d.dur.toFixed(2) : 0, speech: d && d.segs, playLen: +(end - off).toFixed(2), strikeIn: d ? +((c.strike != null ? c.strike : d.e) - off).toFixed(2) : 0 }); }
    const k = K(); return { soundOn: AU.isOn(), voicesOn: voicesOn(), audioContext: k && k.ctx ? k.ctx.state : 'none', clips: rows, missing: Object.keys(VOICE).filter(x => !CLIPS[x]) };
  }
  const voice = { cue, impact, hush, preload, selfTest, loadClip, VOICE, CLIPS, get playing() { return !!curSrc; } };
  document.addEventListener('vg-theme', () => { hush(); bgmHud(); });
  bgmHud(); document.addEventListener('DOMContentLoaded', bgmHud); setTimeout(bgmHud, 600);

  VG.audioC = { start, stop, sfx, tension, tick, hit, setMusic, setMusicVolume, get music() { return musicOn(); }, get score() { return score; }, makeScore, bgmHud, get ready() { return built; }, get on() { return !!amb; }, buffers: BUF, voice };
})();
