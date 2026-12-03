/* Void Gambit - graphics settings (VG.gfx): frame-rate target, render quality, display-refresh detection and an adaptive-resolution governor.
   The render loop (scene3d.js frame()) already runs on requestAnimationFrame and all motion is time-based (dt), so it follows the display: 60 Hz, 90 Hz, 120 Hz ... .
   What this module adds:
     - refresh detection: the display rate is estimated from the rAF deltas (10th percentile of a rolling window, snapped to a standard rate; it only ever moves up,
       because a slow GPU looks like a slow display). Override with ?hz=90. The estimate is reset when the tab becomes visible again.
     - frame-rate target Auto / 30 / 60 / 90: rAF ticks are skipped in a fixed pattern (every k-th tick, k = floor(displayHz / target)), so pacing stays even.
       A target that is not a divisor of the display rate rounds the rate UP to the next divisor (90 on a 120 Hz panel renders at 120; 60 on 90 Hz renders at 90; 60 on 144 Hz renders at 72), never below the target.
     - quality Auto / Low / Balanced / High: pixel-ratio cap and bloom. Auto = Balanced + the governor, which steps the render resolution down (1 / .85 / .72 / .6)
       when the median frame interval stays 30% over budget for two windows of 45 frames, and back up after a calm spell (backs off if a raise is soon undone).
   Settings persist in localStorage ('vg-gfx') and can be forced from the address: ?fps=60  ?quality=low  ?hz=90.
   Changing the pixel ratio re-allocates the composer's render targets (one hitch), so the governor changes it rarely and quality changes only happen on a click. */
(function () {
  const VG = window.VG = window.VG || {};
  const KEY = 'vg-gfx', RATES = [24, 30, 48, 50, 60, 72, 75, 90, 100, 120, 144, 165, 240], SC = [1, .85, .72, .6], FPS = ['auto', 30, 60, 90], QUAL = ['auto', 'low', 'balanced', 'high'];
  const N = 120, WIN = 45;   // rAF-delta ring size; frames per governor window
  const qs = new URLSearchParams(location.search);
  let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (_) { }
  const pickFps = v => { v = v === 'auto' ? v : +v; return FPS.indexOf(v) >= 0 ? v : null; }, pickQ = v => (QUAL.indexOf(v) >= 0 ? v : null);
  const st = { fps: pickFps(qs.get('fps')) || pickFps(saved.fps) || 'auto', quality: pickQ(qs.get('quality')) || pickQ(saved.quality) || 'auto' };
  const forcedHz = +qs.get('hz') || 0;

  let hz = forcedHz || 0, ring = new Float64Array(N), rn = 0, ri = 0, sinceCalc = 0, tPrev = 0, phase = 0;
  let idleMs = 0, idleLast = 0, idx = 0, bad = 0, goodMs = 0, raisedAt = -1e9, raiseWait = 8, lastAcc = 0, win = [], base = 1.5, parts = null, meter = { t0: 0, n: 0, fps: 0 };
  const ui = { fps: null, q: null, note: null, chip: null, lastChip: '', lastNote: '' };

  const snap = ms => { const h = 1000 / ms; let best = 0, d = 1e9; RATES.forEach(r => { const e = Math.abs(r - h); if (e < d) { d = e; best = r; } }); return d / best < .06 ? best : Math.round(h); };
  function estimate() {
    const a = []; for (let i = 0; i < rn; i++) a.push(ring[i]); a.sort((x, y) => x - y);
    const e = snap(a[Math.floor(a.length * .1)]); if (!forcedHz && e > hz) { hz = e; syncUi(); }
  }
  const step = () => (st.fps === 'auto' || !hz ? 1 : Math.max(1, Math.floor(hz / st.fps + .06)));   // floor: the effective rate is never below the target
  const effective = () => (hz ? hz / step() : 0);

  // ---- quality -> renderer ----
  const capFor = b => (st.quality === 'low' ? Math.min(b, 1) : st.quality === 'high' ? Math.max(b, 2) : b);
  function apply() {
    if (!parts) return 0; const r = parts.renderer, S3 = VG.S3, pr = Math.max(.6, Math.min(window.devicePixelRatio || 1, capFor(base)) * (st.quality === 'auto' ? SC[idx] : 1));
    if (parts.bloom) parts.bloom.enabled = st.quality !== 'low';
    if (Math.abs(r.getPixelRatio() - pr) > .005) { r.setPixelRatio(pr); if (parts.composer) { parts.composer.setPixelRatio(pr); if (S3) { parts.composer.setSize(S3.W, S3.H); if (parts.bloom) parts.bloom.setSize(S3.W, S3.H); } } }
    return pr;
  }

  // ---- governor (adaptive resolution) ----
  function evalWindow() {
    if (st.quality !== 'auto' || !hz) return; const s = win.slice().sort((a, b) => a - b), med = s[s.length >> 1], T = 1000 / effective(), now = performance.now();
    if (med > T * 1.3) {
      goodMs = 0; if (++bad >= 2 && idx < SC.length - 1) { bad = 0; idx++; if (now - raisedAt < 15000) raiseWait = Math.min(120, raiseWait * 2); apply(); syncUi(); }
    } else {
      bad = 0; if (med < T * 1.1) { goodMs += s.reduce((x, y) => x + y, 0); if (idx > 0 && goodMs >= raiseWait * 1000) { idx--; goodMs = 0; raisedAt = now; apply(); syncUi(); } }
    }
  }

  // called by the render loop on every rAF tick; returns false to skip this tick entirely (no update, no render)
  function gate(ts) {
    if (tPrev) { const d = ts - tPrev; if (d > 2.5 && d < 50) { ring[ri] = d; ri = (ri + 1) % N; if (rn < N) rn++; if (++sinceCalc >= 30 && rn >= 20) { sinceCalc = 0; estimate(); } } }
    tPrev = ts;
    // idle(f): a menu covers the arena (dimmed / blurred), so draw only about f frames a second; the governor and the fps meter sit out, so the slow menu frames never lower the match's resolution
    if (idleMs) { if (ts - idleLast < idleMs - 2) return false; idleLast = ts; lastAcc = 0; win.length = 0; meter.t0 = 0; meter.n = 0; return true; }
    const k = step(); if (k > 1 && ++phase < k) return false; phase = 0;
    if (lastAcc) { win.push(Math.min(ts - lastAcc, 100)); if (win.length >= WIN) { evalWindow(); win.length = 0; } } lastAcc = ts;
    if (!meter.t0) meter.t0 = ts; meter.n++; if (ts - meter.t0 >= 1000) { meter.fps = meter.n * 1000 / (ts - meter.t0); meter.t0 = ts; meter.n = 0; syncUi(); }
    return true;
  }

  function set(o) {
    if (o.fps != null && pickFps(o.fps) != null) st.fps = pickFps(o.fps); if (o.quality && pickQ(o.quality)) { st.quality = o.quality; idx = 0; bad = 0; goodMs = 0; raiseWait = 8; }
    phase = 0; win.length = 0; lastAcc = 0; apply(); try { localStorage.setItem(KEY, JSON.stringify({ fps: st.fps, quality: st.quality })); } catch (_) { } syncUi();
  }

  // ---- UI (markup lives in index.html: #gfxFps, #gfxQ, #gfxNote and the #fpsChip in the stage HUD) ----
  function syncUi() {
    if (ui.fps) [...ui.fps.children].forEach(b => { const v = b.dataset.v === 'auto' ? 'auto' : +b.dataset.v; b.setAttribute('aria-pressed', v === st.fps); b.disabled = v !== 'auto' && !!hz && v > hz * 1.06; });
    if (ui.q) [...ui.q.children].forEach(b => b.setAttribute('aria-pressed', b.dataset.v === st.quality));
    const fps = Math.round(meter.fps), chip = fps ? fps + ' fps' + (hz ? ' · ' + hz + ' Hz' : '') : '';
    if (ui.chip && chip !== ui.lastChip) { ui.lastChip = chip; ui.chip.textContent = chip; ui.chip.hidden = !chip; }
    const pr = parts ? parts.renderer.getPixelRatio() : 0, note = hz ? 'Display ' + hz + ' Hz · target ' + Math.round(effective()) + ' fps · render scale ' + pr.toFixed(2) + '×' : 'Detecting display rate…';
    if (ui.note && note !== ui.lastNote) { ui.lastNote = note; ui.note.textContent = note; }
  }
  function bind() {
    const $ = id => document.getElementById(id); ui.fps = $('gfxFps'); ui.q = $('gfxQ'); ui.note = $('gfxNote'); ui.chip = $('fpsChip');
    if (ui.fps) ui.fps.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled) set({ fps: b.dataset.v }); });
    if (ui.q) ui.q.addEventListener('click', e => { const b = e.target.closest('button'); if (b) set({ quality: b.dataset.v }); });
    syncUi();
  }
  if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind); else bind(); document.addEventListener('visibilitychange', () => { if (!document.hidden) { tPrev = 0; rn = 0; ri = 0; sinceCalc = 0; if (!forcedHz) hz = 0; lastAcc = 0; win.length = 0; } }); }

  VG.gfx = {
    gate, set, apply,
    idle(f) { idleMs = f > 0 ? 1000 / f : 0; idleLast = 0; phase = 0; win.length = 0; lastAcc = 0; },   // js/menu.js: 12 while a menu screen is up, 0 (off) for the match
    get idleFps() { return idleMs ? 1000 / idleMs : 0; },
    // scene3d.js hands over the renderer parts and the stage's default pixel-ratio cap; ThemeRuntime changes the cap per theme through setBase()
    attach(p, baseCap) { parts = p; base = baseCap || base; return apply(); },
    setBase(cap) { base = cap; return apply(); },
    get base() { return base; }, get hz() { return hz; }, get fps() { return meter.fps; }, get settings() { return { fps: st.fps, quality: st.quality }; }, get scale() { return SC[idx]; }, get step() { return step(); }
  };
})();
