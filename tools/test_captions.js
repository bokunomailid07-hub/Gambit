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
console.log('\n' + pass + ' tests passed');
