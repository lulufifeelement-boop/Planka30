/* PLANK 30: копия приложения в телефоне, чтобы оно открывалось без интернета.
   Положите этот файл рядом с index.html. Пока интернет есть, открывается свежая версия. */
const CACHE = 'plank30-page';
const WAIT = 3500;
const keyOf = url => url.split(/[?#]/)[0];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const urls = open.map(c => keyOf(c.url)).filter(u => u.startsWith(self.registration.scope));
    await Promise.all(urls.map(u => cache.add(u).catch(() => {})));
  })());
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.mode !== 'navigate') return;
  const key = keyOf(req.url);
  const fresh = fetch(req, { cache: 'no-cache' }).then(async res => {
    if (res.ok) await (await caches.open(CACHE)).put(key, res.clone()).catch(() => {});
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith((async () => {
    const saved = await (await caches.open(CACHE)).match(key, { ignoreVary: true });
    if (!saved) return fresh;
    return Promise.race([
      fresh.then(res => (res.status >= 500 ? saved : res), () => saved),
      new Promise(done => setTimeout(done, WAIT, saved))
    ]);
  })());
});