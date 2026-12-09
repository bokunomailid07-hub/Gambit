/* Void Gambit - Theme 2 (Amber Canyon) sound set, synthesized with Web Audio (no samples). Built on the building blocks exported by audio.js (VG.audio._k).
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
     Archetypes without a clip (or when a file is missing / fails to decode) get foley and the manga callout badge only: there is NO synthesized or text-to-speech voice.
     One finisher at a time: a new one cuts the previous clip and tag. Voices can be switched off from the Theme 2 HUD. */

  /* ---- recorded one-liners: play/assets/audio/western/<file> ----
     file: clip name.  caps: the EXACT spoken words, written in Latin letters (non-English lines are transliterated as they sound, never translated): [[seconds into the file where the phrase starts, 'words'], ...].
       Each phrase pops onto the top-centre HUD card when it is spoken; the card fades as the strike lands. A phrase that starts after the strike (a tail such as "Nani?!") keeps the card up until the clip ends.
       Omit caps for a take with no spoken words: that capture shows just the callout badge.
     badge: the burst badge shown when there are no captions (default 斬! for blades, BANG! for guns); start: seconds to skip (default: auto-trims leading silence); end: where playback stops;
     strike: the moment in the file that lands ON the kill (default = end of the last spoken word); lag: seconds of silence after the Action Pose snap before the clip starts; gain: clip loudness.
     A missing or undecodable file is logged under [vox] and that capture gets foley + the badge only.
     Transcripts were checked against the audio with a speech-to-text pass (Whisper) plus the clip's own energy envelope; the words in [brackets] below are the ones that pass was unsure of. */
  const CLIP_DIR = 'assets/audio/western/';
  /* Pawn one-liners (cold, calm, deadpan). lag = seconds of silence after the Action Pose snap before the clip starts, so a short line lands right on the shot / release instead of filling the whole hold.
     pawn_1  "Tonight's the night."  short: speech ~0.1-2.55 s, quiet room tone after it (cut at 2.7 s); a cold 0.45 s beat first, then the line ends ON the kill.
     pawn_2  "This'll do the job." (.6-1.8 s)  ...  "Cut you into exactly the right size pieces." (4.4-7.1 s); a click at 0-.2 s (so playback starts at .55 s); the last word lands ON the kill. */
  const PAWN_LINES = [{ file: 'pawn_1.mp3', caps: [[0, "Tonight's the night."]], start: .05, end: 2.7, strike: 2.55, lag: .45 },
                      { file: 'pawn_2.mp3', caps: [[.6, "This'll do the job."], [4.4, 'Cut you into exactly the right size pieces.']], start: .55, end: 7.35, strike: 7.15 }];
  const CUSTOM_CAPTURE_CLIPS = {
    // recorded clips per archetype (a missing file falls back to foley + callout badge only)
    'white:king': [{ file: 'gunslinger_2.mp3', caps: [[0, 'I like the way you die, boy.']] }],
    // gunslinger_1.mp3 is three phrases: "You gotta ask yourself [a question]." (0-1.2 s)  "Do I feel lucky?" (1.8-3 s)  ...  "Well, do ya, punk?" (5.3-6.9 s)
    'black:king': [{ file: 'gunslinger_1.mp3', caps: [[0, 'You gotta ask yourself a question.'], [1.9, 'Do I feel lucky?'], [5.3, 'Well, do ya, punk?']] }],
    'white:queen': [{ file: 'bandicam 2026-12-02 18-02-16-938.mp3', caps: [[0, "Isn't it past your bedtime?"]] }],
    // three phrases: "Kneel." (.3 s)  "Beg your pardon?" (1.2 s)  "Kneel [before] your queen." (3.4 s)
    'black:queen': [{ file: 'bandicam 2026-12-02 17-55-11-920.mp3', caps: [[.3, 'Kneel.'], [1.2, 'Beg your pardon?'], [3.4, 'Kneel before your queen.']] }],
    // the line ends ~2.9 s and lands on the strike; 'Nani?!' (3.35-4.0 s) is a tail that plays through the hit, so the card stays up until it ends
    'white:rook': [{ file: 'ronin_1.mp3', caps: [[0, 'Omae wa mou shindeiru...'], [3.35, 'Nani?!']], strike: 2.95 }],
    // Tactical Shotgun Enforcer: heavy_gunman_1.mp3 holds two takes. Take 1 (0-4.3 s) is "Hasta la vista, baby." (spoken ~1.6-4.1 s; a low rack / mutter before it is not intelligible);
    // take 2 (5.4-7 s) is a shotgun blast with no words (broadband, flat spectrum), so it has no caption. The rotation never repeats the last one.
    'black:rook': [{ file: 'heavy_gunman_1.mp3', caps: [[1.5, 'Hasta la vista, baby.']], start: 0, end: 4.35, strike: 4.2 }, { file: 'heavy_gunman_1.mp3', start: 5.4 }],
    // Chaotic Demo-Wildcard: speech 0-0.7 s, 1.2-2.0 s and 2.3-2.85 s; a short line waits a cold beat so it lands right on the shot
    'black:knight': [{ file: 'spare_wolverine_1.mp3', caps: [[0, 'The beast gets angry.'], [1.1, 'You wanna shoot me?'], [2.3, 'Shoot me!']], start: 0, end: 2.95, strike: 2.85, lag: .5 }],
    // spoken Hindi, written the way it sounds: "Botiya nochne wala geedarr, gala phaadne se sher nahi ban jaata." (a short syllable before "Botiya" is not clear)
    'white:bishop': [{ file: 'bishop_2.mp3', caps: [[0, 'Botiya nochne wala geedarr, gala phaadne se sher nahi ban jaata.']] }],
    'black:bishop': [{ file: 'bishop_1.mp3', caps: [[0, 'Hum kutton se baat nahi karte.']] }],
    'white:knight': [{ file: 'bandicam 2026-12-02 18-41-00-699.mp3', caps: [[0, 'Itami wo shiranu mono ni, hontou no heiwa wa wakaran.']] }],
    'white:pawn': PAWN_LINES,   // both pawns share the same two cold lines; the rotation never repeats the last one
    'black:pawn': PAWN_LINES
  };
  const CLIPS = {};   // file -> Promise<{ buf, dur, s, e, norm } | null>  (a failure is NOT cached, so a later capture retries)
  let decoder = null;
  // the [vox] trace (every fetch / decode / cue / impact) is off unless asked for: ?voxlog in the address or localStorage 'vg-voxlog' = 'on'. Logging big JSON lines on every capture costs real time on a phone's WebView.
  const VLOG = (() => { try { return /[?&]voxlog\b/.test(location.search) || localStorage.getItem('vg-voxlog') === 'on'; } catch (e) { return false; } })();
  const vlog = (...a) => { if (VLOG) try { console.log('[vox]', ...a); } catch (e) { } };
  const clipUrl = file => new URL(CLIP_DIR + encodeURIComponent(file), document.baseURI).href;   // encoded: safe for spaces / parentheses in a file name
  /* Each clip is analysed once on load: 50 ms RMS windows, speech = windows above 12% of the loudest window, gaps under .25 s are one phrase, phrases under .15 s are noise.
     s / e = where the FIRST phrase starts and the LAST phrase ends (the spoken line); norm = gain that brings the speech to a steady loudness.
     CUSTOM_CAPTURE_CLIPS may override per clip:  start (seconds into the file where playback begins), end (where it stops), strike (the moment in the file that must land ON the kill:
     default = the end of the last phrase), gain.  Playback is never capped shorter than the line itself. */
  function loadClip(file) {
    if (CLIPS[file]) return CLIPS[file];
    const p = (async () => {
      const url = clipUrl(file); let stage = 'fetch';
      try {
        const r = await fetch(url); vlog('fetch', file, '->', r.status, url); if (!r.ok) throw new Error('HTTP ' + r.status); const ab = await r.arrayBuffer(); stage = 'decode';
        const k = K(); const ctx = (k && k.ctx) || decoder || (decoder = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100));
        const buf = await new Promise((res, rej) => { const q = ctx.decodeAudioData(ab, res, rej); if (q && q.then) q.then(res, rej); });
        stage = 'analyse'; const d = buf.getChannelData(0), W50 = Math.max(1, Math.round(buf.sampleRate * .05)), env = []; let pk = 0, sp = 0;
        for (let i = 0; i < d.length; i += W50) { let s = 0; const e = Math.min(d.length, i + W50); for (let j = i; j < e; j++) { s += d[j] * d[j]; const a = Math.abs(d[j]); if (a > sp) sp = a; } const v = Math.sqrt(s / (e - i)); env.push(v); pk = Math.max(pk, v); }
        const th = pk * .12, raw = []; let st = -1, last = -1;
        env.forEach((v, i) => { if (v >= th) { if (st < 0) st = i; last = i; } else if (st >= 0 && i - last > 5) { raw.push([st, last + 1]); st = -1; } }); if (st >= 0) raw.push([st, last + 1]);
        const segs = raw.filter(g => (g[1] - g[0]) * .05 >= .15).map(g => [+(g[0] * .05).toFixed(2), +(g[1] * .05).toFixed(2)]); if (!segs.length) segs.push([0, +buf.duration.toFixed(2)]);
        let ss = 0, sn = 0; segs.forEach(g => { for (let i = Math.round(g[0] / .05); i < Math.round(g[1] / .05) && i < env.length; i++) { ss += env[i] * env[i]; sn++; } });
        const rms = Math.sqrt(ss / Math.max(1, sn)), out = { buf, dur: buf.duration, segs, s: segs[0][0], e: segs[segs.length - 1][1], norm: Math.min(4, .12 / Math.max(.02, rms), 1.8 * .95 / Math.max(.05, sp)) };
        VLOG && vlog('decoded', file, buf.duration.toFixed(2) + 's', '| speech', JSON.stringify(segs), '| first word', out.s + 's', '| last word ends', out.e + 's', '| speech RMS', rms.toFixed(3), '-> gain x' + out.norm.toFixed(2)); return out;
      } catch (e) { vlog('FAILED at', stage, file, e && e.message || e); delete CLIPS[file]; return null; }
    })();
    return (CLIPS[file] = p);
  }
  function preloadClips() { const ps = []; Object.values(CUSTOM_CAPTURE_CLIPS).forEach(l => l.forEach(c => ps.push(loadClip(c.file)))); return Promise.all(ps); }   // resolves when every clip is decoded (or failed); the start menu's loading screen waits on it
  let curSrc = null;
  // starts the clip now (+d seconds). Returns the resolved timing, or null if it could not start.
  function playClip(c, data, d, key) {
    const k = K(); if (!AU.isOn() || !k || !k.ctx) { vlog('play skipped: sound off or no audio context'); return null; } const ctx = k.ctx;
    if (ctx.state !== 'running') { vlog('audioContext was', ctx.state, '- resuming'); ctx.resume && ctx.resume(); }
    if (!voxBus) { voxBus = ctx.createGain(); voxBus.gain.value = 1; const cp = ctx.createDynamicsCompressor(); cp.threshold.value = -14; cp.knee.value = 8; cp.ratio.value = 10; cp.attack.value = .003; cp.release.value = .15; voxBus.connect(cp); cp.connect(k.bus); }
    const trimmedStart = Math.max(0, data.s - .12), off = Math.min(Math.max(0, c.start != null ? c.start : trimmedStart), Math.max(0, data.dur - .3));
    const end = Math.min(data.dur, c.end != null ? c.end : data.e + .18), len = end - off, strikeIn = Math.max(0, (c.strike != null ? c.strike : data.e) - off);
    if (len <= .05) { vlog('play skipped: nothing left after offset', off, 'of', data.dur); return null; }
    const out = ctx.createGain(); out.connect(voxBus); curOut = out; const src = ctx.createBufferSource(); src.buffer = data.buf; src.connect(out); curSrc = src;
    const t0 = ctx.currentTime + d, g = (c.gain || 1) * data.norm * .95;
    out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(g, t0 + .02); out.gain.setValueAtTime(g, t0 + Math.max(.04, len - .16)); out.gain.linearRampToValueAtTime(0, t0 + len);
    src.onended = () => vlog('clip ended', c.file, '| at ctx', ctx.currentTime.toFixed(2)); src.start(t0, off, len + .05);
    VLOG && vlog('PLAY', JSON.stringify({ clipKey: key, triggerBeat: 'action-pose', file: c.file, duration: +data.dur.toFixed(2), startOffset: +off.toFixed(2), trimmedStart: +trimmedStart.toFixed(2), firstWord: data.s, lastWordEnds: data.e, endOffset: +end.toFixed(2), playLen: +len.toFixed(2), strikeIn: +strikeIn.toFixed(2), gain: +g.toFixed(2), ctxState: ctx.state, currentTime: +ctx.currentTime.toFixed(3) }));
    ambDuck(.3, len + .8);   // the desert ambience dips under the recorded one-liner
    return { len, strikeIn, off, end, t0 };
  }
  // console self-test:  await VG.vox.selfTest()  -> loads every mapped clip and reports its timing (call after clicking the page so audio is unlocked)
  async function selfTest() {
    const rows = []; for (const [key, l] of Object.entries(CUSTOM_CAPTURE_CLIPS)) for (const c of l) { const d = await loadClip(c.file); const off = d ? (c.start != null ? c.start : Math.max(0, d.s - .12)) : 0, end = d ? Math.min(d.dur, c.end != null ? c.end : d.e + .18) : 0;
      rows.push({ key, file: c.file, captions: (c.caps || []).map(x => x[0] + 's: ' + x[1]), ok: !!d, duration: d ? +d.dur.toFixed(2) : 0, speech: d && d.segs, startOffset: +off.toFixed(2), endOffset: +end.toFixed(2), playLen: +(end - off).toFixed(2), strikeIn: d ? +((c.strike != null ? c.strike : d.e) - off).toFixed(2) : 0 }); }
    const k = K(); return { soundOn: AU.isOn(), audioContext: k && k.ctx ? k.ctx.state : 'none', synthVoicePath: 'removed', clips: rows };
  }

  // per-archetype caption identity (name + accent colour) and the callout badge shown with the manga tag. No voice lines here: spoken lines only ever come from the .mp3 clips above.
  const VOICE = {
    'white:king':   { name: 'Gothic Noble Duelist', col: '#d9a520', badge: '斬!' },
    'white:queen':  { name: 'Masked Cape Vigilante', col: '#9a6cff', badge: 'ZING!' },
    'white:rook':   { name: 'Bronze Crest Champion', col: '#c9802a', badge: 'CLANG!' },
    'white:bishop': { name: 'Silver-Filigree Officer', col: '#d8dcec', badge: '斬!' },
    'white:knight': { name: 'Silver-Hood Shinobi', col: '#4a8cff', badge: '影!' },
    'white:pawn':   { name: 'Hooded Elf Archer', col: '#3fa65a', badge: 'THWIP!' },
    'black:king':   { name: 'Twin-Revolver Gunslinger', col: '#c8262a', badge: 'BANG!' },
    'black:queen':  { name: 'Cold-Precision Marksman', col: '#5fb8d6', badge: 'CRACK!' },
    'black:rook':   { name: 'Tactical Shotgun Enforcer', col: '#e06a1e', badge: 'BOOM!' },
    'black:bishop': { name: 'Weathered Cowboy Enforcer', col: '#e0701a', badge: 'BOOM!' },
    'black:knight': { name: 'Chaotic Demo-Wildcard', col: '#ff3fbf', badge: 'KABOOM!' },
    'black:pawn':   { name: 'Wooden Mobster Dummy', col: '#b0763a', badge: 'RAT-TAT!' }
  };

  let voxOn = true; try { voxOn = localStorage.getItem('vg-voices') !== 'off'; } catch (e) { }
  let voxBus = null, curOut = null, tag = null, tagRaf = 0, tagTimer = 0, token = 0; const lastIdx = {};

  function hush() {
    token++;
    const k = K(); if (curOut && k.ctx) { try { curOut.gain.cancelScheduledValues(k.ctx.currentTime); curOut.gain.setTargetAtTime(0, k.ctx.currentTime, .02); } catch (e) { } } curOut = null;
    if (curSrc) { const s = curSrc; curSrc = null; setTimeout(() => { try { s.stop(); } catch (e) { } }, 120); }
    clearTag();
  }

  /* ---- the one-liner callout: a fixed HUD card at the top-centre of the stage (never tracks the 3D piece), ivory/gold for the Swordsmen, charcoal/amber-crimson for the Gunmen ---- */
  function css() {
    if (document.getElementById('vx-css')) return; const s = document.createElement('style'); s.id = 'vx-css';
    s.textContent = `.vx-tag{position:absolute;left:50%;top:13%;z-index:4;pointer-events:none;width:max-content;max-width:min(88%,380px);transform:translateX(-50%)}
.vx-b{position:relative;display:flex;align-items:center;gap:9px;padding:7px 16px 8px 12px;border-radius:5px 14px 5px 14px;border:2px solid transparent;animation:vx-pop .15s ease-out both}
.vx-white .vx-b{background:linear-gradient(#fffaf0,#f6ecd2) padding-box,linear-gradient(135deg,#f4d98a,#b8892c) border-box;color:#1d1810;box-shadow:0 3px 14px rgba(0,0,0,.35),0 0 0 1px rgba(255,248,226,.5)}
.vx-black .vx-b{background:linear-gradient(#24252a,#17181c) padding-box,linear-gradient(135deg,#ffb060,#c8262a) border-box;color:#f6ead6;box-shadow:0 3px 14px rgba(0,0,0,.5),0 0 0 1px rgba(255,150,80,.25)}
.vx-i{flex:none;width:6px;align-self:stretch;border-radius:2px;background:var(--vx,#c8262a)}
.vx-t{display:block;font:italic 900 17px/1.12 "Arial Black","Segoe UI Black",Impact,system-ui,sans-serif;letter-spacing:.015em;text-shadow:none;overflow-wrap:anywhere}
.vx-tag.out .vx-b{animation:vx-out .2s ease-in both}
@keyframes vx-pop{0%{transform:translateY(-8px) scale(.94);opacity:0}100%{transform:none;opacity:1}}
@keyframes vx-out{to{transform:translateY(-4px) scale(.97);opacity:0}}
@media (prefers-reduced-motion:reduce){.vx-b,.vx-tag.out .vx-b{animation:none}.vx-tag.out{opacity:0}}
@media (max-width:560px){.vx-t{font-size:14px}.vx-b{padding:6px 12px 7px 9px}}
.vx-tog{pointer-events:auto;cursor:pointer;display:none;font:inherit}.vx-tog[aria-pressed="false"]{opacity:.65}
html[data-vg-theme="western"] .vx-tog{display:inline-block}.vx-right{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.vx-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}`;
    document.head.appendChild(s);
  }
  let capTimers = [];
  function dropTag() { cancelAnimationFrame(tagRaf); clearTimeout(tagTimer); if (tag) { tag.remove(); tag = null; } }   // removes the card only; the pending phrases of the same clip keep their timers
  function clearTag() { capTimers.forEach(clearTimeout); capTimers = []; dropTag(); }   // a new clip or a cut: nothing of the old one may appear any more
  function showTag(A, V, line, life) {
    const box = document.getElementById('stageBox'); if (!box) return; css(); dropTag();
    const el = document.createElement('div'), t = typeof line === 'string' ? line : line.t;
    el.className = 'vx-tag ' + (A && A.team === 'white' ? 'vx-white' : 'vx-black'); el.style.setProperty('--vx', V.col); el.setAttribute('aria-hidden', 'true');   // (the screen-reader copy is the #vx-live region)
    el.innerHTML = '<div class="vx-b"><i class="vx-i"></i><span class="vx-t"></span></div>'; el.querySelector('.vx-t').textContent = t;
    box.appendChild(el); tag = el; const live = document.getElementById('vx-live'); if (live) live.textContent = V.name + ': ' + t;
    tagTimer = setTimeout(() => fadeTag(el), life * 1000); return el;
  }
  // swap the words on the card that is already showing (the next phrase of the same clip): no new pop, the text just changes
  function setTagText(el, V, t) { if (tag !== el || !el.isConnected) return; el.querySelector('.vx-t').textContent = t; const live = document.getElementById('vx-live'); if (live) live.textContent = V.name + ': ' + t; }
  // a clean fade-out (and removal) of one callout
  function fadeTag(el) { if (tag !== el) return; clearTimeout(tagTimer); el.classList.add('out'); tagTimer = setTimeout(() => { if (tag === el) clearTag(); }, 220); }

  const pick = (key, n) => { let i = Math.floor(Math.random() * n); if (n > 1 && i === lastIdx[key]) i = (i + 1) % n; lastIdx[key] = i; return i; };
  /* ---- kill-sequence sync: three beats, called by western_moves.js ----
     1. cue(A)    at the ACTION POSE snap: the recorded one-liner starts and its caption pops in. Resolves with the seconds from now until the strike beat (the end of the spoken line),
                  so the tension hold can stretch exactly that long and the last word lands ON the strike / shot.
     2. impact(A) at the moment of contact: foley accents (blade ring / hammer / sparkle shimmer) and the caption card fades out as the strike lands (a piece with no caption shows its callout word briefly). It never cuts the clip, so a tail
                  such as "Nani?!" plays through the hit.
     No synthesized or text-to-speech voice exists. A piece with no clip (or a clip that fails / sound off) gets foley + the badge alone. The victim never makes a sound. */
  let clock = () => { const k = K(); return k && k.ctx ? k.ctx.currentTime : 0; };   // the time base for the sync logs (the audio clock); a test harness may swap in the game clock
  let plan = null;   // the line currently being delivered: { key, A, V, c, len, strikeIn, t0, el, token }
  const MAX_STANDOFF = 7.6;   // the longest the tension hold may stretch for a line (the gunslinger's full speech is ~7 s)
  async function cue(A) {
    const key = A && (A.team + ':' + A.type), V = VOICE[key]; plan = null; if (!V) return 0; hush(); const my = token, pool = CUSTOM_CAPTURE_CLIPS[key], k = K();
    vlog('beat: ACTION POSE for', key, '| sound', AU.isOn() ? 'ON' : 'OFF', '| voices', voxOn ? 'on' : 'off', '| audioContext', k && k.ctx ? k.ctx.state : 'none', '| clips mapped:', pool ? pool.length : 0);
    if (!AU.isOn()) vlog('WARNING: the game sound is OFF (use the sound button) - nothing can play');
    if (!(pool && pool.length && voxOn && AU.isOn())) { vlog(pool && pool.length ? 'voice not played (sound/voices off)' : 'no recorded clip for this piece', '- foley + badge only'); return 0; }
    const c = pool[pick(key + ':clip', pool.length)], data = await Promise.race([loadClip(c.file), new Promise(r => setTimeout(() => r(null), 350))]); if (my !== token) return 0;   // clips are decoded on the loading screen; one that is still not ready in 350 ms is skipped (foley + badge), so the capture never waits on a fetch
    if (!data) { vlog('clip unavailable (' + c.file + ') - foley + badge only, no voice'); return 0; }
    const lag = c.lag || 0, r = playClip(c, data, .05 + lag, key); if (!r) return 0;   // lag: a short line waits a cold beat so it lands right before the kill
    plan = { key, A, c, len: r.len, strikeIn: r.strikeIn + lag, t0: r.t0, c0: clock(), token: my, caps: !!(c.caps && c.caps.length), tail: false, el: null, V };
    // captions: every phrase appears when it is spoken (seconds after this beat = the phrase's offset in the file - where playback began + the cold lag + the clip's 50 ms lead-in).
    // The first phrase creates the HUD card; the next ones swap its text. Phrases that start after the strike form a "tail" that keeps the card up until the clip ends.
    if (plan.caps) {
      const life = r.len + lag + .35, startAt = at => Math.max(0, at - r.off) + lag + .05; let el = null;
      c.caps.forEach(([at, text]) => {
        if (at >= r.off + r.strikeIn - .05) plan.tail = true;
        capTimers.push(setTimeout(() => { if (token !== my) return; if (!el) el = showTag(A, V, { t: text }, life); else setTagText(el, V, text); if (plan && plan.token === my) plan.el = el; }, startAt(at) * 1000));
      });
    }
    return Math.min(MAX_STANDOFF, r.strikeIn + lag + .05);
  }
  function impact(A, hs = .06) {
    const key = A && (A.team + ':' + A.type), V = VOICE[key]; if (!V) return; const k = K(), sword = A.team === 'white' && A.type !== 'pawn', my = token;
    const live = plan && plan.key === key && plan.token === my ? plan : null, now = clock(), el_ = live ? now - live.c0 - .05 : 0;
    const badge = (live && live.c.badge) || V.badge || (sword ? '斬!' : 'BANG!');
    VLOG && vlog('beat: IMPACT for', key, JSON.stringify(live ? { clipKey: key, triggerBeat: 'impact', voiceElapsed: +el_.toFixed(2), strikeAt: +live.strikeIn.toFixed(2), offBy: +(el_ - live.strikeIn).toFixed(2) + 's (+ = line ended before the strike, - = still speaking)', tailLeft: +Math.max(0, live.len - el_).toFixed(2), currentTime: +now.toFixed(3) } : { voice: 'none' }));
    if (AU.isOn()) { if (key === 'black:pawn') W.clack(.8, hs + .04); else if (sword) W.shing(.28, hs + .04); else if (A.team === 'black') { W.click(hs + .3); W.spur(.5, hs + .36); } W.sparkle(.45, hs + .1); }
    if (live && live.caps) { if (!live.tail && live.el && live.el.isConnected) fadeTag(live.el); }   // the caption fades out right as the strike lands (a tail such as "Nani?!" keeps it up until the clip ends)
    else showTag(A, V, { t: badge }, .95);                                                       // a take with no spoken words shows just its callout word on the HUD for a moment
    plan = null;
  }
  function setOn(v) {
    voxOn = !!v; try { localStorage.setItem('vg-voices', voxOn ? 'on' : 'off'); } catch (e) { } if (!voxOn) { const t0 = token; hush(); token = t0 + 1; }
    const b = document.getElementById('vxTog'); if (b) { b.setAttribute('aria-pressed', String(voxOn)); b.textContent = voxOn ? 'Voices on' : 'Voices off'; }
  }
  function hud() {
    css(); const box = document.getElementById('stageBox'), h = box && box.querySelector('.hud'); if (!h || document.getElementById('vxTog')) return;
    const mode = document.getElementById('modeLbl'), right = document.createElement('span'); right.className = 'vx-right'; if (mode) right.appendChild(mode); h.appendChild(right);
    const b = document.createElement('button'); b.id = 'vxTog'; b.type = 'button'; b.className = 'chip vx-tog'; b.title = 'Recorded victory one-liners (Themes 2 and 3)'; b.onclick = () => setOn(!voxOn); right.appendChild(b);
    const live = document.createElement('div'); live.id = 'vx-live'; live.className = 'vx-sr'; live.setAttribute('aria-live', 'polite'); box.appendChild(live); setOn(voxOn);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hud); else hud();
  document.addEventListener('vg-theme', () => { hush(); setTimeout(() => { if (document.documentElement.getAttribute('data-vg-theme') === 'western') preloadClips(); }, 50); });
  /* ================= AMBIENCE + SCORE: the desert wind under a dark, adventurous whistle theme (the score itself is below) =================
     Theme 2 only. Low-to-medium wind noise (a rumble + a mid howl whose pitch and level ride the shared arena gusts, VG.WIND) with a synthesized cowboy
     whistle-led score ("Dusk Gallop", see THE SCORE below) echoing off a far canyon wall. Everything sits behind a ducking gain: capture SFX and the recorded one-liners push it down and it
     swells back afterwards. It starts only while the sound is ON and Theme 2 is showing, and fades out and stops the moment Theme 1 (or mute) takes over. */
  const AMB = { on: false, g: null, duck: null, n: null, wt: 0, tick: 0, whistleAt: 0 };
  const mf = m => 440 * Math.pow(2, (m - 69) / 12);
  function ambDuck(depth = .5, hold = 1.2) {
    if (!AMB.on || !AMB.duck) return; const k = K(), c = k && k.ctx; if (!c) return; const t = c.currentTime, g = AMB.duck.gain;
    g.cancelScheduledValues(t); g.setTargetAtTime(depth, t, .04); clearTimeout(AMB.dt); AMB.dt = setTimeout(() => { if (AMB.on && AMB.duck) { const tt = c.currentTime; AMB.duck.gain.cancelScheduledValues(tt); AMB.duck.gain.setTargetAtTime(1, tt, .7); } }, Math.max(.2, hold) * 1000);
  }
  ['revolver', 'revolverBurst', 'carbine', 'shotgun', 'launch', 'blast', 'tommy', 'tommyBurst', 'cut', 'twang', 'thunk', 'chime', 'whoosh', 'shing', 'land'].forEach(n => { const f = W[n]; if (typeof f === 'function') W[n] = function () { ambDuck(.5, n === 'blast' || n === 'chime' ? 1.6 : 1.0); return f.apply(this, arguments); }; });
  function ambStart() {
    const k = K(), c = k && k.ctx; if (!c || !k.bus || !k.noiseBuf || AMB.on) return; AMB.on = true;
    const t = c.currentTime, out = c.createGain(); out.gain.value = 0; out.gain.setTargetAtTime(1, t, 1.4);
    const duck = c.createGain(); duck.gain.value = 1; out.connect(duck); duck.connect(k.dry || k.bus); AMB.g = out; AMB.duck = duck;   // straight to the master, past the shared 2.4 s hall convolver: the score has its own canyon echo, and a constant input kept the convolver busy for the whole match
    const src = (f, q, type) => { const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = k.noiseBuf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(out); s.start(t, Math.random() * 1.5); return { s, fl, g }; };
    const lo = src(190, .6, 'lowpass'), mid = src(620, 1.4, 'bandpass'), hi = src(2300, .8, 'bandpass');   // rumble, howl, sand hiss
    const wh = c.createGain(); wh.gain.value = 1; const dl = c.createDelay(1.2); dl.delayTime.value = .46; const fb = c.createGain(); fb.gain.value = .38; const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 2200;
    wh.connect(out); wh.connect(dl); dl.connect(dlp); dlp.connect(fb); fb.connect(dl); dlp.connect(out);   // canyon echo
    const mus = c.createGain(); mus.gain.value = .65; mus.connect(out); const send = c.createGain(); send.gain.value = .22; mus.connect(send); send.connect(dl);   // the score bus (drone, bass, drums, guitar) with a light send into the canyon echo
    const bassLp = c.createBiquadFilter(); bassLp.type = 'lowpass'; bassLp.frequency.value = 520; bassLp.connect(mus);   // one shared bass filter instead of one per note
    AMB.n = { lo, mid, hi, wh, mus, bassLp, src: [lo.s, mid.s, hi.s], dl };
    MUS.t = c.currentTime + .4; MUS.bar = 0; MUS.prev = ''; MUS.last = 0; MUS.boost = false;
    AMB.tick = setInterval(ambTick, 120);
  }
  /* ================= THE SCORE: "Dusk Gallop" =================
     A dark, adventurous Western theme in A minor / E phrygian-dominant at 92 BPM, built entirely from Web Audio (no samples): a brooding low drone, a deep heartbeat tom, a galloping palm-muted
     bass-and-chug figure (the Morricone / Leone ride), twangy baritone-guitar plucks drenched in the canyon echo, and the lead: a lonely, breathy cowboy whistle that scoops into its notes and
     rides a delayed vibrato. Chords per bar: Am | G | F | E (the Andalusian descent that ends on the tense dominant), eight bars per phrase. Each phrase is either BROODING (drone, heartbeat, sparse
     twang, the slow "Lonesome" whistle line) or GALLOPING (the full ride with "The Call" or "The Chase" on whistle), so the score breathes instead of looping. Everything runs through the ambience
     bus below, so the capture SFX and the recorded one-liners duck it exactly as they did the old whistle. */
  const BPM = 92, SPB = 60 / BPM, BAR = 4 * SPB;
  const PROG = [[45, 'm'], [43, 'M'], [41, 'M'], [40, 'M']];   // bass roots (A2 G2 F2 E2) and chord quality, repeated across the 8-bar phrase
  const TRI = { m: [0, 3, 7], M: [0, 4, 7] };
  // whistle lines: [midi, beats] per bar, 8 bars each; a 0 is a rest. Range A4..E6 (a whistle's natural register).
  const LINES = {
    call: [[[0, 1], [76, 1], [81, 1.5], [79, .5]], [[76, 2], [74, 1], [71, 1]], [[72, 1], [77, 1.5], [76, .5], [72, 1]], [[71, 1], [76, 1], [80, 2]],
           [[0, .5], [81, .5], [84, 1.5], [83, .5], [81, 1]], [[79, 1], [76, 1], [74, 2]], [[72, 1.5], [74, .5], [77, 1], [76, 1]], [[76, .75], [80, .75], [83, 1.5], [0, 1]]],
    lone: [[[81, 3], [79, 1]], [[76, 2], [79, 2]], [[77, 3], [76, 1]], [[80, 4]], [[0, 1], [84, 2], [81, 1]], [[83, 1.5], [79, .5], [76, 2]], [[77, 1], [72, 1], [77, 2]], [[80, 2], [76, 2]]],
    chase: [[[76, .5], [76, .5], [81, 1], [79, .5], [76, .5], [72, 1]], [[74, .5], [74, .5], [79, 1], [76, .5], [74, .5], [71, 1]], [[72, .5], [72, .5], [77, 1], [76, .5], [72, .5], [69, 1]], [[71, .5], [76, .5], [80, 1], [83, 1], [80, 1]],
            [[81, 1.5], [84, .5], [88, 1], [84, 1]], [[83, 1], [79, 1], [76, 1], [79, 1]], [[84, 1], [81, 1], [77, 1], [72, 1]], [[80, 1.5], [83, .5], [80, 1], [0, 1]]]
  };
  // a one-shot note frees its whole chain when its source stops (onended), so a long match never builds up dead nodes in the audio graph
  const rel = (src, ...n) => { src.onended = () => { for (const x of n) try { x.disconnect(); } catch (e) { } }; };
  const noiseSrc = (c, dest, t, f, q, type, dur, vel) => { const k = K(), s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain(); s.buffer = k.noiseBuf; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel, t + .004); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + .05); rel(s, s, fl, g); };
  function tom(c, dest, t, vel, f0 = 105) {   // a deep floor-tom / taiko thump: a pitch-dropping sine and a soft skin noise burst
    const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(f0 * 1.7, t); o.frequency.exponentialRampToValueAtTime(f0 * .5, t + .24); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .5, t + .004); g.gain.exponentialRampToValueAtTime(.0008, t + .5);
    o.connect(g); g.connect(dest); o.start(t); o.stop(t + .55); rel(o, o, g); if (!LITE) noiseSrc(c, dest, t, 420, .8, 'lowpass', .07, vel * .25);
  }
  const LITE = !!(K() && K().lite);   // phones / the Android app: the same score with fewer Web Audio nodes per bar (about 40 % fewer), see schedBar
  function bassHit(c, dest, t, m, dur, vel) {   // a round, muted plucked bass
    if (LITE && AMB.n && AMB.n.bassLp) { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.value = mf(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .21, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g); g.connect(AMB.n.bassLp); o.start(t); o.stop(t + dur + .05); rel(o, o, g); return; }
    const f = mf(m), o = c.createOscillator(), o2 = c.createOscillator(), og = c.createGain(), lp = c.createBiquadFilter(), g = c.createGain(); o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = f; o2.frequency.value = f * 2; og.gain.value = .22; lp.type = 'lowpass'; lp.frequency.value = 520;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .2, t + .006); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(lp); o2.connect(og); og.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05); rel(o, o, o2, og, lp, g);
  }
  function chug(c, dest, t, m, vel) {   // a palm-muted rhythm guitar chug: a short, dark sawtooth stab
    const f = mf(m), o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.Q.value = 1.4; lp.frequency.setValueAtTime(f * 5, t); lp.frequency.exponentialRampToValueAtTime(f * 1.3, t + .1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .05, t + .004); g.gain.exponentialRampToValueAtTime(.0008, t + .13); o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + .17); rel(o, o, lp, g);
  }
  function twang(c, dests, t, m, dur, vel) {   // a reverb-soaked baritone-guitar pluck: a bright saw + square that closes down, a tiny pitch scoop on the attack
    const f = mf(m), o = c.createOscillator(), o2 = c.createOscillator(), o2g = c.createGain(), lp = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o2.type = 'square'; o2g.gain.value = .35; o2.frequency.value = f * 1.004;
    o.frequency.setValueAtTime(f * .985, t); o.frequency.linearRampToValueAtTime(f, t + .05); lp.type = 'lowpass'; lp.Q.value = 2.2; lp.frequency.setValueAtTime(f * 6, t); lp.frequency.exponentialRampToValueAtTime(Math.max(260, f * 1.1), t + dur * .8);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vel * .07, t + .004); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(lp); o2.connect(o2g); o2g.connect(lp); lp.connect(g); dests.forEach(d => g.connect(d)); o.start(t); o2.start(t); o.stop(t + dur + .05); o2.stop(t + dur + .05); rel(o, o, o2, o2g, lp, g);
  }
  function drone(c, dest, t, m, dur) {   // the low pad under the chord: root, fifth and octave, a slow swell, a dark lowpass
    (LITE ? [m, m + 7] : [m, m + 7, m + 12]).forEach((mm, i) => { const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.value = mf(mm); o.detune.value = (i - 1) * 6; lp.type = 'lowpass'; lp.frequency.value = 300; lp.Q.value = .7;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.024 - i * .005, t + .9); g.gain.setValueAtTime(.024 - i * .005, t + dur - .1); g.gain.linearRampToValueAtTime(0, t + dur + .9); o.connect(lp); lp.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 1); rel(o, o, lp, g); });
  }
  function whNote(c, wh, t, m, dur, last, tail) {   // one whistle note: a scoop up from the previous pitch, delayed vibrato, a breathy edge
    const f = mf(m), o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter(), v = c.createOscillator(), vg = c.createGain();
    o.type = 'sine'; o2.type = 'triangle'; lp.type = 'lowpass'; lp.frequency.value = 3600; o.frequency.setValueAtTime(last || f * .95, t); o.frequency.exponentialRampToValueAtTime(f, t + (last ? .06 : .1)); o2.frequency.value = f * 2.002;
    v.frequency.value = 5.2 + Math.random() * .6; vg.gain.setValueAtTime(0, t); vg.gain.setValueAtTime(0, t + .18); vg.gain.linearRampToValueAtTime(f * .0055, t + Math.min(.6, dur * .8)); v.connect(vg); vg.connect(o.frequency);
    const pk = .11; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(pk, t + .06); g.gain.setValueAtTime(pk, t + Math.max(.07, dur - .08)); g.gain.linearRampToValueAtTime(0, t + dur + tail);
    const o2g = c.createGain(); o2g.gain.value = .08; o2.connect(o2g); o2g.connect(lp); o.connect(lp); lp.connect(g); g.connect(wh); [o, o2, v].forEach(x => { x.start(t); x.stop(t + dur + tail + .1); }); rel(o, o, o2, v, vg, o2g, lp, g);
    if (!LITE) noiseSrc(c, wh, t, f * 1.6, 3, 'bandpass', Math.min(dur + tail * .5, 1.6), .016);
    return f;
  }
  const MUS = { t: 0, bar: 0, mode: 'brood', line: 'lone', last: 0, prev: '', boost: false };
  function nextPhrase() {   // brooding and galloping phrases alternate with a little chance: never two brooding in a row at the start, and the same line is never played twice running
    const gallop = MUS.prev === '' ? false : MUS.mode === 'brood' ? true : Math.random() < .55;
    MUS.mode = gallop ? 'gallop' : 'brood'; const pool = gallop ? ['call', 'chase'] : ['lone']; let l = pool[Math.floor(Math.random() * pool.length)]; if (l === MUS.line && pool.length > 1) l = pool.find(x => x !== l); MUS.line = l; MUS.prev = MUS.mode;
  }
  function schedBar(c, t0) {
    const n = AMB.n; if (!n) return; if (MUS.boost) { MUS.boost = false; MUS.bar = 0; MUS.prev = 'x'; MUS.mode = 'brood'; }
    if (MUS.bar === 0) nextPhrase();
    const b = MUS.bar, [root, q] = PROG[b % 4], tri = TRI[q], gal = MUS.mode === 'gallop', mus = n.mus, echo = [mus, n.wh];
    drone(c, mus, t0, root + 12, BAR);
    if (gal) {   // the gallop: bass + chug on the long-short-short figure of every beat, the tom on each beat, offbeat rim ticks, a tom fill on the last bar's last beat
      for (let beat = 0; beat < 4; beat++) [[0, 1], [.5, .5], [.75, .72]].forEach(([o, vel]) => { const t = t0 + (beat + o) * SPB; bassHit(c, mus, t, root, .2, vel * (beat === 0 && o === 0 ? 1.15 : 1)); if (!LITE || o === 0) chug(c, mus, t, root + 12, vel); });
      [0, 1, 2, 3].forEach(beat => tom(c, mus, t0 + beat * SPB, beat % 2 ? .42 : .7)); [1, 3].forEach(beat => noiseSrc(c, mus, t0 + (beat + .5) * SPB, 2100, 4, 'bandpass', .05, .06));
      if (b === 7) [[3, .9], [3.5, .6], [3.75, .75]].forEach(([beat, v], i) => tom(c, mus, t0 + beat * SPB, v, 90 - i * 6));
      [0, 1.5, 3].forEach((beat, i) => twang(c, echo, t0 + beat * SPB, root + 24 + tri[i % 3] + (i === 2 ? 12 : 0), 1.1, i === 0 ? 1 : .7));
    } else {   // brooding: a long low bass note, the heartbeat tom, and sparse twang
      bassHit(c, mus, t0, root, BAR * .9, .9); tom(c, mus, t0, .55, 80); tom(c, mus, t0 + 2 * SPB, .32, 80); if (b % 2) tom(c, mus, t0 + 2.5 * SPB, .22, 80);
      twang(c, echo, t0, root + 24, 1.8, .8); if (b % 2 === 0) twang(c, echo, t0 + 2.5 * SPB, root + 24 + tri[2], 1.5, .55);
    }
    // the whistle line for this bar
    let tt = t0; LINES[MUS.line][b].forEach(([m, beats], i, arr) => { const dur = beats * SPB; if (m) { const rest = i === arr.length - 1 && b % 4 === 3 ? 1.2 : .12; MUS.last = whNote(c, n.wh, tt, m, dur, MUS.last, rest); } else MUS.last = 0; tt += dur; });
    if (b === 7) MUS.last = 0; MUS.bar = (b + 1) % 8;
  }
  function ambTick() {
    const k = K(), c = k && k.ctx; if (!AMB.on || !c || !AMB.n) return; const WD = VG.WIND || { k: .15, gust: 0 }, t = c.currentTime, n = AMB.n;
    n.lo.g.gain.setTargetAtTime(.2 + .5 * WD.k, t, .3); n.mid.g.gain.setTargetAtTime(.035 + .3 * WD.gust * WD.gust + .12 * WD.k, t, .25); n.mid.fl.frequency.setTargetAtTime(430 + 720 * WD.gust, t, .3); n.hi.g.gain.setTargetAtTime(.01 + .075 * WD.gust, t, .3);
    if (MUS.t < c.currentTime - .2) MUS.t = c.currentTime + .1;   // (resumed after a stall: restart the bar grid)
    while (MUS.t < c.currentTime + 1.6) { schedBar(c, MUS.t); MUS.t += BAR; }   // look-ahead scheduler: each bar's notes are queued on the audio clock about 1.6 s early
  }
  function ambStop() {
    if (!AMB.on) return; AMB.on = false; clearInterval(AMB.tick); clearTimeout(AMB.dt); const k = K(), c = k && k.ctx, n = AMB.n, g = AMB.g; AMB.n = null; AMB.g = null; AMB.duck = null;
    if (!c || !g) return; const t = c.currentTime; try { g.gain.cancelScheduledValues(t); g.gain.setTargetAtTime(0, t, .25); } catch (e) { }
    setTimeout(() => { try { n.src.forEach(s => s.stop()); g.disconnect(); } catch (e) { } }, 1600);
  }
  function ambWant() { return AU.isOn() && document.documentElement.getAttribute('data-vg-theme') === 'western' && !document.hidden; }
  setInterval(() => { const want = ambWant(); if (want && !AMB.on) ambStart(); else if (!want && AMB.on) ambStop(); }, 500);
  document.addEventListener('vg-theme', e => { if (e.detail !== 'western') ambStop(); });
  VG.ambience = { get on() { return AMB.on; }, start: ambStart, stop: ambStop, duck: ambDuck, whistleNow() { if (AMB.on) MUS.boost = true; }, score: MUS } ;   // whistleNow(): the next bar starts a fresh galloping phrase

  VG.vox = { cue, impact, finish: impact, hush, setClock: f => { clock = f || (() => { const k = K(); return k && k.ctx ? k.ctx.currentTime : 0; }); }, setOn, get on() { return voxOn; }, VOICE, CUSTOM_CAPTURE_CLIPS, preloadClips, loadClip, selfTest, synthVoice: false };
})();
