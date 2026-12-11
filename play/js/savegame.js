/* Void Gambit - saved game (VG.savegame): pure logic with no DOM, so tools/test_savegame.js can run it in Node.
   A game in progress is stored in localStorage ('vg-save') as the list of moves played ("e2e4", promotions "e7e8q"), plus the mode, theme and camera side.
   Continue replays those moves on the rules engine (no animation) and gets the same position, move list, captures, repetition history and undo stack back.
   A saved game is dropped when it ends, when a new game starts, or when it fails validation (a hand-edited or corrupt save never crashes the game).
   create(storage) takes any object with getItem / setItem / removeItem (the tests pass a fake). */
(function (root) {
  const VG = root.VG = root.VG || {}, KEY = 'vg-save', VERSION = 1, MAX_MOVES = 800, THEMES = ['stone', 'western', 'cosmos', 'level5'], MODES = ['cpu', 'duo'], UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

  // replay a list of coordinate moves from the starting position; null if any move is not legal at that point
  function replay(CH, moves) {
    let st = CH.initial(), keys = [CH.posKey(st)], stack = [], san = [], uci = [], cap = { w: [], b: [] }, last = null;
    if (!Array.isArray(moves) || moves.length > MAX_MOVES) return null;
    for (const u of moves) {
      if (typeof u !== 'string' || !UCI.test(u)) return null;
      const f = [u.charCodeAt(0) - 97, +u[1] - 1], t = [u.charCodeAt(2) - 97, +u[3] - 1], pr = u[4] ? u[4].toUpperCase() : null;
      const m = CH.legalMoves(st).find(x => x.from[0] === f[0] && x.from[1] === f[1] && x.to[0] === t[0] && x.to[1] === t[1] && (x.promo ? x.promo === (pr || 'Q') : !pr));
      if (!m) return null;
      const victim = m.cap ? (m.ep ? st.board[f[1]][t[0]] : st.board[t[1]][t[0]]) : null;
      stack.push({ st, keys: keys.slice(), san: san.slice(), uci: uci.slice(), cap: { w: cap.w.slice(), b: cap.b.slice() }, last });
      san.push(CH.san(st, m)); uci.push(u); if (victim) cap[victim[0]].push(victim);
      st = CH.apply(st, m); keys.push(CH.posKey(st)); last = { from: m.from, to: m.to };
    }
    return { st, keys, stack, san, uci, cap, last };
  }

  function create(storage) {
    const get = () => { try { return storage && storage.getItem(KEY); } catch (_) { return null; } };
    return {
      // the validated save, or null (nothing saved, unreadable, wrong shape)
      read() {
        try {
          const o = JSON.parse(get()); if (!o || typeof o !== 'object' || o.v !== VERSION) return null;
          if (!Array.isArray(o.moves) || !o.moves.length || o.moves.length > MAX_MOVES || !o.moves.every(u => typeof u === 'string' && UCI.test(u))) return null;
          if (MODES.indexOf(o.mode) < 0 || THEMES.indexOf(o.theme) < 0) return null;
          return { moves: o.moves.slice(), mode: o.mode, theme: o.theme, view: o.view === 'black' ? 'black' : 'white', level: Math.max(1, Math.floor(+o.level) || 1), t: +o.t || 0 };
        } catch (_) { return null; }
      },
      write(d) { if (!storage) return false; try { storage.setItem(KEY, JSON.stringify({ v: VERSION, moves: d.moves, mode: d.mode, theme: d.theme, view: d.view, level: d.level || 1, t: Date.now() })); return true; } catch (_) { return false; } },
      clear() { try { storage && (storage.removeItem ? storage.removeItem(KEY) : storage.setItem(KEY, '')); } catch (_) { } }
    };
  }
  VG.savegame = { create, replay, KEY, VERSION, MAX_MOVES };
})(typeof window !== 'undefined' ? window : globalThis);
