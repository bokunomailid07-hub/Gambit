/* Void Gambit - theme registry and switcher (VG.theme). Theme 1 = Arcane Citadel (internal id 'stone', untouched, the default), Theme 2 = Amber Canyon (internal id 'western', swordsmen vs gunmen),
   Theme 3 = Multiverse Cosmos (internal id 'cosmos', Astral Symbionts vs Abyssal Parasites: js/cosmos_rigs.js, js/cosmos_env.js, js/cosmos_moves.js, audio_cosmos.js).
   Switching swaps the character builder, the choreography table (VG.SEQ), the environment (stone chamber <-> frontier showdown), the lighting grade and the sound set,
   then rebuilds the pieces from the current position - so a game in progress keeps its board state. It never edits the Theme 1 modules; it only wraps their entry points. */
(function () {
  const VG = window.VG, $ = id => document.getElementById(id), ENV = VG.ENV;
  const coarse = (window.matchMedia && matchMedia('(pointer: coarse)').matches) || Math.min(screen.width, screen.height) < 700;
  const stoneBuild = VG.build, stoneSEQ = Object.assign({}, VG.SEQ), stoneUpdate = ENV.update;
  const LIST = {
    stone: { name: 'Arcane Citadel', kicker: 'Set 1 · Arcane Citadel', labels: { w: 'White (Lumen)', b: 'Black (Umbra)' }, aria: 'Animated chess arena: a stone chessboard in a torchlit medieval chamber', tags: ['Lumen Vanguard · white marble · pale eyes', 'Umbra Dominion · black basalt · crimson eyes'] },
    western: { name: 'Amber Canyon', kicker: 'Set 2 · Amber Canyon', labels: { w: 'White (Swordsmen)', b: 'Black (Gunmen)' }, aria: 'Animated chess arena: a sandstone and timber chessboard at a dusty frontier showdown at sunset, swordsmen against gunmen', tags: ['White Swordsmen · ivory & silver · duelists and blade masters', 'Black Gunmen · charcoal & gunmetal · outlaws and marksmen'] },
    level5: { name: 'Level 5 (preview)', kicker: 'Set 4 · Level 5 (preview)', labels: { w: 'White (Swordsmen)', b: 'Black (Encore)' }, aria: 'Animated chess arena: the Gothic castle storm and graveyard with the first Level 5 characters, a metal guitarist, a violinist and a vampire, in the Black army', tags: ['White Swordsmen · ivory & silver · duelists and blade masters', 'Black Encore · Guitarist (King), Violinist (Bishops), Vampires (Pawns) · the rest still gunmen'] },
    cosmos: { name: 'Multiverse Cosmos', kicker: 'Set 3 · Multiverse Cosmos', labels: { w: 'White (Symbionts)', b: 'Black (Parasites)' }, aria: 'Animated chess arena: a translucent glass chessboard floating in deep space among nebulae and planets, cyber-organic symbionts against void parasites', tags: ['Astral Symbionts · pearl armour · sapphire & mint cores', 'Abyssal Parasites · obsidian chitin · crimson & ultraviolet veins'], lede: 'A real-time 3D chess set on a translucent glass board that floats in deep space, with stars, nebulae and banded planets showing through the tiles. Cel-shaded cyber-organic figures fight it out: the Astral Symbionts glow sapphire, the Abyssal Parasites glow crimson, and every capture plays its own anime finisher with a recorded one-liner. The camera sits above and behind the team you pick and the whole scene can be orbited. Choose Play chess to play a full two-player game under the strict rules of chess, with every legal move highlighted on the board, or stay in Showcase to watch each piece\'s move and kill beat by beat.' }
  };
  // per-theme entry points: character builder, choreography table, environment, defeat
  const SEQ_OF = id => (id === 'western' ? VG.SEQW : id === 'level5' ? VG.SEQL5 : id === 'cosmos' ? VG.SEQC : stoneSEQ), ENVS = () => ({ western: VG.WENV, level5: VG.L5ENV, cosmos: VG.CENV });
  const RTID = id => id, DOMID = id => id;   // Level 5 has its own runtime container ('level5', js/l5_env.js) and its own page id   // Level 5 runs inside Theme 2's runtime container (same arena, audio ambience and cleanup); the page sees it as 'western'
  let ctx = null, changing = false, cur = 'stone';
  const TH = VG.theme = {
    shadows: !coarse, shadowSize: coarse ? 1024 : 2048, list: LIST,
    get id() { return cur; }, get labels() { return LIST[cur].labels; },
    attach(c) { ctx = c; if (VG.ThemeRuntime) VG.ThemeRuntime.attach(c); },
    // a checkmated king falls in the style of the active theme
    defeat(a, o) { return (cur === 'western' || cur === 'level5') && VG.WM ? VG.WM.defeat(a, o) : cur === 'cosmos' && VG.CM ? VG.CM.defeat(a, o) : VG.SFX.shatter(a, o); },
    async set(id) {
      if (changing || id === cur || !LIST[id] || !ctx || (VG.game && VG.game.locked)) return; changing = true;   // the theme cannot change in the middle of a game (open the menu first)
      try {
        while (VG.scene.busy || (VG.game && VG.game.busy)) await new Promise(r => setTimeout(r, 100));   // never swap in the middle of an animation
        const was = cur, RT = VG.ThemeRuntime;
        const activate = () => { cur = id; Object.assign(VG.SEQ, SEQ_OF(id)); };
        const rebuild = () => { const old = VG.S3.S.actors.slice(); if (VG.game && VG.game.active) VG.game.refreshActors(); else VG.scene.muster(); if (RT) RT.releaseActors(old, VG.S3.S.actors); ui(); document.dispatchEvent(new CustomEvent('vg-theme', { detail: DOMID(id) })); };
        if (RT && RTID(was) === RTID(id) && RT.get(RTID(id))) { if (id === 'level5' && VG.L5T) await VG.L5T.preload(); activate(); rebuild(); }   // western <-> level5: the same arena stays mounted, only the pieces and choreography change
        else if (RT && RT.get(RTID(id))) { if (id === 'level5' && VG.L5T) await VG.L5T.preload(); await RT.switchTheme(RTID(was), RTID(id), ctx, { activate, rebuild }); }   // common container lifecycle: prepare(to) -> mount(to) -> rebuild pieces -> dispose(from) -> pre-warm(to)  (js/theme_runtime.js)
        else {   // (fallback without the runtime)
          if (id === 'western' && VG.W && VG.W.preload) await VG.W.preload();
          const EN = ENVS(); activate(); if (EN[was]) EN[was].leave(ctx); if (EN[id]) EN[id].enter(ctx); rebuild();
        }
      } finally { changing = false; }
    }
  };
  if (VG.W) VG.W.shadows = TH.shadows;
  VG.build = (type, team) => (cur === 'western' ? VG.W.build(type, team) : cur === 'level5' ? VG.L5T.build(type, team) : cur === 'cosmos' ? VG.CX.build(type, team) : stoneBuild(type, team));
  ENV.update = (S, dt, t) => { if (cur === 'level5') VG.L5ENV.update(S, dt, t, VG.S3.camera); else if (cur === 'western') VG.WENV.update(S, dt, t, VG.S3.camera); else if (cur === 'cosmos') VG.CENV.update(S, dt, t, VG.S3.camera); else stoneUpdate(S, dt, t); if (VG.ThemeRuntime) VG.ThemeRuntime.tick(S.hs > 0 ? dt * .04 : dt, t); if (VG.L5LENS) VG.L5LENS.tick(dt, cur === 'level5'); };   // the runtime ticks the mounted theme's pooled effects (they slow with the hit-stop like every other effect)

  function ui() {
    const T0 = LIST[cur], k = document.querySelector('.kicker'); if (k) k.textContent = T0.kicker; const ld = document.querySelector('.lede'); if (ld) { if (ld.dataset.base == null) ld.dataset.base = ld.textContent; ld.textContent = T0.lede || ld.dataset.base; }   // (only Theme 3 has its own intro; the other two keep the page's original text) const cv = $('stage'); if (cv) cv.setAttribute('aria-label', T0.aria);
    const tg = document.querySelectorAll('.legend .tag'); if (tg[0]) tg[0].lastChild.textContent = T0.tags[0]; if (tg[1]) tg[1].lastChild.textContent = T0.tags[1];
    const locked = !!(VG.game && VG.game.locked);
    [['tStone', 'stone'], ['tWest', 'western'], ['tCosmos', 'cosmos'], ['tL5', 'level5']].forEach(([b, id]) => { const e = $(b); if (e) { e.setAttribute('aria-pressed', String(cur === id)); e.disabled = locked; e.title = locked ? 'The theme cannot be changed in the middle of a game. Open the menu to change it.' : ''; } });
    document.querySelectorAll('#smTheme button').forEach(e => e.setAttribute('aria-pressed', String(e.dataset.v === cur)));
    const mv = $('gMovesLbl'); document.documentElement.setAttribute('data-vg-theme', DOMID(cur)); document.documentElement.toggleAttribute('data-vg-l5', cur === 'level5');
  }
  function init() { [['tStone', 'stone'], ['tWest', 'western'], ['tCosmos', 'cosmos'], ['tL5', 'level5']].forEach(([b, id]) => { const e = $(b); if (e) e.onclick = () => TH.set(id); }); document.addEventListener('vg-lock', ui); ui(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
