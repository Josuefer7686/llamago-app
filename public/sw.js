const CACHE_NAME = 'llamago-v5.08';

// Cero caché viejo en HTML/JS/CSS: siempre red primero (efecto inmediato al publicar)
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(
        cacheNames.map((name) => {
          console.log('Purging old PWA cache:', name);
          return caches.delete(name);
        }),
      ),
    ).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  // Nunca interceptar POST/PUT/DELETE ni rutas /api/* ni /admin ni servicios de Firebase/Google
  if (event.request.method !== 'GET') return;
  if (!event.request.url.startsWith('http')) return;

  const url = new URL(event.request.url);
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/admin') ||
    url.hostname.includes('firebase') ||
    url.hostname.includes('googleapis') ||
    url.hostname.includes('google.com') ||
    url.hostname.includes('gstatic.com') ||
    url.hostname.includes('identitytoolkit')
  ) {
    return;
  }

  // Navegaciones y assets de la app: siempre desde la red sin servir versiones viejas
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request, { cache: 'no-store' }));
    return;
  }
});

// ---- Avisos push: llegan aunque la app esté cerrada ----
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'LlamaGO', body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'LlamaGO';
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (wins.some((w) => w.visibilityState === 'visible')) return;
      await self.registration.showNotification(title, {
        body: data.body || '',
        icon: data.icon || '/icon-192.png',
        badge: data.badge || '/icon-192.png',
        tag: data.tag || 'llamago',
        renotify: true,
        silent: false,
        vibrate: data.urgent ? [300, 100, 300, 100, 500, 100, 300] : [120, 60, 120],
        requireInteraction: !!data.urgent,
        actions: data.urgent ? [{ action: 'open', title: 'Ver ahora' }] : undefined,
        data: { url: data.url || '/' },
      });
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const baseUrl = (event.notification.data && event.notification.data.url) || '/';
  const url = event.action === 'offline' ? '/?goOffline=1' : baseUrl;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const w of wins) {
        if ('focus' in w) {
          await w.focus();
          if (url !== '/' && 'navigate' in w) {
            try {
              await w.navigate(url);
            } catch {}
          }
          return;
        }
      }
      await self.clients.openWindow(url);
    })(),
  );
});
