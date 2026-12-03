// Tests for the 25-level campaign rules (play/js/campaign.js).   node tools/test_campaign.js
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const win = {}; win.self = win; win.window = win; const ctx = vm.createContext(win); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'play', 'js', 'campaign.js'), 'utf8'), ctx);
const C = win.VG.campaign; let pass = 0; const t = (n, f) => { f(); pass++; console.log('ok  ' + n); };
const mem = (init) => { const d = Object.assign({}, init || {}); return { d, getItem: k => (k in d ? d[k] : null), setItem: (k, v) => { d[k] = String(v); } }; };

t('a fresh save starts at Player Level 1 vs CPU Level 3', () => { const c = C.create(mem()); assert.strictEqual(c.level, 1); assert.strictEqual(c.cpuLevel, 3); assert.strictEqual(c.mastered, false); assert.strictEqual(c.label(), 'Lv. 1/25 • vs CPU Lv. 3'); });
t('the pairing is always CPU = player + 2, over the whole 1..25 range (CPU 3..27)', () => { for (let n = 1; n <= 25; n++) assert.strictEqual(C.cpuLevelFor(n), n + 2); assert.strictEqual(C.cpuLevelFor(1), 3); assert.strictEqual(C.cpuLevelFor(25), 27); assert.strictEqual(C.cpuLevelFor(99), 27); assert.strictEqual(C.cpuLevelFor(-4), 3); });
t('a win promotes: Level 1 -> 2, next opponent CPU Level 4, banner text matches the spec', () => {
  const s = mem(), c = C.create(s), r = c.result('win'); assert.strictEqual(c.level, 2); assert.strictEqual(c.cpuLevel, 4); assert.strictEqual(r.promoted, true);
  assert.strictEqual(r.text, 'Victory! Promoted to Level 2 / 25 — Next Opponent: CPU Level 4'); assert.strictEqual(r.cta, 'Play Level 2'); assert.strictEqual(JSON.parse(s.d['vg-campaign']).level, 2);
});
t('a loss or a draw keeps the level and retries the same CPU level', () => {
  const c = C.create(mem({ 'vg-campaign': JSON.stringify({ level: 7 }) })); let r = c.result('loss'); assert.strictEqual(c.level, 7); assert.strictEqual(r.cpuLevel, 9); assert.ok(/stay at Level 7/.test(r.text)); assert.strictEqual(r.outcome, 'loss');
  r = c.result('draw'); assert.strictEqual(c.level, 7); assert.strictEqual(r.outcome, 'draw'); assert.deepStrictEqual(JSON.parse(JSON.stringify(c.stats)), { wins: 0, losses: 1, draws: 1 });
});
t('winning every level climbs 1 -> 25 in 24 wins, then Level 25 is mastered on the 25th', () => {
  const c = C.create(mem()); for (let i = 1; i <= 24; i++) { const r = c.result('win'); assert.strictEqual(c.level, i + 1); assert.strictEqual(r.cpuLevel, i + 3); assert.strictEqual(r.justMastered, false); } assert.strictEqual(c.level, 25); assert.strictEqual(c.cpuLevel, 27);
  const r = c.result('win'); assert.strictEqual(c.level, 25); assert.strictEqual(r.justMastered, true); assert.strictEqual(c.mastered, true); assert.ok(/Level 25 Mastered/.test(r.title) && /Grandmaster/.test(r.title) && /CPU Level 27/.test(r.detail)); assert.strictEqual(r.cta, 'Replay Level 25');
});
t('after mastering, more wins stay at Level 25 (Champion banner, not "mastered" again); a loss does not take the title away', () => {
  const c = C.create(mem({ 'vg-campaign': JSON.stringify({ level: 25, mastered: true }) })); let r = c.result('win'); assert.strictEqual(c.level, 25); assert.strictEqual(r.justMastered, false); assert.ok(/Champion/.test(r.title)); assert.strictEqual(r.promoted, false);
  r = c.result('loss'); assert.strictEqual(c.level, 25); assert.strictEqual(c.mastered, true); assert.strictEqual(c.label(), 'Lv. 25/25 ★ • vs CPU Lv. 27');
});
t('reset puts progress back to Level 1 and persists it', () => { const s = mem(), c = C.create(s); c.result('win'); c.result('win'); assert.strictEqual(c.level, 3); c.reset(); assert.strictEqual(c.level, 1); assert.strictEqual(C.create(s).level, 1); assert.strictEqual(C.create(s).stats.wins, 0); });
t('progress survives a reload (a new instance reads the same storage)', () => { const s = mem(), a = C.create(s); a.result('win'); a.result('win'); a.result('loss'); const b = C.create(s); assert.strictEqual(b.level, 3); assert.deepStrictEqual(JSON.parse(JSON.stringify(b.stats)), { wins: 2, losses: 1, draws: 0 }); });
t('corrupt, hostile or out-of-range saved data is sanitised, never crashes', () => {
  [['not json', 1], ['null', 1], ['[]', 1], [JSON.stringify({ level: 'abc' }), 1], [JSON.stringify({ level: -5 }), 1], [JSON.stringify({ level: 0 }), 1], [JSON.stringify({ level: 99 }), 25], [JSON.stringify({ level: 12.9 }), 12], [JSON.stringify({ level: 5, mastered: true }), 5]].forEach(([raw, lv]) => { const c = C.create(mem({ 'vg-campaign': raw })); assert.strictEqual(c.level, lv, raw); assert.ok(c.cpuLevel >= 3 && c.cpuLevel <= 27); if (lv < 25) assert.strictEqual(c.mastered, false, 'mastered needs level 25: ' + raw); });
});
t('missing or throwing storage still works for the session (progress just is not remembered)', () => {
  const c = C.create(null); c.result('win'); assert.strictEqual(c.level, 2); const bad = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } }, d = C.create(bad); d.result('win'); assert.strictEqual(d.level, 2);
});
console.log('\n' + pass + ' tests passed');
