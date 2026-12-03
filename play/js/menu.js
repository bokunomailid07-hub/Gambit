/* Void Gambit - start menu (VG.menu): what the player sees first. Continue (only when a game is saved), New game, the theme for a new game, and, in test / web builds
   (VG.config.showcase, see config.js), a Showcase button. The match itself, saving and the theme lock live in js/game.js and js/themes.js; this file only drives the overlay.
   The theme can only be changed here, never in the middle of a game: Continue restores the saved game's theme, New game uses the one picked above it. Add ?showcase to the address of a
   test / web build to skip the menu and open the showcase page. */
(function () {
  const VG = window.VG, $ = id => document.getElementById(id), cfg = VG.config || { showcase: true }, TKEY = 'vg-theme', sleep = ms => new Promise(r => setTimeout(r, ms));
  const store = (() => { try { return window.localStorage; } catch (e) { return null; } })();
  const lastTheme = () => { try { const t = store && store.getItem(TKEY); return t === 'western' || t === 'stone' ? t : 'stone'; } catch (e) { return 'stone'; } };
  const remember = id => { try { store && store.setItem(TKEY, id); } catch (e) { } };
  let armTimer = 0, armed = false;

  // VG.theme.set ignores a call that arrives while another switch is running, so ask again until the theme is the one we want
  async function applyTheme(id) { for (let k = 0; k < 150 && VG.theme && VG.theme.id !== id; k++) { await VG.theme.set(id); if (VG.theme.id !== id) await sleep(100); } }

  function disarm() { clearTimeout(armTimer); armTimer = 0; armed = false; const b = $('smNew'); if (b) b.textContent = 'New game'; }
  function render() {
    const i = VG.game.saveInfo(), c = $('smContinue'), n = $('smInfo'); c.hidden = n.hidden = !i;
    if (i) { const T = VG.theme.list[i.theme]; n.textContent = T.name + ' · ' + (i.mode === 'cpu' ? 'Level ' + i.level + ' vs CPU Lv. ' + i.cpuLevel : '2 players') + ' · move ' + Math.ceil(i.moves / 2); }
    $('smShow').hidden = !cfg.showcase; for (const b of $('smMode').children) b.setAttribute('aria-pressed', String(b.dataset.v === VG.game.mode)); disarm();
  }
  function show() { const m = $('startMenu'); if (!m) return; $('showConsole').hidden = true; $('gamePanel').hidden = true; render(); m.hidden = false; }
  function hide() { const m = $('startMenu'); if (m) m.hidden = true; disarm(); }

  async function onContinue() {
    const i = VG.game.saveInfo(); if (!i) { render(); return; }
    $('smContinue').disabled = true; await applyTheme(i.theme); remember(i.theme); $('smContinue').disabled = false;
    hide(); if (!VG.game.restore()) show();   // a save that no longer replays is dropped and the menu comes back without Continue
  }
  function onNew() {
    if (VG.game.hasSave() && !armed) { armed = true; $('smNew').textContent = 'Tap again to abandon the saved game'; armTimer = setTimeout(disarm, 3000); return; }
    remember(VG.theme.id); hide(); VG.game.startNew();
  }

  function init() {
    if (!$('startMenu')) return;
    $('smContinue').onclick = onContinue; $('smNew').onclick = onNew; $('smShow').onclick = () => { hide(); VG.game.leave(); };
    $('smMode').addEventListener('click', e => { const b = e.target.closest('button'); if (!b || VG.game.active) return; VG.game.setMode(b.dataset.v); render(); });
    $('smTheme').addEventListener('click', async e => { const b = e.target.closest('button'); if (!b || VG.game.active) return; await applyTheme(b.dataset.v); remember(b.dataset.v); });
    if ($('mShow')) $('mShow').addEventListener('click', hide);   // (test / web builds: the Mode toggle's Showcase button)
    document.addEventListener('vg-menu', show);
    if (cfg.showcase && /[?&]showcase\b/.test(location.search)) return;   // straight to the showcase page
    const t = setInterval(async () => {
      if (!VG.ready) return; clearInterval(t);
      const i = VG.game.saveInfo(); await applyTheme(i ? i.theme : lastTheme()); show();
    }, 100);
  }
  VG.menu = { show, hide };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
