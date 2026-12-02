/* Void Gambit - scene API: muster / duel staging / public controls. Choreography lives in moves.js (VG.SEQ). */
(function () {
  const VG = window.VG, X = VG.S3, S = X.S, orb = X.orb, T = X.T, v3 = X.v3, PAL = VG.R.PAL, AU = VG.audio;
  let mode = 'muster', cur = { type: 'king', team: 'white', victim: 'pawn' };
  const STAGE = { king: { s: [3, 3], t: [4, 3], r: 5.6 }, queen: { s: [2, 2], t: [5, 4], r: 6.8 }, bishop: { s: [5, 2], t: [2, 4], r: 6.6 }, knight: { s: [2, 2], t: [4, 3], r: 6.4 }, rook: { s: [1, 3], t: [5, 3], r: 7.2 }, pawn: { s: [3, 3], t: [4, 4], r: 5.0 } };
  const cellOf = (type, team, w) => { const [c, r] = STAGE[type][w]; return team === 'black' ? [7 - c, 7 - r] : [c, r]; };
  const phase = (i, kind) => S.onPhase && S.onPhase(i, kind);
  function setBusy(b) { S.busy = b; S.onBusy && S.onBusy(b); }
  function clearActors() { S.actors.forEach(a => { VG.S3.removeActor(a); }); S.actors = []; }
  function cancel() { S.runId++; S.tweens.length = 0; S.fx.length = 0; S.hs = 0; X.setHighlights([]); S.ambient = null; setBusy(false); }
  function setView(team) { orb.azT = (team === 'black' ? Math.PI : 0) + .5; orb.teamAz = team; orb.uAz = 0; orb.uEl = 0; orb.uR = 0; }

  function muster(team) {
    cancel(); clearActors(); mode = 'muster'; S.mode = mode; if (team) setView(team);
    const order = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
    for (let q = 0; q < 8; q++) { S.actors.push(X.mkActor(order[q], 'white', q, 0), X.mkActor('pawn', 'white', q, 1), X.mkActor('pawn', 'black', q, 6), X.mkActor(order[q], 'black', q, 7)); }
    S.actors.forEach(a => { a.rid = S.runId; });
    orb.txT = 0; orb.tzT = 0; orb.rT = 10.6; orb.elT = .66; phase(-1);
    let ambT = 1.5;
    S.ambient = dt => { ambT -= dt; if (ambT > 0 || mode !== 'muster') return; ambT = X.rnd(.8, 1.8); const a = S.actors[Math.floor(Math.random() * S.actors.length)]; if (a.dead) return;
      if (a.type === 'rook') X.tween(1.8, p => { a.scan = Math.sin(p * Math.PI) * .5; a.thr = .5 + Math.sin(p * Math.PI) * .4; });
      else X.tween(1.6, p => { const k = Math.sin(p * Math.PI); a.glare = k; a.eye = k * .7; }); };
  }
  function stage(type, team, victim, quiet) {
    cancel(); clearActors(); mode = 'duel'; S.mode = mode; cur = { type, team, victim }; setView(team);
    const s = cellOf(type, team, 's'), t = cellOf(type, team, 't'), A = X.mkActor(type, team, s[0], s[1]); S.actors.push(A); A.rid = S.runId;
    const sp = X.cellPos(...s), tp = X.cellPos(...t); face(A, tp); A.yaw = A.yawT;
    X.setHighlights([{ x: sp.x, z: sp.z, team, a: .6, kind: 'select' }]); orb.txT = (sp.x + tp.x) / 2; orb.tzT = (sp.z + tp.z) / 2; orb.rT = STAGE[type].r; orb.elT = .68;
    if (!quiet) { A.group.visible = false; setTimeout(() => { A.group.visible = true; }, 120); }
    return A;
  }
  function face(a, p) { a.yawT = Math.atan2(p.x - a.pos.x, p.z - a.pos.z); }
  async function run(kind) {
    if (mode !== 'duel') stage(cur.type, cur.team, cur.victim, true);
    const { type, team, victim } = cur; const A = stage(type, team, victim, true), id = S.runId;
    const tc = cellOf(type, team, 't'), B = X.cellPos(...tc); setBusy(true);
    try {
      if (kind === 'move') { X.setHighlights([{ x: A.pos.x, z: A.pos.z, team, a: .6, kind: 'select' }, { x: B.x, z: B.z, team, a: .9, kind: 'move' }]); await VG.SEQ[type + 'Move'](A, B); }
      else {
        const V = X.mkActor(victim, team === 'white' ? 'black' : 'white', tc[0], tc[1]); S.actors.push(V); V.rid = id; face(V, A.pos); V.yaw = V.yawT; V.group.scale.setScalar(.01);
        X.setHighlights([{ x: A.pos.x, z: A.pos.z, team, a: .6, kind: 'select' }, { x: B.x, z: B.z, team: V.team, a: .9, kind: 'capture' }]);
        await X.tween(.45, p => V.group.scale.setScalar(.01 + .99 * p), X.ease.o); V.group.scale.setScalar(1); await VG.SEQ[type + 'Cap'](A, V, B);
      }
      if (id !== S.runId) return; await X.wait(1.3); if (id !== S.runId) return; stage(type, team, victim); phase(-1);
    } catch (e) { console.error(e); setBusy(false); }
  }

  VG.scene = {
    init: c => { X.init(c); muster('white'); }, muster, setView, stage: (t, tm, v) => stage(t, tm, v), playMove: () => run('move'), playCapture: () => run('cap'), cancel,
    snapshot: X.snapshot, resetView: () => { orb.uAz = 0; orb.uEl = 0; orb.uR = 0; },
    get mode() { return mode; }, get busy() { return S.busy; }, set onPhase(f) { S.onPhase = f; }, set onBusy(f) { S.onBusy = f; }, get cur() { return cur; }
  };
  VG.SEQ = VG.SEQ || {}; VG.SEQ._face = face; VG.SEQ._phase = phase; VG.SEQ._cellOf = cellOf;
})();
