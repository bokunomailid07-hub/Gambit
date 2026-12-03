/* Void Gambit - Theme 1 (Arcane Citadel) ambient soundscape, synthesized with Web Audio (no samples). Built on the building blocks exported by audio.js (VG.audio._k).
   Three layers under the capture SFX, all behind one ducking gain (the big capture sounds push it down softly and it swells back):
     1. THE SCORE ("Citadel Vigil"): a slow, mystical D-dorian / D-minor cycle at 55 BPM that never loops audibly - low chamber strings (cello + viola + a high violin), a breathy "ah" choir pad,
        a harp arpeggio under every chord, a celesta motif with random twinkles, and a deep tolling chamber bell at the top of each eight-bar cycle. Notes are queued 2.2 s ahead on the audio clock.
     2. THE TORCH FIRE: a warm low flame bed with a soft hiss that breathes, wood-crackle clusters and the occasional ember pop, panned around the board where the stone torches and braziers stand.
     3. DISTANT THUNDER: now and then (every 16-38 s) a low, rolling rumble made of several overlapping swells, kept well under the score.
   It starts only while the sound is ON and Theme 1 is showing (and the page is visible), and it is gone - silent within a fraction of a second - the moment Theme 2 or mute takes over; Theme 2 only
   starts after this soundscape has faded out, so the two never overlap. Theme 2 has its own wind + whistle score in audio_western.js. */
(function () {
  const VG = window.VG, AU = VG.audio, rnd = (a, b) => a + Math.random() * (b - a), K = () => AU._k;
  const mf = m => 440 * Math.pow(2, (m - 69) / 12);
  const S = { on: false, out: null, duck: null, mus: null, fire: null, thun: null, bed: null, nodes: [], tick: 0, dt: 0, t: 0, bar: 0, cycle: 0, nextThunder: 0, nextPop: 0, hold: 0, last: 0 };
  const BPM = 55, SPB = 60 / BPM, BAR = 4 * SPB;

  const pan = (c, d, p) => { if (!c.createStereoPanner) return d; const n = c.createStereoPanner(); n.pan.value = p; n.connect(d); return n; };
  const env = (c, dest, t, a, peak, hold, r) => { const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.setValueAtTime(peak, t + a + hold); g.gain.setTargetAtTime(.0001, t + a + hold, r / 3); g.connect(dest); return g; };

  /* ---------------- score voices ---------------- */
  // low / mid chamber strings: two detuned saws, a slow bow swell, a warm low-pass and a faint vibrato
  function strings(c, dest, t, midi, dur, g = .05, bright = 900, p = 0) {
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = bright; lp.Q.value = .4;
    const e = env(c, pan(c, dest, p), t, 1.5, g, Math.max(0, dur - 1.5), 1.8); lp.connect(e);
    const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = rnd(4.6, 5.4); vg.gain.value = 4; v.connect(vg);
    [-7, 7].forEach(dc => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mf(midi); o.detune.value = dc; vg.connect(o.detune); o.connect(lp); o.start(t); o.stop(t + dur + 2.2); });
    v.start(t); v.stop(t + dur + 2.2);
  }
  // choir pad: a few saws through two vowel formants ("ah") with a breath of noise, a very slow swell
  function choir(c, dest, t, midis, dur, g = .03, p = 0) {
    const k = K(), e = env(c, pan(c, dest, p), t, 2.4, g, Math.max(0, dur - 2.4), 2.4), mix = c.createGain(); mix.gain.value = 1 / Math.max(1, midis.length);
    [[680, 5], [1090, 6], [2450, 8]].forEach(([f, q], i) => { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const bg = c.createGain(); bg.gain.value = [1, .6, .18][i]; mix.connect(b); b.connect(bg); bg.connect(e); });
    const v = c.createOscillator(), vg = c.createGain(); v.frequency.value = rnd(4.8, 5.6); vg.gain.value = 6; v.connect(vg); v.start(t); v.stop(t + dur + 2.6);
    midis.forEach(m => { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mf(m); o.detune.value = rnd(-8, 8); vg.connect(o.detune); o.connect(mix); o.start(t); o.stop(t + dur + 2.6); });
    if (k.noiseBuf) { const s = c.createBufferSource(), nb = c.createBiquadFilter(), ng = c.createGain(); s.buffer = k.noiseBuf; s.loop = true; nb.type = 'bandpass'; nb.frequency.value = 1400; nb.Q.value = .8; ng.gain.value = .12; s.connect(nb); nb.connect(ng); ng.connect(mix); s.start(t, Math.random()); s.stop(t + dur + 2.6); }
  }
  // harp: a bright plucked string - a triangle with two soft upper partials, quick attack, a long ringing decay
  function harp(c, dest, t, midi, vel = 1, p = 0) {
    const f = mf(midi), dec = Math.max(.7, 2.4 - (midi - 48) * .03), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4800; const g = c.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.055 * vel, t + .004); g.gain.setTargetAtTime(.0001, t + .01, dec / 5);
    [[1, 'triangle', 1], [2, 'sine', .32], [3, 'sine', .1]].forEach(([h, ty, a]) => { const o = c.createOscillator(), og = c.createGain(); o.type = ty; o.frequency.value = f * h; og.gain.value = a; o.connect(og); og.connect(lp); o.start(t); o.stop(t + dec + .3); });
    lp.connect(g); g.connect(pan(c, dest, p));
  }
  // celesta: a glassy bell - a sine with a short bright 4x partial and a faint inharmonic shimmer
  function celesta(c, dest, t, midi, vel = 1, p = 0) {
    const f = mf(midi), o = pan(c, dest, p);
    [[1, 1.5, .05], [4, .35, .014], [5.4, .18, .006]].forEach(([h, dec, a]) => { const x = c.createOscillator(), g = c.createGain(); x.type = 'sine'; x.frequency.value = f * h; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(a * vel, t + .003); g.gain.setTargetAtTime(.0001, t + .006, dec / 4.5); x.connect(g); g.connect(o); x.start(t); x.stop(t + dec + .4); });
  }
  // the chamber bell: a deep tolling strike with inharmonic partials and a long decay
  function bell(c, dest, t, midi, vel = 1) {
    const f = mf(midi);
    [[1, 6, .045], [2.01, 4, .02], [2.76, 3, .012], [4.07, 2, .007], [5.4, 1.4, .004]].forEach(([h, dec, a]) => { const x = c.createOscillator(), g = c.createGain(); x.type = 'sine'; x.frequency.value = f * h; g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(a * vel, t + .008); g.gain.setTargetAtTime(.0001, t + .02, dec / 4.5); x.connect(g); g.connect(dest); x.start(t); x.stop(t + dec + .6); });
  }

  /* ---------------- the cycle: Dm | Bb | Gm | A | Dm | F | Bb | A ---------------- */
  const CH = [
    { r: 38, t: [53, 57, 60, 64] }, { r: 34, t: [50, 53, 57, 62] }, { r: 43, t: [50, 55, 58, 62] }, { r: 33, t: [49, 52, 57, 61] },
    { r: 38, t: [53, 57, 60, 64] }, { r: 41, t: [48, 53, 57, 60] }, { r: 34, t: [50, 53, 57, 62] }, { r: 33, t: [49, 52, 57, 61] }];
  const MOTIF = [[[0, 81], [1, 86], [2, 84], [3, 81]], [[0, 82], [1.5, 81], [2, 77]], [[0, 79], [1, 82], [2, 86], [3, 82]], [[0, 85], [1, 81], [2, 76]],
    [[0, 81], [1, 86], [2, 89], [3, 86]], [[0, 84], [1, 81], [2, 77], [3, 81]], [[0, 82], [1, 86], [2, 89], [3, 86]], [[0, 88], [1, 85], [2, 81]]];
  const ARP = [[0, 1, 2, 3, 4, 5, 6, 7], [0, 2, 1, 3, 2, 4, 3, 5], [0, 1, 2, 1, 3, 2, 4, 3], [0, 3, 1, 4, 2, 5, 3, 6]];
  function schedBar(c, t0) {
    const b = S.bar, cy = S.cycle, ch = CH[b], mus = S.mus, sparse = cy % 4 === 3;
    if (b % 2 === 0) {   // strings and choir are held for two bars: cello on the root, viola on the inner voices, a violin that comes and goes
      const dur = 2 * BAR + .4;
      strings(c, mus, t0, ch.r, dur, .052, 620, -.2); strings(c, mus, t0 + .1, ch.t[1], dur, .026, 1050, .25); strings(c, mus, t0 + .2, ch.t[2], dur, .022, 1150, -.3);
      if (cy % 3 !== 1) strings(c, mus, t0 + .5, ch.t[3] + 12, dur - .5, .014, 1700, .4);
      if ((b === 0 || b === 4) && cy % 3 !== 2) choir(c, mus, t0, [ch.t[0] + 12, ch.t[1] + 12, ch.t[2] + 12], dur, .03, 0);
    }
    if (b === 0) bell(c, mus, t0, 50, cy % 2 ? .7 : 1);   // the tolling bell at the top of the cycle
    // harp: eight eighth notes of the chord, in one of four shapes, a little loose
    const notes = ch.t.concat(ch.t.map(x => x + 12)), pat = ARP[(b + cy) % ARP.length];
    pat.forEach((ix, i) => { if (sparse && i % 2) return; if (Math.random() < .1) return; harp(c, mus, t0 + i * SPB / 2 + rnd(0, .015), notes[ix], i === 0 ? 1.1 : (.62 + .3 * Math.random()), -.5 + i / 7); });
    // celesta: the motif on the full cycles, a thinner echo of it on the others, plus the odd twinkle
    const line = MOTIF[b]; line.forEach(([beat, m], i) => { if (cy % 2 && i % 2) return; celesta(c, mus, t0 + beat * SPB + rnd(0, .02), m - (cy % 2 ? 12 : 0), cy % 2 ? .6 : 1, .3 - i * .1); });
    if (Math.random() < .5) { let m = ch.t[3] + 36, tt = t0 + rnd(2, 3.2); for (let i = 0; i < 3; i++) { celesta(c, mus, tt, m, .35, rnd(-.6, .6)); m -= [2, 3, 2][i]; tt += rnd(.09, .16); } }
    S.bar = (b + 1) % 8; if (S.bar === 0) S.cycle++;
  }

  /* ---------------- the torch fire ---------------- */
  function click(c, dest, t, p) {   // a single wood crackle: a few ms of bright noise
    const k = K(), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), d = rnd(.004, .026); s.buffer = k.noiseBuf; f.type = 'bandpass'; f.frequency.value = rnd(1600, 7200); f.Q.value = rnd(1, 4);
    const a = .018 + .075 * Math.pow(Math.random(), 2.2); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(a, t + .0008); g.gain.setTargetAtTime(.0001, t + .001, d / 3);
    s.connect(f); f.connect(g); g.connect(pan(c, dest, p)); s.start(t, rnd(0, 1.8), d + .05);
  }
  function emberPop(c, dest, t, p) {   // a soft knock of a burning log shifting, with a few sparks
    const k = K(), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain(), pp = pan(c, dest, p);
    s.buffer = k.noiseBuf; f.type = 'lowpass'; f.frequency.value = rnd(900, 1500); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(.07, t + .002); g.gain.setTargetAtTime(.0001, t + .004, .018); s.connect(f); f.connect(g); g.connect(pp); s.start(t, rnd(0, 1.8), .2);
    o.type = 'sine'; o.frequency.setValueAtTime(rnd(170, 240), t); o.frequency.exponentialRampToValueAtTime(90, t + .08); og.gain.setValueAtTime(.0001, t); og.gain.linearRampToValueAtTime(.05, t + .003); og.gain.setTargetAtTime(.0001, t + .005, .025); o.connect(og); og.connect(pp); o.start(t); o.stop(t + .3);
    for (let i = 0; i < 3; i++) click(c, dest, t + .01 + i * rnd(.015, .05), p + rnd(-.2, .2));
  }
  function thunder(c, dest, t) {   // distant rolling thunder: noise through a falling low-pass under several overlapping swells, with a sub-bass underlay
    const k = K(), dur = rnd(5.5, 8.5), A = rnd(.07, .11), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), o = c.createOscillator(), og = c.createGain(), f2 = c.createBiquadFilter(), s2 = c.createBufferSource(), g2 = c.createGain();
    s.buffer = k.noiseBuf; s.loop = true; f.type = 'lowpass'; f.Q.value = .8; f.frequency.setValueAtTime(rnd(230, 330), t); f.frequency.exponentialRampToValueAtTime(70, t + dur);
    s2.buffer = k.noiseBuf; s2.loop = true; f2.type = 'bandpass'; f2.frequency.value = rnd(95, 130); f2.Q.value = 1.2;
    const lobes = [], n = 3 + Math.floor(Math.random() * 3); let tt = rnd(.1, .5); for (let i = 0; i < n; i++) { lobes.push([tt, A * Math.pow(.72, i) * rnd(.75, 1.1)]); tt += rnd(.8, 1.7); }
    [g, og, g2].forEach((x, ix) => { const sc = [1, .55, .6][ix]; x.gain.setValueAtTime(.0001, t); lobes.forEach(([lt, la], i) => { x.gain.linearRampToValueAtTime(la * sc, t + lt + rnd(.35, .8)); x.gain.linearRampToValueAtTime(la * sc * .4, t + lt + rnd(1.1, 1.8)); }); x.gain.setTargetAtTime(.0001, t + tt, dur / 6); });
    o.type = 'sine'; o.frequency.setValueAtTime(rnd(44, 56), t); o.frequency.exponentialRampToValueAtTime(34, t + dur);
    s.connect(f); f.connect(g); g.connect(dest); o.connect(og); og.connect(dest); s2.connect(f2); f2.connect(g2); g2.connect(dest);
    const end = t + tt + dur; s.start(t, Math.random()); s2.start(t, Math.random()); o.start(t); [s, s2, o].forEach(x => x.stop(end + 1));
  }

  /* ---------------- start / tick / stop ---------------- */
  function start() {
    const k = K(), c = k && k.ctx; if (!c || !k.bus || !k.noiseBuf || S.on) return; S.on = true;
    const t = c.currentTime, out = c.createGain(); out.gain.value = 0; out.gain.setTargetAtTime(1, t, 1.3);
    const duck = c.createGain(); duck.gain.value = 1; out.connect(duck); duck.connect(k.bus); S.out = out; S.duck = duck;
    const mk = (v) => { const g = c.createGain(); g.gain.value = v; g.connect(out); return g; };
    S.mus = mk(.8); S.fire = mk(1); S.thun = mk(1);
    // the flame bed (a warm low roar) and its soft hiss; both breathe in the tick
    const bed = (f, q, type) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = k.noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(S.fire); s.start(t, Math.random() * 1.5); return { s, g }; };
    S.bed = { lo: bed(380, .5, 'lowpass'), hiss: bed(2100, .7, 'bandpass') }; S.nodes = [S.bed.lo.s, S.bed.hiss.s];
    S.t = t + .6; S.bar = 0; S.cycle = 0; S.nextThunder = t + rnd(7, 13); S.nextPop = t + rnd(1, 3);
    S.tick = setInterval(tick, 120);
  }
  function tick() {
    const k = K(), c = k && k.ctx; if (!S.on || !c || !S.bed) return; const t = c.currentTime, w = t * .7;
    S.bed.lo.g.gain.setTargetAtTime(.05 + .02 * Math.sin(w) + .014 * Math.sin(w * 2.9 + 1) + .01 * Math.random(), t, .25); S.bed.hiss.g.gain.setTargetAtTime(.009 + .005 * Math.random(), t, .2);
    if (Math.random() < .62) { const n = 1 + (Math.random() < .35 ? 1 : 0) + (Math.random() < .1 ? 1 : 0); for (let i = 0; i < n; i++) click(c, S.fire, t + .02 + i * rnd(.01, .06), rnd(-.85, .85)); }   // wood crackle clusters
    if (t > S.nextPop) { emberPop(c, S.fire, t + .03, rnd(-.9, .9)); S.nextPop = t + rnd(1.2, 4.2); }
    if (t > S.nextThunder) { thunder(c, S.thun, t + .1); S.nextThunder = t + rnd(16, 38); }
    if (S.t < t - .2) S.t = t + .1;   // (resumed after a stall: restart the bar grid)
    while (S.t < t + 2.2) { schedBar(c, S.t); S.t += BAR; }   // look-ahead scheduler
  }
  function stop(quick) {
    if (!S.on) return; S.on = false; clearInterval(S.tick); clearTimeout(S.dt); const k = K(), c = k && k.ctx, out = S.out, nodes = S.nodes; S.out = S.duck = S.mus = S.fire = S.thun = S.bed = null; S.nodes = [];
    if (!c || !out) return; const t = c.currentTime; try { out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, quick ? .05 : .2); } catch (e) { }
    setTimeout(() => { try { nodes.forEach(s => s.stop()); out.disconnect(); } catch (e) { } }, 1500);
  }
  function duck(depth = .5, hold = 1.2) {
    if (!S.on || !S.duck) return; const k = K(), c = k && k.ctx; if (!c) return; const t = c.currentTime, g = S.duck.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, .04); clearTimeout(S.dt); S.dt = setTimeout(() => { if (S.on && S.duck) { const tt = c.currentTime; S.duck.gain.cancelScheduledValues(tt); S.duck.gain.setTargetAtTime(1, tt, .7); } }, Math.max(.2, hold) * 1000);
  }
  // the capture sounds push the soundscape down softly
  const BIG = { cannon: .45, impact: .5, thunder: .4, stoneShatter: .45, explosion: .35, laser: .55, meltBeam: .55, melt: .6, thunderCharge: .55, charge: .6, telekinesis: .6, wand: .6, swing: .6, saberOn: .6, scan: .65, ring: .6 };
  Object.keys(BIG).forEach(n => { const f = AU[n]; if (typeof f === 'function') AU[n] = function () { duck(BIG[n], n === 'thunder' || n === 'stoneShatter' || n === 'explosion' ? 1.8 : 1.2); return f.apply(this, arguments); }; });

  let swAt = 0;   // when the theme last changed (Theme 2 gets a clear gap before this starts again, and vice versa)
  const theme = () => document.documentElement.getAttribute('data-vg-theme') || 'stone';
  const want = () => AU.isOn() && theme() === 'stone' && !document.hidden && performance.now() - swAt > 900 && !(VG.ambience && VG.ambience.on);
  setInterval(() => { const w = want(); if (w && !S.on) start(); else if (!w && S.on && (theme() !== 'stone' || !AU.isOn() || document.hidden)) stop(); if (AU.chamberBed) AU.chamberBed(theme() === 'stone'); }, 400);
  document.addEventListener('vg-theme', e => { swAt = performance.now(); if (e.detail !== 'stone') stop(true); if (AU.chamberBed) AU.chamberBed(e.detail === 'stone'); });
  VG.ambienceS = { get on() { return S.on; }, start, stop, duck, state: S, BPM, BAR };
})();
