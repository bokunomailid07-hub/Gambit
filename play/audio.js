/* Void Gambit - physically-flavoured synthesized SFX (Web Audio). No samples; every sound is built from oscillators, filtered noise and envelopes. */
(function () {
  let ctx = null, bus = null, dry = null, noiseBuf = null, on = false, drone = null, bedOn = true;
  const LITE = !!(window.VG && window.VG.touch) || !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());   // set by mobile.js (loaded earlier)

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    // phones / the Android app: a 'balanced' output buffer instead of the smallest one, so a busy main thread or a dense bar of the Theme 2 score never underruns the audio device (crackle, then stalls)
    try { ctx = LITE ? new AC({ latencyHint: 'balanced' }) : new AC(); } catch (e) { ctx = new AC(); }
    const master = ctx.createGain(); master.gain.value = 0.7; dry = master;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    // synthetic hall: decaying stereo noise impulse = long spatial tail
    const len = Math.floor(ctx.sampleRate * 2.4), imp = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = imp.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    const conv = ctx.createConvolver(); conv.buffer = imp;
    const wet = ctx.createGain(); wet.gain.value = 0.28;
    conv.connect(wet); wet.connect(master);
    bus = ctx.createGain(); bus.connect(master); bus.connect(conv);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    return ctx;
  }

  const now = () => ctx.currentTime;
  const exp = (p, v, t) => p.exponentialRampToValueAtTime(Math.max(v, 0.0001), t);

  function tone({ type = 'sine', f0, f1, dur = 0.2, gain = 0.2, delay = 0, attack = 0.004, det = 0, filt = 0, pan = 0, vib = 0, vibHz = 7 }) {
    if (!on || !ctx) return;
    const t = now() + delay, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 && f1 !== f0) exp(o.frequency, f1, t + dur);
    if (det) o.detune.value = det;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); exp(g.gain, 0.0001, t + dur);
    let node = o;
    if (vib) { const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = vibHz; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + 0.05); }
    if (filt) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filt; o.connect(f); node = f; }
    node.connect(g);
    let out = g;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); out = p; }
    out.connect(bus); o.start(t); o.stop(t + dur + 0.05); o.onended = () => { try { out.disconnect(); if (out !== g) g.disconnect(); if (node !== o) node.disconnect(); o.disconnect(); } catch (e) { } };   // release the chain as soon as the note ends
  }

  function noise({ dur = 0.2, type = 'bandpass', f0 = 1000, f1, q = 1, gain = 0.2, delay = 0, attack = 0.002 }) {
    if (!on || !ctx) return;
    const t = now() + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1) exp(f.frequency, f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); exp(g.gain, 0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random()); s.stop(t + dur + 0.05); s.onended = () => { try { g.disconnect(); f.disconnect(); s.disconnect(); } catch (e) { } };
  }

  // continuous hum: two detuned saws (beat = throb) through a lowpass; returns a stop(fadeTime) handle
  function hum({ f = 100, dur = 1, gain = 0.1, grit = 0, sweep = 0.35, bright = 1600 }) {
    if (!on || !ctx) return () => {};
    const t = now(), g = ctx.createGain(), lp = ctx.createBiquadFilter(), a = ctx.createOscillator(), b = ctx.createOscillator();
    a.type = 'sawtooth'; b.type = 'sawtooth'; a.frequency.value = f; b.frequency.value = f * 1.012;
    lp.type = 'lowpass'; lp.Q.value = 3; lp.frequency.setValueAtTime(120, t); exp(lp.frequency, bright, t + sweep);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + 0.08);
    let node = lp;
    if (grit) { const ws = ctx.createWaveShaper(), c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * (1 + grit * 5)); } ws.curve = c; lp.connect(ws); node = ws; }
    a.connect(lp); b.connect(lp); node.connect(g); g.connect(bus);
    const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5.5 + (f % 7) * 0.2; lg.gain.value = gain * 0.25; lfo.connect(lg); lg.connect(g.gain);
    a.start(t); b.start(t); lfo.start(t);
    const stop = (fade = 0.25) => { const e = now(); g.gain.cancelScheduledValues(e); g.gain.setValueAtTime(g.gain.value, e); exp(g.gain, 0.0001, e + fade); [a, b, lfo].forEach(o => o.stop(e + fade + 0.05)); };
    setTimeout(() => stop(0.3), dur * 1000);
    return stop;
  }

  const A = {
    isOn: () => on,
    enable() {
      if (!ensure()) return false;
      if (ctx.state === 'suspended') ctx.resume();
      on = true;
      if (!drone) {
        const g = ctx.createGain(); g.gain.value = 0.0001; g.gain.linearRampToValueAtTime(bedOn ? 0.028 : 0.0001, now() + 2);
        const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), l = ctx.createOscillator(), lg = ctx.createGain();
        o1.frequency.value = 49; o2.frequency.value = 73.4; o2.detune.value = 6; l.frequency.value = 0.07; lg.gain.value = 0.012;
        l.connect(lg); lg.connect(g.gain); o1.connect(g); o2.connect(g); g.connect(bus);
        o1.start(); o2.start(); l.start(); drone = { g, o1, o2, l, lg }; if (!bedOn) lg.gain.value = 0;
      }
      return true;
    },
    // the chamber's low drone belongs to the Arcane Citadel soundscape (audio_stone.js turns it down while another theme is showing, so no Theme 1 sound bleeds into it)
    chamberBed(v) { bedOn = !!v; if (drone && ctx) { const t = now(); drone.g.gain.cancelScheduledValues(t); drone.g.gain.setTargetAtTime(bedOn ? 0.028 : 0.0001, t, 0.3); drone.lg.gain.cancelScheduledValues(t); drone.lg.gain.setTargetAtTime(bedOn ? 0.012 : 0, t, 0.3); } },
    disable() { on = false; if (drone) { try { drone.g.gain.cancelScheduledValues(now()); drone.g.gain.value = 0; drone.o1.stop(); drone.o2.stop(); drone.l.stop(); } catch (e) {} drone = null; } },

    // ---- movement ----
    boot(heavy = 1) {
      tone({ f0: 112, f1: 38, dur: 0.17, gain: 0.5 * heavy });
      noise({ type: 'lowpass', f0: 420, dur: 0.08, gain: 0.28 * heavy });
      noise({ f0: 2500, q: 9, dur: 0.14, gain: 0.1 * heavy, delay: 0.01 });
      tone({ type: 'triangle', f0: 540, f1: 470, dur: 0.18, gain: 0.04 * heavy, delay: 0.01 });
    },
    hoof(n = 4, gap = 0.11) {
      for (let i = 0; i < n; i++) {
        const d = i * gap, k = 1 - (i % 2) * 0.18;
        tone({ f0: 170 * k, f1: 66, dur: 0.1, gain: 0.34, delay: d });
        noise({ f0: 1250, q: 2, dur: 0.06, gain: 0.2, delay: d });
        noise({ type: 'highpass', f0: 3200, dur: 0.03, gain: 0.1, delay: d });
      }
    },
    hover(dur = 1, speed = 1) {
      // ducted-fan: harmonic stack of a blade-pass fundamental + air noise; pitch climbs with speed
      if (!on || !ctx) return;
      const t = now(), f0 = 62 + 26 * speed;
      [1, 2, 3, 4].forEach((h, i) => {
        const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * h * 0.8, t); o.frequency.linearRampToValueAtTime(f0 * h * 1.25, t + dur * 0.55); o.frequency.linearRampToValueAtTime(f0 * h * 0.9, t + dur);
        lp.type = 'lowpass'; lp.frequency.value = 900; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06 / (i + 1), t + 0.15); g.gain.linearRampToValueAtTime(0.06 / (i + 1), t + dur - 0.2); exp(g.gain, 0.0001, t + dur);
        o.connect(lp); lp.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
      });
      noise({ f0: 500, f1: 1600, q: 0.8, dur, gain: 0.07, attack: 0.15 });
    },
    servo() { tone({ type: 'sawtooth', f0: 280, f1: 520, dur: 0.12, gain: 0.05, filt: 1400 }); },
    clamp() { tone({ f0: 900, f1: 380, dur: 0.12, gain: 0.08 }); tone({ f0: 100, f1: 44, dur: 0.18, gain: 0.4, delay: 0.1 }); noise({ f0: 2000, q: 6, dur: 0.1, gain: 0.12, delay: 0.1 }); },
    thruster(dur = 0.5) { noise({ f0: 900, f1: 500, q: 0.7, dur, gain: 0.3, attack: 0.04 }); tone({ f0: 74, f1: 52, dur, gain: 0.2 }); },
    snort() { noise({ f0: 420, f1: 1000, q: 1.4, dur: 0.38, gain: 0.3, attack: 0.04 }); tone({ type: 'sawtooth', f0: 84, f1: 58, dur: 0.45, gain: 0.12, filt: 320, vib: 3, vibHz: 11 }); },
    growl() { tone({ type: 'sawtooth', f0: 72, f1: 52, dur: 0.8, gain: 0.2, filt: 520, vib: 6, vibHz: 9 }); noise({ f0: 720, q: 3, dur: 0.7, gain: 0.1, attack: 0.1 }); },
    land() { tone({ f0: 92, f1: 28, dur: 0.4, gain: 0.7 }); noise({ type: 'lowpass', f0: 520, f1: 120, dur: 0.34, gain: 0.4 }); noise({ f0: 2200, q: 3, dur: 0.12, gain: 0.14 }); },
    telekinesis(dur = 0.7) { tone({ f0: 55, f1: 130, dur, gain: 0.22, vib: 14, vibHz: 6 }); noise({ type: 'lowpass', f0: 200, f1: 900, dur, gain: 0.18, attack: 0.2 }); },

    // ---- arc-blade ----
    // team hum: Lumen runs cleaner/higher, Umbra deeper/grittier; King deeper & grittier than Queen
    saberOn(team, who, dur = 1.2) {
      const base = { king: 62, queen: 96, bishop: 74, knight: 82 }[who] || 80, k = team === 'white' ? 1.1 : 1;
      noise({ f0: 700, f1: 4200, q: 1.2, dur: 0.28, gain: 0.16 });
      tone({ type: 'square', f0: 1900, f1: 900, dur: 0.05, gain: 0.04 });
      return hum({ f: base * k, dur, gain: 0.1, grit: who === 'king' ? 0.9 : team === 'black' ? 0.5 : 0.1 });
    },
    swing(team, who, dur = 0.5) {
      const base = { king: 62, queen: 96, bishop: 74, knight: 82 }[who] || 80, k = team === 'white' ? 1.1 : 1;
      // Doppler pass-by: pitch rises as the blade closes on the listener, then falls as it passes
      tone({ type: 'sine', f0: base * k * 3, f1: base * k * 7, dur: dur * 0.45, gain: 0.16 });
      tone({ type: 'sine', f0: base * k * 7, f1: base * k * 2.5, dur: dur * 0.55, gain: 0.16, delay: dur * 0.45 });
      noise({ f0: 500, f1: 3000, q: 1.8, dur: dur, gain: 0.3, attack: dur * 0.35 });
    },
    saberOff() { tone({ f0: 240, f1: 40, dur: 0.4, gain: 0.12, filt: 700 }); noise({ f0: 3000, f1: 400, q: 2, dur: 0.25, gain: 0.08 }); },

    // ---- laser / energy ----
    charge(dur = 0.55) { tone({ f0: 180, f1: 2200, dur, gain: 0.16, attack: dur * 0.5, vib: 40, vibHz: 18 }); tone({ type: 'sawtooth', f0: 60, f1: 60, dur, gain: 0.06, filt: 240 }); },
    laser(i = 0) {
      const k = 1 + i * 0.07;
      tone({ type: 'sawtooth', f0: 2600 * k, f1: 260, dur: 0.17, gain: 0.2, filt: 5200 });
      tone({ type: 'sine', f0: 5200 * k, f1: 900, dur: 0.09, gain: 0.1 });
      noise({ type: 'highpass', f0: 3600, dur: 0.035, gain: 0.26 });
    },
    scan(dur = 1.0) {
      tone({ f0: 900, f1: 2400, dur: dur * 0.5, gain: 0.07, vib: 160, vibHz: 14 });
      tone({ f0: 2400, f1: 900, dur: dur * 0.5, gain: 0.07, delay: dur * 0.5, vib: 160, vibHz: 14 });
      tone({ f0: 1800, f1: 1800, dur: 0.07, gain: 0.1, delay: dur });
      tone({ f0: 2300, f1: 2300, dur: 0.1, gain: 0.1, delay: dur + 0.09 });
    },
    cannon() {
      tone({ f0: 240, f1: 38, dur: 0.55, gain: 0.55 });
      tone({ type: 'sawtooth', f0: 2000, f1: 110, dur: 0.32, gain: 0.2, filt: 4200 });
      noise({ type: 'lowpass', f0: 1400, f1: 180, dur: 0.5, gain: 0.45 });
      noise({ type: 'highpass', f0: 3000, dur: 0.06, gain: 0.3 });
    },

    // ---- impact / KO ----
    impact(kind = 'zap') {
      tone({ f0: 130, f1: 40, dur: 0.22, gain: 0.5 });
      if (kind === 'zap') { for (let i = 0; i < 7; i++) noise({ type: 'highpass', f0: 3000 + Math.random() * 3000, dur: 0.03 + Math.random() * 0.03, gain: 0.16, delay: i * 0.045 }); noise({ f0: 1500, f1: 300, q: 1, dur: 0.5, gain: 0.2 }); }
      else if (kind === 'cleave') { [1400, 2100, 3300].forEach((f, i) => tone({ f0: f, f1: f * 0.985, dur: 0.9 - i * 0.2, gain: 0.07 })); noise({ f0: 2400, q: 2, dur: 0.18, gain: 0.3 }); noise({ type: 'lowpass', f0: 600, f1: 100, dur: 0.4, gain: 0.3 }); }
      else if (kind === 'shatter') { for (let i = 0; i < 11; i++) tone({ f0: 2000 + Math.random() * 5200, f1: 1500 + Math.random() * 2000, dur: 0.14 + Math.random() * 0.34, gain: 0.05, delay: Math.random() * 0.3 }); noise({ f0: 3200, q: 0.8, dur: 0.3, gain: 0.3 }); noise({ type: 'lowpass', f0: 700, f1: 120, dur: 0.45, gain: 0.35 }); }
      else if (kind === 'dissolve') { for (let i = 0; i < 12; i++) tone({ f0: 1200 + Math.random() * 3000, f1: 300, dur: 0.06 + Math.random() * 0.06, gain: 0.05, delay: i * 0.03, type: 'square', filt: 4000 }); noise({ f0: 2500, f1: 300, q: 1, dur: 0.6, gain: 0.2 }); }
    },
    ring() { tone({ f0: 70, f1: 36, dur: 0.6, gain: 0.3 }); tone({ f0: 320, f1: 310, dur: 1.1, gain: 0.04 }); },

    // ---- the Queen's wand + thunderbolt ----
    // a bright shimmer as the wand is raised: rising glassy partials with a flutter, plus a few chime notes
    wand(dur = 1.0) {
      tone({ f0: 700, f1: 2800, dur, gain: 0.07, attack: dur * 0.6, vib: 90, vibHz: 22 }); tone({ type: 'triangle', f0: 1400, f1: 3600, dur: dur * 0.9, gain: 0.04, attack: dur * 0.5, vib: 60, vibHz: 31 });
      [1320, 1760, 2349, 2960].forEach((f, i) => tone({ f0: f, f1: f * 0.995, dur: 0.5, gain: 0.05, delay: i * dur * 0.2 }));
    },
    // a storm building overhead: a swelling low rumble, wind, and static crackle that gets denser
    thunderCharge(dur = 1.4) {
      noise({ type: 'lowpass', f0: 90, f1: 380, dur, gain: 0.34, attack: dur * 0.85 }); noise({ type: 'bandpass', f0: 500, f1: 1800, q: 0.7, dur, gain: 0.1, attack: dur * 0.9 });
      tone({ type: 'sawtooth', f0: 42, f1: 70, dur, gain: 0.12, filt: 160, attack: dur * 0.8 });
      for (let i = 0; i < 16; i++) noise({ type: 'highpass', f0: 3500 + Math.random() * 3500, dur: 0.02 + Math.random() * 0.03, gain: 0.05 + i * 0.008, delay: Math.pow(Math.random(), 0.7) * dur });
    },
    // the bolt: a sharp electric crack with a rising zap, a deep boom, then a long rolling rumble that echoes away
    thunder() {
      noise({ type: 'highpass', f0: 2500, dur: 0.09, gain: 0.7, attack: 0.001 }); noise({ type: 'bandpass', f0: 3200, f1: 800, q: 0.6, dur: 0.35, gain: 0.42 });
      tone({ type: 'sawtooth', f0: 3600, f1: 160, dur: 0.22, gain: 0.2, filt: 6000 }); tone({ f0: 120, f1: 28, dur: 0.9, gain: 0.7 });
      noise({ type: 'lowpass', f0: 900, f1: 55, dur: 2.6, gain: 0.55, attack: 0.04, delay: 0.05 }); noise({ type: 'lowpass', f0: 500, f1: 45, dur: 2.2, gain: 0.3, delay: 0.5 });
      for (let i = 0; i < 9; i++) noise({ type: 'highpass', f0: 3000 + Math.random() * 4000, dur: 0.02 + Math.random() * 0.04, gain: 0.18, delay: 0.1 + i * 0.05 });
      tone({ f0: 60, f1: 34, dur: 1.4, gain: 0.3, delay: 0.7 });
    },

    // ---- stone: a statue bursting apart, a laser-blast explosion, stone grinding on stone, the Rook's spinning dome ----
    // a heavy crack and boom, then the clatter of chunks bouncing across the slabs
    stoneShatter() {
      tone({ f0: 110, f1: 34, dur: 0.55, gain: 0.55 }); noise({ type: 'lowpass', f0: 1300, f1: 110, dur: 0.6, gain: 0.5 }); noise({ type: 'bandpass', f0: 900, f1: 300, q: 0.8, dur: 0.4, gain: 0.32 }); noise({ type: 'highpass', f0: 2600, dur: 0.07, gain: 0.35 });
      for (let i = 0; i < 12; i++) noise({ type: 'bandpass', f0: 600 + Math.random() * 2200, q: 3.5, dur: 0.05 + Math.random() * 0.04, gain: 0.1 + Math.random() * 0.08, delay: 0.12 + i * 0.065 + Math.random() * 0.04 });
    },
    // a fireball: a flat crack, a deep boom and a long burning roar
    explosion() {
      noise({ type: 'highpass', f0: 2200, dur: 0.12, gain: 0.55, attack: 0.001 }); tone({ f0: 150, f1: 28, dur: 1.1, gain: 0.8 }); noise({ type: 'lowpass', f0: 2400, f1: 60, dur: 1.9, gain: 0.7, attack: 0.01 });
      noise({ type: 'lowpass', f0: 320, f1: 40, dur: 2.2, gain: 0.35, delay: 0.25 }); for (let i = 0; i < 10; i++) noise({ type: 'bandpass', f0: 500 + Math.random() * 2500, q: 2.5, dur: 0.06, gain: 0.12, delay: 0.2 + i * 0.09 + Math.random() * 0.05 });
    },
    // stone grinding on stone: a low scrape with a slow rise and fall
    stoneScrape(dur = 0.8) { noise({ type: 'bandpass', f0: 240, f1: 110, q: 2, dur, gain: 0.24, attack: dur * 0.35 }); tone({ type: 'sawtooth', f0: 58, f1: 46, dur, gain: 0.08, filt: 220, attack: dur * 0.4 }); noise({ type: 'lowpass', f0: 500, f1: 120, dur, gain: 0.16, attack: dur * 0.3 }); },
    // a sustained eye-laser: a throbbing electric hum, a hiss and crackle for as long as the beam is held
    meltBeam(dur = 2.0) {
      tone({ type: 'sawtooth', f0: 96, f1: 132, dur, gain: 0.11, filt: 900, vib: 14, vibHz: 7, attack: 0.15 }); tone({ type: 'square', f0: 1700, f1: 2300, dur, gain: 0.035, filt: 3200, vib: 140, vibHz: 20, attack: 0.1 });
      noise({ type: 'bandpass', f0: 3200, f1: 2400, q: 0.7, dur, gain: 0.12, attack: 0.3 }); for (let i = 0; i < Math.floor(dur * 14); i++) noise({ type: 'highpass', f0: 4000 + Math.random() * 3000, dur: 0.02 + Math.random() * 0.03, gain: 0.07, delay: Math.random() * dur });
    },
    // stone turning to slag: a wet sizzle with bubbling pops and a low groan
    melt(dur = 2.2) {
      noise({ type: 'highpass', f0: 3600, f1: 2000, dur, gain: 0.13, attack: 0.2 }); noise({ type: 'lowpass', f0: 700, f1: 120, dur, gain: 0.2, attack: 0.3 }); tone({ type: 'sawtooth', f0: 70, f1: 38, dur, gain: 0.07, filt: 180, attack: dur * 0.4 });
      for (let i = 0; i < Math.floor(dur * 7); i++) tone({ f0: 120 + Math.random() * 160, f1: 260 + Math.random() * 200, dur: 0.07 + Math.random() * 0.06, gain: 0.07, delay: 0.1 + Math.random() * (dur - 0.2) });
    },
    // a small stone chunk bouncing: a dry tick with a low knock (vol 0..1)
    stoneTick(v = 1) { noise({ type: 'bandpass', f0: 700 + Math.random() * 1500, q: 3, dur: 0.05, gain: 0.12 * v }); tone({ f0: 160 + Math.random() * 80, f1: 70, dur: 0.07, gain: 0.1 * v }); },
    // a figure coming to rest: a soft stone thud as the weight settles
    settle() { tone({ f0: 95, f1: 42, dur: 0.22, gain: 0.28 }); noise({ type: 'lowpass', f0: 420, f1: 90, dur: 0.25, gain: 0.2 }); },
    // the dome unit spinning up and sweeping its eye: a rising whirr with a flutter
    whirr(dur = 1.5) { tone({ type: 'sawtooth', f0: 170, f1: 520, dur, gain: 0.05, filt: 1500, vib: 30, vibHz: 9, attack: dur * 0.3 }); tone({ f0: 880, f1: 1500, dur, gain: 0.03, vib: 80, vibHz: 14, attack: dur * 0.4 }); noise({ type: 'bandpass', f0: 1200, f1: 2400, q: 1.2, dur, gain: 0.05, attack: dur * 0.4 }); }
  };

  window.VG = window.VG || {};
  VG.audio = A;
  A._k = { tone, noise, now, exp, ensure, get ctx() { return ctx; }, get bus() { return bus; }, get dry() { return dry; }, lite: LITE, get noiseBuf() { return noiseBuf; } };   // building blocks for theme sound sets (audio_western.js)
})();
