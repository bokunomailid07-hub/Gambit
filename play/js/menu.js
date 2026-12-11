/* Void Gambit - start menu (VG.menu). Full-screen screens over the live arena, in this order:
     Home      New game, Continue game (only when a saved game still replays to an unfinished match) and an Options icon (sound, voice lines, frame rate, quality,
               campaign reset, and the Showcase page on test / web builds, see config.js).
     Theme     the arenas as cards. Picking one opens ...
     Loading   the theme runtime builds the arena, the pieces and (Amber Canyon) decodes the voice clips; a compositor-only spinner keeps turning while the main thread works.
     Opponent  the loaded arena is shown blurred behind two cards: CPU (the campaign: Player Level n vs CPU Level n + 2, js/campaign.js) or Multiplayer (two players, one device).
               Picking one clears the blur and starts the match.
   Continue skips Theme and Opponent: it loads the saved game's theme, then the saved game itself (js/game.js restore()).
   The match, saving and the theme lock live in js/game.js and js/themes.js; this file only drives the overlay. ?showcase in the address of a test / web build skips the menu. */
(function () {
  const VG = window.VG, $ = id => document.getElementById(id), cfg = VG.config || { showcase: true }, TKEY = 'vg-theme', root = document.documentElement;
  const sleep = ms => new Promise(r => setTimeout(r, ms)), frames = n => new Promise(r => { const f = () => (--n <= 0 ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
  const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const lastTheme = () => { try { const t = store && store.getItem(TKEY); return t === 'western' || t === 'stone' || t === 'cosmos' || t === 'level5' ? t : 'stone'; } catch (e) { return 'stone'; } };
  const remember = id => { try { store && store.setItem(TKEY, id); } catch (e) { } };
  const SCR = { home: 'scHome', theme: 'scTheme', load: 'scLoad', opp: 'scOpp' };
  let screen = 'home', busy = false, armTimer = 0, armed = false, resetTimer = 0;

  // VG.theme.set ignores a call that arrives while another switch is running, so ask again until the theme is the one we want
  async function applyTheme(id) { for (let k = 0; k < 150 && VG.theme && VG.theme.id !== id; k++) { await VG.theme.set(id); if (VG.theme.id !== id) await sleep(100); } return !VG.theme || VG.theme.id === id; }

  // the arena behind the menu: 'dim' (Home, Theme), 'blur' (Opponent) or none (the match)
  function backdrop(kind) { const b = $('stageBox'); if (!b) return; b.classList.toggle('vg-dim', kind === 'dim'); b.classList.toggle('vg-blur', kind === 'blur'); }
  function go(name) {
    screen = name; for (const k in SCR) { const e = $(SCR[k]); if (e) e.hidden = k !== name; }
    backdrop(name === 'opp' ? 'blur' : 'dim'); closeOpts();
    if (VG.gfx && VG.gfx.idle) VG.gfx.idle(name === 'load' ? 0 : 12);   // behind a dimmed / blurred menu the arena is drawn at ~12 fps (a CSS filter re-samples every drawn frame); full rate while loading (shader warm-up) and in the match
    const first = $(SCR[name]) && $(SCR[name]).querySelector('button:not([hidden]):not(:disabled)'); if (first && name !== 'load') try { first.focus({ preventScroll: true }); } catch (e) { }
  }

  // ---- Home ----
  function disarm() { clearTimeout(armTimer); armTimer = 0; armed = false; const b = $('smNew'); if (b) { b.classList.remove('armed'); $('smNewL').textContent = 'New game'; $('smNewS').textContent = 'Choose an arena and an opponent'; } }
  function renderHome() {
    const i = VG.game.saveInfo(), c = $('smContinue'); c.hidden = !i;
    if (i) { const T = VG.theme.list[i.theme]; $('smInfo').textContent = T.name + ' · ' + (i.mode === 'cpu' ? 'Level ' + i.level + ' vs CPU Lv. ' + i.cpuLevel : 'Multiplayer') + ' · move ' + Math.ceil(i.moves / 2); }
    $('smNew').classList.toggle('tbtn-pri', !i); disarm();
  }
  function onNew() {
    if (busy) return;
    if (VG.game.saveInfo() && !armed) { armed = true; $('smNew').classList.add('armed'); $('smNewL').textContent = 'Tap again for a new game'; $('smNewS').textContent = 'The saved game will be abandoned when the new one starts'; armTimer = setTimeout(disarm, 3500); return; }
    disarm(); renderThemes(); go('theme');
  }
  async function onContinue() {
    if (busy) return; const i = VG.game.saveInfo(); if (!i) { renderHome(); return; }
    busy = true;
    try {
      if (!(await loadTheme(i.theme))) { go('home'); return; }
      remember(i.theme); finishInto(() => VG.game.restore());
    } finally { busy = false; }
  }

  // ---- Theme ----
  function renderThemes() { document.querySelectorAll('#smThemes .tcard').forEach(b => b.classList.remove('chosen')); }
  async function onTheme(e) {
    const b = e.target.closest('.tcard'); if (!b || busy || VG.game.active) return; busy = true; b.classList.add('chosen');
    try {
      await sleep(140);   // let the press read before the screen changes
      const id = b.dataset.v; if (!(await loadTheme(id))) { go('theme'); renderThemes(); return; }
      remember(id); renderOpp(); go('opp');
    } finally { busy = false; }
  }

  // ---- Loading ----
  const stat = t => { $('ldStat').textContent = t; }, bar = p => { $('ldBar').style.transform = 'scaleX(' + Math.max(0, Math.min(1, p)).toFixed(3) + ')'; };
  async function loadTheme(id) {
    const T = VG.theme.list[id]; if (!T) return false; $('ldName').textContent = T.name; bar(0); go('load'); stat('Analyzing arena…');
    const t0 = performance.now(); let p = .06; bar(p);
    const creep = setInterval(() => { p = Math.min(.8, p + (.84 - p) * .07); bar(p); }, 140);   // eases toward 80 % while the theme runtime works (it can stall the main thread for a moment)
    try {
      await frames(2);   // paint the loading screen before any heavy work starts
      if (VG.theme.id !== id) { stat('Building the arena…'); if (!(await applyTheme(id))) return false; }
      stat('Forging the pieces…'); p = Math.max(p, .84); bar(p);
      if ((id === 'western' || id === 'level5') && VG.vox && VG.vox.preloadClips) { stat('Tuning voices and sound…'); await Promise.race([VG.vox.preloadClips(), sleep(6000)]); }
      if (id === 'cosmos') stat('Charging the nebula…');   // its sound buffers were rendered and its shaders compiled while the theme mounted (js/cosmos_env.js)
      stat('Lighting the stage…'); p = Math.max(p, .94); bar(p); await frames(3);   // a few real frames of the new arena (programs compiled, shadows drawn) before it is shown
      const rest = 750 - (performance.now() - t0); if (rest > 0) await sleep(rest);   // never a flash: the loading screen stays long enough to read
      bar(1); await sleep(220); return VG.theme.id === id;
    } finally { clearInterval(creep); }
  }

  // ---- Opponent ----
  function renderOpp() {
    const c = VG.game.campaign, max = VG.campaign ? VG.campaign.MAX : 25;
    $('ocCpu').textContent = 'Level ' + c.level + ' / ' + max + (c.mastered ? ' ★' : '') + '  ·  vs CPU Level ' + c.cpuLevel;
    $('ocBar').style.width = Math.round(100 * (c.mastered ? 1 : (c.level - 1) / Math.max(1, max - 1))) + '%';
    document.querySelectorAll('#smOpp .ocard').forEach(b => b.classList.remove('chosen'));
  }
  function onOpp(e) {
    const b = e.target.closest('.ocard'); if (!b || busy || VG.game.active) return; b.classList.add('chosen');
    VG.game.setMode(b.dataset.v); finishInto(() => VG.game.startNew());   // synchronous inside the tap, so the browser still allows full screen / landscape (js/mobile.js)
  }
  // leave the menu for the match: the overlay goes, the blur clears over .7 s while the match is already live
  function finishInto(start) {
    hide(); const ok = start(); if (ok === false) { show(); return; }
    backdrop('blur'); requestAnimationFrame(() => requestAnimationFrame(() => backdrop(null)));
  }

  // ---- Options ----
  const pressed = (el, on, a = 'On', b = 'Off') => { el.setAttribute('aria-pressed', String(on)); el.textContent = on ? a : b; };
  function renderOpts() {
    pressed($('opSound'), !!(VG.audio && VG.audio.isOn())); pressed($('opVox'), !!(VG.vox && VG.vox.on)); if ($('opMusic')) { const m = !!(VG.audioC && VG.audioC.music); pressed($('opMusic'), m); $('opMusic').textContent = m ? 'On' : 'Off'; }
    const g = VG.gfx ? VG.gfx.settings : { fps: 'auto', quality: 'auto' }, hz = VG.gfx ? VG.gfx.hz : 0;
    [...$('opFps').children].forEach(b => { const v = b.dataset.v === 'auto' ? 'auto' : +b.dataset.v; b.setAttribute('aria-pressed', String(v === g.fps)); b.disabled = v !== 'auto' && !!hz && v > hz * 1.06; });
    [...$('opQ').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === g.quality)));
    const c = VG.game.campaign; $('opLvl').textContent = 'Level ' + c.level + ' / ' + (VG.campaign ? VG.campaign.MAX : 25) + (c.mastered ? ' ★' : '');
    $('opShowRow').hidden = !cfg.showcase;
  }
  function openOpts() { renderOpts(); $('scOpts').hidden = false; try { $('opClose').focus({ preventScroll: true }); } catch (e) { } }
  function closeOpts() { const s = $('scOpts'); if (s) s.hidden = true; clearTimeout(resetTimer); resetTimer = 0; const r = $('opReset'); if (r) { r.classList.remove('armed'); r.textContent = 'Reset progress'; } }
  function initOpts() {
    $('smOpts').onclick = openOpts; $('opClose').onclick = closeOpts;
    $('scOpts').addEventListener('click', e => { if (e.target === $('scOpts')) closeOpts(); });
    $('opSound').onclick = () => { const b = $('bSound'); if (b) b.click(); else if (VG.audio) VG.audio.isOn() ? VG.audio.disable() : VG.audio.enable(); renderOpts(); };
    if ($('opMusic')) $('opMusic').onclick = () => { if (VG.audioC) VG.audioC.setMusic(!VG.audioC.music); renderOpts(); };
    $('opVox').onclick = () => { if (VG.vox) VG.vox.setOn(!VG.vox.on); renderOpts(); };
    $('opFps').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !b.disabled && VG.gfx) { VG.gfx.set({ fps: b.dataset.v }); renderOpts(); } });
    $('opQ').addEventListener('click', e => { const b = e.target.closest('button'); if (b && VG.gfx) { VG.gfx.set({ quality: b.dataset.v }); renderOpts(); } });
    $('opReset').onclick = () => {   // two taps within 3 s, like the in-game button
      const r = $('opReset'); if (!resetTimer) { r.classList.add('armed'); r.textContent = 'Tap again to reset'; resetTimer = setTimeout(() => { resetTimer = 0; r.classList.remove('armed'); r.textContent = 'Reset progress'; }, 3000); return; }
      clearTimeout(resetTimer); resetTimer = 0; VG.game.resetProgress(); VG.game.resetProgress(); r.classList.remove('armed'); r.textContent = 'Progress reset'; renderOpts(); renderHome();
    };
    $('opShow').onclick = () => { closeOpts(); hide(); backdrop(null); VG.game.leave(); };
  }

  // ---- show / hide ----
  function show() {
    const m = $('startMenu'); if (!m) return; $('showConsole').hidden = true; $('gamePanel').hidden = true;
    renderHome(); go('home'); m.hidden = false; root.classList.add('vg-menu-up');
  }
  function hide() { if (VG.gfx && VG.gfx.idle) VG.gfx.idle(0); const m = $('startMenu'); if (m) m.hidden = true; root.classList.remove('vg-menu-up'); disarm(); closeOpts(); }

  function init() {
    if (!$('startMenu')) return;
    $('smContinue').onclick = onContinue; $('smNew').onclick = onNew;
    $('smThemes').addEventListener('click', onTheme); $('smOpp').addEventListener('click', onOpp);
    $('startMenu').addEventListener('click', e => { const b = e.target.closest('[data-back]'); if (b && !busy) { if (b.dataset.back === 'home') renderHome(); else renderThemes(); go(b.dataset.back); } });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('startMenu').hidden) { if (!$('scOpts').hidden) closeOpts(); else if (screen === 'opp' && !busy) { renderThemes(); go('theme'); } else if (screen === 'theme' && !busy) { renderHome(); go('home'); } } });
    initOpts();
    if ($('mShow')) $('mShow').addEventListener('click', () => { hide(); backdrop(null); });   // (test / web builds: the Mode toggle's Showcase button)
    document.addEventListener('vg-menu', show);
    if (cfg.showcase && /[?&]showcase\b/.test(location.search)) return;   // straight to the showcase page
    const t = setInterval(async () => {
      if (!VG.ready) return; clearInterval(t);
      const i = VG.game.saveInfo(), id = i ? i.theme : lastTheme();
      if (VG.theme && VG.theme.id !== id) { const m = $('startMenu'); m.hidden = false; root.classList.add('vg-menu-up'); await loadTheme(id); }   // the arena of the saved / last game, behind the loading screen
      show();
    }, 100);
  }
  VG.menu = { show, hide, get screen() { return screen; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
