// Tests for the saved game / Continue logic (play/js/savegame.js).   node tools/test_savegame.js
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const win = {}; win.self = win; win.window = win; const ctx = vm.createContext(win);
['chess_rules.js', 'savegame.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'play', 'js', f), 'utf8'), ctx, { filename: f }));
const CH = win.VG.chess, SG = win.VG.savegame; let pass = 0; const t = (n, f) => { f(); pass++; console.log('ok  ' + n); };
const mem = init => { const d = Object.assign({}, init || {}); return { d, getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); }, removeItem: k => { delete d[k]; } }; };
const same = (a, b, m) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b), m);   // (objects built inside the vm context have another Array prototype)
const OPEN = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5c6', 'd7c6', 'e1g1'];   // Ruy Lopez exchange: a capture and a castle
const good = o => Object.assign({ moves: OPEN, mode: 'cpu', theme: 'stone', view: 'white', level: 4 }, o || {});

t('write then read returns the same game', () => { const s = mem(), g = SG.create(s); assert.strictEqual(g.read(), null); assert.ok(g.write(good())); same(g.read(), Object.assign(good(), { t: g.read().t })); assert.ok(g.read().t > 0); });
t('clear removes the save, and clearing nothing is harmless', () => { const s = mem(), g = SG.create(s); g.write(good()); g.clear(); assert.strictEqual(g.read(), null); g.clear(); assert.ok(!('vg-save' in s.d)); });
t('replay: position, SAN, UCI, captures, repetition keys and undo stack are rebuilt', () => {
  const r = SG.replay(CH, OPEN); assert.ok(r); assert.strictEqual(r.uci.length, 9); assert.strictEqual(r.san.length, 9); assert.strictEqual(r.keys.length, 10); assert.strictEqual(r.stack.length, 9);
  assert.strictEqual(r.san[0], 'e4'); assert.strictEqual(r.san[4], 'Bb5'); assert.strictEqual(r.san[8], 'O-O'); assert.ok(/x/.test(r.san[6]), 'Bxc6');
});
t('replay: captures are listed by the colour of the captured piece', () => {
  const r = SG.replay(CH, OPEN); same(r.cap.w, ['wB'], 'white lost its bishop to ...dxc6'); same(r.cap.b, ['bN'], 'black lost its knight to Bxc6');
});
t('replay: each undo-stack entry is the state before that move', () => {
  const r = SG.replay(CH, OPEN); same(r.stack[0].san, []); assert.strictEqual(r.stack[0].last, null); assert.strictEqual(r.stack[3].uci.length, 3); assert.strictEqual(r.stack[3].st.turn, 'b'); assert.strictEqual(r.stack[8].keys.length, 9);
  const direct = OPEN.reduce((st, u) => { const f = [u.charCodeAt(0) - 97, +u[1] - 1], to = [u.charCodeAt(2) - 97, +u[3] - 1]; return CH.apply(st, CH.legalMoves(st).find(m => m.from[0] === f[0] && m.from[1] === f[1] && m.to[0] === to[0] && m.to[1] === to[1])); }, CH.initial());
  assert.strictEqual(CH.posKey(r.st), CH.posKey(direct));
});
t('replay: en passant, promotion (with the piece letter) and the captured pawn', () => {
  const r = SG.replay(CH, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6']); assert.ok(r); same(r.cap.b, ['bP']); assert.strictEqual(r.st.board[4][3], null, 'the pawn that moved two squares is gone');
  const p = SG.replay(CH, ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6a7', 'b7a6', 'a7b8q']); assert.ok(p); assert.strictEqual(p.st.board[7][1], 'wQ'); assert.strictEqual(p.uci[8], 'a7b8q'); same(p.cap.b.slice(-1), ['bN']);
});
t('replay refuses an illegal move, a bad token, a wrong promotion letter and over-long input', () => {
  assert.strictEqual(SG.replay(CH, ['e2e5']), null); assert.strictEqual(SG.replay(CH, ['e2e4', 'e2e4']), null); assert.strictEqual(SG.replay(CH, ['e2-e4']), null); assert.strictEqual(SG.replay(CH, [5]), null);
  assert.strictEqual(SG.replay(CH, ['e2e4q']), null, 'a promotion letter on a normal move'); assert.strictEqual(SG.replay(CH, 'e2e4'), null); assert.strictEqual(SG.replay(CH, new Array(SG.MAX_MOVES + 1).fill('e2e4')), null);
  assert.ok(SG.replay(CH, []), 'an empty list is the starting position');
});
t('corrupt, hostile or wrongly shaped saves read as "no save"', () => {
  const bad = ['not json', 'null', '[]', '"x"', '{}', JSON.stringify({ v: 2, moves: OPEN, mode: 'cpu', theme: 'stone' }), JSON.stringify({ v: 1, moves: [], mode: 'cpu', theme: 'stone' }), JSON.stringify({ v: 1, moves: ['<script>'], mode: 'cpu', theme: 'stone' }),
    JSON.stringify({ v: 1, moves: OPEN, mode: 'god', theme: 'stone' }), JSON.stringify({ v: 1, moves: OPEN, mode: 'cpu', theme: 'neon' }), JSON.stringify({ v: 1, moves: 'e2e4', mode: 'cpu', theme: 'stone' }), JSON.stringify({ v: 1, moves: [1, 2], mode: 'cpu', theme: 'stone' })];
  bad.forEach(raw => assert.strictEqual(SG.create(mem({ 'vg-save': raw })).read(), null, raw));
  const odd = SG.create(mem({ 'vg-save': JSON.stringify({ v: 1, moves: OPEN, mode: 'duo', theme: 'western', view: 'sideways', level: 'abc' }) })).read(); assert.strictEqual(odd.view, 'white'); assert.strictEqual(odd.level, 1); assert.strictEqual(odd.theme, 'western');
});
t('missing or throwing storage never throws', () => {
  const g0 = SG.create(null); assert.strictEqual(g0.read(), null); assert.strictEqual(g0.write(good()), false); g0.clear();
  const boom = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('blocked'); } }, g1 = SG.create(boom); assert.strictEqual(g1.read(), null); assert.strictEqual(g1.write(good()), false); g1.clear();
});
console.log('\n' + pass + ' tests passed');
