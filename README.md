# Void Gambit

A 3D chess game played by articulated stone statues in a torchlit underground chamber. Strict chess rules, legal-move highlights, and a unique attack animation for each piece.

- **Website:** the repository root (`index.html`) is the landing page, served by GitHub Pages.
- **Game:** `play/` is the game itself (plain HTML + JavaScript with Three.js, no build step). Open `play/index.html` through any static web server.
- **Android app:** `mobile/` wraps `play/` with [Capacitor](https://capacitorjs.com). The APK is built by GitHub Actions.

## Build an Android release

1. Push a version tag:
   ```
   git tag v1.0.0
   git push origin v1.0.0
   ```
   The **Android release** workflow builds the APK and publishes it under *Releases*.
2. Or run it by hand: *Actions → Android release → Run workflow*. The APK is attached to the run as an artifact.

### Signing

Without secrets, the workflow signs with a throwaway key, so the APK installs but cannot update an earlier install. To sign with your own key, add these repository secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Keep the keystore file safe; a lost key means users must uninstall before updating.

The workflow downloads Three.js at build time and bundles it, so the installed app works without a network connection (except the optional Google Fonts, which fall back to system fonts).

## Controls

Choose **Play chess**, click one of your pieces, then click a lit square. Drag to orbit the camera.
