/* Void Gambit - the rules of chess (VG.chess). A pure engine with no graphics: legal move generation, check, checkmate, stalemate, castling, en passant,
   promotion, and the automatic draws (fifty-move rule, insufficient material, threefold repetition). Squares are [c, r]: c = file 0..7 (a..h), r = rank 0..7
   (r = 0 is White's back rank, the one nearest the camera). Pieces are two-letter codes: colour (w / b) + P N B R Q K. */
(function () {
  const VG = window.VG = window.VG || {};
  const inB = (c, r) => c >= 0 && c < 8 && r >= 0 && r < 8, opp = col => (col === 'w' ? 'b' : 'w');
  const KN = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]], KG = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], DG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], OR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const FILES = 'abcdefgh', sqName = (c, r) => FILES[c] + (r + 1);

  function initial() {
    const back = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'], b = Array.from({ length: 8 }, () => Array(8).fill(null));
    for (let c = 0; c < 8; c++) { b[0][c] = 'w' + back[c]; b[1][c] = 'wP'; b[6][c] = 'bP'; b[7][c] = 'b' + back[c]; }
    return { board: b, turn: 'w', castle: { wK: 1, wQ: 1, bK: 1, bQ: 1 }, ep: null, half: 0, full: 1 };
  }
  // FEN (rank 8 first) -> state; used by the self-tests
  function fromFEN(fen) {
    const [pl, tn, ca, ep, hm, fm] = fen.split(' '), b = Array.from({ length: 8 }, () => Array(8).fill(null)); pl.split('/').forEach((row, i) => { let c = 0; for (const ch of row) { if (/\d/.test(ch)) c += +ch; else { b[7 - i][c++] = (ch === ch.toUpperCase() ? 'w' : 'b') + ch.toUpperCase(); } } });
    return { board: b, turn: tn, castle: { wK: +ca.includes('K'), wQ: +ca.includes('Q'), bK: +ca.includes('k'), bQ: +ca.includes('q') }, ep: ep && ep !== '-' ? [FILES.indexOf(ep[0]), +ep[1] - 1] : null, half: +(hm || 0), full: +(fm || 1) };
  }

  // is square (c, r) attacked by a piece of colour `by`?
  function attacked(b, c, r, by) {
    const pr = by === 'w' ? r - 1 : r + 1; for (const dc of [-1, 1]) if (inB(c + dc, pr) && b[pr][c + dc] === by + 'P') return true;
    for (const [dc, dr] of KN) if (inB(c + dc, r + dr) && b[r + dr][c + dc] === by + 'N') return true;
    for (const [dc, dr] of KG) if (inB(c + dc, r + dr) && b[r + dr][c + dc] === by + 'K') return true;
    for (const [dc, dr] of DG) { let x = c + dc, y = r + dr; while (inB(x, y)) { const p = b[y][x]; if (p) { if (p[0] === by && (p[1] === 'B' || p[1] === 'Q')) return true; break; } x += dc; y += dr; } }
    for (const [dc, dr] of OR) { let x = c + dc, y = r + dr; while (inB(x, y)) { const p = b[y][x]; if (p) { if (p[0] === by && (p[1] === 'R' || p[1] === 'Q')) return true; break; } x += dc; y += dr; } }
    return false;
  }
  const kingSq = (b, col) => { for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b[r][c] === col + 'K') return [c, r]; return null; };
  const inCheck = (st, col = st.turn) => { const k = kingSq(st.board, col); return !!k && attacked(st.board, k[0], k[1], opp(col)); };

  // pseudo-legal moves (may leave the own king in check; filtered by legalMoves)
  function pseudo(st) {
    const b = st.board, col = st.turn, out = [], push = (f, t, p, o = {}) => out.push(Object.assign({ from: f, to: t, piece: p, cap: null, ep: false, castle: null, promo: null }, o));
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
      const pc = b[r][c]; if (!pc || pc[0] !== col) continue; const t = pc[1], f = [c, r];
      if (t === 'P') {
        const dir = col === 'w' ? 1 : -1, last = col === 'w' ? 7 : 0, start = col === 'w' ? 1 : 6, add = (to, cap, ep) => { if (to[1] === last) ['Q', 'R', 'B', 'N'].forEach(pr => push(f, to, 'P', { cap, promo: pr })); else push(f, to, 'P', { cap, ep }); };
        if (inB(c, r + dir) && !b[r + dir][c]) { add([c, r + dir], null, false); if (r === start && !b[r + 2 * dir][c]) push(f, [c, r + 2 * dir], 'P'); }
        for (const dc of [-1, 1]) { const x = c + dc, y = r + dir; if (!inB(x, y)) continue; if (b[y][x] && b[y][x][0] !== col) add([x, y], b[y][x], false); else if (!b[y][x] && st.ep && st.ep[0] === x && st.ep[1] === y) add([x, y], b[r][x], true); }
      } else if (t === 'N' || t === 'K') {
        for (const [dc, dr] of (t === 'N' ? KN : KG)) { const x = c + dc, y = r + dr; if (inB(x, y) && (!b[y][x] || b[y][x][0] !== col)) push(f, [x, y], t, { cap: b[y][x] }); }
        if (t === 'K') { const hr = col === 'w' ? 0 : 7, en = opp(col);
          if (c === 4 && r === hr && !attacked(b, 4, hr, en)) {
            if (st.castle[col + 'K'] && b[hr][7] === col + 'R' && !b[hr][5] && !b[hr][6] && !attacked(b, 5, hr, en) && !attacked(b, 6, hr, en)) push(f, [6, hr], 'K', { castle: 'K' });
            if (st.castle[col + 'Q'] && b[hr][0] === col + 'R' && !b[hr][1] && !b[hr][2] && !b[hr][3] && !attacked(b, 3, hr, en) && !attacked(b, 2, hr, en)) push(f, [2, hr], 'K', { castle: 'Q' });
          } }
      } else {
        for (const [dc, dr] of (t === 'B' ? DG : t === 'R' ? OR : DG.concat(OR))) { let x = c + dc, y = r + dr; while (inB(x, y)) { const q = b[y][x]; if (q) { if (q[0] !== col) push(f, [x, y], t, { cap: q }); break; } push(f, [x, y], t); x += dc; y += dr; } }
      }
    }
    return out;
  }
  // play a move on a copy of the state
  function apply(st, m) {
    const b = st.board.map(row => row.slice()), col = st.turn, pc = b[m.from[1]][m.from[0]], castle = Object.assign({}, st.castle);
    b[m.from[1]][m.from[0]] = null; if (m.ep) b[m.from[1]][m.to[0]] = null;
    b[m.to[1]][m.to[0]] = m.promo ? col + m.promo : pc;
    if (m.castle) { const hr = m.to[1]; if (m.castle === 'K') { b[hr][5] = b[hr][7]; b[hr][7] = null; } else { b[hr][3] = b[hr][0]; b[hr][0] = null; } }
    if (pc[1] === 'K') { castle[col + 'K'] = 0; castle[col + 'Q'] = 0; }
    const touch = (c, r) => { if (c === 0 && r === 0) castle.wQ = 0; if (c === 7 && r === 0) castle.wK = 0; if (c === 0 && r === 7) castle.bQ = 0; if (c === 7 && r === 7) castle.bK = 0; }; touch(m.from[0], m.from[1]); touch(m.to[0], m.to[1]);
    const dbl = pc[1] === 'P' && Math.abs(m.to[1] - m.from[1]) === 2;
    return { board: b, turn: opp(col), castle, ep: dbl ? [m.from[0], (m.from[1] + m.to[1]) / 2] : null, half: pc[1] === 'P' || m.cap ? 0 : st.half + 1, full: st.full + (col === 'b' ? 1 : 0) };
  }
  function legalMoves(st) { const col = st.turn; return pseudo(st).filter(m => { const n = apply(st, m); const k = kingSq(n.board, col); return k && !attacked(n.board, k[0], k[1], opp(col)); }); }
  const movesFrom = (st, c, r) => legalMoves(st).filter(m => m.from[0] === c && m.from[1] === r);

  function insufficient(b) {
    const ps = []; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (b[r][c] && b[r][c][1] !== 'K') ps.push([b[r][c], (c + r) % 2]); if (!ps.length) return true;
    if (ps.some(([p]) => 'PRQ'.includes(p[1]))) return false; if (ps.length === 1) return true;   // K v K, or K + one minor piece v K
    return ps.every(([p]) => p[1] === 'B') && ps.every(([, sq]) => sq === ps[0][1]);              // only bishops, all on the same colour of square
  }
  const posKey = st => st.board.map(r => r.map(p => p || '--').join('')).join('/') + st.turn + st.castle.wK + st.castle.wQ + st.castle.bK + st.castle.bQ + (st.ep ? sqName(st.ep[0], st.ep[1]) : '-');

  // the state of play after the position `st`; `keys` is the list of earlier position keys (for threefold repetition)
  function status(st, keys = []) {
    const moves = legalMoves(st), check = inCheck(st);
    if (!moves.length) return check ? { over: true, result: 'checkmate', winner: opp(st.turn), check, moves } : { over: true, result: 'stalemate', winner: null, check, moves };
    if (insufficient(st.board)) return { over: true, result: 'insufficient material', winner: null, check, moves };
    if (st.half >= 100) return { over: true, result: 'fifty-move rule', winner: null, check, moves };
    const k = posKey(st); if (keys.filter(x => x === k).length >= 3) return { over: true, result: 'threefold repetition', winner: null, check, moves };
    return { over: false, result: null, winner: null, check, moves };
  }

  // standard algebraic notation (Nf3, exd5, O-O, e8=Q+, Qh4#)
  function san(st, m) {
    const after = apply(st, m), chk = inCheck(after), mate = chk && !legalMoves(after).length, suffix = mate ? '#' : chk ? '+' : '';
    if (m.castle) return (m.castle === 'K' ? 'O-O' : 'O-O-O') + suffix;
    let s = '';
    if (m.piece === 'P') { if (m.cap) s += FILES[m.from[0]] + 'x'; s += sqName(m.to[0], m.to[1]); if (m.promo) s += '=' + m.promo; }
    else { const others = legalMoves(st).filter(o => o.piece === m.piece && (o.from[0] !== m.from[0] || o.from[1] !== m.from[1]) && o.to[0] === m.to[0] && o.to[1] === m.to[1]); let dis = '';
      if (others.length) dis = !others.some(o => o.from[0] === m.from[0]) ? FILES[m.from[0]] : !others.some(o => o.from[1] === m.from[1]) ? String(m.from[1] + 1) : sqName(m.from[0], m.from[1]);
      s = m.piece + dis + (m.cap ? 'x' : '') + sqName(m.to[0], m.to[1]); }
    return s + suffix;
  }
  const perft = (st, d) => { if (d === 0) return 1; const ms = legalMoves(st); if (d === 1) return ms.length; let n = 0; for (const m of ms) n += perft(apply(st, m), d - 1); return n; };

  VG.chess = { initial, fromFEN, legalMoves, movesFrom, apply, status, inCheck, kingSq, san, posKey, perft, sqName, opp };
})();
