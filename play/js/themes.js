/* Void Gambit - theme registry and switcher (VG.theme). Theme 1 = Arcane Citadel (internal id 'stone', untouched, the default), Theme 2 = Amber Canyon (internal id 'western', swordsmen vs gunmen).
   Switching swaps the character builder, the choreography table (VG.SEQ), the environment (stone chamber <-> frontier showdown), the lighting grade and the sound set,
   then rebuilds the pieces from the current position - so a game in progress keeps its board state. It never edits the Theme 1 modules; it only wraps their entry points. */
(function () {
  const VG = window.VG, $ = id => document.getElementById(id), ENV = VG.ENV;
  const coarse = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || Math.min(screen.width, screen.height) < 700;
  const stoneBuild = VG.build, stoneSEQ = Object.assign({}, VG.SEQ), stoneUpdate = ENV.update;
  const LIST = {
    stone: { name: 'Arcane Citadel', kicker: 'Set 1 · Arcane Citadel', labels: { w: 'White (Lumen)', b: 'Black (Umbra)' }, aria: 'Animated chess arena: a stone chessboard in a torchlit medieval chamber', tags: ['Lumen Vanguard · white marble · pale eyes', 'Umbra Dominion · black basalt · crimson eyes'] },
    western: { name: 'Amber Canyon', kicker: 'Set 2 · Amber Canyon', labels: { w: 'White (Swordsmen)', b: 'Black (Gunmen)' }, aria: 'Animated chess arena: a sandstone and timber chessboard at a dusty frontier showdown at sunset, swordsmen against gunmen', tags: ['White Swordsmen · ivory & silver · duelists and blade masters', 'Black Gunmen · charcoal & gunmetal · outlaws and marksmen'] }
  };
  let ctx = null, changing = false, cur = 'stone';
  const TH = VG.theme = {
    shadows: !coarse, shadowSize: coarse ? 1024 : 2048, list: LIST,
    get id() { return cur; }, get labels() { return LIST[cur].labels; },
    attach(c) { ctx = c; if (VG.ThemeRuntime) VG.ThemeRuntime.attach(c); },
    // a checkmated king falls in the style of the active theme
    defeat(a, o) { return cur === 'western' && VG.WM ? VG.WM.defeat(a, o) : VG.SFX.shatter(a, o); },
    async set(id) {
      if (changing || id === cur || !LIST[id] || !ctx || (VG.game && VG.game.locked)) return; changing = true;   // the theme cannot change in the middle of a game (open the menu first)
      try {
        while (VG.scene.busy || (VG.game && VG.game.busy)) await new Promise(r => setTimeout(r, 100));   // never swap in the middle of an animation
        const was = cur, RT = VG.ThemeRuntime;
        const activate = () => { cur = id; Object.assign(VG.SEQ, id === 'western' ? VG.SEQW : stoneSEQ); };
        const rebuild = () => { const old = VG.S3.S.actors.slice(); if (VG.game && VG.game.active) VG.game.refreshActors(); else VG.scene.muster(); if (RT) RT.releaseActors(old, VG.S3.S.actors); ui(); document.dispatchEvent(new CustomEvent('vg-theme', { detail: id })); };
        if (RT && RT.get(id)) await RT.switchTheme(was, id, ctx, { activate, rebuild });   // common container lifecycle: prepare(to) -> mount(to) -> rebuild pieces -> dispose(from) -> pre-warm(to)  (js/theme_runtime.js)
        else {   // (fallback without the runtime)
          if (id === 'western' && VG.W && VG.W.preload) await VG.W.preload();
          activate(); if (was === 'western') VG.WENV.leave(ctx); if (id === 'western') VG.WENV.enter(ctx); rebuild();
        }
      } finally { changing = false; }
    }
  };
  if (VG.W) VG.W.shadows = TH.shadows;
  VG.build = (type, team) => (cur === 'western' ? VG.W.build(type, team) : stoneBuild(type, team));
  ENV.update = (S, dt, t) => { if (cur === 'western') VG.WENV.update(S, dt, t, VG.S3.camera); else stoneUpdate(S, dt, t); if (VG.ThemeRuntime) VG.ThemeRuntime.tick(S.hs > 0 ? dt * .04 : dt, t); };   // the runtime ticks the mounted theme's pooled effects (they slow with the hit-stop like every other effect)

  function ui() {
    const T0 = LIST[cur], k = document.querySelector('.kicker'); if (k) k.textContent = T0.kicker; const cv = $('stage'); if (cv) cv.setAttribute('aria-label', T0.aria);
    const tg = document.querySelectorAll('.legend .tag'); if (tg[0]) tg[0].lastChild.textContent = T0.tags[0]; if (tg[1]) tg[1].lastChild.textContent = T0.tags[1];
    const locked = !!(VG.game && VG.game.locked);
    [['tStone', 'stone'], ['tWest', 'western']].forEach(([b, id]) => { const e = $(b); if (e) { e.setAttribute('aria-pressed', String(cur === id)); e.disabled = locked; e.title = locked ? 'The theme cannot be changed in the middle of a game. Open the menu to change it.' : ''; } });
    document.querySelectorAll('#smTheme button').forEach(e => e.setAttribute('aria-pressed', String(e.dataset.v === cur)));
    const mv = $('gMovesLbl'); document.documentElement.setAttribute('data-vg-theme', cur);
  }
  function init() { const a = $('tStone'), b = $('tWest'); if (a) a.onclick = () => TH.set('stone'); if (b) b.onclick = () => TH.set('western'); document.addEventListener('vg-lock', ui); ui(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
