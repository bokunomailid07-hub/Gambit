/* Void Gambit - CPU opponent worker. The page posts { id, st, level, keys, hist }; the reply is { id, move, score, depth, nodes, ms, how } or { id, error }.
   The ?v=N on this file's URL is reused for the scripts it imports, so bumping it in js/game.js refreshes all three. */
self.window = self;
const v = self.location.search || '';
importScripts('chess_rules.js' + v, 'cpu_engine.js' + v);
self.onmessage = e => {
  const d = e.data;
  try { self.postMessage(Object.assign({ id: d.id }, self.VG.cpu.think(d.st, d.level, { keys: d.keys, hist: d.hist }))); }
  catch (err) { self.postMessage({ id: d.id, error: String((err && err.message) || err) }); }
};
