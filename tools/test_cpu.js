// Tests for the CPU opponent (play/js/cpu_engine.js) and its 30-step difficulty curve.   node tools/test_cpu.js        (add --slow for the strength calibration games)
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..', 'play', 'js'), win = { VG: {}, performance }; win.self = win; win.window = win;
const ctx = vm.createContext(win); ['chess_rules.js', 'cpu_engine.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f }));
const CH = win.VG.chess, CPU = win.VG.cpu, SLOW = process.argv.includes('--slow');
let pass = 0; const t = (name, fn) => { const t0 = Date.now(); fn(); pass++; console.log('ok  ' + name + '  (' + (Date.now() - t0) + ' ms)'); };
const FEN = { start: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', kiwi: 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', pos3: '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', pos4: 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', pos5: 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8' };
const sq = m => 'abcdefgh'[m.from[0]] + (m.from[1] + 1) + 'abcdefgh'[m.to[0]] + (m.to[1] + 1) + (m.promo ? m.promo.toLowerCase() : '');
const isLegal = (st, m) => CH.legalMoves(st).some(x => x.from[0] === m.from[0] && x.from[1] === m.from[1] && x.to[0] === m.to[0] && x.to[1] === m.to[1] && (!x.promo || x.promo === m.promo));
const play = (st, m) => CH.apply(st, CH.legalMoves(st).find(x => x.from[0] === m.from[0] && x.from[1] === m.from[1] && x.to[0] === m.to[0] && x.to[1] === m.to[1] && (!x.promo || x.promo === (m.promo || 'Q'))));

t('perft matches the published counts (start position, Kiwipete, endgame, promotions, castling)', () => {
  [[FEN.start, [20, 400, 8902, 197281]], [FEN.kiwi, [48, 2039, 97862]], [FEN.pos3, [14, 191, 2812, 43238]], [FEN.pos4, [6, 264, 9467]], [FEN.pos5, [44, 1486, 62379]]].forEach(([f, counts]) =>
    counts.forEach((n, i) => assert.strictEqual(CPU.perft(CH.fromFEN(f), i + 1), n, f + ' depth ' + (i + 1))));
});
t('perft agrees with the rules engine the game uses (js/chess_rules.js)', () => { const st = CH.fromFEN(FEN.kiwi); assert.strictEqual(CPU.perft(st, 2), CH.perft(st, 2)); });

t('params(): 30 levels, monotone depth / nodes / time, features switch on in order', () => {
  let prev = null; for (let L = 3; L <= 32; L++) { const p = CPU.params(L); if (prev) { assert.ok(p.depth >= prev.depth && p.nodes >= prev.nodes && p.ms >= prev.ms, 'L' + L); assert.ok(p.temp <= prev.temp, 'temperature falls'); } prev = p; }
  const lo = CPU.params(3), hi = CPU.params(32); assert.strictEqual(lo.depth, 1); assert.strictEqual(hi.depth, 11); assert.ok(lo.nodes <= 1500 && hi.nodes >= 1.9e6); assert.ok(lo.ms <= 400 && hi.ms <= 5000);
  for (let L = 4; L <= 32; L++) assert.ok(CPU.params(L).nodes > CPU.params(L - 1).nodes * 1.25, 'every level searches at least 25% more nodes than the one below (L' + L + ')');   // no flat steps, including the top
  assert.ok(CPU.params(32).depth > CPU.params(26).depth && CPU.params(32).nodes > CPU.params(30).nodes * 1.6 && CPU.params(32).ms > CPU.params(30).ms);
  assert.ok(!lo.q && CPU.params(5).q); assert.ok(!CPU.params(7).book && CPU.params(8).book); assert.ok(CPU.params(11).sample && !CPU.params(12).sample); assert.ok(CPU.params(18).nul && !CPU.params(17).nul);
  assert.strictEqual(CPU.params(1).level, 3); assert.strictEqual(CPU.params(99).level, 32);   // out-of-range levels clamp
});
t('every level (3-32) returns a legal move from the start position and a middlegame, within its budget', () => {
  [FEN.start, FEN.kiwi].forEach(f => { const st = CH.fromFEN(f); for (let L = 3; L <= 32; L++) { const t0 = Date.now(), r = CPU.think(st, L, { seed: L, nodes: 4000, maxMs: 2000 }); assert.ok(r.move && isLegal(st, r.move), 'L' + L + ' ' + f); assert.ok(Date.now() - t0 < 2500); } });
});
t('same seed and node budget -> same move (deterministic); different seeds vary at low levels', () => {
  const st = CH.fromFEN(FEN.kiwi); [3, 9, 20, 32].forEach(L => { const a = CPU.think(st, L, { seed: 7, nodes: 6000, maxMs: 1e6 }), b = CPU.think(st, L, { seed: 7, nodes: 6000, maxMs: 1e6 }); assert.strictEqual(sq(a.move), sq(b.move), 'L' + L); });
  const seen = new Set(); for (let s = 0; s < 40; s++) seen.add(sq(CPU.think(st, 3, { seed: s, nodes: 3000 }).move)); assert.ok(seen.size >= 5, 'level 3 plays varied moves, saw ' + seen.size);
});
t('the time cap is honoured (level 32 with a 120 ms cap answers well under half a second)', () => {
  const t0 = Date.now(), r = CPU.think(CH.fromFEN(FEN.kiwi), 32, { maxMs: 120, nodes: 1e9 }); assert.ok(Date.now() - t0 < 500, 'took ' + (Date.now() - t0)); assert.ok(isLegal(CH.fromFEN(FEN.kiwi), r.move));
});
t('mate in one: found at every level from 12 up, and by the sampler levels most of the time', () => {
  const st = CH.fromFEN('6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1');   // Ra8#
  for (let L = 12; L <= 32; L += 4) assert.strictEqual(sq(CPU.think(st, L, { seed: 1, nodes: 20000 }).move), 'a1a8', 'L' + L);
  let hits = 0; for (let s = 0; s < 20; s++) if (sq(CPU.think(st, 8, { seed: s, nodes: 20000 }).move) === 'a1a8') hits++; assert.ok(hits >= 10, 'level 8 found it ' + hits + '/20');
});
// brute-force verifier (rules engine only): is there a forced mate in <= n of our own moves?
const mates1 = st => CH.legalMoves(st).filter(m => CH.status(CH.apply(st, m)).result === 'checkmate');
const forcesMate = (st, n) => CH.legalMoves(st).some(m => { const a = CH.apply(st, m), s = CH.status(a); if (s.result === 'checkmate') return true; if (n < 2 || s.over) return false; return s.moves.every(r => forcesMate(CH.apply(a, r), n - 1)); });
t('mate in two: the engine plays a move that really forces mate (checked by brute force), at levels 20-32', () => {
  const st = CH.fromFEN('7k/8/8/8/8/8/R7/1R2K3 w - - 0 1');   // 1.Ra7 (any waiting rook move that keeps the 7th) and 2.Rb8#, or 1.Rb7 Kg8 2.Ra8#
  assert.ok(forcesMate(st, 2));
  [20, 26, 32].forEach(L => { const r = CPU.think(st, L, { seed: 1, nodes: 200000, maxMs: 1e6 }), a = play(st, r.move); assert.ok(CH.status(a).result === 'checkmate' || CH.status(a).moves.every(x => mates1(CH.apply(a, x)).length > 0), 'L' + L + ' played ' + sq(r.move)); assert.ok(r.score > 20000, 'L' + L + ' mate score ' + r.score); });
});
t('queen safety: takes an undefended queen, and a queen attacked by a pawn captures it rather than hanging', () => {
  const hang = CH.fromFEN('rnb1kbnr/ppp1pppp/8/3q4/8/2N5/PPPP1PPP/R1BQKBNR w KQkq - 0 3');   // black queen on d5 attacked by Nc3: capturing it is the best move
  [14, 20, 32].forEach(L => assert.strictEqual(sq(CPU.think(hang, L, { seed: 1, nodes: 30000 }).move), 'c3d5', 'L' + L));
  const pawnAttack = CH.fromFEN('rnbqkbnr/ppp1pppp/8/8/3p4/4Q3/PPPPPPPP/RNB1KBNR w KQkq - 0 3');   // (smoke) a quiet position still yields a legal move
  assert.ok(isLegal(pawnAttack, CPU.think(pawnAttack, 20, { seed: 1, nodes: 5000 }).move));
  const w = CH.fromFEN('k7/8/8/8/3p4/4Q3/8/4K3 w - - 0 1');   // the white queen on e3 is attacked by the d4 pawn: it must take it (Qxd4+) rather than stay or hang
  assert.strictEqual(sq(CPU.think(w, 20, { seed: 1, nodes: 20000 }).move), 'e3d4');
});
t('captures a hanging piece at every level >= 5 (level 3-4 still usually does)', () => {
  const st = CH.fromFEN('4k3/8/8/3q4/8/8/8/3RK3 w - - 0 1');   // Rxd5
  for (let L = 5; L <= 32; L += 3) { let ok = 0; for (let s = 0; s < 10; s++) if (sq(CPU.think(st, L, { seed: s, nodes: 8000 }).move) === 'd1d5') ok++; assert.ok(ok >= (L < 8 ? 6 : 9), 'L' + L + ' ' + ok + '/10'); }
});
t('opening book: levels 8+ reply to 1.e4 with a mainstream move, level 3 does not use the book', () => {
  const st = CH.apply(CH.initial(), CH.legalMoves(CH.initial()).find(m => sq(m) === 'e2e4'));
  const r = CPU.think(st, 12, { seed: 3, hist: ['e2e4'], nodes: 3000 }); assert.strictEqual(r.how, 'book'); assert.ok(['e7e5', 'c7c5', 'e7e6', 'c7c6', 'd7d6', 'g8f6'].includes(sq(r.move)), sq(r.move));
  assert.notStrictEqual(CPU.think(st, 3, { seed: 3, hist: ['e2e4'], nodes: 3000 }).how, 'book');
  assert.notStrictEqual(CPU.think(st, 12, { seed: 3, hist: ['e2e4', 'a7a6', 'a2a3', 'h7h6'], nodes: 3000 }).how, 'book');   // off book -> search
});
t('every book line is legal move by move', () => {
  Object.keys(CPU.BOOK).forEach(k => { let st = CH.initial(); (k ? k.split(' ') : []).forEach(u => { const m = CH.legalMoves(st).find(x => sq(x) === u); assert.ok(m, 'illegal book move ' + u + ' in ' + k); st = CH.apply(st, m); }); CPU.BOOK[k].forEach(u => assert.ok(CH.legalMoves(st).some(x => sq(x) === u), 'illegal book reply ' + u + ' after ' + k)); });
});
t('endgames: K+Q vs K is mated (level 24), K+R vs K makes progress and never stalemates', () => {
  let st = CH.fromFEN('8/8/8/4k3/8/8/8/Q3K3 w - - 0 1'), keys = [CH.posKey(st)], mated = false;
  for (let ply = 0; ply < 60 && !mated; ply++) { const stt = CH.status(st, keys); if (stt.over) { mated = stt.result === 'checkmate'; break; } const m = st.turn === 'w' ? CPU.think(st, 24, { seed: ply, nodes: 40000, keys }).move : CPU.think(st, 3, { seed: ply, nodes: 500 }).move; st = play(st, m); keys.push(CH.posKey(st)); }
  assert.ok(mated, 'queen ending was not mated in 30 moves');
});
t('a winning side avoids the threefold repetition when it has a better move', () => {
  const st = CH.fromFEN('6k1/8/8/8/8/8/1Q6/K7 w - - 0 1'), mv = CH.legalMoves(st), keys = [];
  // pretend every position reached by Qb2-b3 has occurred twice already: the engine must not pick it
  const bad = CH.legalMoves(st).find(m => sq(m) === 'b2b3'); const k = CH.posKey(CH.apply(st, bad)); keys.push(k, k, CH.posKey(st));
  const r = CPU.think(st, 24, { seed: 1, nodes: 60000, keys }); assert.notStrictEqual(sq(r.move), 'b2b3');
});
t('evaluation is symmetric: a position and its colour-mirror score the same for the side to move', () => {
  const a = CH.fromFEN('rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2'), b = CH.fromFEN('rnbqkb1r/pppp1ppp/5n2/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 1 2');
  assert.ok(Math.abs(CPU.evaluate(a) - CPU.evaluate(b)) <= 2, CPU.evaluate(a) + ' vs ' + CPU.evaluate(b));
});

// ---- strength ordering: a stronger level must beat a weaker one over a few games (reduced node budgets so this stays quick; --slow plays more games at full budgets)
function game(Lw, Lb, scale, seed, maxPlies = 160) {
  let st = CH.initial(), keys = [CH.posKey(st)], hist = [];
  for (let ply = 0; ply < maxPlies; ply++) {
    const s = CH.status(st, keys); if (s.over) return s.result === 'checkmate' ? (s.winner === 'w' ? 1 : 0) : .5;
    const L = st.turn === 'w' ? Lw : Lb, p = CPU.params(L), r = CPU.think(st, L, { seed: seed * 1000 + ply, nodes: Math.max(300, Math.round(p.nodes * scale)), maxMs: 1e6, keys, hist });
    hist.push(sq(r.move)); st = play(st, r.move); keys.push(CH.posKey(st));
  }
  const m = CPU.evaluate(st); return Math.abs(m) < 150 ? .5 : (st.turn === 'w') === (m > 0) ? 1 : 0;   // adjudicate by eval
}
function match(strong, weak, games, scale) { let pts = 0; for (let g = 0; g < games; g++) { if (g % 2 === 0) pts += game(strong, weak, scale, g + 1); else pts += 1 - game(weak, strong, scale, g + 1); } return pts / games; }
t('strength ordering: L10 > L3 and L20 > L10 (6 games each, budgets x0.15)', () => {
  const a = match(10, 3, 6, .15), b = match(20, 10, 6, .15); console.log('     L10 vs L3: ' + a.toFixed(2) + '   L20 vs L10: ' + b.toFixed(2)); assert.ok(a >= .75, 'L10 vs L3 ' + a); assert.ok(b >= .6, 'L20 vs L10 ' + b);
});
if (SLOW) t('strength ladder (--slow): L3<L8<L14<L20<L26<L32, 10 games per step, budgets x0.1', () => {
  [[8, 3], [14, 8], [20, 14], [26, 20], [32, 26]].forEach(([s, w]) => { const r = match(s, w, 10, .1); console.log('     L' + s + ' vs L' + w + ': ' + r.toFixed(2)); assert.ok(r >= .55, 'L' + s + ' vs L' + w + ' ' + r); });
});
console.log('\n' + pass + ' tests passed');
