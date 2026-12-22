const CACHE_NAME = 'jurafit-shell-v2';
const INDEX = '/nutrack/index.html';
const ASSETS = '/nutrack/assets/';

async function precache() {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch(INDEX, {cache: 'no-cache'});
  if (!response.ok) throw new Error('Shell unavailable');
  const html = await response.clone().text();
  const assets = [...html.matchAll(/(?:src|href)="(\/nutrack\/assets\/[^"]+)"/g)].map((match) => match[1]);
  await cache.addAll(assets);
  await cache.put(INDEX, response);
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('jurafit-') && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(INDEX, copy));
          }
          return response;
        })
        .catch(() => caches.match(INDEX))
    );
    return;
  }

  // Имена файлов сборки содержат хеш, поэтому их можно брать из кеша.
  if (url.pathname.startsWith(ASSETS)) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      }))
    );
  }
});
