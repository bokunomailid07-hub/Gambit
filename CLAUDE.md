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

There is no way to run a single test; the only self-test hook is `await VG.vox.selfTest()` in the browser console (Theme 2 voice clips), after a click has unlocked audio.

## Architecture

**Everything hangs off one global, `window.VG`.** The files in `play/` are classic scripts (the `audio*.js` ones are `type="module"`) that each wrap themselves in an IIFE and attach to `VG` (`VG.chess`, `VG.R`, `VG.S3`, `VG.SEQ`, `VG.SEQW`, `VG.theme`, `VG.ThemeRuntime`, `VG.audio`, ...). **Script order in `play/index.html` is the dependency graph**: a file may only use `VG.*` members defined by scripts above it. When adding a file, add its `<script>` tag in the right place.

**Cache-busting is manual.** Every script tag carries a `?v=N` query. When you change a script, bump its `?v=` in `play/index.html`, or browsers, the service worker, and the PWA keep serving the old copy. To drop all stored copies, bump `CACHE` in `play/sw.js`.

Layers, roughly bottom to top:

- **Rules** (`js/chess_rules.js`, `VG.chess`): pure chess engine with no graphics. Legal moves, check/mate, castling, en passant, promotion, automatic draws. Squares are `[c, r]` with `r = 0` as White's back rank. Pieces are codes like `'wP'`, `'bK'`.
- **Game controller** (`js/game.js`): hot-seat play. Handles clicks and highlights, asks the engine for legality, then triggers choreography through `VG.scene`. `VG.theme.labels` supplies the side names.
- **Scene core** (`scene3d.js`, `VG.S3`): renderer, bloom composer, orbit camera, actor list (`S.actors`), tweens (`X.tween`, `X.wait`, `X.ease`), highlights, and the stone chamber (`js/chamber.js`, `js/board_stone.js`). It also holds the stage/muster logic and `VG.scene`, the public API the game controller calls (`playMove`, `playCapture`, `stage`, `muster`, `cancel`).
- **Characters**: `js/statues.js` builds Theme 1 stone statues via `VG.build(type, team)`, which returns `{ group, hSq, update, anchor, mouth, ... }`. Pieces are pivot hierarchies with two-bone arm IK. `js/western_rigs.js` does the same for Theme 2, using the GLBs in `play/models/western/`.
- **Choreography** (`moves.js`/`seq3d.js` for Theme 1 → `VG.SEQ`; `western_moves.js` → `VG.SEQW`): one async function per piece, named `<type>Move` / `<type>Cap`. They drive "channels" (wind, hit, glare, stance, lunge, ...) that the rigs read each frame. FX live in `js/shatter_fx.js` and `js/sparkle_fx.js`.
- **Audio** (`audio.js` plus `audio_stone.js` / `audio_western.js`): per-theme sound sets. Western voice clips are `.mp3` files in `play/assets/audio/western/`.
- **Info panel text** (`info.js` / `info_western.js`): per-piece descriptions, exposed as `window.INFO`.

### Themes

Two themes share one engine: Theme 1 "Arcane Citadel" (internal id `stone`, the default) and Theme 2 "Amber Canyon" (internal id `western`, swordsmen vs gunmen). `js/themes.js` (`VG.theme`) is the switcher. It **wraps Theme 1's entry points rather than editing them**: switching swaps `VG.build`, the `VG.SEQ` table (`Object.assign(VG.SEQ, VG.SEQW)` or the saved stone copy), the environment, the lighting grade, and the sound set, then rebuilds the pieces from the current board state. The switch waits for any running animation to finish.

`js/theme_runtime.js` (`VG.ThemeRuntime`) defines the lifecycle every 3D theme must use: `register(id, { prepare, mount, unmount, release })`, with `ctx`-scoped helpers `c.own()`, `c.onTick()`, `c.pool()`, and `c.restore()`. `dispose` frees GPU resources for everything registered through `c.own()`, so anything a theme adds to the scene must go through those helpers or it will leak across theme switches. Read the header comment of that file before adding a theme. Theme 2's environment is in `js/western_env.js`.

Keep Theme 1 behaviour untouched when changing shared code (the repo's own comments treat it as frozen).

## Deployment and Android

- `.github/workflows/pages.yml`: on push to `main`, copies `index.html`, `privacy.html`, and `play/` into `_site/` and deploys it to GitHub Pages. The service worker is registered with a relative path so the game also works under a project sub-path (`/<repo>/play/`).
- `android-apk.yml` (debug APK, manual or `apk-*` tag) and `android-release.yml` (signed APK, `v*` tag or manual). Both copy `play/` into `mobile/www/`, download the Three.js files referenced in `play/index.html` from jsDelivr, and rewrite those URLs to `vendor/` so the app works offline. **The rewrite only works if every Three.js script tag uses the exact `https://cdn.jsdelivr.net/npm/three@0.147.0/` prefix, and the build fails if any `cdn.jsdelivr.net` reference remains.** Keep that in mind when adding or changing Three.js script tags.
- Release signing uses the repo secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Without them the build uses a throwaway key. `mobile.js` skips service-worker registration inside the Capacitor app.
