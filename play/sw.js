/* Void Gambit - lightweight network-first service worker.
   Online: every request goes to the network first and the fresh copy is stored, so a new deploy is picked up on the next load.
   Offline / slow network (> 5 s): the last stored copy is served, so an installed game still opens. The scope is the folder this file sits in
   (a relative registration keeps it working under a GitHub Pages sub-path such as /Gambit/play/). Bump CACHE to drop every stored copy. */
const CACHE = 'void-gambit-pwa-v50';
const CORE = ['./', 'index.html', 'manifest.webmanifest?v=3', 'icons/icon-192.png?v=3', 'icons/icon-512.png?v=3', 'icons/icon-512-maskable.png?v=3', 'icons/apple-touch-icon.png?v=3', 'icons/favicon.png?v=3',
  // the CPU opponent worker and the scripts it imports (the worker reuses its own ?v=N for them), so Player vs CPU also works the first time the game is opened offline
  'js/cpu_worker.js?v=1', 'js/cpu_engine.js?v=1', 'js/chess_rules.js?v=1'];
const SLOW_MS = 5000;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(CORE.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k.indexOf('void-gambit-pwa-') === 0).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// only plain, complete, readable responses are stored (no partial 206 audio ranges, no opaque cross-origin responses)
const storable = r => r && r.status === 200 && (r.type === 'basic' || r.type === 'cors');

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !/^https?:/.test(req.url) || req.headers.has('range')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const fromCache = () => cache.match(req, { ignoreSearch: req.mode === 'navigate' }).then(r => r || (req.mode === 'navigate' ? cache.match('index.html') : undefined));
    try {
      const net = fetch(req).then(r => { if (storable(r)) cache.put(req, r.clone()).catch(() => { }); return r; });
      const hit = await fromCache();
      if (!hit) return await net;
      // a copy exists: take the network answer unless it is slow or fails
      return await Promise.race([net, new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), SLOW_MS))]).catch(() => hit);
    } catch (err) {
      const hit = await fromCache(); if (hit) return hit; throw err;
    }
  })());
});
