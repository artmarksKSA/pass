/* The admin panel needs a live connection for sign-in and Sheets data.
   Keep all API and private content out of caches; serve admin navigations online. */
const adminScopePath = new URL(self.registration.scope).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || request.mode !== 'navigate') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(adminScopePath)) return;
  if (url.pathname.includes('/api/')) return;

  event.respondWith(fetch(request));
});
