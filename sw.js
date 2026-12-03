const V = 'deepdig-v1.2.0';
const ASSETS = ['./', 'index.html', 'style.css', 'schema.js', 'db.js', 'pdf.js', 'app.js',
  'vendor/pdf-lib.min.js', 'vendor/fontkit.umd.min.js',
  'fonts/TW-Kai-L1.woff', 'fonts/FONT-LICENSE.txt',
  'manifest.webmanifest',
  'templates/f04.pdf', 'templates/f041.pdf', 'templates/f05.pdf', 'templates/f06.pdf', 'templates/f07.pdf',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(V);
    const base = self.registration.scope; // e.g. https://user.github.io/deepdig-form/
    await cache.addAll(ASSETS.map(p => new URL(p, base).href));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(res => {
    if (res.ok && new URL(e.request.url).origin === location.origin) { const cp = res.clone(); caches.open(V).then(c => c.put(e.request, cp)); }
    return res;
  }).catch(() => caches.match(new URL('index.html', self.registration.scope).href))));
});
