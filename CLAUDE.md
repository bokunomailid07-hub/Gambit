# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Void Gambit: a 3D chess game where articulated statues play out per-piece move/kill choreography. Plain HTML + JavaScript on Three.js r147 (global `THREE`, loaded from jsDelivr). **There is no build step, bundler, package manager, linter, or test suite for the game.** Edit files in `play/` and reload.

- `index.html` (root) and `privacy.html`: landing page and privacy policy for GitHub Pages.
- `play/`: the game itself.
- `mobile/`: Capacitor 6 wrapper for Android. `mobile/www`, `mobile/android`, and `node_modules` are generated and gitignored; only `capacitor.config.json`, `package.json`, and `android-res/` (launcher icons) are tracked.
- `tools/blender/wg_*.py`: Blender scripts that generate the Theme 2 `.glb` models in `play/models/western/`. `tools/make_app_icons.py` generates the PWA/Android icons from `app_icon_source.png`.

## Running

The game must be served over http (models and audio fail under `file://`). Any static server pointed at the repo root works, e.g. `python3 -m http.server 8780`, then open `http://localhost:8780/play/`. `tools/serve.ps1` is the Windows/PowerShell equivalent (port 8780, `Cache-Control: no-store`).

Append `?nosw` to the URL to skip service-worker registration while developing, since `play/sw.js` is network-first but will serve stale copies on a slow network.

The game itself has no test suite. The automated tests are plain Node scripts with no dependencies; run the one that matches what you touched:

- `node tools/test_gfx.js`: frame-rate gate, refresh detection, quality and the adaptive-resolution governor in `play/gfx.js`, driven by simulated rAF timestamps.
- `node tools/test_cpu.js`: the CPU engine (`js/cpu_engine.js`): legality via perft, tactics, mates, repetition, evaluation symmetry, and level ordering. `--slow` adds a self-play ladder across levels 3 to 26 (about 3 minutes).
- `node tools/test_campaign.js`: the 25-level campaign state (`js/campaign.js`) over an in-memory storage.
- `node tools/test_savegame.js`: the saved game / Continue logic (`js/savegame.js`): replay of saved moves (captures, en passant, promotion, undo stack) and rejection of corrupt saves.
- `node tools/test_captions.js`: the Amber Canyon caption table in `audio_western.js` (every clip has caps, times are ordered and inside the clip, Latin script only).

The only other hook is `await VG.vox.selfTest()` in the browser console (Theme 2 voice clips, including caption coverage), after a click has unlocked audio.

## Versioning rule

**Every PR merged to `main` must bump the version**: patch by default, minor for features. Set `version` in `mobile/package.json` to the new number in the PR. The merge to `main` starts the Android release workflow, which builds the APK and AAB, creates the `vX.Y.Z` tag from that version and publishes the release (nobody pushes the tag by hand). `versionName` is the tag's version and `versionCode` is the run number. If the version was not bumped, the tag already exists and the workflow builds but publishes nothing, so a missing bump shows up as a warning in the run.

## Architecture

**Everything hangs off one global, `window.VG`.** The files in `play/` are classic scripts (the `audio*.js` ones are `type="module"`) that each wrap themselves in an IIFE and attach to `VG` (`VG.chess`, `VG.R`, `VG.S3`, `VG.SEQ`, `VG.SEQW`, `VG.theme`, `VG.ThemeRuntime`, `VG.audio`, ...). **Script order in `play/index.html` is the dependency graph**: a file may only use `VG.*` members defined by scripts above it. When adding a file, add its `<script>` tag in the right place.

**Cache-busting is manual.** Every script tag carries a `?v=N` query. When you change a script, bump its `?v=` in `play/index.html`, or browsers, the service worker, and the PWA keep serving the old copy. To drop all stored copies, bump `CACHE` in `play/sw.js`.

Layers, roughly bottom to top:

- **Rules** (`js/chess_rules.js`, `VG.chess`): pure chess engine with no graphics. Legal moves, check/mate, castling, en passant, promotion, automatic draws. Squares are `[c, r]` with `r = 0` as White's back rank. Pieces are codes like `'wP'`, `'bK'`.
- **Game controller** (`js/game.js`): handles clicks and highlights, asks the engine for legality, then triggers choreography through `VG.scene`. `VG.theme.labels` supplies the side names. It starts in **Player (White) vs CPU** (`VG.game.mode` is `'cpu'` or `'duo'` for hot-seat; `setMode(m)` switches, `resetProgress()` clears the campaign). The game no longer starts by itself: the start menu (`js/menu.js`) calls `VG.game.startNew()` or `VG.game.restore()`, and the Menu button calls `toMenu()`. A game in progress is saved after every move (`js/savegame.js`, key `vg-save`: the move list, mode, theme, camera side); Continue replays it without animation. **The theme is locked while a game is under way** (`VG.game.locked`; `VG.theme.set` refuses and the theme buttons disable), so it can only be changed on the start menu. Abandoning a game in progress (New game, switching opponent) needs two taps. In CPU mode Undo takes back both plies and is disabled once a game has ended, so a result cannot be farmed.
- **Start menu and build flavour** (`js/menu.js`, `config.js`): `config.js` defines `VG.config.showcase`. `true` (the default, used by GitHub Pages and by every Android build that comes from a merge or a tag) keeps the per-piece showcase page, the Mode toggle, the Theme row and the documentation sections, and adds a Showcase button to the menu (`?showcase` in the URL skips the menu). `false` adds `html.vg-final`, which hides all of that so only the game remains. The Android release workflow flips it with `sed` when it is run by hand with **final** ticked; keep the line `VG.config = { showcase: true };` exactly as it is.
- **App mode** (`mobile.js`, CSS block "app / phone play mode" in `play/index.html`): on touch devices and in the Android app, `html.vg-play` is set while the start menu or a game is up. The stage then fills the screen (`position: fixed`) and the game controls float over it (status top-centre, buttons in a right-hand column; move list, legend and opponent switch are hidden; the opponent is chosen on the start menu). A game in progress also asks for landscape: the app through `Capacitor.Plugins.VGNative`, a phone's browser through the Fullscreen and Screen Orientation APIs. Desktop browsers keep the page layout. The Showcase button (`?showcase`) leaves app mode. The frame-rate / quality bar is hidden in app mode (Auto is used).
- **Campaign** (`js/campaign.js`, `VG.campaign`): a pure module over an injectable storage, saved under `vg-campaign` in localStorage. Level n (1 to 25) faces CPU level n + 2 (3 to 27). A win below 25 promotes, a win at 25 sets `mastered`, a loss or draw stays. `game.js` commits the result once per counted match in `finish()` and shows it in `#gBanner`. Positions loaded with `VG.game.load(fen, true)` count toward the campaign; plain `load(fen)` does not.
- **CPU engine** (`js/cpu_engine.js`, `VG.cpu`): pure search with no DOM: make/unmake, Zobrist transposition table, PVS, quiescence, LMR, null move, a tapered piece-square evaluation, and per-level gating of depth, node budget, features and move-choice noise (`VG.cpu.params(level)`). The engine defines levels 3 to 32 but the campaign only uses 3 to 27: self-play orders levels cleanly up to 26 (L26 beat L20 0.75) and does not separate 28 to 32, which are compute-limited. Do not extend the campaign past CPU 27 without a stronger evaluation or engine and a larger self-play test. Node budgets are deterministic; a time cap is only the safety net. It runs in a Web Worker (`js/cpu_worker.js`, which `importScripts` `chess_rules.js` and the engine with the worker's own query string as the cache-bust), and `game.js` falls back to searching on the page if the worker cannot start. Keep it free of `VG.scene` and the DOM.
- **Scene core** (`scene3d.js`, `VG.S3`): renderer, bloom composer, orbit camera, actor list (`S.actors`), tweens (`X.tween`, `X.wait`, `X.ease`), highlights, and the stone chamber (`js/chamber.js`, `js/board_stone.js`). It also holds the stage/muster logic and `VG.scene`, the public API the game controller calls (`playMove`, `playCapture`, `stage`, `muster`, `cancel`).
- **Characters**: `js/statues.js` builds Theme 1 stone statues via `VG.build(type, team)`, which returns `{ group, hSq, update, anchor, mouth, ... }`. Pieces are pivot hierarchies with two-bone arm IK. `js/western_rigs.js` does the same for Theme 2, using the GLBs in `play/models/western/`.
- **Choreography** (`moves.js`/`seq3d.js` for Theme 1 → `VG.SEQ`; `western_moves.js` → `VG.SEQW`): one async function per piece, named `<type>Move` / `<type>Cap`. They drive "channels" (wind, hit, glare, stance, lunge, ...) that the rigs read each frame. The White swordsmen and archer finish through `whiteSettle` in `western_moves.js` (follow-through, one blend into a ready stance while gliding onto the square, plant, relax; per-piece timings in `WSET`); the Black gunmen use the shared `aftermath`. Blend body channels from their value at the start of a tween (`bodyTo`); multiplying a channel by `(1 - p)` every frame depends on the frame rate. FX live in `js/shatter_fx.js` and `js/sparkle_fx.js`.
- **Graphics settings** (`gfx.js`, `VG.gfx`): frame-rate target (Auto / 30 / 60 / 90), quality (Auto / Low / Balanced / High), display-refresh detection and an adaptive-resolution governor. `scene3d.js` `frame()` calls `VG.gfx.gate(ts)` on every rAF tick and returns early when it says skip; everything else is `dt`-based, so motion is correct at any rate. `VG.gfx` owns the renderer pixel ratio: `ThemeRuntime.applyRenderer` / `restoreRenderer` go through `VG.gfx.setBase(cap)` instead of calling `setPixelRatio`, so keep new pixel-ratio changes on that path. The frame-rate target only ever skips whole rAF ticks (k = floor(displayHz / target)), so it can round the rate up but never below the target. Query overrides: `?fps=60 ?quality=low ?hz=90`.
- **Audio** (`audio.js` plus `audio_stone.js` / `audio_western.js`): per-theme sound sets. Western voice clips are `.mp3` files in `play/assets/audio/western/`. Each entry in the clip table carries `caps: [[seconds, 'exact spoken line'], ...]` in Latin script (transliterated, never translated); the caption appears in the top-centre `.vx-tag` badge synced to the clip and fades when the strike lands. When you add or replace a clip, transcribe it and add its `caps`, and keep `node tools/test_captions.js` green.
- **Info panel text** (`info.js` / `info_western.js`): per-piece descriptions, exposed as `window.INFO`.

### Themes

Two themes share one engine: Theme 1 "Arcane Citadel" (internal id `stone`, the default) and Theme 2 "Amber Canyon" (internal id `western`, swordsmen vs gunmen). `js/themes.js` (`VG.theme`) is the switcher. It **wraps Theme 1's entry points rather than editing them**: switching swaps `VG.build`, the `VG.SEQ` table (`Object.assign(VG.SEQ, VG.SEQW)` or the saved stone copy), the environment, the lighting grade, and the sound set, then rebuilds the pieces from the current board state. The switch waits for any running animation to finish.

`js/theme_runtime.js` (`VG.ThemeRuntime`) defines the lifecycle every 3D theme must use: `register(id, { prepare, mount, unmount, release })`, with `ctx`-scoped helpers `c.own()`, `c.onTick()`, `c.pool()`, and `c.restore()`. `dispose` frees GPU resources for everything registered through `c.own()`, so anything a theme adds to the scene must go through those helpers or it will leak across theme switches. Read the header comment of that file before adding a theme. Theme 2's environment is in `js/western_env.js`.

Keep Theme 1 behaviour untouched when changing shared code (the repo's own comments treat it as frozen).

## Deployment and Android

- `.github/workflows/pages.yml`: on push to `main`, copies `index.html`, `privacy.html`, and `play/` into `_site/` and deploys it to GitHub Pages. The service worker is registered with a relative path so the game also works under a project sub-path (`/<repo>/play/`).
- `android-apk.yml` (debug APK, manual or `apk-*` tag) and `android-release.yml` (signed APK and AAB; runs on every push to `main`, on a `v*` tag, or manually). Both copy `play/` into `mobile/www/`, download the Three.js files referenced in `play/index.html` from jsDelivr, and rewrite those URLs to `vendor/` so the app works offline. **The rewrite only works if every Three.js script tag uses the exact `https://cdn.jsdelivr.net/npm/three@0.147.0/` prefix, and the build fails if any `cdn.jsdelivr.net` reference remains.** Keep that in mind when adding or changing Three.js script tags.
- `mobile/android-src/MainActivity.java` and `VGNative.java` replace / extend the activity that `cap add android` generates (both Android workflows copy them in and fail if the generated activity is missing). `MainActivity` runs the app as a game: immersive full screen (system bars hidden, content under the cut-out, screen kept on), asks Android for the highest refresh mode at the current resolution so the WebView can run at 90 / 120 Hz, and registers the `VGNative` plugin. `VGNative.setLandscape({ on })` locks the screen to sensor-landscape while a game is played and hands orientation back for the menu. Neither file has been built against the real Capacitor / Android SDK in this repo's sandbox (compile-checked against stubs only).
- The release workflow builds and signs both an APK (`apksigner`) and an App Bundle `.aab` (`jarsigner`), and attaches both to the GitHub Release.
- Release signing uses the repo secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Without them the build uses a throwaway key. `mobile.js` skips service-worker registration inside the Capacitor app.

The service worker precaches the CPU scripts (`cpu_engine.js`, `cpu_worker.js`, `chess_rules.js`, the worker's imports); add new core scripts to its list and bump `CACHE` when you do.
