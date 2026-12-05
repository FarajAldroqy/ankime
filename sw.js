// Offline support: the whole app shell is cached on install, then served
// cache-first and refreshed in the background (changes show on the next launch).
// Bump VERSION whenever the file list below changes.

const VERSION = 'v1';
const CACHE = `dhakirati-${VERSION}`;
const ASSETS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/nav.js',
  'js/queue.js',
  'js/sample.js',
  'js/scheduler.js',
  'js/store.js',
  'js/ui.js',
  'js/views/browse.js',
  'js/views/deck.js',
  'js/views/editor.js',
  'js/views/home.js',
  'js/views/importer.js',
  'js/views/settings.js',
  'js/views/stats.js',
  'js/views/study.js',
  'icons/icon.svg',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dhakirati-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cached = (await cache.match(req, { ignoreSearch: true })) ||
      (req.mode === 'navigate' ? await cache.match('index.html') : undefined);
    const fresh = fetch(req)
      .then((res) => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
      .catch(() => null);
    if (cached) {
      event.waitUntil(fresh);
      return cached;
    }
    return (await fresh) || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
