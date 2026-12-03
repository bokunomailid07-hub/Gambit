/* Void Gambit - play a real game of chess on the 3D board (hot-seat). Click one of your pieces to see where it may go, click a highlighted square to play the move:
   the statues then perform their own move / kill choreography. All rules come from js/chess_rules.js (VG.chess); nothing illegal can be played.
   Highlights: gold = selected piece, amber = legal move, crimson = capture, pulsing red = king in check, faint gold = last move. */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, T = X.T, v3 = X.v3, CH = VG.chess, AU = VG.audio, $ = id => document.getElementById(id);
  const NAME = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' }, GLYPH = { wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙', bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟' };
  const TEAM = { w: 'white', b: 'black' }, LABEL = { get w() { return VG.theme ? VG.theme.labels.w : 'White (Lumen)'; }, get b() { return VG.theme ? VG.theme.labels.b : 'Black (Umbra)'; } }, K = (c, r) => c + ',' + r;
  let active = false, busy = false, over = false, st = null, stt = null, keys = [], stack = [], sel = null, legal = [], actors = new Map(), sanList = [], cap = { w: [], b: [] }, last = null, view = 'white', msg = '';

  const cell = (c, r) => X.cellPos(c, r), at = (c, r) => ({ x: cell(c, r).x, z: cell(c, r).z });
  const actorCell = a => [Math.round(a.pos.x + 3.5), Math.round(3.5 - a.pos.z)];
  function mapActors() { actors.clear(); S.actors.forEach(a => { if (!a.dead) actors.set(K(...actorCell(a)), a); }); }
  function buildFrom(state) {   // (re)build every statue from a game state, standing in its starting pose
    S.actors.forEach(a => X.removeActor(a)); S.actors.length = 0; actors.clear();
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = state.board[r][c]; if (!p) continue; const a = X.mkActor(NAME[p[1]], TEAM[p[0]], c, r); a.rid = S.runId; S.actors.push(a); actors.set(K(c, r), a); }
  }

  /* ---------- highlights ---------- */
  function highlights() {
    const list = [], seen = new Set(), put = (c, r, kind, a = 1) => { const k = kind + K(c, r); if (seen.has(k)) return; seen.add(k); list.push(Object.assign(at(c, r), { kind, a, team: 'white' })); };
    if (last) { put(last.from[0], last.from[1], 'last', .5); put(last.to[0], last.to[1], 'last', .5); }
    if (stt && stt.check) { const k = CH.kingSq(st.board, st.turn); if (k) put(k[0], k[1], 'check', 1); }
    if (sel) { put(sel[0], sel[1], 'select', .8); legal.forEach(m => put(m.to[0], m.to[1], m.cap ? 'capture' : 'move', 1)); }
    X.setHighlights(list);
  }

  /* ---------- panel ---------- */
  function renderPanel() {
    const turn = st.turn, el = $('gStatus'); let text;
    if (over) text = msg; else text = (stt.check ? 'Check! ' : '') + LABEL[turn] + ' to move' + (busy ? '…' : '');
    el.textContent = text; el.className = 'gstatus' + (over ? ' over' : stt && stt.check ? ' check' : '') + (turn === 'w' ? ' tw' : ' tb');
    const ml = $('gMoves'); ml.innerHTML = ''; for (let i = 0; i < sanList.length; i += 2) { const li = document.createElement('li'); li.innerHTML = '<b>' + (i / 2 + 1) + '.</b> ' + sanList[i] + (sanList[i + 1] ? '  ' + sanList[i + 1] : ''); ml.appendChild(li); } ml.scrollTop = ml.scrollHeight;
    $('gCapW').textContent = cap.w.map(p => GLYPH[p]).join(' ') || '—'; $('gCapB').textContent = cap.b.map(p => GLYPH[p]).join(' ') || '—';
    $('gUndo').disabled = busy || !stack.length; $('gNew').disabled = busy; $('gSoundBtn') && ($('gSoundBtn').textContent = AU.isOn() ? 'Sound on' : 'Sound off');
  }
  function refresh() { stt = CH.status(st, keys); highlights(); renderPanel(); }

  /* ---------- picking ---------- */
  const rc = new T.Raycaster(), nd = new T.Vector2(), plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  // every square under the pointer, nearest first: statues the ray passes through, then the board square itself
  function pickAll(e) {
    const cv = $('stage'), r = cv.getBoundingClientRect(); nd.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); rc.setFromCamera(nd, X.camera);
    const live = S.actors.filter(a => !a.dead && a.group.visible), out = [], add = c => { if (c && !out.some(o => o[0] === c[0] && o[1] === c[1])) out.push(c); };
    rc.intersectObjects(live.map(a => a.group), true).forEach(h => { let o = h.object; while (o) { const a = live.find(x => x.group === o); if (a) { add(actorCell(a)); break; } o = o.parent; } });
    const p = new T.Vector3(); if (rc.ray.intersectPlane(plane, p)) { const c = Math.round(p.x + 3.5), r2 = Math.round(3.5 - p.z); if (c >= 0 && c < 8 && r2 >= 0 && r2 < 8) add([c, r2]); }
    return out;
  }
  // a piece standing in front of another must not make the one behind unclickable: prefer a legal target (when a piece is selected), else one of your own pieces
  function choose(cands) {
    if (!cands.length) return null; const own = ([c, r]) => st.board[r][c] && st.board[r][c][0] === st.turn;
    if (sel) { const t = cands.find(([c, r]) => legal.some(m => m.to[0] === c && m.to[1] === r)); if (t) return t; }
    return cands.find(own) || cands[0];
  }  async function onCell(c, r) {
    if (busy || over) return; const pc = st.board[r][c];
    if (sel) {
      const ms = legal.filter(m => m.to[0] === c && m.to[1] === r);
      if (ms.length) { let m = ms[0]; if (ms.length > 1) { busy = true; const pr = await askPromo(TEAM[st.turn]); busy = false; m = ms.find(x => x.promo === pr) || ms[0]; } return play(m); }
    }
    if (pc && pc[0] === st.turn) {
      const ms = CH.movesFrom(st, c, r);
      if (!ms.length) { sel = null; legal = []; highlights(); flash('That piece has no legal moves' + (stt.check ? ' — you must get out of check.' : '.')); return; }
      sel = [c, r]; legal = ms; highlights(); flash(NAME[pc[1]][0].toUpperCase() + NAME[pc[1]].slice(1) + ' on ' + CH.sqName(c, r) + ': ' + new Set(ms.map(m => CH.sqName(...m.to))).size + ' legal move(s).'); AU.settle && AU.settle(); return;
    }
    sel = null; legal = []; highlights(); flash('');
  }
  function flash(t) { const el = $('gHint'); if (el) el.textContent = t || 'Click one of your pieces to see where it can go.'; }

  /* ---------- promotion chooser ---------- */
  function askPromo(team) {
    return new Promise(res => { const box = $('gPromo'); box.innerHTML = '<div class="pp"><p>Promote the pawn to…</p></div>'; const row = box.firstChild; ['Q', 'R', 'B', 'N'].forEach(p => { const b = document.createElement('button'); b.className = 'btn'; b.innerHTML = '<span class="gl">' + GLYPH[(team === 'white' ? 'w' : 'b') + p] + '</span> ' + NAME[p]; b.onclick = () => { box.hidden = true; res(p); }; row.appendChild(b); }); box.hidden = false; });
  }

  /* ---------- playing a move: the statues perform it ---------- */
  async function play(m) {
    busy = true; const [fc, fr] = m.from, [tc, tr] = m.to, A = actors.get(K(fc, fr)), team = A.team, type = NAME[m.piece];
    const capSq = m.cap ? (m.ep ? [tc, fr] : [tc, tr]) : null, V = capSq ? actors.get(K(...capSq)) : null, next = CH.apply(st, m), txt = CH.san(st, m), B = cell(tc, tr);
    stack.push({ st, keys: keys.slice(), san: sanList.slice(), cap: { w: cap.w.slice(), b: cap.b.slice() }, last });
    sel = null; legal = []; X.setHighlights([Object.assign(at(fc, fr), { kind: 'select', a: .6, team }), Object.assign(at(tc, tr), { kind: V ? 'capture' : 'move', a: .9, team })]); renderPanel();
    try {
      if (V) await VG.SEQ[type + 'Cap'](A, V, B); else await VG.SEQ[type + 'Move'](A, B);
      if (m.castle) {   // the rook hops over the king to the other side
        const hr = tr, rf = [m.castle === 'K' ? 7 : 0, hr], rt = [m.castle === 'K' ? 5 : 3, hr], R = actors.get(K(...rf));
        if (R) { await Promise.all([VG.SEQ.rookMove(R, cell(...rt)), X.tween(.95, p => { R.zx = Math.sin(p * Math.PI) * .9; })]); R.zx = 0; R.pos.x = cell(...rt).x; R.pos.z = cell(...rt).z; actors.delete(K(...rf)); actors.set(K(...rt), R); R.yawT = R.team === 'white' ? Math.PI : 0; }
      }
    } catch (err) { console.error(err); }
    if (V) { if (!V.dead) X.removeActor(V); actors.delete(K(...capSq)); cap[V.team === 'white' ? 'w' : 'b'].push((V.team === 'white' ? 'w' : 'b') + (V.type === 'knight' ? 'N' : V.type[0].toUpperCase())); }
    A.pos.x = B.x; A.pos.z = B.z; A.zx = 0; actors.delete(K(fc, fr)); actors.set(K(tc, tr), A); A.yawT = team === 'white' ? Math.PI : 0;
    if (m.promo) await promote(A, m.promo, tc, tr);
    st = next; keys.push(CH.posKey(st)); sanList.push(txt); last = { from: m.from, to: m.to };
    busy = false; stt = CH.status(st, keys);
    if (stt.over) await finish(); else { highlights(); renderPanel(); flash(''); if ($('gFollow') && $('gFollow').checked) { view = st.turn === 'w' ? 'white' : 'black'; VG.scene.setView(view); } }
  }
  async function promote(A, pr, c, r) {
    const team = A.team, B = cell(c, r), N = X.mkActor(NAME[pr], team, c, r); N.rid = S.runId; S.actors.push(N); N.group.scale.setScalar(.01); N.yawT = N.yaw = team === 'white' ? Math.PI : 0; X.removeActor(A);
    X.flash(B.clone().add(v3(0, 1, 0)), team, 4.5, .55, true); X.ring(B, team, .2, 2.6, .7, .12); X.ring(B, team, .1, 1.6, .5, .07, true); X.sparks(B.clone().add(v3(0, .5, 0)), 30, team, 5, .8, .09, { white: true, g: 2 }); AU.wand && AU.wand(.8); AU.impact && AU.impact('zap'); X.sparks(B.clone(), 14, team, 3, .6, .08);
    await X.tween(.55, p => N.group.scale.setScalar(.01 + .99 * p), X.ease.o); N.group.scale.setScalar(1); actors.set(K(c, r), N);
  }
  async function finish() {
    over = true; const w = stt.winner;
    msg = stt.result === 'checkmate' ? 'Checkmate — ' + LABEL[w] + ' wins.' : stt.result === 'stalemate' ? 'Stalemate — the game is a draw.' : 'Draw by ' + stt.result + '.';
    highlights(); renderPanel(); flash('Press New game to play again, or Undo to take back the last move.');
    if (stt.result === 'checkmate') { const k = CH.kingSq(st.board, st.turn), ka = k && actors.get(K(...k)); if (ka) { await X.wait(.5); (VG.theme ? VG.theme.defeat : VG.SFX.shatter)(ka, { team: TEAM[w], power: 1.6 }); actors.delete(K(...k)); } }
  }

  /* ---------- game control ---------- */
  function newGame() {
    $('gPromo').hidden = true; VG.scene.muster(view); st = CH.initial(); keys = [CH.posKey(st)]; stack = []; sel = null; legal = []; sanList = []; cap = { w: [], b: [] }; last = null; over = false; busy = false; msg = ''; mapActors(); stt = CH.status(st, keys); highlights(); renderPanel(); flash('');
    $('modeLbl').textContent = 'Play chess · click a piece';
  }
  function undo() {
    if (busy || !stack.length) return; const p = stack.pop(); VG.scene.muster(view); st = p.st; keys = p.keys; sanList = p.san; cap = p.cap; last = p.last; over = false; msg = ''; sel = null; legal = []; buildFrom(st); stt = CH.status(st, keys); highlights(); renderPanel(); flash('');
  }
  function enter() {
    const reel = $('bReel'); if (reel && reel.getAttribute('aria-pressed') === 'true') reel.click();
    active = true; $('showConsole').hidden = true; $('gamePanel').hidden = false; $('mShow').setAttribute('aria-pressed', 'false'); $('mPlay').setAttribute('aria-pressed', 'true'); newGame();
  }
  function leave() {
    active = false; X.setHighlights([]); $('gamePanel').hidden = true; $('showConsole').hidden = false; $('gPromo').hidden = true; $('mShow').setAttribute('aria-pressed', 'true'); $('mPlay').setAttribute('aria-pressed', 'false');
    const bb = $('bBoard'); bb ? bb.click() : VG.scene.muster(view);
  }
  function init() {
    $('mPlay').onclick = () => { if (!active) enter(); }; $('mShow').onclick = () => { if (active && !busy) leave(); };
    $('gNew').onclick = newGame; $('gUndo').onclick = undo; $('gFlip').onclick = () => { view = view === 'white' ? 'black' : 'white'; VG.scene.setView(view); };
    $('gSoundBtn').onclick = () => { $('bSound').click(); setTimeout(renderPanel, 50); };
    const cv = $('stage'); let down = null;
    // a tap = one pointer, short and nearly still (finger jitter on a phone is wider than a mouse's); a second finger (pinch) cancels it
    cv.addEventListener('pointerdown', e => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    cv.addEventListener('pointerup', e => { if (!e.isPrimary || !active || !down) return; const d = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null; if (d > (e.pointerType === 'touch' ? 14 : 6) || dt > 600) return; const c = choose(pickAll(e)); if (c) onCell(c[0], c[1]); });
    // load any position (FEN) to play from, e.g. a puzzle or an endgame
    const load = fen => { if (!active) enter(); gPromo.hidden = true; VG.scene.muster(view); st = CH.fromFEN(fen); keys = [CH.posKey(st)]; stack = []; sel = null; legal = []; sanList = []; cap = { w: [], b: [] }; last = null; over = false; busy = false; msg = ''; buildFrom(st); refresh(); };
    // rebuild every piece from the current position (used when the theme changes mid-game)
    const refreshActors = () => { if (!active || busy) return; VG.scene.muster(view); buildFrom(st); highlights(); renderPanel(); };
    VG.game = { enter, leave, newGame, undo, load, refreshActors, get active() { return active; }, get state() { return st; }, get status() { return stt; }, get busy() { return busy; }, playMove: async (from, to, promo) => { const m = CH.movesFrom(st, ...from).find(x => x.to[0] === to[0] && x.to[1] === to[1] && (!x.promo || x.promo === (promo || 'Q'))); if (!m) return false; await play(m); return true; } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
