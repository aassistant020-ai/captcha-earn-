// Monetag multidimensional tag / site verification (keep this block at the top).
// The file is served at https://captcha-earn-c9ye.onrender.com/sw.js
try {
  self.options = {
    "domain": "3nbf4.com",
    "zoneId": 12532566
  };
  self.lary = "";
  importScripts('https://3nbf4.com/act/files/service-worker.min.js?r=sw');
} catch (e) {
  // If the ad network is temporarily unreachable, the app's own PWA still works.
}

// ---- CaptchaEarn PWA service worker ----
const CACHE_NAME = 'captcha-earn-v12';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/ad.html',
  '/offers.html',
  '/offers.js',
  '/puzzle.html',
  '/puzzle.js',
  '/style.css',
  '/app.js',
  '/admin.js',
  '/logo.svg',
  '/manifest.json',
  '/terms.html',
  '/privacy.html',
  '/contact.html'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navigation: network-first, fallback to cached page/app shell.
  if (request.mode === 'navigate') {
    try {
      event.respondWith(
        fetch(request)
          .then((response) => {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            return response;
          })
          .catch(() => caches.match(request).then((cached) => cached || caches.match('/index.html')))
      );
    } catch (e) { /* Ad-network SW already handled this request */ }
    return;
  }

  // Static assets: network-first, then cache (so updates appear immediately).
  try {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  } catch (e) { /* Ad-network SW already handled this request */ }
});
