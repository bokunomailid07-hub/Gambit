// Deterministic tests for play/gfx.js (frame-rate gate, refresh detection, quality, adaptive resolution). No dependencies:  node tools/test_gfx.js
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'play', 'gfx.js'), 'utf8');

function load({ search = '', stored = null, dpr = 2 } = {}) {
  const store = stored ? { 'vg-gfx': JSON.stringify(stored) } : {};
  const win = { VG: {}, devicePixelRatio: dpr };
  const ctx = vm.createContext({
    window: win, location: { search }, performance: { now: () => 0 }, URLSearchParams,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = v; } },
    document: { readyState: 'complete', hidden: false, getElementById: () => null, addEventListener() { } },
  });
  vm.runInContext(src, ctx);
  const calls = []; let pr = 1;
  const renderer = { getPixelRatio: () => pr, setPixelRatio: v => { pr = v; calls.push(['r', v]); } };
  const composer = { setPixelRatio: v => calls.push(['c', v]), setSize() { } }, bloom = { enabled: true, setSize() { } };
  win.VG.S3 = { W: 800, H: 450 };
  return { G: win.VG.gfx, store, renderer, composer, bloom, calls, win };
}
// drive the gate with rAF ticks at `hz` for `secs`; returns how many ticks were let through
function run(G, hz, secs, t0 = 1000) { let n = 0; const dt = 1000 / hz; for (let i = 0; i < hz * secs; i++) if (G.gate(t0 + i * dt)) n++; return n; }
const same = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));   // values from the vm realm have a different Object.prototype
let pass = 0; const t = (name, fn) => { fn(); pass++; console.log('ok  ' + name); };

t('Auto: every tick passes, display rate is detected (60 / 90 / 120 Hz)', () => {
  [60, 90, 120, 144].forEach(hz => { const { G } = load(); const n = run(G, hz, 3); assert.strictEqual(n, hz * 3); assert.strictEqual(G.hz, hz); });
});
t('Refresh detection tolerates jitter and an occasional long frame', () => {
  const { G } = load(); let ts = 1000; for (let i = 0; i < 300; i++) { ts += 1000 / 90 + (i % 7 === 0 ? 0.6 : -0.3) + (i === 150 ? 40 : 0); G.gate(ts); } assert.strictEqual(G.hz, 90);
});
t('Cap 60 on a 120 Hz display renders every 2nd tick, evenly spaced', () => {
  const { G } = load({ stored: { fps: 60, quality: 'balanced' } }); run(G, 120, 1);   // warm-up so hz is known
  const hits = []; for (let i = 0; i < 240; i++) if (G.gate(5000 + i * 1000 / 120)) hits.push(i); assert.strictEqual(hits.length, 120);
  const gaps = new Set(hits.slice(1).map((h, i) => h - hits[i])); assert.deepStrictEqual([...gaps], [2]);
});
t('Cap 30 on 90 Hz renders every 3rd tick; cap 90 on 90 Hz renders all', () => {
  let r = load({ stored: { fps: 30, quality: 'balanced' } }); run(r.G, 90, 1); assert.strictEqual(run(r.G, 90, 2, 9000), 60);
  r = load({ stored: { fps: 90, quality: 'balanced' } }); run(r.G, 90, 1); assert.strictEqual(run(r.G, 90, 2, 9000), 180);
});
t('A non-divisor target never renders below the target (90 on 120 Hz -> 120; 60 on 90 Hz -> 90; 60 on 144 Hz -> 72)', () => {
  let r = load({ stored: { fps: 90, quality: 'balanced' } }); run(r.G, 120, 1); assert.strictEqual(r.G.step, 1);
  r = load({ stored: { fps: 60, quality: 'balanced' } }); run(r.G, 90, 1); assert.strictEqual(r.G.step, 1);
  r = load({ stored: { fps: 60, quality: 'balanced' } }); run(r.G, 144, 1); assert.strictEqual(r.G.step, 2);
});
t('A target above the display rate never skips frames (90 on 60 Hz)', () => {
  const { G } = load({ stored: { fps: 90, quality: 'balanced' } }); run(G, 60, 1); assert.strictEqual(run(G, 60, 2, 9000), 120);
});
t('?hz override and ?fps / ?quality query params win over storage', () => {
  const { G } = load({ search: '?hz=90&fps=60&quality=low', stored: { fps: 30, quality: 'high' } });
  assert.strictEqual(G.hz, 90); same(G.settings, { fps: 60, quality: 'low' }); assert.strictEqual(G.step, 1);   // 60 target on a 90 Hz display
});
t('Invalid stored / query values fall back to Auto', () => {
  const { G } = load({ search: '?fps=75&quality=ultra', stored: { fps: 'x', quality: 5 } }); same(G.settings, { fps: 'auto', quality: 'auto' });
});
t('set() persists, ignores junk, and reports the new step', () => {
  const { G, store } = load(); G.set({ fps: 60, quality: 'high' }); same(JSON.parse(store['vg-gfx']), { fps: 60, quality: 'high' });
  G.set({ fps: 77, quality: 'nope' }); same(G.settings, { fps: 60, quality: 'high' });
});
t('Quality maps to pixel ratio and bloom; Low caps at 1 and disables bloom, High lifts the cap to 2', () => {
  const r = load({ stored: { fps: 'auto', quality: 'balanced' }, dpr: 3 });
  r.G.attach({ renderer: r.renderer, composer: r.composer, bloom: r.bloom }, 1.5); assert.strictEqual(r.renderer.getPixelRatio(), 1.5);
  r.G.set({ quality: 'low' }); assert.strictEqual(r.renderer.getPixelRatio(), 1); assert.strictEqual(r.bloom.enabled, false);
  r.G.set({ quality: 'high' }); assert.strictEqual(r.renderer.getPixelRatio(), 2); assert.strictEqual(r.bloom.enabled, true);
  r.G.setBase(1.25); assert.strictEqual(r.renderer.getPixelRatio(), 2);   // High never goes below 2
  r.G.set({ quality: 'balanced' }); assert.strictEqual(r.renderer.getPixelRatio(), 1.25);   // theme base cap respected
});
t('pixel ratio never exceeds devicePixelRatio and the composer follows the renderer', () => {
  const r = load({ stored: { quality: 'high' }, dpr: 1 }); r.G.attach({ renderer: r.renderer, composer: r.composer, bloom: r.bloom }, 1.5);
  assert.strictEqual(r.renderer.getPixelRatio(), 1); r.G.set({ quality: 'low' }); r.G.set({ quality: 'high' }); assert.ok(!r.calls.length, 'no needless reallocation');
  const q = load({ stored: { quality: 'balanced' }, dpr: 3 }); q.G.attach({ renderer: q.renderer, composer: q.composer, bloom: q.bloom }, 1.5); q.G.set({ quality: 'high' });
  assert.ok(q.calls.some(c => c[0] === 'c' && c[1] === 2), 'composer follows the renderer');
});
t('Governor: sustained over-budget frames step the render scale down; the floor holds', () => {
  const r = load({ stored: { fps: 'auto', quality: 'auto' }, dpr: 1.5 }); r.G.attach({ renderer: r.renderer, composer: r.composer, bloom: r.bloom }, 1.5);
  run(r.G, 90, 2);   // detect 90 Hz while healthy
  assert.strictEqual(r.G.scale, 1); const pr0 = r.renderer.getPixelRatio();
  // now frames take 2x the vsync interval (45 fps on a 90 Hz panel); rAF still ticks at 90 Hz only in the sense that ts deltas are 22.2 ms
  let ts = 20000; for (let i = 0; i < 45 * 12; i++) { ts += 22.2; r.G.gate(ts); }
  assert.ok(r.G.scale < 1, 'scale dropped'); assert.ok(r.renderer.getPixelRatio() < pr0); assert.strictEqual(r.G.scale >= .6, true);
  for (let i = 0; i < 45 * 40; i++) { ts += 22.2; r.G.gate(ts); } assert.strictEqual(r.G.scale, .6); assert.ok(r.renderer.getPixelRatio() >= .6);
});
t('Governor: one hitch inside an otherwise healthy window does not drop quality (median, not mean)', () => {
  const r = load({ stored: { fps: 'auto', quality: 'auto' } }); r.G.attach({ renderer: r.renderer, composer: r.composer, bloom: r.bloom }, 1.5); run(r.G, 60, 2);
  let ts = 20000; for (let i = 0; i < 45 * 20; i++) { ts += (i % 45 === 10 ? 45 : 16.67); r.G.gate(ts); } assert.strictEqual(r.G.scale, 1);
});
t('Governor: recovers after a calm spell, and is off for fixed quality levels', () => {
  const r = load({ stored: { fps: 'auto', quality: 'auto' } }); r.G.attach({ renderer: r.renderer, composer: r.composer, bloom: r.bloom }, 1.5); run(r.G, 60, 2);
  let ts = 20000; for (let i = 0; i < 45 * 8; i++) { ts += 40; r.G.gate(ts); } assert.ok(r.G.scale < 1); const low = r.G.scale;
  for (let i = 0; i < 60 * 40; i++) { ts += 16.67; r.G.gate(ts); } assert.ok(r.G.scale > low, 'raised again');
  const f = load({ stored: { fps: 'auto', quality: 'balanced' } }); f.G.attach({ renderer: f.renderer, composer: f.composer, bloom: f.bloom }, 1.5); run(f.G, 60, 2);
  ts = 20000; for (let i = 0; i < 45 * 12; i++) { ts += 40; f.G.gate(ts); } assert.strictEqual(f.G.scale, 1);
});
t('Ticks >50 ms apart (tab was hidden) do not poison the estimate', () => {
  const { G } = load(); run(G, 60, 1); G.gate(100000); run(G, 60, 2, 100016); assert.strictEqual(G.hz, 60);
});
t('Menu idle (12 fps) on 60 Hz: about 12 drawn ticks a second, the resolution governor never steps down, and idle(0) restores every tick', () => {
  const { G, renderer, composer, bloom } = load(); G.attach({ renderer, composer, bloom }, 1.5); run(G, 60, 1);
  const scale0 = G.scale; G.idle(12); assert.strictEqual(G.idleFps, 12);
  const n = run(G, 60, 10, 5000); assert.ok(n >= 115 && n <= 121, 'drawn ' + n); assert.strictEqual(G.scale, scale0);   // ~83 ms between drawn frames would read as a slow device to the governor
  G.idle(0); assert.strictEqual(run(G, 60, 2, 20000), 120); assert.strictEqual(G.scale, scale0);
});
console.log('\n' + pass + ' tests passed');
