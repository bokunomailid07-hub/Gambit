/* Void Gambit - Theme 2 (Western Sunset) sound set, synthesized with Web Audio (no samples). Built on the building blocks exported by audio.js (VG.audio._k).
   Gunshots are layered the way a real report is: a sharp ballistic crack, a body of muzzle blast, a low thump, a canyon slap-back echo and the small mechanical sounds around it
   (hammer click, shotgun pump, ejected casings). Blades are air-cutting whooshes shaped by blade length, a ringing katana "shing", a thin rapier swish. Kills are all-ages:
   bright chimes and a shimmering sparkle tail with a crisp impact thud, never a squelch. */
(function () {
  const VG = window.VG, AU = VG.audio, rnd = (a, b) => a + Math.random() * (b - a);
  const K = () => AU._k, tone = o => K().tone(o), noise = o => K().noise(o);
  const N = (f0, f1, dur, gain, type = 'bandpass', q = 1, delay = 0, attack = .002) => noise({ type, f0, f1, dur, gain, q, delay, attack });
  const Tn = (f0, f1, dur, gain, type = 'sine', delay = 0, attack = .003, o = {}) => tone(Object.assign({ type, f0, f1, dur, gain, delay, attack }, o));

  const W = VG.audioW = {
    /* ---- gunfire ---- */
    // snap of the hammer before the shot
    click(d = 0) { Tn(2600, 1900, .018, .05, 'square', d, .001, { filt: 5000 }); N(3500, 2500, .02, .05, 'bandpass', 3, d); },
    // revolver / pistol: crack + body + thump + canyon slap-back. v = loudness, pitch = size of the gun
    revolver(v = 1, pitch = 1, d = 0) {
      N(5200, 2400, .018, .55 * v, 'highpass', .7, d, .0008);                 // supersonic crack
      N(2200 * pitch, 520 * pitch, .16, .42 * v, 'bandpass', .8, d, .001);   // muzzle blast body
      N(900 * pitch, 140, .3, .3 * v, 'lowpass', .7, d + .004, .002);         // boom
      Tn(150 * pitch, 48, .17, .5 * v, 'sine', d, .002);                       // chest thump
      N(2000 * pitch, 400, .22, .13 * v, 'bandpass', .8, d + .11, .004);      // slap-back off the canyon wall
      N(1400 * pitch, 300, .3, .07 * v, 'bandpass', .8, d + .27, .006);
      Tn(3300, 3000, .06, .035, 'sine', d + rnd(.28, .42), .001); Tn(4300, 3900, .05, .025, 'sine', d + rnd(.4, .55), .001);   // brass casing on the boards
    },
    // double-action revolver burst helper: n shots, gap seconds
    revolverBurst(n = 4, gap = .11, v = 1, pitch = 1) { for (let i = 0; i < n; i++) { W.revolver(v * (.9 + .1 * (i % 2)), pitch * (i % 2 ? 1.06 : 1), i * gap); } },
    // carbine / rifle: tighter, higher crack, longer ring
    carbine(v = 1, d = 0) {
      N(6000, 2800, .016, .6 * v, 'highpass', .7, d, .0007); N(3000, 700, .2, .38 * v, 'bandpass', .8, d, .001); N(700, 120, .4, .26 * v, 'lowpass', .7, d + .004);
      Tn(120, 40, .2, .42 * v, 'sine', d, .002); N(2600, 500, .5, .1 * v, 'bandpass', .8, d + .14, .01); N(1500, 300, .6, .06 * v, 'bandpass', .8, d + .33, .01);
      Tn(3600, 3200, .07, .04, 'sine', d + .38, .001);
      W.bolt(.55 * (v > .5 ? 1 : 0), d + .5);
    },
    // rifle bolt: two small metallic clacks
    bolt(v = 1, d = 0) { if (!v) return; N(2200, 1500, .03, .08 * v, 'bandpass', 4, d); N(1500, 900, .035, .07 * v, 'bandpass', 4, d + .13); Tn(1900, 1600, .03, .03 * v, 'square', d + .13, .001, { filt: 3000 }); },
    // 12-gauge: huge boom, then the pump
    shotgun(v = 1, d = 0) {
      N(4200, 1500, .025, .75 * v, 'highpass', .6, d, .0008); N(1400, 260, .3, .55 * v, 'bandpass', .7, d, .001); N(600, 70, .55, .5 * v, 'lowpass', .7, d + .004, .002);
      Tn(95, 32, .32, .75 * v, 'sine', d, .002); Tn(160, 60, .18, .3 * v, 'sine', d, .002); N(1500, 250, .35, .16 * v, 'bandpass', .8, d + .13, .006); N(900, 200, .5, .1 * v, 'bandpass', .8, d + .32, .01);
      W.pump(d + .62);
    },
    pump(d = 0) { N(1900, 1200, .05, .13, 'bandpass', 5, d); Tn(1300, 900, .05, .05, 'square', d, .001, { filt: 2200 }); N(1200, 700, .06, .12, 'bandpass', 5, d + .17); Tn(2100, 1700, .05, .05, 'square', d + .17, .001, { filt: 2800 }); Tn(3000, 2700, .06, .03, 'sine', d + .38, .001); },
    // gadget wrist-blaster: snappy pop with a short zip
    blaster(v = 1, d = 0) { Tn(1250, 220, .09, .22 * v, 'triangle', d, .001); Tn(2600, 600, .05, .1 * v, 'square', d, .001, { filt: 4000 }); N(3600, 1500, .05, .16 * v, 'bandpass', 2, d, .001); Tn(90, 55, .06, .15 * v, 'sine', d); },
    blasterBurst(n = 5, gap = .075, v = 1) { for (let i = 0; i < n; i++) W.blaster(v * (.85 + Math.random() * .2), i * gap); },
    // launcher: thoomp, then a rising whoosh as the rocket flies
    launch(d = 0, flight = .55) {
      Tn(110, 40, .26, .55, 'sine', d, .002); N(900, 120, .3, .35, 'lowpass', .7, d, .002); N(3000, 800, .05, .25, 'highpass', .7, d, .001);
      N(500, 2600, flight, .2, 'bandpass', 1.4, d + .06, flight * .5); Tn(240, 520, flight, .05, 'sawtooth', d + .06, flight * .4, { filt: 1400 });
    },
    // rocket blast: roar + low thump + bright sparkle chime on top (all-ages)
    blast(v = 1, d = 0) {
      N(1800, 70, 1.0, .6 * v, 'lowpass', .7, d, .003); N(300, 40, 1.1, .5 * v, 'lowpass', .7, d + .01); Tn(70, 28, .8, .75 * v, 'sine', d, .003); N(5000, 2400, .06, .35 * v, 'highpass', .7, d, .001);
      W.chime(1.2 * v, d + .05, 4); N(2500, 700, .7, .1 * v, 'bandpass', .8, d + .25, .02);
    },
    /* ---- blades ---- */
    // air cut: len 0 short dagger .. 1 long katana; fast = sharper
    whoosh(len = .5, v = 1, d = 0) { const dur = .14 + len * .2; N(500 + 400 * (1 - len), 2300 + 1600 * (1 - len), dur, .26 * v, 'bandpass', 1.1, d, dur * .45); N(1800, 4200, dur * .8, .08 * v, 'highpass', .7, d + dur * .1, dur * .4); },
    // rapier: thin high swish
    swish(v = 1, d = 0) { N(1800, 5200, .13, .2 * v, 'bandpass', 2.2, d, .05); Tn(2900, 3400, .12, .015 * v, 'sine', d, .05); },
    // katana leaving the saya: scrape + ringing "shing"
    shing(v = 1, d = 0) {
      N(2600, 7800, .3, .24 * v, 'highpass', .8, d, .02); N(4000, 6000, .3, .14 * v, 'bandpass', 5, d + .02, .03);
      [3150, 4720, 6260, 7480].forEach((f, i) => Tn(f, f * .995, .55 - i * .07, .07 * v / (1 + i * .5), 'sine', d + .05, .004));
    },
    // sheathing: soft scrape + click
    sheath(v = 1, d = 0) { N(1800, 900, .22, .1 * v, 'bandpass', 3, d, .06); N(1600, 1100, .04, .12 * v, 'bandpass', 5, d + .24); Tn(1500, 1200, .04, .05 * v, 'square', d + .24, .001, { filt: 2400 }); },
    // blade meets target: crisp thud + short ring (not a squelch)
    cut(v = 1, d = 0) { Tn(190, 70, .12, .45 * v, 'sine', d, .002); N(3400, 1500, .06, .25 * v, 'bandpass', 2, d, .001); Tn(3600, 3500, .25, .05 * v, 'sine', d, .002); N(900, 200, .12, .2 * v, 'lowpass', .8, d); },
    thrust(v = 1, d = 0) { N(1200, 3200, .09, .2 * v, 'bandpass', 1.6, d, .04); W.cut(.8 * v, d + .08); },
    /* ---- sparkle kill: bright chime arpeggio + shimmering decay ---- */
    chime(v = 1, d = 0, n = 5) {
      const notes = [1046.5, 1318.5, 1568, 2093, 2637, 3136]; for (let i = 0; i < n; i++) { const f = notes[i % notes.length] * (i > 5 ? 2 : 1), t = d + i * .055; Tn(f, f, .9 - i * .06, .09 * v, 'sine', t, .003); Tn(f * 2.76, f * 2.76, .35, .03 * v, 'sine', t, .002); Tn(f * 1.5, f * 1.5, .5, .025 * v, 'triangle', t, .004); }
      N(6000, 9000, .9, .05 * v, 'highpass', .6, d + .1, .05);
    },
    sparkle(v = 1, d = 0) { for (let i = 0; i < 10; i++) { const f = rnd(2600, 6800); Tn(f, f * rnd(.98, 1.04), rnd(.12, .3), rnd(.018, .035) * v, 'sine', d + i * rnd(.04, .09), .002); } N(7000, 10000, .8, .04 * v, 'highpass', .6, d, .05); },
    knock(v = 1, d = 0) { Tn(140, 55, .14, .4 * v, 'sine', d, .002); N(500, 150, .1, .22 * v, 'lowpass', .8, d); },   // victim staggers
    /* ---- movement ---- */
    // a boot on sunbaked boards: dull thud + a pinch of sand. weight 0.6 light .. 1.4 heavy
    step(weight = 1, d = 0) { const w = weight, j = rnd(.9, 1.12); Tn(95 * j, 52, .09, .13 * w, 'sine', d, .002); N(520 * j, 160, .09, .15 * w, 'lowpass', .8, d, .002); N(2300 * j, 1500, .06, .028 * w, 'bandpass', 1.2, d + .005); },
    spur(v = 1, d = 0) { Tn(4300, 4200, .08, .03 * v, 'sine', d, .001); Tn(3500, 3400, .1, .025 * v, 'sine', d + .03, .001); },
    flash(v = 1, d = 0) { N(300, 3000, .22, .22 * v, 'bandpass', 1.2, d, .02); N(3000, 800, .2, .1 * v, 'bandpass', 1.2, d + .1, .01); },   // flash-step whoosh
    draw(v = 1, d = 0) { N(900, 2200, .12, .12 * v, 'bandpass', 2, d, .04); Tn(2200, 1700, .04, .04 * v, 'square', d + .1, .001, { filt: 3000 }); },        // leather holster slap
    land(v = 1, d = 0) { Tn(80, 38, .22, .5 * v, 'sine', d, .002); N(600, 120, .22, .3 * v, 'lowpass', .8, d); N(2200, 1000, .12, .06 * v, 'bandpass', 1, d + .01); },

    /* ---- Hooded Elf Archer (white pawn): recurve bow ---- */
    // the bow flexing as the string comes back: a slow wooden creak under a taut hiss
    bowDraw(len = .4, v = 1, d = 0) { N(700, 1500, len, .07 * v, 'bandpass', 5, d, len * .5); Tn(260, 340, len, .035 * v, 'triangle', d, len * .4, { filt: 900 }); for (let i = 0; i < 3; i++) Tn(rnd(900, 1500), rnd(500, 800), .03, .03 * v, 'square', d + len * (.2 + .28 * i), .001, { filt: 1800 }); },
    // string released: a bright snap, then the string humming at a few partials while the limbs settle
    twang(v = 1, d = 0) { N(4200, 2000, .02, .32 * v, 'highpass', .8, d, .001); Tn(190, 150, .5, .28 * v, 'triangle', d, .001); Tn(380, 300, .38, .16 * v, 'sine', d, .001); Tn(760, 620, .26, .09 * v, 'sine', d, .001); Tn(1520, 1200, .16, .04 * v, 'sine', d, .001); N(900, 400, .1, .12 * v, 'lowpass', .8, d, .001); },
    // an arrow cutting air: narrow, high and fast, with a Doppler fall
    arrowWhoosh(v = 1, d = 0) { N(5200, 2300, .2, .17 * v, 'bandpass', 4.5, d, .03); N(2600, 1300, .22, .08 * v, 'bandpass', 3, d + .02, .03); Tn(2300, 1500, .2, .018 * v, 'sine', d, .03); },
    // arrowhead biting into a wooden mark: a dull knock with a tiny ring of the shaft
    thunk(v = 1, d = 0) { Tn(170, 62, .1, .45 * v, 'sine', d, .001); N(1100, 260, .08, .3 * v, 'lowpass', .9, d, .001); Tn(980, 900, .16, .05 * v, 'triangle', d + .01, .001); Tn(1700, 1550, .1, .025 * v, 'sine', d + .01, .001); },

    /* ---- Living Wooden Mobster Dummy (black pawn): drum SMG, cigar, wooden joints ---- */
    // compact drum-SMG: a dry, snappy pop (smaller and lighter than the revolver crack)
    tommy(v = 1, pitch = 1, d = 0) { N(5600, 2800, .014, .45 * v, 'highpass', .7, d, .0008); N(2600 * pitch, 800 * pitch, .09, .32 * v, 'bandpass', .9, d, .001); N(800 * pitch, 160, .14, .2 * v, 'lowpass', .7, d + .003); Tn(190 * pitch, 70, .09, .3 * v, 'sine', d, .002); N(1900, 500, .12, .07 * v, 'bandpass', .8, d + .09, .004); },
    tommyBurst(n = 4, gap = .07, v = 1) { for (let i = 0; i < n; i++) W.tommy(v * (.88 + .12 * (i % 2)), 1 + .04 * (i % 3), i * gap); },
    // brass hitting wood boards: two tiny bright pings
    clink(v = 1, d = 0) { Tn(3900, 3700, .09, .06 * v, 'sine', d, .001); Tn(5300, 5000, .07, .035 * v, 'sine', d + .005, .001); Tn(3100, 2900, .08, .04 * v, 'sine', d + rnd(.08, .15), .001); Tn(4600, 4300, .06, .025 * v, 'sine', d + rnd(.13, .22), .001); },
    // wooden jaw: a hollow clack; joint: a dry creak-click
    clack(v = 1, d = 0) { Tn(420, 300, .035, .09 * v, 'triangle', d, .001, { filt: 1800 }); N(1600, 900, .025, .08 * v, 'bandpass', 3, d, .001); },
    creak(v = 1, d = 0) { Tn(rnd(420, 560), rnd(300, 380), .09, .035 * v, 'sawtooth', d, .01, { filt: 1100 }); N(1500, 800, .05, .05 * v, 'bandpass', 4, d + .02, .005); },
    // inhaling on a cigar (a soft crackling draw) and puffing the smoke out
    puff(v = 1, d = 0) { N(1800, 900, .3, .04 * v, 'bandpass', 2, d, .12); for (let i = 0; i < 5; i++) Tn(rnd(2400, 4200), rnd(1800, 2600), .012, .02 * v, 'square', d + rnd(.02, .26), .001, { filt: 4500 }); N(700, 300, .4, .03 * v, 'lowpass', .8, d + .34, .08); },
    // a finger on a felt hat brim
    tip(v = 1, d = 0) { N(700, 1600, .12, .08 * v, 'bandpass', 1.6, d, .04); Tn(300, 210, .05, .05 * v, 'triangle', d + .1, .003, { filt: 900 }); }
  };

  /* ================= VOICES: post-kill finishers =================
     Right after the hit-stop sparkle burst the winner delivers a one-liner. Archetypes with a recorded clip in CUSTOM_CAPTURE_CLIPS play that real .mp3
     (no text-to-speech anywhere), layered with a little Web Audio foley (a blade ring or a hammer click, a sparkle shimmer) and the manga callout tag.
     Archetypes without a clip (or when a file is missing / fails to decode) fall back to a short synthesized vocal (a glottal sawtooth through F1/F2/F3 formant
     band-passes: a kiai for swordsmen, a cold chuckle or a battle shout for gunmen) plus the tag with their written line.
     One finisher at a time: a new one cuts the previous clip, yell and tag. Voices can be switched off from the Theme 2 HUD. */

  /* ---- recorded one-liners: play/assets/audio/western/<file> ----
     file: clip name; t / sub: the caption shown in the manga tag (t omitted = the callout alone); badge: the burst badge on the tag (default 斬! for blades, BANG! for guns); start: seconds to skip (default: auto-trims leading
     silence); max: longest playback in seconds; gain: clip loudness. A missing or undecodable file is skipped silently and the synthesized fallback plays. */
  const CLIP_DIR = 'assets/audio/western/';
  const CUSTOM_CAPTURE_CLIPS = {
    'white:bishop': [{ file: 'ronin_1.mp3', t: 'Omae wa mou shindeiru.', sub: 'You are already finished.' }],   // Samurai / Ronin
    'black:king': [{ file: 'gunslinger_1.mp3', t: 'Well, do ya, punk?' }, { file: 'gunslinger_2.mp3', t: 'I like the way you die, boy.' }],   // Twin-Revolver Gunslinger
    'black:rook': [{ file: 'heavy_gunman_1.mp3', t: 'Hasta la vista, baby.', start: 5.25 }],   // Heavy Gunman (shotgun enforcer)
    'black:bishop': [{ file: 'bishop_1.mp3', t: 'Hum kutton se baat nahi karte.' }, { file: 'bishop_2.mp3', t: 'Botiya nochne wala geedarr...' }]   // Bishop one-liners (Hindi)
  };
  const CLIPS = {};   // file -> Promise<{ buf, start } | null>
  let decoder = null;
  function loadClip(file) {
    if (CLIPS[file]) return CLIPS[file];
    return (CLIPS[file] = (async () => {
      try {
        const r = await fetch(CLIP_DIR + file); if (!r.ok) return null; const ab = await r.arrayBuffer();
        const k = K(); const ctx = (k && k.ctx) || decoder || (decoder = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100));
        const buf = await new Promise((res, rej) => { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); });
        // auto-trim: start .25 s before the first 100 ms window that reaches half the clip's peak loudness
        const d = buf.getChannelData(0), w = Math.max(1, Math.round(buf.sampleRate * .1)), env = []; let pk = 0;
        for (let i = 0; i < d.length; i += w) { let s = 0; const e = Math.min(d.length, i + w); for (let j = i; j < e; j++) s += d[j] * d[j]; const v = Math.sqrt(s / (e - i)); env.push(v); pk = Math.max(pk, v); }
        const first = env.findIndex(v => v >= pk * .5); return { buf, start: Math.max(0, first * .1 - .25) };
      } catch (e) { return null; }
    })());
  }
  function preloadClips() { Object.values(CUSTOM_CAPTURE_CLIPS).forEach(l => l.forEach(c => loadClip(c.file))); }
  let curSrc = null;
  function playClip(c, data, d) {
    const k = K(); if (!AU.isOn() || !k.ctx) return 0; const ctx = k.ctx;
    if (!voxBus) { voxBus = ctx.createGain(); voxBus.gain.value = 1; voxBus.connect(k.bus); }
    const out = ctx.createGain(); out.connect(voxBus); curOut = out; const src = ctx.createBufferSource(); src.buffer = data.buf; src.connect(out); curSrc = src;
    const off = c.start != null ? c.start : data.start, len = Math.min(c.max || 8.5, data.buf.duration - off), t0 = ctx.currentTime + d, g = c.gain || 1.15;
    out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(g, t0 + .03); out.gain.setValueAtTime(g, t0 + Math.max(.05, len - .25)); out.gain.linearRampToValueAtTime(0, t0 + len);
    src.start(t0, off, len + .05); return len;
  }
  const VOW = { i: [300, 2300, 3000], e: [480, 1900, 2600], a: [780, 1200, 2700], o: [500, 850, 2600], u: [330, 800, 2400], '@': [550, 1500, 2500] };
  // yell presets: f0 -> f1 pitch drop, vowel glide v0 -> v1, grit = waveshaper drive, breath = aspiration noise, n bursts (laughs / chuckles)
  const Y = {
    kiai:     { f0: 230, f1: 150, dur: .32, v0: 'i', v1: 'a', grit: 2, breath: .15, gain: .5 },
    duelist:  { f0: 165, f1: 118, dur: .28, v0: 'e', v1: 'a', grit: 1.4, breath: .22, gain: .45 },
    vigil:    { f0: 330, f1: 240, dur: .28, v0: 'e', v1: 'a', grit: 1, breath: .25, gain: .42 },
    champ:    { f0: 175, f1: 118, dur: .7, v0: 'o', v1: 'a', grit: 4, breath: .15, gain: .58 },
    ronin:    { f0: 150, f1: 92, dur: .42, v0: 'i', v1: 'a', grit: 3, breath: .2, gain: .55 },
    shinobi:  { f0: 240, f1: 165, dur: .18, v0: 'i', v1: 'a', grit: 1.5, breath: .5, gain: .4, hiss: 1 },
    archer:   { f0: 270, f1: 205, dur: .22, v0: 'a', v1: 'a', grit: .5, breath: .45, gain: .34 },
    chuckle:  { f0: 104, f1: 92, dur: .09, v0: 'e', v1: '@', grit: 2, breath: .35, gain: .45, n: 3, gap: .13, step: -.04 },
    exhale:   { f0: 200, f1: 170, dur: .2, v0: 'u', v1: 'u', grit: .3, breath: .8, gain: .3 },
    shout:    { f0: 132, f1: 88, dur: .66, v0: 'o', v1: 'a', grit: 6, breath: .2, gain: .6 },
    tinker:   { f0: 205, f1: 215, dur: .13, v0: 'a', v1: 'a', grit: 1.5, breath: .25, gain: .42, n: 2, gap: .16, step: .22 },
    manic:    { f0: 315, f1: 265, dur: .08, v0: 'a', v1: 'a', grit: 2.5, breath: .3, gain: .42, n: 6, gap: .105, step: -.035 },
    wiseguy:  { f0: 140, f1: 120, dur: .1, v0: 'e', v1: '@', grit: 1.5, breath: .3, gain: .42, n: 2, gap: .14, step: -.06 }
  };
  // per-archetype voice: speech pitch / rate, preferred languages and register, the yell, a caption accent, and the dialogue pool.
  // A line is either a plain string, or { t: caption, sub: subtitle, say: [[lang, text], ...] } when it mixes Japanese and English.
  const JA = (t, sub, say) => ({ t, sub, say });
  const VOICE = {
    'white:king':   { name: 'Gothic Noble Duelist', langs: ['en-GB', 'en'], g: 'm', pitch: .8, rate: .92, yell: 'duelist', col: '#d9a520',
      lines: ['You were outmatched before you drew steel.', 'A tragic lack of elegance.', 'Kneel—and know your place.'] },
    'white:queen':  { name: 'Masked Cape Vigilante', langs: ['en-US', 'en'], g: 'f', pitch: 1.12, rate: 1.06, yell: 'vigil', col: '#9a6cff',
      lines: ['En garde—and adiós!', 'Too slow for the shadows!', 'Consider that my calling card.'] },
    'white:rook':   { name: 'Bronze Crest Champion', langs: ['en-GB', 'en'], g: 'm', pitch: .9, rate: .98, volume: 1, yell: 'champ', col: '#c9802a',
      lines: ['Is there no one else?!', 'Fall before the bronze!', 'You cannot break this shield!'] },
    'white:bishop': { name: 'Weathered Ronin', langs: ['ja-JP'], g: 'm', pitch: .72, rate: .85, yell: 'ronin', col: '#d24a3a',
      lines: [JA('Omae wa mou shindeiru.', 'You are already finished.', [['ja', 'お前はもう死んでいる。']]), JA('Kutabare!', 'Drop down!', [['ja', 'くたばれ！']]), JA('Hmph... mudana.', 'Pointless.', [['ja', 'ふん…無駄な。']])] },
    'white:knight': { name: 'Stealth Shinobi', langs: ['ja-JP'], g: 'm', pitch: .95, rate: 1.08, yell: 'shinobi', col: '#4a8cff',
      lines: [JA('Kieru...', 'Vanish...', [['ja', '消える…']]), JA('Hayai—too slow to blink!', 'Hayai = too fast', [['ja', '速い！'], ['en', 'Too slow to blink!']]), 'You swung at a shadow.'] },
    'white:pawn':   { name: 'Hooded Elf Archer', langs: ['en-GB', 'en'], g: 'f', pitch: 1.22, rate: 1.08, yell: 'archer', col: '#3fa65a',
      lines: ['One arrow, one mark!', 'Right between the eyes!', 'Never even heard the string.'] },
    'black:king':   { name: 'Twin-Revolver Gunslinger', langs: ['en-US', 'en'], g: 'm', pitch: .58, rate: .78, yell: 'chuckle', col: '#c8262a',
      lines: ["I count six shots... and you're out of luck.", 'Say goodbye to the sunset, partner.', 'You brought a blade to a lead storm.'] },
    'black:queen':  { name: 'Cold-Precision Marksman', langs: ['en-GB', 'en'], g: 'f', pitch: .95, rate: 1.14, yell: 'exhale', col: '#5fb8d6',
      lines: ['One round. Problem solved.', "Don't blink—you'll miss the muzzle flash.", 'Target down. Moving on.'] },
    'black:rook':   { name: 'Tactical Shotgun Enforcer', langs: ['en-US', 'en'], g: 'm', pitch: .5, rate: .86, volume: 1, yell: 'shout', col: '#e06a1e',
      lines: ['Hasta la vista—clear!', 'Stay down and stay dusted.', 'Twelve-gauge diplomacy.'] },
    'black:bishop': { name: 'Goggled Tinker-Gunner', langs: ['en-US', 'en'], g: 'm', pitch: 1.2, rate: 1.15, yell: 'tinker', col: '#27c08a',
      lines: ['Overcharged and under-tested—works like a charm!', 'Science hits harder than steel!', 'Ha! Just as I calculated!'] },
    'black:knight': { name: 'Chaotic Demo-Wildcard', langs: ['en-US', 'en'], g: 'm', pitch: 1.6, rate: 1.25, yell: 'manic', col: '#ff3fbf',
      lines: ["HAHAHA! Now THAT'S a punchline!", "Oh yeah, baby—light 'em up!", 'Boom! Did you see the sparks?!'] },
    'black:pawn':   { name: 'Wooden Mobster Dummy', langs: ['en-US', 'en'], g: 'm', pitch: .9, rate: 1.3, yell: 'wiseguy', col: '#b0763a',
      lines: ["Nothin' personal, pal—strictly business!", 'Bada-bing, splinters win!', 'Tell the boss I sent ya!'] }
  };

  let voxOn = true; try { voxOn = localStorage.getItem('vg-voices') !== 'off'; } catch (e) { }
  let voxBus = null, curOut = null, tag = null, tagRaf = 0, tagTimer = 0, token = 0; const lastIdx = {}, shapers = {};

  /* ---- procedural vocal burst ---- */
  function shaper(ctx, k) {
    const key = Math.round(k * 10); if (shapers[key]) return shapers[key]; const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * (1 + k)) / Math.tanh(1 + k); } return (shapers[key] = c);
  }
  function yell(id, d = 0) {
    const k = K(); if (!AU.isOn() || !k.ctx) return 0; const ctx = k.ctx, P = Y[id] || Y.kiai, n = P.n || 1, gap = P.gap || 0;
    if (!voxBus) { voxBus = ctx.createGain(); voxBus.gain.value = 1; voxBus.connect(k.bus); }
    const out = ctx.createGain(); out.gain.value = 1; out.connect(voxBus); curOut = out;
    const fs = 1 + Math.max(-.1, Math.min(.2, (P.f0 - 140) / 900));   // smaller vocal tract for higher voices
    for (let b = 0; b < n; b++) {
      const t0 = ctx.currentTime + d + .01 + b * gap, st = 1 + (P.step || 0) * b, f0 = P.f0 * st * rnd(.97, 1.03), f1 = P.f1 * st, dur = P.dur, end = t0 + dur;
      const src = ctx.createOscillator(); src.type = 'sawtooth'; src.frequency.setValueAtTime(f0, t0); src.frequency.exponentialRampToValueAtTime(Math.max(40, f1), end);
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = rnd(5.5, 7.5); lg.gain.value = f0 * .018; lfo.connect(lg); lg.connect(src.frequency);
      const ws = ctx.createWaveShaper(); ws.curve = shaper(ctx, P.grit || 0); src.connect(ws);
      const env = ctx.createGain(); env.gain.setValueAtTime(0, t0); env.gain.linearRampToValueAtTime(P.gain * 1.6, t0 + Math.min(.025, dur * .2));
      env.gain.setValueAtTime(P.gain * 1.6, t0 + dur * .45); env.gain.exponentialRampToValueAtTime(.001, end); env.connect(out);
      const v0 = VOW[P.v0] || VOW.a, v1 = VOW[P.v1] || v0, glide = Math.min(dur * .5, .07);
      [1, .62, .38].forEach((amp, j) => {
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = [7, 11, 14][j]; bp.frequency.setValueAtTime(v0[j] * fs, t0); bp.frequency.linearRampToValueAtTime(v1[j] * fs, t0 + glide);
        const g = ctx.createGain(); g.gain.value = amp * 2.2; ws.connect(bp); bp.connect(g); g.connect(env);
      });
      if (P.breath && k.noiseBuf) {   // aspiration: the breath and grit around the voice
        const ns = ctx.createBufferSource(); ns.buffer = k.noiseBuf; const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = (v1[1] || 1500) * fs; hp.Q.value = .8;
        const ng = ctx.createGain(); ng.gain.setValueAtTime(0, t0 - (P.hiss ? .08 : 0)); ng.gain.linearRampToValueAtTime(P.breath * P.gain * (P.hiss ? 1.1 : .55), t0 + .01); ng.gain.exponentialRampToValueAtTime(.001, end + .05);
        ns.connect(hp); hp.connect(ng); ng.connect(out); ns.start(Math.max(ctx.currentTime, t0 - (P.hiss ? .08 : 0))); ns.stop(end + .08);
      }
      src.start(t0); lfo.start(t0); src.stop(end + .02); lfo.stop(end + .02);
    }
    return d + (n - 1) * gap + P.dur;
  }
  function hush() {
    token++;
    const k = K(); if (curOut && k.ctx) { try { curOut.gain.cancelScheduledValues(k.ctx.currentTime); curOut.gain.setTargetAtTime(0, k.ctx.currentTime, .02); } catch (e) { } } curOut = null;
    if (curSrc) { const s = curSrc; curSrc = null; setTimeout(() => { try { s.stop(); } catch (e) { } }, 120); }
    clearTag();
  }

  /* ---- manga speech tag over the winner ---- */
  function css() {
    if (document.getElementById('vx-css')) return; const s = document.createElement('style'); s.id = 'vx-css';
    s.textContent = `.vx-tag{position:absolute;left:0;top:0;z-index:4;pointer-events:none;width:max-content;max-width:min(72%,330px);will-change:transform}
.vx-b{position:relative;padding:8px 14px 9px;background:#fffdf4;color:#121212;border:3px solid #121212;border-radius:18px 22px 18px 20px;box-shadow:5px 5px 0 var(--vx,#c8262a);transform:rotate(-2.5deg);animation:vx-pop .26s cubic-bezier(.2,1.6,.4,1) both}
.vx-b::after{content:"";position:absolute;left:calc(50% - 10px);bottom:-15px;border:9px solid transparent;border-top:14px solid #121212;border-bottom:0}
.vx-b::before{content:"";position:absolute;left:calc(50% - 6px);bottom:-9px;border:6px solid transparent;border-top:10px solid #fffdf4;border-bottom:0;z-index:1}
.vx-n{display:block;font:700 9px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.14em;text-transform:uppercase;color:var(--vx,#c8262a);margin-bottom:4px}
.vx-t{display:block;font:italic 900 16px/1.12 "Arial Black","Segoe UI Black",Impact,system-ui,sans-serif;letter-spacing:.01em;overflow-wrap:anywhere}
.vx-s{display:block;margin-top:4px;font:600 11px/1.2 system-ui,sans-serif;color:#4a4a4a}
.vx-k{position:absolute;right:-16px;top:-18px;z-index:2;padding:4px 8px 5px;background:#ffd23a;color:#c8121e;border:3px solid #121212;border-radius:4px;font:italic 900 15px/1 "Arial Black","Segoe UI Black",Impact,system-ui,sans-serif;letter-spacing:.02em;transform:rotate(9deg);box-shadow:3px 3px 0 #121212;animation:vx-k .32s .08s cubic-bezier(.2,1.8,.4,1) both}
@keyframes vx-k{0%{transform:scale(0) rotate(-20deg)}100%{transform:scale(1) rotate(9deg)}}
.vx-tag.out .vx-b{animation:vx-out .22s ease-in both}
@keyframes vx-pop{0%{transform:scale(.3) rotate(-10deg);opacity:0}100%{transform:scale(1) rotate(-2.5deg);opacity:1}}
@keyframes vx-out{to{transform:scale(.85) rotate(-2.5deg) translateY(-8px);opacity:0}}
@media (prefers-reduced-motion:reduce){.vx-b,.vx-k,.vx-tag.out .vx-b{animation:none}}
@media (max-width:560px){.vx-t{font-size:13px}.vx-b{padding:6px 10px 7px}}
.vx-tog{pointer-events:auto;cursor:pointer;display:none;font:inherit}.vx-tog[aria-pressed="false"]{opacity:.65}
html[data-vg-theme="western"] .vx-tog{display:inline-block}.vx-right{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.vx-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`;
    document.head.appendChild(s);
  }
  function clearTag() { cancelAnimationFrame(tagRaf); clearTimeout(tagTimer); if (tag) { tag.remove(); tag = null; } }
  function showTag(A, V, line, life) {
    const box = document.getElementById('stageBox'), cv = document.getElementById('stage'), X = VG.S3; if (!box || !cv || !X) return; css(); clearTag();
    const el = document.createElement('div'), t = typeof line === 'string' ? line : line.t, sub = typeof line === 'string' ? '' : line.sub;
    el.className = 'vx-tag'; el.style.setProperty('--vx', V.col); el.innerHTML = '<div class="vx-b">' + (line.badge ? '<span class="vx-k" aria-hidden="true"></span>' : '') + '<span class="vx-n"></span><span class="vx-t"></span>' + (sub ? '<span class="vx-s"></span>' : '') + '</div>';
    el.querySelector('.vx-n').textContent = V.name; el.querySelector('.vx-t').textContent = t; if (sub) el.querySelector('.vx-s').textContent = sub; if (line.badge) el.querySelector('.vx-k').textContent = line.badge;
    box.appendChild(el); tag = el; const live = document.getElementById('vx-live'); if (live) live.textContent = V.name + ': ' + t + (sub ? ' (' + sub + ')' : '');
    const p = new X.T.Vector3();
    const place = () => {
      if (!tag || !A.pos) return; const h = (A.ch && A.ch.hSq) || 1.6; p.set(A.pos.x, (A.pos.y || 0) + h * 1.12, A.pos.z).project(X.camera);
      const br = box.getBoundingClientRect(), cr = cv.getBoundingClientRect(), w = el.offsetWidth, hh = el.offsetHeight;
      let x = cr.left - br.left + (p.x * .5 + .5) * cr.width, y = cr.top - br.top + (-p.y * .5 + .5) * cr.height - 18;
      x = Math.max(8 + w / 2, Math.min(br.width - 8 - w / 2, x)); y = Math.max(hh + 6, Math.min(br.height - 6, y));
      el.style.visibility = p.z > 1 ? 'hidden' : 'visible'; el.style.transform = `translate(${(x - w / 2).toFixed(1)}px,${(y - hh).toFixed(1)}px)`; tagRaf = requestAnimationFrame(place);
    };
    place(); tagTimer = setTimeout(() => { if (tag !== el) return; el.classList.add('out'); tagTimer = setTimeout(() => { if (tag === el) clearTag(); }, 230); }, life * 1000);
  }

  // called by the choreography at the moment of contact (hit-stop length hs, seconds)
  const pick = (key, n) => { let i = Math.floor(Math.random() * n); if (n > 1 && i === lastIdx[key]) i = (i + 1) % n; lastIdx[key] = i; return i; };
  async function finish(A, hs = .06) {
    const key = A && (A.team + ':' + A.type), V = VOICE[key]; if (!V) return; hush(); const my = token, sword = A.team === 'white' && A.type !== 'pawn';
    const pool = CUSTOM_CAPTURE_CLIPS[key];
    if (pool && pool.length && voxOn) {
      const c = pool[pick(key + ':clip', pool.length)], data = await loadClip(c.file);
      if (my !== token) return;
      if (data && AU.isOn()) {
        const at = Math.max(.32, hs + .26), len = playClip(c, data, at);
        if (sword) W.shing(.28, hs + .04); else { W.click(hs + .3); W.spur(.5, hs + .36); }   // foley under the line: a blade ring / a hammer eased down
        W.sparkle(.45, at + .05);
        const badge = c.badge || (sword ? '斬!' : 'BANG!'), line = c.t ? { t: c.t, sub: c.sub || '', badge } : { t: badge, sub: '' };
        setTimeout(() => { if (my === token) showTag(A, V, line, Math.max(1.6, Math.min(6, len + .3))); }, at * 1000);
        return;
      }
    }
    // no clip for this archetype (or it failed to load): a synthesized yell + the written line in the tag
    const line = V.lines[pick(key, V.lines.length)];
    const yEnd = voxOn ? yell(V.yell, hs + .02) : hs; if (key === 'black:pawn' && voxOn && AU.isOn()) W.clack(.8, hs + .3);
    const at = Math.max(.42, yEnd + .12), txt = typeof line === 'string' ? line : line.t, life = Math.max(1.5, Math.min(2.8, .9 + txt.length * .035));
    setTimeout(() => { if (my !== token) return; showTag(A, V, line, life); }, at * 1000);
  }
  function setOn(v) {
    voxOn = !!v; try { localStorage.setItem('vg-voices', voxOn ? 'on' : 'off'); } catch (e) { } if (!voxOn) { const t0 = token; hush(); token = t0 + 1; }
    const b = document.getElementById('vxTog'); if (b) { b.setAttribute('aria-pressed', String(voxOn)); b.textContent = voxOn ? 'Voices on' : 'Voices off'; }
  }
  function hud() {
    css(); const box = document.getElementById('stageBox'), h = box && box.querySelector('.hud'); if (!h || document.getElementById('vxTog')) return;
    const mode = document.getElementById('modeLbl'), right = document.createElement('span'); right.className = 'vx-right'; if (mode) right.appendChild(mode); h.appendChild(right);
    const b = document.createElement('button'); b.id = 'vxTog'; b.type = 'button'; b.className = 'chip vx-tog'; b.title = 'Theme 2 victory voices and yells'; b.onclick = () => setOn(!voxOn); right.appendChild(b);
    const live = document.createElement('div'); live.id = 'vx-live'; live.className = 'vx-sr'; live.setAttribute('aria-live', 'polite'); box.appendChild(live); setOn(voxOn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hud); else hud();
  document.addEventListener('vg-theme', () => { hush(); setTimeout(() => { if (document.documentElement.getAttribute('data-vg-theme') === 'western') preloadClips(); }, 50); });
  VG.vox = { finish, hush, yell, setOn, get on() { return voxOn; }, VOICE, CUSTOM_CAPTURE_CLIPS, preloadClips, loadClip };
})();
