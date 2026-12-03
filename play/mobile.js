/* Void Gambit - phone / tablet helpers (classic script, no dependencies):
     1. marks touch devices (html.touch) so the CSS can enlarge tap targets,
     2. resumes the Web Audio context on the next tap or when the app returns to the foreground (Android Chrome / WebView suspend it),
     3. app mode: on touch devices and in the Android app the start menu and the game fill the screen (html.vg-play, CSS in index.html), and a game in progress asks for landscape
        (the Android app through its VGNative plugin, see mobile/android-src; a phone's browser through the Fullscreen and Screen Orientation APIs, where they exist),
     4. registers the PWA service worker (sw.js) with a relative path, so it also works under a GitHub Pages sub-path.
   The game itself is untouched: the Sound button still decides whether anything plays. */
(function () {
  const VG = window.VG = window.VG || {}, root = document.documentElement;
  const mq = q => { try { return !!(window.matchMedia && matchMedia(q).matches); } catch (e) { return false; } };
  VG.touch = mq('(pointer: coarse)') || 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  if (VG.touch) root.classList.add('touch');

  const resume = () => {
    try {
      const AU = VG.audio, k = AU && AU._k, c = k && k.ctx;
      if (c && AU.isOn() && c.state !== 'running' && c.resume) c.resume().catch(() => { });
    } catch (e) { }
  };
  ['pointerdown', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, resume, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
  addEventListener('pageshow', resume);

  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

  // ---- app mode ----
  // fullPlay: where the menu and the game take over the whole screen. Desktop browsers keep the page layout (and the showcase) as it was.
  // `booted` stays false until the start menu or a game has been up once, so the page never flashes its showcase layout while the game loads; ?showcase skips that.
  const fullPlay = native || VG.touch, doc = document;
  let booted = /[?&]showcase\b/.test(location.search), landscape = false, nat;
  const plugin = () => { if (nat === undefined) { try { const C = window.Capacitor; nat = native && C ? ((C.Plugins && C.Plugins.VGNative) || (C.registerPlugin && C.registerPlugin('VGNative')) || null) : null; } catch (e) { nat = null; } } return nat; };
  function setLandscape(on) {
    if (on === landscape) return; landscape = on;
    const p = plugin();
    if (p) { try { Promise.resolve(p.setLandscape({ on })).catch(() => { }); } catch (e) { } return; }
    if (native || !VG.touch) return;   // the APK without its plugin, or a desktop: leave the window alone
    try {   // a phone's browser: both calls need the tap that started the game, and either may be refused
      const el = doc.documentElement, so = screen.orientation;
      if (on) Promise.resolve(!doc.fullscreenElement && el.requestFullscreen ? el.requestFullscreen({ navigationUI: 'hide' }) : 0).then(() => so && so.lock && so.lock('landscape')).catch(() => { });
      else { if (so && so.unlock) so.unlock(); if (doc.fullscreenElement && doc.exitFullscreen) doc.exitFullscreen().catch(() => { }); }
    } catch (e) { }
  }
  function sync() {
    const g = VG.game, m = doc.getElementById('startMenu'), active = !!(g && g.active), menu = !!(m && !m.hidden);
    if (active || menu) booted = true;
    root.classList.toggle('vg-play', fullPlay && (!booted || active || menu));
    setLandscape(fullPlay && active);
  }
  VG.appmode = { sync, fullPlay, native };
  sync(); doc.addEventListener('vg-lock', sync); doc.addEventListener('vg-menu', sync);
  const sm = doc.getElementById('startMenu'); if (sm && window.MutationObserver) new MutationObserver(sync).observe(sm, { attributes: true, attributeFilter: ['hidden'] });

  // the installable web app: skipped inside the Capacitor APK (its files are already on the device), on file:// and in the debug harness and with ?nosw in the address
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !native && !/_dbg\.html$/.test(location.pathname) && !/[?&]nosw\b/.test(location.search)) {
    addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(e => console.info('[VG] service worker not registered:', e && e.message)); });
  }
})();
