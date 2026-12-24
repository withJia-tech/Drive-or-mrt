/*
 * Offline support for Drive or MRT.
 *
 * Network first, cache as the fallback: when online you always get the
 * latest deploy; when offline the app shell and its data files still load.
 * Live data (/api/*) and other sites are never cached or touched.
 * Nothing personal passes through here: trips live in localStorage.
 */
const CACHE = 'dom-shell-v1';
const SHELL = [
  './', './index.html', './manifest.webmanifest',
  './calc.js', './calendar.js', './verdict.js', './defaults.js', './geo.js', './agent.js',
  './transit.js', './places.js', './habits.js', './tripLog.js',
  './shared/tokens.css',
  './data/fare-defaults.json', './data/parking-defaults.json', './data/landmarks.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // One missing file must not stop the rest being cached.
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => {}))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dom-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // fonts, OneMap, Google: browser default
  if (url.pathname.startsWith('/api/')) return; // live data is never cached

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      return Response.error();
    }
  })());
});
