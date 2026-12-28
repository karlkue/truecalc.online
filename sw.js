const CACHE_NAME = 'rpn-calc-v20';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './calculator.js',
  './billing.js',
  './smoke-test.js',
  './app.js',
  './manifest.json',
  './icon.svg',
  './assets/icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './favicon.ico'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const reqUrl = new URL(e.request.url);
  if (reqUrl.origin !== self.location.origin) return;
  const fetchOpts = (e.request.mode === 'navigate' || reqUrl.pathname.endsWith('/') || reqUrl.pathname.endsWith('.html'))
    ? { cache: 'no-cache' }
    : undefined;
  e.respondWith(
    fetch(e.request, fetchOpts)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          const cacheKey = reqUrl.pathname;
          caches.open(CACHE_NAME).then((cache) => cache.put(cacheKey, clone));
        }
        return res;
      })
      .catch(() => caches.match(reqUrl.pathname, { ignoreSearch: true }).then(r => r || caches.match(e.request, { ignoreSearch: true })))
  );
});
