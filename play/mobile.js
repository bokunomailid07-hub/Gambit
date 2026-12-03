/* Void Gambit - phone / tablet helpers (classic script, no dependencies):
     1. marks touch devices (html.touch) so the CSS can enlarge tap targets,
     2. resumes the Web Audio context on the next tap or when the app returns to the foreground (Android Chrome / WebView suspend it),
     3. registers the PWA service worker (sw.js) with a relative path, so it also works under a GitHub Pages sub-path.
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

  // the installable web app: skipped inside the Capacitor APK (its files are already on the device), on file:// and in the debug harness and with ?nosw in the address
  const native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !native && !/_dbg\.html$/.test(location.pathname) && !/[?&]nosw\b/.test(location.search)) {
    addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(e => console.info('[VG] service worker not registered:', e && e.message)); });
  }
})();
