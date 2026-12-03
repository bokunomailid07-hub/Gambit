# Void Gambit

A 3D chess game played by articulated stone statues in a torchlit underground chamber. Strict chess rules, legal-move highlights, and a unique attack animation for each piece.

- **Website:** the repository root (`index.html`) is the landing page, served by GitHub Pages.
- **Game:** `play/` is the game itself (plain HTML + JavaScript with Three.js, no build step). Open `play/index.html` through any static web server.
- **Android app:** `mobile/` wraps `play/` with [Capacitor](https://capacitorjs.com). The APK is built by GitHub Actions.

## Build an Android release

1. Merge a pull request into `main` (with `version` bumped in `mobile/package.json`). The **Android release** workflow builds the APK and App Bundle, creates the `v<version>` tag and publishes both under *Releases*. A release signed with the throwaway key is marked *pre-release*.
   Pushing a tag such as `v1.0.0` by hand also works.
2. Or run it by hand: *Actions → Android release → Run workflow*. The APK and AAB are attached to the run as an artifact. Tick **final** for the store build, which hides the showcase page and leaves only the game.

### Signing

Without secrets, the workflow signs with a throwaway key, so the APK installs but cannot update an earlier install. To sign with your own key, add these repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Keep the keystore file safe; a lost key means users must uninstall before updating.

The workflow downloads Three.js at build time and bundles it, so the installed app works without a network connection (except the optional Google Fonts, which fall back to system fonts).

## Player vs CPU campaign

The game opens as **Player (White) vs CPU (Black)**; switch to **2 players** for hot-seat. The campaign has 25 levels, saved in the browser: Level *n* plays CPU Level *n* + 2, so Level 1 meets CPU Level 3 and Level 25 meets CPU Level 27. A win promotes you, a loss or draw replays the level, and beating Level 25 earns the Grandmaster / Champion banner. **Reset progress** (two clicks) starts again at Level 1. The CPU searches in a Web Worker so the page never freezes. Run `node tools/test_cpu.js`, `node tools/test_campaign.js` and `node tools/test_captions.js` for the logic tests.

## Start menu, saving and themes

The game opens on a full-screen home screen: **New game**, **Continue game** (only when an unfinished game is saved) and an **Options** icon (sound, voice lines, frame rate, quality, campaign reset). New game leads to the arena (Arcane Citadel, Amber Canyon or Multiverse Cosmos), a loading screen while it is built, then the opponent (**CPU**, the 25-level campaign, or **Multiplayer**, two players on one device) over the arena blurred; picking one starts the match. A game in progress is saved after every move, so you can close the app and pick it up later. The theme cannot be changed in the middle of a game; open **Menu** (the game stays saved) to change it. Abandoning a saved game takes two taps. The web version and test APKs also offer the **Showcase** page (every piece's move and kill animation) under Options; a store build, made with *Actions → Android release → Run workflow → final*, hides it.

## Controls

Choose **New game** (or **Continue**), click one of your pieces, then click a lit square. Drag to orbit the camera.

## Play on a phone

### Installable web app (PWA)

Once the site is deployed to GitHub Pages (push to `main`; *Settings -> Pages -> Source: GitHub Actions*), open `https://<user>.github.io/<repo>/play/` in Chrome on Android, then **menu -> Install app** (or *Add to Home screen*). It opens fullscreen like a native game. `play/sw.js` is a small network-first service worker: new deploys show up on the next load, and the last copy is used when offline. Add `?nosw` to the address to skip registering it.

On a touch screen: tap a piece, tap a lit square, drag with one finger to orbit, pinch to zoom, double-tap to reset the view. Tap **Sound off** once to turn the game's sound on.

### Debug APK for quick testing

*Actions -> Android debug APK -> Run workflow* (or push a tag named `apk-<anything>`), then download the **VoidGambit-debug-apk** artifact from the finished run and unzip it to get `app-debug.apk`. The release workflow above is the one to use for signed builds.

## Graphics and frame rate

The game follows the display's refresh rate (60, 90, 120 Hz ...). Under the stage, **Frame rate** (Auto / 30 / 60 / 90) sets a target and **Quality** (Auto / Low / Balanced / High) sets render resolution and bloom. Auto quality lowers the resolution when the device cannot keep up and restores it later. A target that does not divide the display rate rounds up (60 on a 90 Hz screen renders at 90). Settings are remembered; `?fps=60`, `?quality=low` and `?hz=90` in the address override them. On Android the app asks the system for the highest refresh mode. Run `node tools/test_gfx.js` for the logic tests.

## Privacy

`privacy.html` is the privacy policy (published at `https://<user>.github.io/<repo>/privacy.html`): the game collects no personal data. Use that URL wherever an app store asks for a privacy policy link.
