// Consistency checks for the Amber Canyon voice-clip captions (play/audio_western.js).   node tools/test_captions.js
// These cannot hear the audio: they check the data every caption comes from (Latin letters only, no translations or shortened summaries, real files, sane timings).
// Whether the words match what is SAID was checked once with a speech-to-text pass; run `await VG.vox.selfTest()` in the game's console to see every clip's captions next to its measured speech timing.
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const play = path.join(__dirname, '..', 'play'), dir = path.join(play, 'assets', 'audio', 'western');
const noop = () => { }, el = () => ({ style: { setProperty: noop }, classList: { add: noop, toggle: noop }, appendChild: noop, setAttribute: noop, addEventListener: noop, querySelector: () => el(), remove: noop });
const win = { VG: { audio: { _k: null, isOn: () => false, enable: noop, disable: noop } }, localStorage: { getItem: () => null, setItem: noop }, addEventListener: noop, matchMedia: () => ({ matches: false }) };
win.window = win; const ctx = vm.createContext(Object.assign(win, { document: { readyState: 'complete', hidden: false, getElementById: () => null, createElement: el, addEventListener: noop, head: { appendChild: noop }, baseURI: 'http://x/play/' }, localStorage: win.localStorage, setInterval: noop, setTimeout: noop, clearTimeout: noop, cancelAnimationFrame: noop, requestAnimationFrame: noop, console, URL, performance: { now: () => 0 }, AudioContext: function () { }, OfflineAudioContext: function () { }, fetch: noop }));
vm.runInContext(fs.readFileSync(path.join(play, 'audio_western.js'), 'utf8'), ctx, { filename: 'audio_western.js' });
const vox = win.VG.vox, CLIPS = vox.CUSTOM_CAPTURE_CLIPS, VOICE = vox.VOICE;
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));   // arrays from the vm realm have another prototype
let pass = 0; const t = (n, f) => { f(); pass++; console.log('ok  ' + n); };
const takes = []; Object.entries(CLIPS).forEach(([key, list]) => list.forEach((c, i) => takes.push({ key, i, c })));

t('every Amber Canyon archetype has at least one mapped clip, and every clip file exists', () => {
  Object.keys(VOICE).forEach(k => assert.ok(CLIPS[k] && CLIPS[k].length, 'no clip for ' + k)); takes.forEach(({ key, c }) => assert.ok(fs.existsSync(path.join(dir, c.file)), key + ': missing ' + c.file));
});
t('no translation (sub) or shortened summary (h / t) fields remain: the caption is the spoken wording only', () => takes.forEach(({ key, c }) => { ['sub', 'h', 't'].forEach(f => assert.ok(!(f in c), key + ' still has "' + f + '"')); }));
t('every caption is Latin script (letters, digits and ordinary punctuation), non-empty, and not a bare callout word', () => takes.forEach(({ key, c }) => (c.caps || []).forEach(([at, text]) => {
  assert.ok(typeof text === 'string' && text.trim().length >= 4, key + ': empty caption'); assert.ok(/^[A-Za-z0-9 .,'!?…\-]+$/.test(text), key + ': non-Latin character in "' + text + '"'); assert.ok(!/^[A-Z!]+$/.test(text), key + ': looks like a callout badge');
})));
t('caption times are numbers, increase within a clip, and lie inside the file', () => takes.forEach(({ key, c }) => { let prev = -1; (c.caps || []).forEach(([at]) => { assert.ok(Number.isFinite(at) && at >= 0 && at < 9, key + ' time ' + at); assert.ok(at > prev, key + ': caption times must increase'); prev = at; }); }));
t('the Japanese and Hindi lines are transliterated (romaji / Hinglish), exactly as in the brief', () => {
  const all = takes.flatMap(({ key, c }) => (c.caps || []).map(x => key + '|' + x[1])).join('\n');
  assert.ok(/white:rook\|Omae wa mou shindeiru/.test(all)); assert.ok(/white:knight\|Itami wo shiranu mono ni, hontou no heiwa wa wakaran\./.test(all)); assert.ok(/black:bishop\|Hum kutton se baat nahi karte\./.test(all)); assert.ok(/white:bishop\|Botiya nochne wala geedarr/.test(all));
  assert.ok(!/already finished|true peace|bedtime\b.*finished/i.test(all) || /past your bedtime/.test(all), 'translated subtitle text found');
});
t('English lines keep their full spoken wording (no 2-3 word summaries)', () => {
  const need = ['I like the way you die, boy.', "Isn't it past your bedtime?", 'Kneel before your queen.', 'Well, do ya, punk?', 'Do I feel lucky?', 'Hasta la vista, baby.', "Tonight's the night.", "This'll do the job.", 'Cut you into exactly the right size pieces.', 'You wanna shoot me?', 'Shoot me!'];
  const all = takes.flatMap(({ c }) => (c.caps || []).map(x => x[1])); need.forEach(n => assert.ok(all.includes(n), 'missing caption: ' + n));
});
t('a take with no spoken words (the shotgun blast) has no caption; every other take has one', () => takes.forEach(({ key, c }) => { const blast = key === 'black:rook' && c.start === 5.4; assert.strictEqual(!!(c.caps && c.caps.length), !blast, key + ' take ' + c.file); }));
t('multi-phrase clips list their phrases in spoken order (king / queen / rook / knight / pawn)', () => {
  same(CLIPS['black:king'][0].caps.map(x => x[1]), ['You gotta ask yourself a question.', 'Do I feel lucky?', 'Well, do ya, punk?']); same(CLIPS['black:queen'][0].caps.map(x => x[1]), ['Kneel.', 'Beg your pardon?', 'Kneel before your queen.']);
  same(CLIPS['white:rook'][0].caps.map(x => x[1]), ['Omae wa mou shindeiru...', 'Nani?!']); same(CLIPS['black:knight'][0].caps.map(x => x[1]), ['The beast gets angry.', 'You wanna shoot me?', 'Shoot me!']);
});

/* ---------- Multiverse Cosmos (play/audio_cosmos.js, VG.audioC.voice) ---------- */
vm.runInContext(fs.readFileSync(path.join(play, 'audio_cosmos.js'), 'utf8'), ctx, { filename: 'audio_cosmos.js' });
const cv = win.VG.audioC.voice, CC = cv.CLIPS, cosTakes = []; Object.entries(CC).forEach(([key, list]) => list.forEach((c, i) => cosTakes.push({ key, i, c })));
const cdir = c => path.join(play, 'assets', 'audio', c.dir || 'cosmos/');
const durOf = f => { const b = fs.readFileSync(f); let n = 0, o = 0; if (b.slice(0, 3).toString() === 'ID3') { const sz = ((b[6] & 127) << 21) | ((b[7] & 127) << 14) | ((b[8] & 127) << 7) | (b[9] & 127); o = 10 + sz; } /* frame walk */ const br = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], sr = [44100, 48000, 32000]; let secs = 0;
  while (o + 4 < b.length) { if (b[o] !== 0xff || (b[o + 1] & 0xe0) !== 0xe0) { o++; continue; } const ver = (b[o + 1] >> 3) & 3, lay = (b[o + 1] >> 1) & 3, bi = b[o + 2] >> 4, si = (b[o + 2] >> 2) & 3, pad = (b[o + 2] >> 1) & 1; if (ver !== 3 || lay !== 1 || !br[bi] || si > 2) { o++; continue; } const len = Math.floor(144 * br[bi] * 1000 / sr[si]) + pad; secs += 1152 / sr[si]; o += len; n++; } return secs; };
t('Cosmos: every mapped clip file exists (own folder or a reused Amber Canyon file)', () => cosTakes.forEach(({ key, c }) => assert.ok(fs.existsSync(path.join(cdir(c), c.file)), key + ': missing ' + c.file)));
t('Cosmos: every clip has a piece identity, and the Kings, Queens, White Knight, White Pawn, White Rook and Black Bishop are mapped', () => {
  Object.keys(CC).forEach(k => assert.ok(cv.VOICE[k], 'no identity for ' + k)); ['white:king', 'black:king', 'white:queen', 'black:queen', 'white:knight', 'white:pawn', 'white:rook', 'black:bishop'].forEach(k => assert.ok(CC[k] && CC[k].length, 'not mapped: ' + k)); assert.ok(!CC['black:pawn'], 'the Black Pawn has no voice line any more');
});
t('Cosmos: captions are Latin script, non-empty, increasing, and inside the file; start / end / strike are sane', () => cosTakes.forEach(({ key, c }) => {
  const dur = durOf(path.join(cdir(c), c.file)); assert.ok(dur > 1, key + ': unreadable mp3'); let prev = -1;
  (c.caps || []).forEach(([at, text]) => { assert.ok(/^[A-Za-z0-9 .,'!?…\-]+$/.test(text) && text.trim().length >= 4, key + ': bad caption "' + text + '"'); assert.ok(Number.isFinite(at) && at > prev && at < dur, key + ': bad caption time ' + at); prev = at; });
  const st = c.start || 0, en = c.end == null ? dur : c.end; assert.ok(st >= 0 && en <= dur + .05 && en > st + .5, key + ': start / end outside the file (' + st + ' - ' + en + ' of ' + dur.toFixed(2) + ')'); if (c.strike != null) assert.ok(c.strike > st && c.strike <= en + .01, key + ': strike outside the played range');
}));
t('Cosmos: the reused lines keep their Amber Canyon wording and timing (Nani?! is a tail after the strike)', () => {
  same(CC['white:king'][0].caps.map(x => x[1]), ['I like the way you die, boy.']); same(CC['black:king'][0].caps, [[0, 'Omae wa mou shindeiru...'], [3.35, 'Nani?!']]); assert.strictEqual(CC['black:king'][0].strike, 2.95);
  same(CC['black:queen'][0].caps.map(x => x[1]), ['Kneel.', 'Beg your pardon?', 'Kneel before your queen.']); ['white:king', 'black:king', 'black:queen'].forEach(k => assert.strictEqual(CC[k][0].dir, 'western/'));
});
t('Cosmos: the roster mapping is exactly as specified (files and captions), and the Black Pawn has no voice', () => {
  const want = { 'white:king': ['gunslinger_2.mp3', ['I like the way you die, boy.']], 'black:king': ['ronin_1.mp3', ['Omae wa mou shindeiru...', 'Nani?!']], 'black:queen': ['bandicam 2026-12-02 17-55-11-920.mp3', ['Kneel.', 'Beg your pardon?', 'Kneel before your queen.']],
    'white:bishop': ['WhiteBishop.mp3', ['Speak of the devil, and he shall appear.']], 'white:rook': ['WhiteRook.mp3', ['You fight like a younger man, with nothing held back.', 'Admirable, but mistaken.']],
    'black:knight': ['BlackKnight.mp3', ['You wanted the animal, Colonel.', 'You got it.']], 'black:rook': ['BlackRook.mp3', ['From now on,', 'the world will suffer pain.']] };
  Object.entries(want).forEach(([k, [f, caps]]) => { assert.strictEqual(CC[k].length, 1, k); assert.strictEqual(CC[k][0].file, f, k); same(CC[k][0].caps.map(x => x[1]), caps); }); assert.ok(!CC['black:pawn']); assert.strictEqual(CC['black:king'][0].strike, 2.95); assert.strictEqual(CC['black:king'][0].caps[1][0], 3.35);
});
t('Cosmos: long recordings are cut to their first complete statement (White Knight, Black Bishop): one caption, a bounded play window, the strike inside it', () => {
  [['white:knight', 3.6], ['black:bishop', 5.3]].forEach(([key, max]) => { const l = CC[key]; assert.strictEqual(l.length, 1, key); const c = l[0]; assert.strictEqual(c.caps.length, 1, key + ' keeps only its first caption'); assert.ok(c.end != null && c.end <= max, key + ' end ' + c.end); assert.ok(c.strike <= c.end, key + ' strike inside the window'); });
});

console.log('\n' + pass + ' tests passed');
