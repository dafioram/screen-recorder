// Offline-first service worker for Screen Recorder.
// Cache names are scoped to this deployment path so sibling PWAs hosted on the
// same origin (e.g. GitHub Pages) are never modified or cleared.

const VERSION = 'v1';
const CACHE_PREFIX = `screen-recorder:${self.registration.scope}:`;
const CACHE_NAME = `${CACHE_PREFIX}${VERSION}`;

const PRECACHE_ASSETS = [
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './src/app.js',
  './src/audio.js',
  './src/boot.js',
  './src/capture.js',
  './src/download.js',
  './src/order.js',
  './src/overlay.js',
  './src/overlay.worker.js',
  './src/pwa.js',
  './src/recorder.js',
  './src/recovery.js',
  './src/segmenter.js',
  './src/settings.js',
  './src/state.js',
  './src/storage.js',
  './src/storage.worker.js',
  './src/time.js',
  './src/ui.js',
  './src/webm-duration.js',
];

function normalizedCacheUrl(requestUrl) {
  const url = new URL(requestUrl);
  const scopeUrl = new URL(self.registration.scope);
  if (url.pathname === scopeUrl.pathname) {
    return new URL('index.html', scopeUrl).href;
  }
  return `${url.origin}${url.pathname}`;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      const requests = PRECACHE_ASSETS.map(
        (asset) => new Request(new URL(asset, self.registration.scope), { cache: 'reload' }),
      );
      const entries = await Promise.all(
        requests.map(async (request) => {
          const response = await fetch(request);
          if (!response.ok || response.redirected) {
            throw new Error(`Precache failed (${response.status}) for ${request.url}`);
          }
          return [request.url, response];
        }),
      );
      await Promise.all(entries.map(([url, response]) => cache.put(url, response)));
    }).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  if (url.origin !== scopeUrl.origin || !url.pathname.startsWith(scopeUrl.pathname)) return;
  if (url.pathname === new URL('sw.js', scopeUrl).pathname) return;

  const key = normalizedCacheUrl(request.url);
  const cachePromise = caches.open(CACHE_NAME);
  const networkPromise = fetch(key).then(async (response) => {
    if (response && response.ok && response.type === 'basic' && !response.redirected) {
      const cache = await cachePromise;
      await cache.put(key, response.clone());
    }
    return response;
  });

  event.waitUntil(networkPromise.catch(() => {}));

  event.respondWith(
    cachePromise.then(async (cache) => {
      const cached = await cache.match(key);
      if (cached) return cached;

      try {
        return await networkPromise;
      } catch {
        if (request.mode === 'navigate') {
          const fallback = await cache.match(new URL('index.html', scopeUrl).href);
          if (fallback) return fallback;
        }
        return new Response('Offline', { status: 503, statusText: 'Service Unavailable' });
      }
    }),
  );
});
