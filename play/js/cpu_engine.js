/* Void Gambit - CPU opponent (VG.cpu): a self-contained chess engine with a 30-step difficulty curve.
   It runs in a Web Worker (js/cpu_worker.js) so thinking never costs the 3D scene a frame; the same file also loads on the page as a fallback and in Node for tools/test_cpu.js.
   Input is a VG.chess state (js/chess_rules.js: board[r][c] = 'wP'..'bK', r = 0 is White's back rank), output is { move: { from: [c, r], to: [c, r], promo? }, score, depth, nodes, ms, how }.

   Difficulty: CPU level L = 3 .. 32 (the campaign pits Player Level n against CPU Level n + 2). params(L) maps it onto
     depth     1 .. 8 plies        nodes     1.0 k .. 1.2 M per move (the main limit: strength does not depend on the device)      ms    a time cap, 0.3 s .. 2 s, so a slow phone still answers
     eval      L3-5 material only | L6+ piece-square tables | L8+ tapered king | L10+ pawn structure (doubled / isolated / passed) + bishop pair | L12+ mop-up of won endings | L14+ king shelter
               | L16+ mobility | L18+ rooks on open files
     search    L3-4 plain minimax | L5+ quiescence | L8+ move ordering with a transposition table | L12+ alpha-beta + check extension | L14+ late-move reductions | L18+ null move
     human-ness  L3-11 score every root move and pick with a softmax whose temperature falls to 0 (plus an occasional outright slip below L8); L8+ plays book openings
   Repetition: a move that would make the third repetition is avoided whenever the CPU is better. */
(function (root) {
  const VG = root.VG = root.VG || {};
  const INF = 30000, MATE = 29000, MAXPLY = 64;
  const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;   // piece types; white = type, black = type | 8
  const now = () => (root.performance && root.performance.now ? root.performance.now() : Date.now());

  /* ---------------------------------------------------------------- board geometry ---------------------------------------------------------------- */
  const KN_TO = [], KG_TO = [], RAYS = [], PAWN_FROM = [[], []];   // PAWN_FROM[c][sq] = squares from which a pawn of colour c attacks sq
  const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]];   // [dc, dr]: 0-3 straight, 4-7 diagonal
  for (let sq = 0; sq < 64; sq++) {
    const c = sq & 7, r = sq >> 3, kn = [], kg = [], rays = [];
    [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]].forEach(([dc, dr]) => { const cc = c + dc, rr = r + dr; if (cc >= 0 && cc < 8 && rr >= 0 && rr < 8) kn.push(rr * 8 + cc); });
    DIRS.forEach(([dc, dr]) => { const ray = []; let cc = c + dc, rr = r + dr; while (cc >= 0 && cc < 8 && rr >= 0 && rr < 8) { ray.push(rr * 8 + cc); cc += dc; rr += dr; } rays.push(ray); if (ray.length) kg.push(ray[0]); });
    KN_TO.push(kn); KG_TO.push(kg); RAYS.push(rays);
    [[0, -1], [1, 1]].forEach(([col, dr]) => { const from = []; [-1, 1].forEach(dc => { const cc = c + dc, rr = r + dr; if (cc >= 0 && cc < 8 && rr >= 0 && rr < 8) from.push(rr * 8 + cc); }); PAWN_FROM[col][sq] = from; });
  }
  // white pawn attacks sq from the rank below (r-1), black from the rank above (r+1): PAWN_FROM[0] uses dr = -1, PAWN_FROM[1] uses dr = +1
  const CASTLE_MASK = new Int8Array(64).fill(15); CASTLE_MASK[4] = 15 & ~3; CASTLE_MASK[0] = 15 & ~2; CASTLE_MASK[7] = 15 & ~1; CASTLE_MASK[60] = 15 & ~12; CASTLE_MASK[56] = 15 & ~8; CASTLE_MASK[63] = 15 & ~4;

  /* ---------------------------------------------------------------- zobrist hashing (two 32-bit halves) ---------------------------------------------------------------- */
  let seed = 0x9e3779b9; const rnd32 = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
  const PZ_LO = new Int32Array(16 * 64), PZ_HI = new Int32Array(16 * 64), CZ_LO = new Int32Array(16), CZ_HI = new Int32Array(16), EZ_LO = new Int32Array(8), EZ_HI = new Int32Array(8);
  for (let i = 0; i < PZ_LO.length; i++) { PZ_LO[i] = rnd32(); PZ_HI[i] = rnd32(); } for (let i = 0; i < 16; i++) { CZ_LO[i] = rnd32(); CZ_HI[i] = rnd32(); } for (let i = 0; i < 8; i++) { EZ_LO[i] = rnd32(); EZ_HI[i] = rnd32(); }
  const SZ_LO = rnd32(), SZ_HI = rnd32();

  /* ---------------------------------------------------------------- position (one search at a time) ---------------------------------------------------------------- */
  const bd = new Int8Array(64), kp = [0, 0];
  let side = 0, castle = 0, ep = -1, half = 0, lo = 0, hi = 0, sp = 0;
  const sCap = new Int8Array(1024), sCas = new Int8Array(1024), sEp = new Int8Array(1024), sHalf = new Int16Array(1024), sLo = new Int32Array(1024), sHi = new Int32Array(1024);

  function setPosition(st) {
    bd.fill(0); const code = { P, N, B, R, Q, K };
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = st.board[r][c]; if (p) { bd[r * 8 + c] = code[p[1]] | (p[0] === 'b' ? 8 : 0); } }
    side = st.turn === 'w' ? 0 : 1; castle = (st.castle.wK ? 1 : 0) | (st.castle.wQ ? 2 : 0) | (st.castle.bK ? 4 : 0) | (st.castle.bQ ? 8 : 0); ep = st.ep ? st.ep[1] * 8 + st.ep[0] : -1; half = st.half | 0; sp = 0;
    lo = 0; hi = 0; for (let s = 0; s < 64; s++) { const p = bd[s]; if (p) { lo ^= PZ_LO[p * 64 + s]; hi ^= PZ_HI[p * 64 + s]; if ((p & 7) === K) kp[p >> 3] = s; } }
    lo ^= CZ_LO[castle]; hi ^= CZ_HI[castle]; if (ep >= 0) { lo ^= EZ_LO[ep & 7]; hi ^= EZ_HI[ep & 7]; } if (side) { lo ^= SZ_LO; hi ^= SZ_HI; }
  }

  function attacked(sq, by) {   // is `sq` attacked by any piece of colour `by`?
    const off = by << 3, pf = PAWN_FROM[by][sq]; for (let i = 0; i < pf.length; i++) if (bd[pf[i]] === (P | off)) return true;
    const kn = KN_TO[sq]; for (let i = 0; i < kn.length; i++) if (bd[kn[i]] === (N | off)) return true;
    const kg = KG_TO[sq]; for (let i = 0; i < kg.length; i++) if (bd[kg[i]] === (K | off)) return true;
    const rays = RAYS[sq];
    for (let d = 0; d < 8; d++) { const ray = rays[d], a = d < 4 ? R : B; for (let i = 0; i < ray.length; i++) { const p = bd[ray[i]]; if (p) { if ((p >> 3) === by && ((p & 7) === a || (p & 7) === Q)) return true; break; } } }
    return false;
  }

  /* moves are ints: from | to << 6 | promo << 12 | flags << 15   (flags: 1 capture, 2 en passant, 4 castle, 8 double push) */
  function make(m) {
    const from = m & 63, to = (m >> 6) & 63, pr = (m >> 12) & 7, fl = m >> 15, pc = bd[from], col = pc >> 3, ty = pc & 7, cap = bd[to];
    sp++; sCap[sp] = cap; sCas[sp] = castle; sEp[sp] = ep; sHalf[sp] = half; sLo[sp] = lo; sHi[sp] = hi;
    if (ep >= 0) { lo ^= EZ_LO[ep & 7]; hi ^= EZ_HI[ep & 7]; } lo ^= CZ_LO[castle]; hi ^= CZ_HI[castle];
    lo ^= PZ_LO[pc * 64 + from]; hi ^= PZ_HI[pc * 64 + from]; bd[from] = 0;
    if (cap) { lo ^= PZ_LO[cap * 64 + to]; hi ^= PZ_HI[cap * 64 + to]; }
    if (fl & 2) { const cs = col === 0 ? to - 8 : to + 8, cp = bd[cs]; sCap[sp] = cp; bd[cs] = 0; lo ^= PZ_LO[cp * 64 + cs]; hi ^= PZ_HI[cp * 64 + cs]; }
    const np = pr ? (pr | (col << 3)) : pc; bd[to] = np; lo ^= PZ_LO[np * 64 + to]; hi ^= PZ_HI[np * 64 + to];
    if (ty === K) kp[col] = to;
    if (fl & 4) { const rf = to > from ? from + 3 : from - 4, rt = to > from ? to - 1 : to + 1, rk = bd[rf]; bd[rf] = 0; bd[rt] = rk; lo ^= PZ_LO[rk * 64 + rf] ^ PZ_LO[rk * 64 + rt]; hi ^= PZ_HI[rk * 64 + rf] ^ PZ_HI[rk * 64 + rt]; }
    castle &= CASTLE_MASK[from] & CASTLE_MASK[to]; ep = (fl & 8) ? (col === 0 ? from + 8 : from - 8) : -1;
    lo ^= CZ_LO[castle]; hi ^= CZ_HI[castle]; if (ep >= 0) { lo ^= EZ_LO[ep & 7]; hi ^= EZ_HI[ep & 7]; } lo ^= SZ_LO; hi ^= SZ_HI;
    half = (ty === P || cap || (fl & 2)) ? 0 : half + 1; side ^= 1;
  }
  function unmake(m) {
    const from = m & 63, to = (m >> 6) & 63, pr = (m >> 12) & 7, fl = m >> 15; side ^= 1; const col = side, pc = pr ? (P | (col << 3)) : bd[to];
    bd[from] = pc; if (fl & 2) { bd[to] = 0; bd[col === 0 ? to - 8 : to + 8] = sCap[sp]; } else bd[to] = sCap[sp];
    if ((pc & 7) === K) kp[col] = from;
    if (fl & 4) { const rf = to > from ? from + 3 : from - 4, rt = to > from ? to - 1 : to + 1; bd[rf] = bd[rt]; bd[rt] = 0; }
    castle = sCas[sp]; ep = sEp[sp]; half = sHalf[sp]; lo = sLo[sp]; hi = sHi[sp]; sp--;
  }
  function makeNull() { sp++; sCap[sp] = 0; sCas[sp] = castle; sEp[sp] = ep; sHalf[sp] = half; sLo[sp] = lo; sHi[sp] = hi; if (ep >= 0) { lo ^= EZ_LO[ep & 7]; hi ^= EZ_HI[ep & 7]; } ep = -1; lo ^= SZ_LO; hi ^= SZ_HI; half++; side ^= 1; }
  function unmakeNull() { side ^= 1; castle = sCas[sp]; ep = sEp[sp]; half = sHalf[sp]; lo = sLo[sp]; hi = sHi[sp]; sp--; }

  /* ---------------------------------------------------------------- move generation (pseudo-legal; legality = own king not attacked afterwards) ---------------------------------------------------------------- */
  function gen(buf, o, capsOnly) {
    let n = o; const us = side, them = us ^ 1, add = (f, t, pr, fl) => { buf[n++] = f | (t << 6) | (pr << 12) | (fl << 15); };
    for (let from = 0; from < 64; from++) {
      const pc = bd[from]; if (!pc || (pc >> 3) !== us) continue; const ty = pc & 7;
      if (ty === P) {
        const r = from >> 3, c = from & 7, dir = us === 0 ? 8 : -8, last = us === 0 ? 6 : 1, start = us === 0 ? 1 : 6, one = from + dir;
        if (!bd[one]) { if (r === last) { add(from, one, Q, 0); if (!capsOnly) { add(from, one, R, 0); add(from, one, B, 0); add(from, one, N, 0); } } else if (!capsOnly) { add(from, one, 0, 0); if (r === start && !bd[one + dir]) add(from, one + dir, 0, 8); } }
        for (let dc = -1; dc <= 1; dc += 2) {
          const cc = c + dc; if (cc < 0 || cc > 7) continue; const to = one + dc, tp = bd[to];
          if (tp && (tp >> 3) === them) { if (r === last) { add(from, to, Q, 1); if (!capsOnly) { add(from, to, R, 1); add(from, to, B, 1); add(from, to, N, 1); } } else add(from, to, 0, 1); }
          else if (to === ep && !tp) add(from, to, 0, 3);
        }
      } else if (ty === N || ty === K) {
        const list = ty === N ? KN_TO[from] : KG_TO[from];
        for (let i = 0; i < list.length; i++) { const to = list[i], tp = bd[to]; if (!tp) { if (!capsOnly) add(from, to, 0, 0); } else if ((tp >> 3) === them) add(from, to, 0, 1); }
        if (ty === K && !capsOnly) {
          if (us === 0 && from === 4) {
            if ((castle & 1) && !bd[5] && !bd[6] && bd[7] === (R) && !attacked(4, 1) && !attacked(5, 1) && !attacked(6, 1)) add(4, 6, 0, 4);
            if ((castle & 2) && !bd[3] && !bd[2] && !bd[1] && bd[0] === (R) && !attacked(4, 1) && !attacked(3, 1) && !attacked(2, 1)) add(4, 2, 0, 4);
          } else if (us === 1 && from === 60) {
            if ((castle & 4) && !bd[61] && !bd[62] && bd[63] === (R | 8) && !attacked(60, 0) && !attacked(61, 0) && !attacked(62, 0)) add(60, 62, 0, 4);
            if ((castle & 8) && !bd[59] && !bd[58] && !bd[57] && bd[56] === (R | 8) && !attacked(60, 0) && !attacked(59, 0) && !attacked(58, 0)) add(60, 58, 0, 4);
          }
        }
      } else {
        const d0 = ty === B ? 4 : 0, d1 = ty === R ? 4 : 8, rays = RAYS[from];
        for (let d = d0; d < d1; d++) { const ray = rays[d]; for (let i = 0; i < ray.length; i++) { const to = ray[i], tp = bd[to]; if (!tp) { if (!capsOnly) add(from, to, 0, 0); } else { if ((tp >> 3) === them) add(from, to, 0, 1); break; } } }
      }
    }
    return n - o;
  }

  /* ---------------------------------------------------------------- evaluation ---------------------------------------------------------------- */
  // tables are written from White's side with rank 8 on the top row (the usual "simplified evaluation" layout)
  const PST = {
    [P]: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    [N]: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    [B]: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    [R]: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    [Q]: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    [K]: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20]
  };
  const KING_EG = [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50];
  const VAL = [0, 100, 320, 330, 500, 900, 0], PHASE = [0, 0, 1, 1, 2, 4, 0];
  // index into the tables: white reads row (7 - r), black reads row r (the mirror image)
  const PIDX = [new Int8Array(64), new Int8Array(64)]; for (let s = 0; s < 64; s++) { PIDX[0][s] = (7 - (s >> 3)) * 8 + (s & 7); PIDX[1][s] = s; }
  const PASSED = [0, 5, 10, 20, 35, 60, 100, 0];   // bonus by how far the pawn has advanced (rank index from its own side)
  const wMin = new Int8Array(8), wMax = new Int8Array(8), bMin = new Int8Array(8), bMax = new Int8Array(8), pc0 = new Int8Array(8), pc1 = new Int8Array(8);

  // feature switches by CPU level (see the header comment)
  function featuresFor(L) {
    return { pst: L >= 6, taperK: L >= 8, pawns: L >= 10, pair: L >= 10, mopup: L >= 12, shelter: L >= 14, mob: L >= 16, files: L >= 18 };
  }
  let F = featuresFor(32);

  function evaluate() {   // centipawns from the side to move's point of view
    let mg = 0, eg = 0, phase = 0, nb0 = 0, nb1 = 0, mat0 = 0, mat1 = 0, np0 = 0, np1 = 0, wk = kp[0], bk = kp[1];
    const f = F; if (f.pawns || f.files || f.shelter) { wMin.fill(8); bMin.fill(8); wMax.fill(-1); bMax.fill(-1); pc0.fill(0); pc1.fill(0); }
    for (let s = 0; s < 64; s++) {
      const p = bd[s]; if (!p) continue; const col = p >> 3, ty = p & 7, sgn = col ? -1 : 1, v = VAL[ty];
      if (col) mat1 += v; else mat0 += v; if (ty !== P && ty !== K) { if (col) np1++; else np0++; } phase += PHASE[ty];
      if (f.pst) { const ix = PIDX[col][s]; if (ty === K) { mg += sgn * PST[K][ix]; eg += sgn * (f.taperK ? KING_EG[ix] : PST[K][ix]); } else { const t = PST[ty][ix]; mg += sgn * t; eg += sgn * (ty === P ? t + (ix < 40 ? (f.pawns ? 0 : 0) : 0) : t); } }
      if (ty === B) { if (col) nb1++; else nb0++; }
      if (ty === P && (f.pawns || f.files || f.shelter)) { const c = s & 7, r = s >> 3; if (col === 0) { pc0[c]++; if (r < wMin[c]) wMin[c] = r; if (r > wMax[c]) wMax[c] = r; } else { pc1[c]++; if (r < bMin[c]) bMin[c] = r; if (r > bMax[c]) bMax[c] = r; } }
    }
    let score = mat0 - mat1;
    if (f.pawns) {
      for (let s = 0; s < 64; s++) {
        const p = bd[s]; if ((p & 7) !== P) continue; const col = p >> 3, c = s & 7, r = s >> 3, mine = col ? pc1 : pc0, sgn = col ? -1 : 1; let passed = true, iso = true;
        for (let dc = -1; dc <= 1; dc++) { const cc = c + dc; if (cc < 0 || cc > 7) continue;
          if (dc !== 0 && mine[cc]) iso = false;
          if (col === 0) { if (bMax[cc] > r) passed = false; } else if (bMin[cc] === 8 ? false : false) { passed = false; } }
        if (col === 1) { passed = true; for (let dc = -1; dc <= 1; dc++) { const cc = c + dc; if (cc < 0 || cc > 7) continue; if (wMin[cc] < r && wMin[cc] !== 8) passed = false; } }
        if (passed) { const adv = col === 0 ? r : 7 - r; mg += sgn * PASSED[adv] / 2; eg += sgn * PASSED[adv]; }
        if (iso) { mg += sgn * -12; eg += sgn * -16; }
        if (mine[c] > 1) { mg += sgn * -8; eg += sgn * -12; }
      }
    }
    if (f.pair) { if (nb0 >= 2) { mg += 30; eg += 45; } if (nb1 >= 2) { mg -= 30; eg -= 45; } }
    if (f.files) {
      for (let s = 0; s < 64; s++) { const p = bd[s]; if ((p & 7) !== R) continue; const col = p >> 3, c = s & 7, mine = col ? pc1 : pc0, theirs = col ? pc0 : pc1, sgn = col ? -1 : 1; if (!mine[c]) { const b = theirs[c] ? 8 : 15; mg += sgn * b; eg += sgn * b; } }
    }
    if (f.shelter) {   // pawns in front of a castled king (middlegame only)
      for (let col = 0; col < 2; col++) { const k = kp[col], kc = k & 7, kr = k >> 3, mine = col ? pc1 : pc0, fw = col ? -1 : 1; let pen = 0;
        if ((col === 0 && kr <= 1) || (col === 1 && kr >= 6)) for (let dc = -1; dc <= 1; dc++) { const cc = kc + dc; if (cc < 0 || cc > 7) continue; if (!mine[cc]) { pen += 18; continue; }
          const pr = col === 0 ? wMin[cc] : bMax[cc]; if (Math.abs(pr - kr) > 2) pen += 10; }
        mg += col ? pen : -pen; }
    }
    if (f.mob) {
      let m0 = 0, m1 = 0;
      for (let s = 0; s < 64; s++) { const p = bd[s]; if (!p) continue; const ty = p & 7, col = p >> 3; let m = 0;
        if (ty === N) { const l = KN_TO[s]; for (let i = 0; i < l.length; i++) { const t = bd[l[i]]; if (!t || (t >> 3) !== col) m++; } m -= 4; m *= 3; }
        else if (ty === B || ty === R || ty === Q) { const d0 = ty === B ? 4 : 0, d1 = ty === R ? 4 : 8, rays = RAYS[s]; for (let d = d0; d < d1; d++) { const ray = rays[d]; for (let i = 0; i < ray.length; i++) { const t = bd[ray[i]]; if (!t) m++; else { if ((t >> 3) !== col) m++; break; } } } m = ty === B ? (m - 6) * 3 : ty === R ? (m - 7) * 2 : (m - 13); }
        else continue; if (col) m1 += m; else m0 += m; }
      mg += m0 - m1; eg += (m0 - m1) >> 1;
    }
    if (f.pst) { const ph = Math.min(24, phase); score += (mg * ph + eg * (24 - ph)) / 24; }
    if (f.mopup) {   // a won ending: push the lone king to the edge and bring the winning king close
      const diff = mat0 - mat1; if (Math.abs(diff) > 200 && phase <= 10) {
        const win = diff > 0 ? 0 : 1, wkq = kp[win], lkq = kp[win ^ 1], lc = lkq & 7, lr = lkq >> 3, cd = Math.max(3 - lc, lc - 4) + Math.max(3 - lr, lr - 4), dist = Math.abs((wkq & 7) - lc) + Math.abs((wkq >> 3) - lr);
        const bonus = 10 * cd + 4 * (14 - dist); score += win === 0 ? bonus : -bonus; }
    }
    return (side === 0 ? score : -score) + 8;
  }

  /* ---------------------------------------------------------------- search ---------------------------------------------------------------- */
  let TT_BITS = 18, ttMask = (1 << 18) - 1, ttHi = new Int32Array(1 << 18), ttMove = new Int32Array(1 << 18), ttScore = new Int16Array(1 << 18), ttDepth = new Int8Array(1 << 18), ttFlag = new Uint8Array(1 << 18);
  function ttSize(bits) { if (bits === TT_BITS && ttHi.length === (1 << bits)) return; TT_BITS = bits; const n = 1 << bits; ttMask = n - 1; ttHi = new Int32Array(n); ttMove = new Int32Array(n); ttScore = new Int16Array(n); ttDepth = new Int8Array(n); ttFlag = new Uint8Array(n); }
  const MOVES = new Int32Array(MAXPLY * 256), SCORES = new Int32Array(MAXPLY * 256), killers = new Int32Array(MAXPLY * 2), history = new Int32Array(2 * 64 * 64);
  let nodes = 0, nodeLimit = 0, deadline = 0, stopped = false, rootBest = 0, rootScore = 0, rootExclude = null, S = null;

  const checkStop = () => { if (nodes >= nodeLimit || now() > deadline) stopped = true; return stopped; };
  const mvv = [0, 1, 3, 3, 5, 9, 20];
  function order(o, n, ttm, ply) {
    const k0 = killers[ply * 2], k1 = killers[ply * 2 + 1];
    for (let i = o; i < o + n; i++) {
      const m = MOVES[i]; let sc; const from = m & 63, to = (m >> 6) & 63, fl = m >> 15, pr = (m >> 12) & 7;
      if (m === ttm) sc = 1e7; else if (fl & 1) { const v = (fl & 2) ? P : (bd[to] & 7); sc = 1e6 + mvv[v] * 100 - (bd[from] & 7) + (pr ? 500 : 0); }
      else if (pr) sc = 9e5 + pr; else if (m === k0) sc = 8e5; else if (m === k1) sc = 7.9e5; else sc = history[(side * 64 + from) * 64 + to];
      SCORES[i] = sc;
    }
  }
  function pick(o, n, i) { let b = i; for (let j = i + 1; j < o + n; j++) if (SCORES[j] > SCORES[b]) b = j; if (b !== i) { const m = MOVES[b], s = SCORES[b]; MOVES[b] = MOVES[i]; SCORES[b] = SCORES[i]; MOVES[i] = m; SCORES[i] = s; } return MOVES[i]; }

  function quiesce(alpha, beta, ply, qd) {
    if ((++nodes & 1023) === 0 && checkStop()) return 0; if (stopped) return 0;
    const stand = evaluate(); if (ply >= MAXPLY - 1 || qd <= 0) return stand; if (stand >= beta) return stand; if (stand > alpha) alpha = stand;
    const o = ply * 256, n = gen(MOVES, o, true); order(o, n, 0, ply); const us = side;
    for (let i = 0; i < n; i++) {
      const m = pick(o, n, o + i); make(m); if (attacked(kp[us], us ^ 1)) { unmake(m); continue; }
      const sc = -quiesce(-beta, -alpha, ply + 1, qd - 1); unmake(m); if (stopped) return 0;
      if (sc >= beta) return sc; if (sc > alpha) alpha = sc;
    }
    return alpha;
  }

  function negamax(depth, alpha, beta, ply, canNull) {
    if ((++nodes & 1023) === 0 && checkStop()) return 0; if (stopped) return 0;
    const us = side, root = ply === 0;
    if (!root) {   // draws: fifty-move rule, repetition inside the search line
      if (half >= 100) return 0; for (let j = sp - 1, lim = Math.max(1, sp - half); j >= lim; j -= 2) if (sLo[j] === lo && sHi[j] === hi) return 0;
    }
    if (ply >= MAXPLY - 1) return evaluate();
    const inChk = attacked(kp[us], us ^ 1); if (inChk && S.ext) depth++;
    if (depth <= 0) return S.q ? quiesce(alpha, beta, ply, S.qd) : evaluate();
    const alpha0 = alpha, idx = lo & ttMask; let ttm = 0;
    if (S.tt && ttHi[idx] === hi && ttFlag[idx]) {
      ttm = ttMove[idx];
      if (!root && ttDepth[idx] >= depth) { let sc = ttScore[idx]; if (sc > MATE - 100) sc -= ply; else if (sc < -MATE + 100) sc += ply; const fl = ttFlag[idx]; if (fl === 1 || (fl === 2 && sc >= beta) || (fl === 3 && sc <= alpha)) return sc; }
    }
    if (S.nul && canNull && !inChk && !root && depth >= 3 && beta < MATE - 100) {   // null move: if even a free move cannot lift us above beta, cut
      let npm = 0; for (let s = 0; s < 64; s++) { const p = bd[s]; if (p && (p >> 3) === us && (p & 7) > P && (p & 7) < K) { npm = 1; break; } }
      if (npm && evaluate() >= beta) { makeNull(); const sc = -negamax(depth - 3, -beta, -beta + 1, ply + 1, false); unmakeNull(); if (stopped) return 0; if (sc >= beta) return beta; }
    }
    const o = ply * 256, n = gen(MOVES, o, false); order(o, n, ttm, ply);
    let legal = 0, best = -INF, bestM = 0;
    for (let i = 0; i < n; i++) {
      const m = pick(o, n, o + i); if (root && rootExclude && rootExclude.has(m)) continue;
      const fl = m >> 15, quiet = !(fl & 1) && !((m >> 12) & 7); make(m); if (attacked(kp[us], us ^ 1)) { unmake(m); continue; } legal++;
      let sc;
      if (legal === 1) sc = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        let red = 0; if (S.lmr && depth >= 3 && legal > 4 && quiet && !inChk) red = legal > 8 ? 2 : 1;
        sc = -negamax(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true); if (sc > alpha && (red || sc < beta)) sc = -negamax(depth - 1, -beta, -alpha, ply + 1, true);
      }
      unmake(m); if (stopped) return 0;
      if (sc > best) { best = sc; bestM = m; if (root) { rootBest = m; rootScore = sc; } if (sc > alpha) { alpha = sc; if (alpha >= beta) { if (quiet) { if (killers[ply * 2] !== m) { killers[ply * 2 + 1] = killers[ply * 2]; killers[ply * 2] = m; } if (S.hist) { const h = (us * 64 + (m & 63)) * 64 + ((m >> 6) & 63); history[h] = Math.min(60000, history[h] + depth * depth); } } break; } } }
    }
    if (!legal) return root ? 0 : inChk ? -MATE + ply : 0;
    if (S.tt) { let sc = best; if (sc > MATE - 100) sc += ply; else if (sc < -MATE + 100) sc -= ply; ttHi[idx] = hi; ttMove[idx] = bestM; ttScore[idx] = sc; ttDepth[idx] = depth; ttFlag[idx] = best <= alpha0 ? 3 : best >= beta ? 2 : 1; }
    return best;
  }

  /* ---------------------------------------------------------------- level -> parameters ---------------------------------------------------------------- */
  /* Nodes grow x1.3 per level over the whole range (no cap), so every step is the same strength gain; above level 24 the depth ceiling rises (7 at L25 ... 11 at L32) and the time cap grows to 5 s so the
     budget, not the ceiling, is what separates the top levels. (Before this, depth stopped at 8 from L29 and nodes at 1.2M from L30, so L30-L32 searched identically.) */
  function params(L) {
    L = Math.max(3, Math.min(32, Math.round(L))); const t = (L - 3) / 29;
    return {
      level: L, depth: L <= 24 ? 1 + Math.floor(t * 7.99) : 7 + Math.floor((L - 25) * .6), nodes: Math.round(1000 * Math.pow(1.3, L - 3)), ms: Math.round(300 + t * 1700 + Math.max(0, L - 24) * 375),
      q: L >= 5, qd: L >= 12 ? 12 : 4, tt: L >= 8, hist: L >= 8, ext: L >= 12, lmr: L >= 14, nul: L >= 18, book: L >= 8,
      sample: L <= 11, temp: L <= 11 ? 170 * Math.pow(1 - (L - 3) / 9, 1.4) : 0, slip: L < 8 ? .16 * (1 - (L - 3) / 5) : 0, ab: L >= 12, feat: featuresFor(L)
    };
  }

  /* ---------------------------------------------------------------- opening book (coordinate moves, a handful of mainstream lines) ---------------------------------------------------------------- */
  const BOOK_LINES = [
    'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3', 'e2e4 e7e5 g1f3 g8f6 f3e5 d7d6 e5f3 f6e4', 'e2e4 e7e5 b1c3 g8f6 f1c4 f6e4',
    'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6', 'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3 e7e5', 'e2e4 c7c5 g1f3 e7e6 d2d4 c5d4 f3d4 a7a6',
    'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7', 'e2e4 e7e6 d2d4 d7d5 e4e5 c7c5 c2c3 b8c6', 'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5', 'e2e4 d7d6 d2d4 g8f6 b1c3 g7g6', 'e2e4 g8f6 e4e5 f6d5 d2d4 d7d6',
    'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7', 'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4', 'd2d4 d7d5 g1f3 g8f6 c1f4 e7e6', 'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8',
    'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6', 'd2d4 g8f6 g1f3 e7e6 c2c4 b7b6', 'c2c4 e7e5 b1c3 g8f6 g1f3 b8c6', 'c2c4 g8f6 b1c3 e7e6', 'c2c4 c7c5 g1f3 g8f6 b1c3 b8c6',
    'g1f3 d7d5 d2d4 g8f6 c2c4 e7e6', 'g1f3 g8f6 c2c4 g7g6 b1c3 f8g7', 'g1f3 g8f6 g2g3 d7d5 f1g2'
  ];
  const BOOK = {}; BOOK_LINES.forEach(line => { const mv = line.split(' '); for (let i = 0; i < mv.length; i++) { const key = mv.slice(0, i).join(' '); (BOOK[key] = BOOK[key] || []).includes(mv[i]) || BOOK[key].push(mv[i]); } });
  const uci = m => 'abcdefgh'[m.from[0]] + (m.from[1] + 1) + 'abcdefgh'[m.to[0]] + (m.to[1] + 1) + (m.promo ? m.promo.toLowerCase() : '');

  /* ---------------------------------------------------------------- the entry point ---------------------------------------------------------------- */
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const toMove = int => ({ from: [(int & 63) & 7, (int & 63) >> 3], to: [((int >> 6) & 63) & 7, ((int >> 6) & 63) >> 3], promo: (int >> 12) & 7 ? 'NBRQ'[((int >> 12) & 7) - 2] : undefined });
  function legalInts(buf, o) { const n = gen(buf, o, false), out = [], us = side; for (let i = 0; i < n; i++) { const m = buf[o + i]; make(m); const ok = !attacked(kp[us], us ^ 1); unmake(m); if (ok) out.push(m); } return out; }

  /* think(state, level, opts): opts = { keys: posKey strings of the game so far, hist: coordinate moves so far ("e2e4"), seed, maxMs, nodes } */
  function think(st, level, opts) {
    opts = opts || {}; const t0 = now(), pm = params(level), rng = opts.seed != null ? mulberry(opts.seed) : Math.random; S = pm; F = pm.feat;
    ttSize(pm.nodes > 150000 ? 20 : 18); setPosition(st); killers.fill(0); history.fill(0); nodes = 0; stopped = false; rootExclude = null;
    nodeLimit = opts.nodes != null ? opts.nodes : pm.nodes; deadline = t0 + (opts.maxMs != null ? opts.maxMs : pm.ms);
    const rootInts = legalInts(MOVES, 0); if (!rootInts.length) return { move: null, score: 0, depth: 0, nodes: 0, ms: 0, how: 'none' };
    const finish = (int, score, depth, how) => ({ move: toMove(int), score, depth, nodes, ms: Math.round(now() - t0), how });
    if (rootInts.length === 1) return finish(rootInts[0], 0, 0, 'only');

    if (pm.book && opts.hist && opts.hist.length < 12) {   // opening book
      const reply = BOOK[opts.hist.join(' ')]; if (reply && reply.length) { const choice = reply[Math.floor(rng() * reply.length)], hit = rootInts.find(m => uci(toMove(m)) === choice || (uci(toMove(m)) === choice + 'q')); if (hit) return finish(hit, 0, 0, 'book'); }
    }
    const threefold = m => { if (!opts.keys || !VG.chess) return false; const mv = VG.chess.legalMoves(st).find(x => x.from[0] === (m & 63) % 8 && x.from[1] === (m & 63) >> 3 && x.to[0] === ((m >> 6) & 63) % 8 && x.to[1] === ((m >> 6) & 63) >> 3 && (!x.promo || x.promo === 'NBRQ'[((m >> 12) & 7) - 2])); if (!mv) return false; const k = VG.chess.posKey(VG.chess.apply(st, mv)); let c = 0; for (const x of opts.keys) if (x === k) c++; return c >= 2; };

    let best = rootInts[0], bestScore = 0, depthDone = 0, how = 'search';
    if (pm.sample) {   // levels 3-11: score every root move, then choose like a fallible player
      const scores = new Map(); let last = null;
      for (let d = 1; d <= pm.depth; d++) {
        const cur = new Map(); let ok = true;
        for (const m of rootInts) { make(m); const sc = -negamax(d - 1, -INF, INF, 1, false); unmake(m); if (stopped) { ok = false; break; } cur.set(m, sc); }
        if (!ok) break; last = cur; depthDone = d; if (stopped) break;
      }
      if (!last) { last = new Map(); rootInts.forEach(m => { make(m); last.set(m, -evaluate()); unmake(m); }); }
      const list = rootInts.map(m => ({ m, s: last.get(m) + (threefold(m) && last.get(m) > 0 ? -2000 : 0) })).sort((a, b) => b.s - a.s); bestScore = list[0].s; how = 'sample';
      if (pm.slip && rng() < pm.slip) { const pool = list.filter(x => x.s > -MATE + 200); best = pool[Math.floor(rng() * pool.length)].m; how = 'slip'; }
      else if (pm.temp > 0) { const w = list.map(x => Math.exp(Math.max(-30, (x.s - list[0].s) / pm.temp))), tot = w.reduce((a, b) => a + b, 0); let r = rng() * tot, i = 0; while (i < w.length - 1 && (r -= w[i]) > 0) i++; best = list[i].m; }
      else best = list[0].m;
      return finish(best, bestScore, depthDone, how);
    }
    // levels 12-32: iterative deepening, principal variation search
    for (let d = 1; d <= pm.depth; d++) {
      rootBest = 0; const sc = negamax(d, -INF, INF, 0, false); if (stopped) { if (!depthDone && rootBest) { best = rootBest; bestScore = rootScore; } break; }
      best = rootBest; bestScore = sc; depthDone = d; if (Math.abs(sc) > MATE - 100) break; if (now() - t0 > (deadline - t0) * .45) break;
    }
    if (bestScore > 60 && threefold(best)) {   // winning: do not shuffle into a threefold repetition
      rootExclude = new Set([best]); stopped = false; nodes = 0; nodeLimit = Math.max(2000, nodeLimit >> 2); deadline = now() + Math.max(80, (pm.ms >> 2)); rootBest = 0;
      const sc = negamax(Math.max(1, Math.min(depthDone, 4)), -INF, INF, 0, false); if (!stopped && rootBest && !threefold(rootBest)) { best = rootBest; bestScore = sc; how = 'avoid-repetition'; }
    }
    return finish(best, bestScore, depthDone, how);
  }

  function perft(st, depth) {   // move-generator check: the number of leaf positions `depth` plies deep
    setPosition(st); const go = d => { if (d === 0) return 1; const o = (d - 1) * 256, n = gen(MOVES, o, false), us = side; let c = 0; for (let i = 0; i < n; i++) { const m = MOVES[o + i]; make(m); if (!attacked(kp[us], us ^ 1)) c += go(d - 1); unmake(m); } return c; }; return go(depth);
  }
  function resetCpu() { ttHi.fill(0); ttFlag.fill(0); history.fill(0); killers.fill(0); }

  VG.cpu = { think, params, perft, reset: resetCpu, evaluate: st => { setPosition(st); F = featuresFor(32); return evaluate(); }, uci, BOOK, LEVELS: { min: 3, max: 32 } };
})(typeof self !== 'undefined' ? self : window);
