// Offline copy of Ninety. Bump CACHE with every change (same number as APP_VERSION in js/app.js and version.json).
const CACHE = 'ninety-v7';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/platform.js', 'js/app.js', 'js/plan.js', 'js/dial.js', 'js/guide.js', 'js/nights.js', 'js/shortcut.js',
  'fonts/firasans-light.woff', 'fonts/firasans-regular.woff', 'fonts/firasans-medium.woff',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // 'reload' skips the browser's own short-term cache, so an update never mixes old and new files
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => {
  // Only touch Ninety's own caches: other apps share this web address.
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ninety-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('/version.json')) return; // always asked fresh, never cached
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./') : null)).then((hit) => hit || fetch(req))
  );
});
