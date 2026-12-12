/* ALLXCHAT service worker.
 * - Web Push notifications (when a sender is configured server-side)
 * - App-shell caching: hashed assets cache-first, navigations network-first
 *   with cached index.html fallback. API/auth/realtime traffic is never cached.
 */

const CACHE_NAME = 'allxchat-shell-v2';
const PRECACHE = ['./index.html', './manifest.webmanifest', './icon-192.png', './favicon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/.netlify/functions/') || url.pathname.includes('/api/')) return;
  if (url.pathname.endsWith('/sw.js')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          return response;
        })
        .catch(async () => {
          const cached = await caches.match('./index.html');
          if (cached) return cached;
          return new Response('ALLXCHAT is offline.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' },
          });
        }),
    );
    return;
  }

  if (/\.(?:js|css|woff2?|png|svg|ico|webmanifest)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const fetched = fetch(request)
          .then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
        return cached || fetched;
      }),
    );
  }
});

function scopeUrl(path) {
  const scope = self.registration.scope; // ends with '/'
  const clean = String(path || '').replace(/^\/+/, '');
  const scopePath = new URL(scope).pathname;
  if (clean === scopePath.replace(/^\/+/, '') || clean.startsWith(scopePath.replace(/^\/+/, ''))) {
    return new URL(clean, self.location.origin + '/').href;
  }
  return new URL(clean, scope).href;
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  // userVisibleOnly subscriptions: ALWAYS show a notification, even for
  // empty/silent payloads (browsers revoke silent-push subscriptions).
  if (!data.title && !data.body) {
    event.waitUntil(
      self.registration.showNotification('ALLXCHAT', {
        body: 'You have a new message.',
        icon: scopeUrl('icon-192.png'),
        tag: 'allxchat-silent',
        data: { url: 'chat' },
      }),
    );
    return;
  }
  const title = data.title || 'ALLXCHAT';
  const icon = data.icon ? scopeUrl(data.icon) : scopeUrl('icon-192.png');
  const options = {
    body: data.body || '',
    icon,
    badge: data.badge ? scopeUrl(data.badge) : icon,
    tag: data.tag,
    renotify: true,
    silent: false,
    vibrate: [200, 100, 200],
    data: { url: data.url || 'chat' },
    actions: [{ action: 'mark-read', title: 'Mark as read' }],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = scopeUrl(event.notification.data?.url || 'chat');

  // Both body click and "Mark as read" open/focus the conversation; the app
  // marks messages read when the conversation mounts while visible.
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
