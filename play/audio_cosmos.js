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

  /* ---------------- the score: "Nightcall in the Void" (procedural, original) ----------------
     Kavinsky x Hans Zimmer in A minor at 100 BPM, written for the glass board in deep space. Nothing here quotes either composer: it is their palette.
       - Kavinsky: a hypnotic eighth-note dark-synth ostinato (resonant saw, short gate, an octave jump and a fifth) that never stops, a four-on-the-floor kick, gated-reverb claps on 2 and 4, soft hats, a bell-like 3 + 3 + 2 arpeggio on the chord tones that
         joins as the energy rises, and the retro "pump": the pad and the horns duck on every kick (sidechain-style, scheduled on the beat).
       - Zimmer: a seismic sub-bass that follows the chord roots (a sine with a quiet 2nd harmonic so a phone speaker hears it), a slow-swelling brass pad in four voice-led voices, long noble horn notes that rise by fourths and fifths, a low-brass "braam" on each phrase start and on a big
         capture, a build into every phrase end, and long dotted-eighth ping-pong delay tails into a cavernous hall.
     Carved space (so they lock instead of clash): sub below 90 Hz (sine, low-passed), ostinato band 75 Hz - 1.5 kHz (high-passed under the sub), pad / horns high-passed at 180 Hz with a -5 dB dip at 320 Hz and ducked by the kick, arp / bells / hats above 400 Hz; the dry path is softened above 9.5 kHz
     and gently compressed (3:1), so nothing is harsh and the swells stay even.
     Form: a 16-bar cycle (bar = 4 beats = 16 steps), two 8-bar phrases, a chord every 2 bars: Am F C G | Am F Dm E (the E major, with its G#, pulls back to Am: a V - i cadence). Each chord has one fixed voicing and every change moves each voice by a step or less; the glide starts half a beat early
     and lands on the downbeat. The last bar of a phrase builds (riser, opening pad filter, a snare fill) and the next downbeat releases it with a braam. Everything is placed on the 16th grid of one audio clock by a look-ahead scheduler (schedule(until), called every frame from tick()): no timers;
     a capture stinger waits for the next 16th to stay in the groove. Energy 0..1 shapes the arrangement with continuous gains: calm drift (.3) = sub + pad + a quiet ostinato and kick + one soft horn line; check (k) adds a tritone / minor-second layer, the arp and every kick; a capture (hit()) fires a stinger and lifts the energy,
     which decays back (3.5 s) into the drift. makeScore(ctx, { dry, wet, lite, energy(t), check(t), volume }) is a factory so the same code renders offline (preview, measurement) and live. */
  const BPM = 100, mf = m => 440 * Math.pow(2, (m - 69) / 12);
  const VOIC = { Am: [57, 60, 64, 69], F: [57, 60, 65, 69], C: [55, 60, 64, 67], G: [55, 59, 62, 67], Dm: [57, 62, 65, 69], E: [56, 59, 64, 68] }, ROOT = { Am: 33, F: 29, C: 36, G: 31, Dm: 38, E: 40 };
  const SEQ = ['Am', 'Am', 'F', 'F', 'C', 'C', 'G', 'G', 'Am', 'Am', 'F', 'F', 'Dm', 'Dm', 'E', 'E'];
  const MEL = [   // one entry per chord (2 bars = 32 steps): [step, midi, length in steps]. Chords 0-3 = phrase A (soft, in the drift), 4-7 = phrase B (higher, only when the energy is lifted)
    [[0, 69, 12], [12, 72, 4], [16, 76, 16]], [[0, 77, 12], [12, 76, 4], [16, 72, 16]], [[0, 76, 12], [12, 79, 4], [16, 76, 16]], [[0, 74, 12], [12, 76, 4], [16, 74, 16]],
    [[0, 72, 8], [8, 76, 8], [16, 81, 16]], [[0, 81, 12], [12, 79, 4], [16, 77, 16]], [[0, 77, 12], [12, 74, 4], [16, 77, 16]], [[0, 80, 12], [12, 83, 4], [16, 80, 16]]];
  const GLASS = [76, 79, 81, 84, 88, 91, 93], OST8 = [0, 0, 12, 0, 0, 0, 12, 7], ARP = [[0, 1], [3, 2], [6, 3], [8, 2], [11, 1], [14, 3]];   // ostinato semitones per eighth; arp [step, voice]
  function makeScore(c, o) {
    o = o || {}; const lite = !!o.lite, spb = 60 / BPM, stp = spb / 4, bar = stp * 16, T0 = o.t0 != null ? o.t0 : c.currentTime + .05; let sd = 20241209; const rnd = () => (sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296;
    const all = [], N = n => (all.push(n), n), G = (v, d) => { const g = N(c.createGain()); g.gain.value = v; if (d) g.connect(d); return g; }, F = (type, f, q, d) => { const x = N(c.createBiquadFilter()); x.type = type; x.frequency.value = f; if (q != null) x.Q.value = q; if (d) x.connect(d); return x; };
    // output: the dry path is softened above 9.5 kHz and gently compressed; the wet path feeds the hall
    const mixD = G(1), mixW = G(1), dD = G(1), dW = G(1), trimD = G(0.0001, mixD), trimW = G(0.0001, mixW), soft = F('lowpass', 9500, .5), comp = N(c.createDynamicsCompressor()); comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = .015; comp.release.value = .22;
    mixD.connect(soft); soft.connect(comp); comp.connect(dD); mixW.connect(F('lowpass', 8000, .5, dW)); if (o.dry) dD.connect(o.dry); if (o.wet) dW.connect(o.wet);
    // the shared delay: dotted-eighth ping-pong, darkened in the loop, into the dry and the hall sends
    const dlIn = G(1), dlO = G(1), dL = N(c.createDelay(2)), dR = N(c.createDelay(2)), fbL = G(.4), fbR = G(.4), dlLP = F('lowpass', 2800, .5); dL.delayTime.value = dR.delayTime.value = spb * .75;
    dlIn.connect(dlLP); dlLP.connect(dL); dL.connect(fbL); fbL.connect(dR); dR.connect(fbR); fbR.connect(dL); const pn = (d, x) => { const pp = c.createStereoPanner ? N(c.createStereoPanner()) : G(1); if (pp.pan) pp.pan.value = x; d.connect(pp); pp.connect(dlO); }; pn(dL, -.6); pn(dR, .6); dlO.connect(G(.5, trimD)); dlO.connect(G(.6, trimW));
    const bus = (d, w, y) => { const g = G(1); g.connect(G(d, trimD)); g.connect(G(w, trimW)); if (y) g.connect(G(y, dlIn)); return g; };
    const bSub = bus(.95, .04), bKick = bus(.9, .04), bOst = bus(.8, .06, .05), bPad = bus(.55, .4, .12), bHorn = bus(.45, .4, .35), bBraam = bus(.6, .4, .15), bClap = bus(.35, .6, .3), bHat = bus(.3, .1, .04), bArp = bus(.3, .35, .5), bGlass = bus(.15, .8, .5), bTens = bus(.6, .2);
    const pumpP = G(1, bPad), pumpH = G(1, bHorn);
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;
    const vol = () => (o.volume != null ? o.volume : 1) * .6, ramp0 = (g, t, v, tc) => g.gain.setTargetAtTime(v, t, tc);
    const die = (src, ...ns) => { src.onended = () => { try { src.disconnect(); ns.forEach(n => n.disconnect()); } catch (e) { } }; };
    const sine = (f, t, d, v, dest, type) => { const x = c.createOscillator(), g = c.createGain(); x.type = type || 'sine'; x.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + d); x.connect(g); g.connect(dest); x.start(t); x.stop(t + d + .05); die(x, g); };
    const noise = (t, d, v, dest, type, f0, f1, q) => { const s2 = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s2.buffer = nb; f.type = type; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + d); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + d); s2.connect(f); f.connect(g); g.connect(dest); s2.start(t, rnd() * 1.2); s2.stop(t + d + .05); die(s2, f, g); };

    /* persistent layers */
    const live = [], osc = (type, f, d, det) => { const x = c.createOscillator(); x.type = type; x.frequency.value = f; if (det) x.detune.value = det; x.connect(d); x.start(T0); live.push(x); return x; };
    // seismic sub: a sine on the chord root (+ a quiet triangle an octave up) through a low-pass at 90-120 Hz, with a slow breath; it glides to the next root on the downbeat
    const subG = G(.0001, bSub), subLP = F('lowpass', 110, .5, subG), subO = osc('sine', mf(ROOT.Am), subLP), sub2 = osc('triangle', mf(ROOT.Am + 12), G(.5, subLP)); let subNow = ROOT.Am;
    const lfo = c.createOscillator(), lg = G(.1, subG.gain); lfo.frequency.value = 1 / (4 * bar); lfo.connect(lg); lfo.start(T0); live.push(lfo);
    // brass pad: four voices (two detuned saws each) -> high-pass 180 Hz -> a low-pass that breathes over a chord (2 bars) -> a -5 dB dip at 320 Hz -> the pump -> the pad bus
    const padOut = G(.0001, pumpP), padDip = F('peaking', 320, 1, padOut), padLP = F('lowpass', 1100, .8, padDip), padHP = F('highpass', 180, .5, padLP), padSum = G(.24, padHP); padDip.gain.value = -5;
    const padF = [], padNow = VOIC.Am.slice(); VOIC.Am.forEach(m => { padF.push(osc('sawtooth', mf(m), padSum, -7).frequency); if (!lite) padF.push(osc('sawtooth', mf(m), padSum, 7).frequency); });
    const plfo = c.createOscillator(), plg = G(550, padLP.frequency); plfo.frequency.value = 1 / (2 * bar); plfo.connect(plg); plfo.start(T0); live.push(plfo);
    // check layer: a tritone (Eb) and a minor second (Bb) over the A, audible only while the king is in check
    const tnG = G(.0001, bTens), tnLP = F('lowpass', 520, .7, tnG); osc('sawtooth', 77.78, tnLP); osc('sine', 466.16, G(.4, tnG), 4);

    /* one-shots */
    const kick = (t, v) => { const x = c.createOscillator(), g = c.createGain(); x.frequency.setValueAtTime(135, t); x.frequency.exponentialRampToValueAtTime(44, t + .17); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.42 * v, t + .003); g.gain.exponentialRampToValueAtTime(.0001, t + .26); x.connect(g); g.connect(bKick); x.start(t); x.stop(t + .32); die(x, g); };
    // the ostinato: a resonant saw, high-passed at 75 Hz (it stays out of the sub), whose low-pass snaps open and closes within the note
    const bass = (t, m, v, len) => { const b = c.createOscillator(), hp = c.createBiquadFilter(), f = c.createBiquadFilter(), g = c.createGain(); b.type = 'sawtooth'; b.frequency.value = mf(m); hp.type = 'highpass'; hp.frequency.value = 75; f.type = 'lowpass'; f.Q.value = 5; f.frequency.setValueAtTime(420 + 1000 * v, t); f.frequency.exponentialRampToValueAtTime(160, t + len);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.26 * v, t + .005); g.gain.setValueAtTime(.26 * v, t + len * .6); g.gain.exponentialRampToValueAtTime(.0001, t + len + .03); b.connect(hp); hp.connect(f); f.connect(g); g.connect(bOst); b.start(t); b.stop(t + len + .05); die(b, hp, f, g); };
    const pluck = (t, m, v) => { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'highpass'; f.frequency.value = 400; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.1 * v, t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + .26); f.connect(g); g.connect(bArp);
      [['triangle', 0], ['sine', 1200]].forEach(([ty, fo], i) => { const x = c.createOscillator(); x.type = ty; x.frequency.value = mf(m) * (i ? 2 : 1); x.connect(f); x.start(t); x.stop(t + .3); if (!i) die(x, f, g); }); };
    const clap = (t, v) => { noise(t, .2, .3 * v, bClap, 'bandpass', 1600, 1000, 1.1); noise(t + .012, .12, .2 * v, bClap, 'bandpass', 2200, 1500, 1); };
    const hat = (t, v) => noise(t, .035, .1 * v, bHat, 'highpass', 7500, 6500, .7);
    const boom = (t, v) => { noise(t, 1.1, .45 * v, bBraam, 'lowpass', 1400, 70, .8); sine(55, t, 1.3, .3 * v, bSub); sine(92, t, .5, .25 * v, bKick); };
    const clank = (t, v, f0) => { [[1, .6, .5], [2.76, .38, .3], [5.4, .22, .2]].slice(0, lite ? 2 : 3).forEach(([r, g, d]) => sine(f0 * r, t, d, g * v * .4, bClap)); };
    const riser = (t, d, v) => { const s2 = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s2.buffer = nb; f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(380, t); f.frequency.exponentialRampToValueAtTime(5200, t + d); g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + d * .96); g.gain.linearRampToValueAtTime(.0001, t + d + .02); s2.connect(f); f.connect(g); g.connect(bClap); s2.start(t, 0); s2.stop(t + d + .05); die(s2, f, g); };
    // the low-brass "braam": detuned saws + a square an octave down, the low-pass swells open and settles; a slow attack
    const braam = (t, m, dur, v) => { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(220, t); f.frequency.exponentialRampToValueAtTime(900 + 700 * v, t + .45); f.frequency.exponentialRampToValueAtTime(380, t + dur);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.34 * v, t + .16); g.gain.setValueAtTime(.34 * v, t + dur * .4); g.gain.linearRampToValueAtTime(.0001, t + dur); f.connect(g); g.connect(bBraam);
      [[m, 'sawtooth', -12], [m, 'sawtooth', 12], [m - 12, 'square', 0]].forEach(([nn, ty, de], i) => { const x = c.createOscillator(), q = c.createGain(); x.type = ty; x.frequency.value = mf(nn); x.detune.value = de; q.gain.value = i === 2 ? .5 : 1; x.connect(q); q.connect(f); x.start(t); x.stop(t + dur + .05); if (!i) die(x, f, g); }); };
    // a horn: detuned saws (+ a square an octave down) -> a low-pass that opens through the note; a long attack and release so notes overlap into each other
    const horn = (t, m, dur, v, thin) => { const f = c.createBiquadFilter(), g = c.createGain(), a = Math.min(.45, dur * .4), rel = .5; f.type = 'lowpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(380, t); f.frequency.linearRampToValueAtTime(700 + 2000 * v, t + a + .25); f.frequency.setTargetAtTime(520 + 700 * v, t + a + .3, Math.max(.3, dur * .35));
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.26 * v, t + a); g.gain.setValueAtTime(.26 * v, t + Math.max(a + .02, dur - .05)); g.gain.linearRampToValueAtTime(.0001, t + dur + rel); f.connect(g); g.connect(pumpH);
      const xs = [[mf(m), 'sawtooth', -8], [mf(m), 'sawtooth', 8]]; if (!thin) xs.push([mf(m - 12), 'square', 0]);
      xs.forEach(([fr, ty, de], i) => { const x = c.createOscillator(); x.type = ty; x.frequency.value = fr; x.detune.value = de; if (i === 2) { const q = c.createGain(); q.gain.value = .45; x.connect(q); q.connect(f); die(x, q); } else { x.connect(f); } x.start(t); x.stop(t + dur + rel + .05); if (i === 0) die(x, f, g); }); };
    const glass = (t, m, v) => { sine(mf(m), t, 1.9, .055 * v, bGlass); sine(mf(m) * 2.76, t, .5, .013 * v, bGlass); if (!lite) sine(mf(m) * 5.4, t, .25, .006 * v, bGlass); };
    const pump = (t, depth) => [pumpP, pumpH].forEach(p => { p.gain.setValueAtTime(1 - depth, t); p.gain.linearRampToValueAtTime(1, t + spb * .72); });

    /* arrangement */
    const energy = t => Math.min(1, Math.max(0, o.energy ? o.energy(t) : .3)), check = t => Math.min(1, Math.max(0, o.check ? o.check(t) : 0)), sm = (x, a, b) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
    let step = 0, alive = true; const chordAt = t => SEQ[((Math.floor((t - T0) / bar) % 16) + 16) % 16];
    function levels(E, K, t, tc) { tc = tc || .5; ramp0(subG, t, .07 + .12 * E, tc); ramp0(padOut, t, .16 + .3 * E, tc); ramp0(tnG, t, .22 * K, tc); ramp0(bOst, t, .35 + .65 * E, tc); ramp0(bHorn, t, .7 + .3 * E, tc); }
    function barStart(b, t) {
      const bi = b % 16, ph = bi % 8, E = energy(t), K = check(t), cn = SEQ[bi], prev = SEQ[(bi + 15) % 16], now = c.currentTime;
      if (cn !== prev || b === 0) {   // chord change: every pad voice glides to its place in the new voicing, arriving on the downbeat (it starts half a beat early); the sub follows the root
        const ts = Math.max(now, t - spb * .5), v = VOIC[cn]; padF.forEach((p, i) => { const k = lite ? i : i >> 1; p.cancelScheduledValues(ts); p.setValueAtTime(mf(padNow[k]), ts); p.exponentialRampToValueAtTime(mf(v[k]), t + .04); }); v.forEach((m, k) => padNow[k] = m);
        const ts2 = Math.max(now, t - .02); [[subO, 0], [sub2, 12]].forEach(([p, oc]) => { p.frequency.cancelScheduledValues(ts2); p.frequency.setValueAtTime(mf(subNow + oc), ts2); p.frequency.exponentialRampToValueAtTime(mf(ROOT[cn] + oc), t + .16); }); subNow = ROOT[cn]; }
      if (ph === 7) { padLP.frequency.setTargetAtTime(2400, t, bar * .5); riser(t + bar * .25, bar * .75, .1 + .3 * E); } else if (ph === 0) { padLP.frequency.setTargetAtTime(1100, t, .5); if (E >= .3) { braam(t, ROOT[cn] + 12, bar * 1.6, .3 + .6 * E); boom(t, .3 + .45 * E); } }
      if (bi % 2 === 0) {   // the melody: phrase A as one soft horn line in the drift, phrase B only when the energy is lifted; a fifth below from E .7
        const mi = bi >> 1, vh = sm(E, .2, .6); if (mi < 4 ? vh > .04 : E >= .5) MEL[mi].forEach(([st, m, len]) => { const tt = t + st * stp, d = len * stp * .97, v = .25 + .75 * vh; horn(tt, m, d, v); if (E >= .7) horn(tt, m - 7, d, v * .7, true); }); }
      const n = Math.max(1, Math.round((lite ? 1.5 : 2.2) * (1.1 - E) + rnd())); for (let i = 0; i < n; i++) glass(t + Math.floor(rnd() * 8) * 2 * stp, GLASS[Math.floor(rnd() * GLASS.length)], .6 + .6 * rnd());
    }
    function stepAt(n, t) {
      const s = n % 16, b = Math.floor(n / 16), E = energy(t), K = check(t); if (s === 0) barStart(b, t); const cn = SEQ[b % 16], root = ROOT[cn];
      if (s % 4 === 0) pump(t, .12 + .36 * E + .12 * K);
      if (s === 0 || s === 8 || ((s === 4 || s === 12) && (E > .32 || K > .3))) kick(t, (s ? .6 + .3 * E : 1) * (.3 + .7 * E));
      if (s === 4 || s === 12) { const v = sm(E, .15, .5) + .3 * K; if (v > .05) clap(t, v); }
      if (b % 8 === 7 && s >= 12 && E > .4) clap(t, .35 + .3 * E);   // the snare fill into the next phrase
      if (s % 4 === 2) hat(t, .35 + .5 * E); else if (s % 2 && (E > .55 || K > .35)) hat(t, .25 + .35 * E);
      if (s % 2 === 0) { const sem = OST8[s >> 1]; bass(t, root + 12 + sem, Math.min(1, .45 + .55 * E + .2 * K), spb * (s % 8 === 0 ? .46 : .3)); } else if ((s === 3 || s === 11) && E > .6) bass(t, root + 24, .35, spb * .2);
      const av = Math.max(sm(E, .4, .85), K * .5); if (av > .05) ARP.forEach(([st, vi]) => { if (st === s) pluck(t, VOIC[cn][vi] + 12, av); });
    }
    function schedule(until) { if (!alive) return; while (T0 + step * stp < until) { stepAt(step, T0 + step * stp); step++; } }
    // a big capture: braam + timpani boom, a metal hit, a rising brass chord on the current harmony, a glass sparkle cluster; it waits (at most a 16th) for the grid
    function stinger(t, w) {
      w = Math.min(1.4, Math.max(.3, w || 1)); const q = Math.ceil((t - T0) / stp) * stp + T0; if (q - t < stp * .99 && q >= t) t = q; const cn = chordAt(t), v = VOIC[cn];
      braam(t, ROOT[cn] + 12, 2.2, .55 * w); boom(t, .6 * w); clank(t, .6 * w, 500); v.forEach((m, i) => horn(t + i * .05, m + 12, 1.8, Math.min(1, .5 + .4 * w))); if (!lite) horn(t + .1, ROOT[cn] + 31, 1.6, .5 * w, true);
      for (let i = 0; i < (lite ? 3 : 5); i++) glass(t + .12 + i * stp, GLASS[2 + i % 5], 1.3 * w);
    }
    function setVolume(v) { const t = c.currentTime; trimD.gain.setTargetAtTime((v != null ? v : vol()) * .85, t, .15); trimW.gain.setTargetAtTime((v != null ? v : vol()) * .85, t, .15); }
    const duck = k2 => { const t = c.currentTime, tc = k2 < 1 ? .05 : .5; dD.gain.setTargetAtTime(k2, t, tc); dW.gain.setTargetAtTime(k2, t, tc); };
    const fade = o.fade != null ? o.fade : 3; trimD.gain.setValueAtTime(.0001, T0); trimW.gain.setValueAtTime(.0001, T0); trimD.gain.linearRampToValueAtTime(vol(), T0 + fade); trimW.gain.linearRampToValueAtTime(vol(), T0 + fade);
    subG.gain.setValueAtTime(.0001, T0); levels(energy(T0), check(T0), T0, .8);
    function dispose() {
      if (!alive) return; alive = false; const t = c.currentTime; try { trimD.gain.cancelScheduledValues(t); trimW.gain.cancelScheduledValues(t); trimD.gain.setTargetAtTime(0, t, .2); trimW.gain.setTargetAtTime(0, t, .2); } catch (e) { }
      live.forEach(x => { try { x.stop(t + 1.2); } catch (e) { } }); setTimeout(() => { all.forEach(n => { try { n.disconnect(); } catch (e) { } }); live.forEach(x => { try { x.disconnect(); } catch (e) { } }); }, 1500);
    }
    return { schedule, stinger, levels, duck, setVolume, dispose, stp, bar, chordAt, get step() { return step; }, get alive() { return alive; }, T0 };
  }
  let score = null, boost = 0; const MUSKEY = 'vg-music', MVKEY = 'vg-music-vol';
  const musicOn = () => { try { return localStorage.getItem(MUSKEY) !== 'off'; } catch (e) { return true; } };
  const musicVol = () => { try { const v = parseFloat(localStorage.getItem(MVKEY)); return isFinite(v) ? Math.min(1, Math.max(0, v)) : 1; } catch (e) { return 1; } };
  const energyNow = () => Math.min(1, .3 + .4 * Math.max(0, tens) + boost);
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
     A piece with no clip in CLIPS (the Black Pawn) simply keeps its existing SFX + badge. Long recordings are cut to their first complete statement (start / end / strike), so every line stays a one-liner.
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
    // "One can appreciate in others' words without dissecting them." (0-3.25 s). The file goes on with "So, on occasion, dissection is the only thing that will do." (4.55-7.85 s): cut, the first statement is the line
    'white:knight': [{ file: 'WhiteKnight.mp3', caps: [[0, "One can appreciate in others' words without dissecting them."]], start: 0, end: 3.45, strike: 3.3 }],
    // "See, madness, as you know, is like gravity." (0-4.9 s). The file goes on with "All it takes is a little push." (5.85-8.2 s) and a laugh (9.2-11.8 s): both cut
    'black:bishop': [{ file: 'BlackBishop.mp3', caps: [[0, 'See, madness, as you know, is like gravity.']], start: 0, end: 5.15, strike: 4.9 }],
    // "Speak of the devil, and he shall appear." Speech .9-2.35 s ("Speak of the devil,") and 3.1-4.3 s ("and he shall appear."); a "What?" (4.55-4.9 s) follows and is cut
    'white:bishop': [{ file: 'WhiteBishop.mp3', caps: [[.9, 'Speak of the devil, and he shall appear.']], start: .8, end: 4.45, strike: 4.3 }],
    // "You fight like a younger man, with nothing held back." (0-3.5 s)  "Admirable, but mistaken." (4.2-7.2 s); the last word lands on the strike
    'white:rook': [{ file: 'WhiteRook.mp3', caps: [[0, 'You fight like a younger man, with nothing held back.'], [4.2, 'Admirable, but mistaken.']], start: 0, end: 7.4, strike: 7.2 }],
    // "You wanted the animal, Colonel." (0-1.7 s)  a beat  "You got it." (3.45-4.3 s, the strike)
    'black:knight': [{ file: 'BlackKnight.mp3', caps: [[0, 'You wanted the animal, Colonel.'], [3.45, 'You got it.']], start: 0, strike: 4.3 }],
    // "From now on," (0-.75 s)  a long pause  "the world will suffer pain." (2.75-4.4 s, the strike)
    'black:rook': [{ file: 'BlackRook.mp3', caps: [[0, 'From now on,'], [2.75, 'the world will suffer pain.']], start: 0, end: 4.6, strike: 4.4 }]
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
  // (sIn below falls back to the clip's measured last word when a clip has neither strike nor end: that case used to be NaN, so the second capture of a Bishop / King / Black Queen threw in setValueAtTime and stalled)
  async function cue(A, prio = 2, want = 0) {   // want: seconds the choreography needs from the cue to its hit; a shorter line waits (a cold beat) so its last word still lands on the hit
    const key = A && (A.team + ':' + A.type), V = VOICE[key], pool = CLIPS[key], k = K(); plan = null; if (!V || !pool || !pool.length) return 0;
    if (!(mounted && AU.isOn() && voicesOn() && k && k.ctx)) { vlog('voice not played (sound / voices off)', key); return 0; }
    const now = k.ctx.currentTime;
    if (curPrio && prio < curPrio && curSrc) { vlog('skipped (a higher-priority line is playing)', key); return 0; }   // a lower priority never interrupts a playing line
    if (prio < 2 && now - lastEnd < GAP) { vlog('skipped (cooldown)', key); return 0; }
    hush(); const my = token, c = pool[pick(key, pool.length)], data = await Promise.race([loadClip(c), new Promise(r => setTimeout(() => r(null), 350))]); if (my !== token) return 0;   // a clip still undecoded after 350 ms is skipped: the capture never waits on a fetch
    if (!data) { vlog('clip unavailable', c.file); return 0; }
    const sIn = (c.strike != null ? c.strike : c.end != null ? c.end : data.e) - (c.start != null ? c.start : Math.max(0, data.s - .12)), lag = want > 0 ? Math.min(4, Math.max(c.lag || 0, want - sIn - .05)) : (c.lag || 0), r = playClip(c, data, .05 + lag); if (!r) return 0; curPrio = prio; duck(true);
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
