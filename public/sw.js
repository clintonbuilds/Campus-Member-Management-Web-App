// APOCASA PWA Service Worker — build version is stamped on each production build
const BUILD_VERSION = '__BUILD_VERSION__';
const CACHE_NAME = `apocasa-shell-${BUILD_VERSION}`;
const SHELL_URLS = ['/', '/index.html', '/manifest.json', '/tac-logo-sm.png'];

self.addEventListener('install', (event) => {
  // Activate immediately so installed apps do not wait on old tabs
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache
          .addAll(SHELL_URLS.map((url) => new Request(url, { cache: 'reload' })))
          .catch(() => {})
      )
  );
});

self.addEventListener('activate', (event) => {
  // Clean up old cache buckets and claim active clients immediately
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Leave cross-origin requests (Firebase Auth/Firestore, Fonts, SMS APIs) and Auth handlers untouched
  if (url.origin !== self.location.origin || url.pathname.startsWith('/__/')) {
    return;
  }

  // Always let the browser/network fetch sw.js and manifest directly
  if (url.pathname === '/sw.js' || url.pathname === '/manifest.json') {
    return;
  }

  // Network-first for HTML navigations so fresh deploys always serve the latest index.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('/index.html');
          return cached || Response.error();
        })
    );
    return;
  }

  // Cache hashed static chunks and compressed shell icons for offline resilience; replaced cleanly when CACHE_NAME rotates
  if (url.pathname.startsWith('/assets/') || url.pathname === '/tac-logo-sm.png') {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
            }
            return response;
          })
      )
    );
  }
});
