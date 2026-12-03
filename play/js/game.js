/* Void Gambit - play a real game of chess on the 3D board. The default is Player (White) vs CPU (Black) in the 25-level campaign (js/campaign.js: Player Level n faces CPU Level n + 2, js/cpu_engine.js);
   "2 players" is the hot-seat mode. Click one of your pieces to see where it may go, click a highlighted square to play the move:
   the statues then perform their own move / kill choreography. All rules come from js/chess_rules.js (VG.chess); nothing illegal can be played.
   A game in progress is saved after every move (js/savegame.js) so the start menu (js/menu.js) can offer Continue; the theme is locked while a game is under way (VG.game.locked).
   Highlights: gold = selected piece, amber = legal move, crimson = capture, pulsing red = king in check, faint gold = last move. */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, T = X.T, v3 = X.v3, CH = VG.chess, AU = VG.audio, $ = id => document.getElementById(id);
  const NAME = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' }, GLYPH = { wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙', bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟' };
  const TEAM = { w: 'white', b: 'black' }, LABEL = { get w() { return VG.theme ? VG.theme.labels.w : 'White (Lumen)'; }, get b() { return VG.theme ? VG.theme.labels.b : 'Black (Umbra)'; } }, K = (c, r) => c + ',' + r;
  let active = false, busy = false, over = false, st = null, stt = null, keys = [], stack = [], sel = null, legal = [], actors = new Map(), sanList = [], cap = { w: [], b: [] }, last = null, view = 'white', msg = '';
  let mode = 'cpu', thinking = false, cpuTok = 0, uciList = [], fromStart = true, counted = false;   // CPU mode state: `counted` = this match counts for the campaign (not a loaded position)
  const LS = (() => { try { return window.localStorage; } catch (e) { return null; } })(), camp = VG.campaign.create(LS), SV = VG.savegame.create(LS);
  const uciOf = m => 'abcdefgh'[m.from[0]] + (m.from[1] + 1) + 'abcdefgh'[m.to[0]] + (m.to[1] + 1) + (m.promo ? m.promo.toLowerCase() : '');

  const cell = (c, r) => X.cellPos(c, r), at = (c, r) => ({ x: cell(c, r).x, z: cell(c, r).z });
  const actorCell = a => [Math.round(a.pos.x + 3.5), Math.round(3.5 - a.pos.z)];
  function mapActors() { actors.clear(); S.actors.forEach(a => { if (!a.dead) actors.set(K(...actorCell(a)), a); }); }
  function buildFrom(state) {   // (re)build every statue from a game state, standing in its starting pose
    S.actors.forEach(a => X.removeActor(a)); S.actors.length = 0; actors.clear();
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = state.board[r][c]; if (!p) continue; const a = X.mkActor(NAME[p[1]], TEAM[p[0]], c, r); a.rid = S.runId; S.actors.push(a); actors.set(K(c, r), a); }
  }

  /* ---------- saved game + theme lock ---------- */
  const lockChanged = () => document.dispatchEvent(new CustomEvent('vg-lock'));   // the theme buttons follow VG.game.locked
  function saveNow() { if (!active || over || !fromStart) return; if (uciList.length) SV.write({ moves: uciList, mode, theme: VG.theme ? VG.theme.id : 'stone', view, level: camp.level }); else SV.clear(); }
  let armKey = '', armTimer = 0;
  function disarm() { clearTimeout(armTimer); armTimer = 0; armKey = ''; const b = $('gNew'); if (b) b.textContent = 'New game'; }
  // abandoning a game that is under way takes two taps on the same control; a finished or untouched game does not ask
  function confirmAbandon(key, go, what) {
    if (!active || over || !uciList.length) return go();
    if (armKey === key) { disarm(); return go(); }
    disarm(); armKey = key; const b = $('gNew'); if (b && key === 'new') b.textContent = 'Tap again to abandon'; flash('This abandons the game in progress. ' + what + ' again to confirm.');
    armTimer = setTimeout(() => { disarm(); flash(''); }, 3000);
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
  function statusText() {
    const turn = st.turn, chk = stt.check ? 'Check! ' : '';
    if (over) return msg;
    if (mode === 'cpu') return turn === 'w' ? chk + 'Your move — ' + LABEL.w + (busy ? '…' : '') : chk + 'CPU Lv. ' + camp.cpuLevel + ' · ' + LABEL.b + (thinking ? ' is thinking…' : ' moves…');
    return chk + LABEL[turn] + ' to move' + (busy ? '…' : '');
  }
  function renderBadge() {
    const chip = $('lvChip'), prog = $('gProg'), bar = $('gBar');
    if (chip) { chip.hidden = !active; chip.textContent = mode === 'cpu' ? camp.label() : '2 players'; chip.classList.toggle('thinking', thinking); }
    if (prog) prog.textContent = mode === 'cpu' ? 'Level ' + camp.level + ' / ' + camp.MAX + (camp.mastered ? ' ★ Champion' : '') + ' · CPU Level ' + camp.cpuLevel : 'Hot-seat: two players, no CPU';
    if (bar) { bar.hidden = mode !== 'cpu'; bar.firstElementChild.style.width = (camp.level / camp.MAX * 100) + '%'; }
    const g = $('gOpp'); if (g) [...g.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.v === mode)); const f = $('gFollow'); if (f && f.parentElement) f.parentElement.hidden = mode === 'cpu';
    const rs = $('gReset'); if (rs) rs.hidden = mode !== 'cpu';
  }
  function renderPanel() {
    const turn = st.turn, el = $('gStatus'); el.textContent = statusText(); el.className = 'gstatus' + (over ? ' over' : stt && stt.check ? ' check' : '') + (turn === 'w' ? ' tw' : ' tb');
    const ml = $('gMoves'); ml.innerHTML = ''; for (let i = 0; i < sanList.length; i += 2) { const li = document.createElement('li'); li.innerHTML = '<b>' + (i / 2 + 1) + '.</b> ' + sanList[i] + (sanList[i + 1] ? '  ' + sanList[i + 1] : ''); ml.appendChild(li); } ml.scrollTop = ml.scrollHeight;
    $('gCapW').textContent = cap.w.map(p => GLYPH[p]).join(' ') || '—'; $('gCapB').textContent = cap.b.map(p => GLYPH[p]).join(' ') || '—';
    $('gUndo').disabled = busy || thinking || !stack.length || (mode === 'cpu' && over); $('gNew').disabled = busy; if ($('gMenu')) $('gMenu').disabled = busy; $('gSoundBtn') && ($('gSoundBtn').textContent = AU.isOn() ? 'Sound on' : 'Sound off'); renderBadge();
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
    if (busy || over || thinking || (mode === 'cpu' && st.turn !== 'w')) return; const pc = st.board[r][c];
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
    stack.push({ st, keys: keys.slice(), san: sanList.slice(), uci: uciList.slice(), cap: { w: cap.w.slice(), b: cap.b.slice() }, last });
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
    st = next; keys.push(CH.posKey(st)); sanList.push(txt); uciList.push(uciOf(m)); last = { from: m.from, to: m.to };
    busy = false; stt = CH.status(st, keys); if (!stt.over) saveNow();
    if (stt.over) await finish(); else { highlights(); renderPanel(); flash(''); if (mode !== 'cpu' && $('gFollow') && $('gFollow').checked) { view = st.turn === 'w' ? 'white' : 'black'; VG.scene.setView(view); } if (mode === 'cpu' && active && st.turn === 'b') cpuTurn(); }
  }
  async function promote(A, pr, c, r) {
    const team = A.team, B = cell(c, r), N = X.mkActor(NAME[pr], team, c, r); N.rid = S.runId; S.actors.push(N); N.group.scale.setScalar(.01); N.yawT = N.yaw = team === 'white' ? Math.PI : 0; X.removeActor(A);
    X.flash(B.clone().add(v3(0, 1, 0)), team, 4.5, .55, true); X.ring(B, team, .2, 2.6, .7, .12); X.ring(B, team, .1, 1.6, .5, .07, true); X.sparks(B.clone().add(v3(0, .5, 0)), 30, team, 5, .8, .09, { white: true, g: 2 }); AU.wand && AU.wand(.8); AU.impact && AU.impact('zap'); X.sparks(B.clone(), 14, team, 3, .6, .08);
    await X.tween(.55, p => N.group.scale.setScalar(.01 + .99 * p), X.ease.o); N.group.scale.setScalar(1); actors.set(K(c, r), N);
  }
  async function finish() {
    over = true; SV.clear(); lockChanged(); const w = stt.winner;
    msg = stt.result === 'checkmate' ? (mode === 'cpu' ? (w === 'w' ? 'Checkmate — you win!' : 'Checkmate — CPU Lv. ' + camp.cpuLevel + ' wins.') : 'Checkmate — ' + LABEL[w] + ' wins.') : stt.result === 'stalemate' ? 'Stalemate — the game is a draw.' : 'Draw by ' + stt.result + '.';
    const res = mode === 'cpu' && counted ? camp.result(w === 'w' ? 'win' : w === 'b' ? 'loss' : 'draw') : null; counted = false;   // progress is saved here, once per match
    highlights(); renderPanel(); if (res) showBanner(res); flash(mode === 'cpu' ? 'Press the button above for your next match.' : 'Press New game to play again, or Undo to take back the last move.');
    if (stt.result === 'checkmate') { const k = CH.kingSq(st.board, st.turn), ka = k && actors.get(K(...k)); if (ka) { await X.wait(.5); (VG.theme ? VG.theme.defeat : VG.SFX.shatter)(ka, { team: TEAM[w], power: 1.6 }); actors.delete(K(...k)); } }
  }

  /* ---------- CPU opponent: js/cpu_engine.js in a Web Worker (js/cpu_worker.js) so thinking never costs the 3D scene a frame; the same engine runs on the page only if workers are unavailable ---------- */
  const CPUC = (function () {
    let worker = null, seq = 0, broken = false; const pending = new Map(), V = '?v=1';
    const failAll = e => { pending.forEach(p => p.reject(e)); pending.clear(); };
    function spawn() {
      if (worker || broken || typeof Worker === 'undefined') return;
      try {
        worker = new Worker('js/cpu_worker.js' + V);
        worker.onmessage = e => { const d = e.data, p = pending.get(d.id); if (!p) return; pending.delete(d.id); d.error ? p.reject(new Error(d.error)) : p.resolve(d); };
        worker.onerror = e => { console.warn('[cpu] worker failed, using the page fallback:', e && e.message); broken = true; try { worker.terminate(); } catch (_) { } worker = null; failAll(new Error('worker')); };
      } catch (err) { broken = true; worker = null; }
    }
    const loadEngine = () => new Promise((res, rej) => { if (VG.cpu) return res(); const sc = document.createElement('script'); sc.src = 'js/cpu_engine.js' + V; sc.onload = res; sc.onerror = () => rej(new Error('cpu_engine.js failed to load')); document.head.appendChild(sc); });
    async function think(state, level, ks, hist) {
      spawn();
      if (worker) { try { return await new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); worker.postMessage({ id, st: state, level, keys: ks, hist }); }); } catch (err) { if (err.message === 'cancelled') throw err; } }
      await loadEngine(); await new Promise(r => setTimeout(r, 40));   // fallback: smaller budget, so the frame rate survives a search on the page
      const pm = VG.cpu.params(level); return VG.cpu.think(state, level, { keys: ks, hist, nodes: Math.min(pm.nodes, 40000), maxMs: Math.min(pm.ms, 350) });
    }
    function cancel() { const e = new Error('cancelled'); pending.forEach(p => p.reject(e)); pending.clear(); if (worker) { try { worker.terminate(); } catch (_) { } worker = null; } }
    return { think, cancel };
  })();
  function cpuStop() { cpuTok++; thinking = false; CPUC.cancel(); }
  async function cpuTurn() {
    if (mode !== 'cpu' || !active || over || st.turn !== 'b' || thinking || busy) return;
    const tok = ++cpuTok, t0 = performance.now(); thinking = true; renderPanel(); let r = null;
    try { r = await CPUC.think(st, camp.cpuLevel, keys.slice(), fromStart ? uciList.slice() : null); } catch (err) { if (tok !== cpuTok) return; console.error('[cpu]', err); }
    if (tok !== cpuTok) return;                                    // a new game / undo / mode switch happened while it was thinking
    const rest = 420 - (performance.now() - t0); if (rest > 0) await new Promise(res => setTimeout(res, rest)); if (tok !== cpuTok) return;   // never answer instantly: the statues deserve a beat
    const all = CH.legalMoves(st), m = (r && r.move && all.find(x => x.from[0] === r.move.from[0] && x.from[1] === r.move.from[1] && x.to[0] === r.move.to[0] && x.to[1] === r.move.to[1] && (!x.promo || x.promo === (r.move.promo || 'Q')))) || all[Math.floor(Math.random() * all.length)];
    thinking = false; if (m) await play(m); else renderPanel();
  }

  /* ---------- campaign banner ---------- */
  function showBanner(res) {
    const b = $('gBanner'); if (!b) return; b.dataset.kind = res.mastered && res.outcome === 'win' ? 'mastered' : res.outcome; $('gBannerT').textContent = res.title; $('gBannerS').textContent = '— ' + res.detail; $('gBannerBtn').textContent = res.cta; b.hidden = false;
  }
  const hideBanner = () => { const b = $('gBanner'); if (b) b.hidden = true; };

  /* ---------- game control ---------- */
  function newGame() {
    cpuStop(); disarm(); SV.clear(); hideBanner(); $('gPromo').hidden = true; if (mode === 'cpu') view = 'white';   // you play White against the CPU
    VG.scene.muster(view); st = CH.initial(); keys = [CH.posKey(st)]; stack = []; sel = null; legal = []; sanList = []; uciList = []; fromStart = true; counted = mode === 'cpu'; cap = { w: [], b: [] }; last = null; over = false; busy = false; msg = ''; mapActors(); stt = CH.status(st, keys); highlights(); renderPanel(); flash('');
    $('modeLbl').textContent = 'Play chess · click a piece'; lockChanged();
  }
  function undo() {
    if (busy || thinking || !stack.length || (mode === 'cpu' && over)) return; let p = stack.pop(); if (mode === 'cpu' && p.st.turn === 'b' && stack.length) p = stack.pop();   // vs the CPU: take back its reply and your own move together
    VG.scene.muster(view); st = p.st; keys = p.keys; sanList = p.san; uciList = p.uci || []; cap = p.cap; last = p.last; over = false; msg = ''; sel = null; legal = []; buildFrom(st); stt = CH.status(st, keys); highlights(); renderPanel(); flash(''); saveNow();
  }
  function setMode(m) { if (m !== 'cpu' && m !== 'duo') return; if (m === mode) return; mode = m; if (active) newGame(); else renderBadge(); }
  function enter() {
    const reel = $('bReel'); if (reel && reel.getAttribute('aria-pressed') === 'true') reel.click();
    active = true; $('showConsole').hidden = true; $('gamePanel').hidden = false; $('mShow').setAttribute('aria-pressed', 'false'); $('mPlay').setAttribute('aria-pressed', 'true'); newGame();
  }
  function leave() {
    cpuStop(); active = false; X.setHighlights([]); $('gamePanel').hidden = true; $('showConsole').hidden = false; $('gPromo').hidden = true; $('mShow').setAttribute('aria-pressed', 'true'); $('mPlay').setAttribute('aria-pressed', 'false'); renderBadge(); lockChanged();
    const bb = $('bBoard'); bb ? bb.click() : VG.scene.muster(view);
  }
  // back to the start menu: the game stays saved, so Continue picks it up again
  function toMenu() {
    if (busy) return false; cpuStop(); disarm(); saveNow(); active = false; sel = null; legal = []; X.setHighlights([]); hideBanner(); $('gPromo').hidden = true; $('gamePanel').hidden = true; $('showConsole').hidden = true;
    VG.scene.muster(view); renderBadge(); lockChanged(); document.dispatchEvent(new CustomEvent('vg-menu')); return true;
  }
  function startNew() { if (active) return false; SV.clear(); enter(); return true; }   // the theme was already chosen on the start menu
  function restore() {   // Continue: replay the saved moves on the rules engine (no animation), then carry on; the CPU resumes if it is its turn
    if (active || busy) return false; const d = SV.read(), rp = d && VG.savegame.replay(CH, d.moves); if (!rp || CH.status(rp.st, rp.keys).over) { SV.clear(); return false; }
    cpuStop(); disarm(); hideBanner(); $('gPromo').hidden = true; mode = d.mode; view = d.view; const reel = $('bReel'); if (reel && reel.getAttribute('aria-pressed') === 'true') reel.click();
    active = true; $('showConsole').hidden = true; $('gamePanel').hidden = false; $('mShow').setAttribute('aria-pressed', 'false'); $('mPlay').setAttribute('aria-pressed', 'true');
    VG.scene.muster(view); st = rp.st; keys = rp.keys; stack = rp.stack; sanList = rp.san; uciList = rp.uci; cap = rp.cap; last = rp.last; fromStart = true; counted = mode === 'cpu'; sel = null; legal = []; over = false; busy = false; msg = '';
    buildFrom(st); refresh(); flash(''); $('modeLbl').textContent = 'Play chess · click a piece'; lockChanged(); if (mode === 'cpu' && st.turn === 'b') cpuTurn(); return true;
  }
  let resetArm = 0;
  function resetProgress() {   // two clicks within 3 s: the first arms the button, the second wipes the saved level
    const b = $('gReset'); if (!resetArm) { resetArm = setTimeout(() => { resetArm = 0; if (b) b.textContent = 'Reset progress'; }, 3000); if (b) b.textContent = 'Click again to reset to Level 1'; return false; }
    clearTimeout(resetArm); resetArm = 0; if (b) b.textContent = 'Reset progress'; camp.reset(); if (mode === 'cpu') SV.clear(); if (active && mode === 'cpu') newGame(); else renderBadge(); return true;
  }
  function init() {
    $('mPlay').onclick = () => { if (!active) toMenu(); }; $('mShow').onclick = () => { if (!busy) leave(); };   // (leaving while the CPU is thinking just cancels its search)
    $('gNew').onclick = () => confirmAbandon('new', newGame, 'Tap New game'); $('gUndo').onclick = undo; if ($('gMenu')) $('gMenu').onclick = toMenu;
    if ($('gOpp')) $('gOpp').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !busy && b.dataset.v !== mode) confirmAbandon('mode-' + b.dataset.v, () => setMode(b.dataset.v), 'Tap ' + b.textContent); });
    if ($('gReset')) $('gReset').onclick = resetProgress; if ($('gBannerBtn')) $('gBannerBtn').onclick = newGame; $('gFlip').onclick = () => { view = view === 'white' ? 'black' : 'white'; VG.scene.setView(view); };
    $('gSoundBtn').onclick = () => { $('bSound').click(); setTimeout(renderPanel, 50); };
    const cv = $('stage'); let down = null;
    // a tap = one pointer, short and nearly still (finger jitter on a phone is wider than a mouse's); a second finger (pinch) cancels it
    cv.addEventListener('pointerdown', e => { down = e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    cv.addEventListener('pointerup', e => { if (!e.isPrimary || !active || !down) return; const d = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t; down = null; if (d > (e.pointerType === 'touch' ? 14 : 6) || dt > 600) return; const c = choose(pickAll(e)); if (c) onCell(c[0], c[1]); });
    // load any position (FEN) to play from, e.g. a puzzle or an endgame
    const load = (fen, count) => { if (!active) enter(); cpuStop(); hideBanner(); $('gPromo').hidden = true; VG.scene.muster(view); st = CH.fromFEN(fen); keys = [CH.posKey(st)]; stack = []; sel = null; legal = []; sanList = []; uciList = []; fromStart = false; counted = !!count && mode === 'cpu'; cap = { w: [], b: [] }; last = null; over = false; busy = false; msg = ''; buildFrom(st); refresh(); if (mode === 'cpu' && st.turn === 'b') cpuTurn(); };   // a loaded position does not count for the campaign unless load(fen, true) asks for it (used by the browser tests)
    // rebuild every piece from the current position (used when the theme changes mid-game)
    const refreshActors = () => { if (!active || busy) return; VG.scene.muster(view); buildFrom(st); highlights(); renderPanel(); };
    VG.game = { enter, leave, newGame, undo, load, refreshActors, setMode, resetProgress, toMenu, startNew, restore, campaign: camp, hasSave: () => !!SV.read(), saveInfo: () => { const d = SV.read(), rp = d && VG.savegame.replay(CH, d.moves); if (!rp || CH.status(rp.st, rp.keys).over) return null; return d && { moves: d.moves.length, mode: d.mode, theme: d.theme, level: d.level, cpuLevel: VG.campaign.cpuLevelFor(d.level) }; }, get locked() { return active && !over; }, get over() { return over; }, get mode() { return mode; }, get cpuThinking() { return thinking; }, get active() { return active; }, get state() { return st; }, get status() { return stt; }, get busy() { return busy; }, playMove: async (from, to, promo) => { const m = CH.movesFrom(st, ...from).find(x => x.to[0] === to[0] && x.to[1] === to[1] && (!x.promo || x.promo === (promo || 'Q'))); if (!m) return false; await play(m); return true; } };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
