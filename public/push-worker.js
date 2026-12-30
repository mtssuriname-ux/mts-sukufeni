const notificationView = value => ['admin-modules', 'module-notices', 'registrations', 'chats', 'opportunities', 'orders', 'listing'].includes(value) ? value : 'notifications';

self.addEventListener('push', event => {
  let data = {};
  try { data = event.data?.json() ?? {}; } catch {}
  const view = notificationView(data.target);
  event.waitUntil(self.registration.showNotification('SukuFeni', {
    body: typeof data.body === 'string' ? data.body : 'Je hebt een nieuwe melding.',
    icon: '/icons/baiseri-192.png',
    tag: typeof data.tag === 'string' ? data.tag : 'baiseri',
    data: { view, thread: data.thread },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const thread = event.notification.data?.thread;
  const view = notificationView(event.notification.data?.view);
  const url = new URL('/', self.location.origin);
  if (view === 'listing' && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(thread ?? '')) url.searchParams.set('listing', thread);
  else url.searchParams.set('view', view);
  if ((view === 'chats' || view === 'orders') && thread) url.searchParams.set('thread', thread);
  if (view === 'registrations') {
    const registration = /^registration:([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(event.notification.tag)?.[1];
    if (registration) url.searchParams.set('registration', registration);
  }
  const target = url.href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find(client => new URL(client.url).origin === self.location.origin);
    if (tab) {
      await tab.navigate(target);
      return tab.focus();
    }
    return self.clients.openWindow(target);
  })());
});

const shell = self.BAISERI_SHELL;
const shellPrefix = 'baiseri-shell-';
const shellCache = shell && shellPrefix + shell.version;
const shellFiles = new Set(shell?.files);
const listingsCache = 'baiseri-public-listings-v2';
const photosCache = 'baiseri-public-photos-v1';
const maxAge = 24 * 60 * 60 * 1000;

if (shell) {
  self.addEventListener('install', event => {
    event.waitUntil((async () => {
      const cache = await caches.open(shellCache);
      await cache.addAll(shell.files.map(file => new Request(file, { cache: 'reload' })));
      await self.skipWaiting();
    })());
  });

  self.addEventListener('activate', event => {
    event.waitUntil((async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter(key => (key.startsWith(shellPrefix) && key !== shellCache) || key === 'baiseri-public-listings-v1')
        .map(key => caches.delete(key)));
      await self.clients.claim();
    })());
  });

  self.addEventListener('fetch', event => {
    const request = event.request;
    const url = new URL(request.url);
    if (request.method !== 'GET' || url.origin !== self.location.origin) return;
    if (request.mode === 'navigate' && (url.pathname === '/' || url.pathname === '/index.html')) {
      event.respondWith(fetch(request).catch(async () => {
        const cache = await caches.open(shellCache);
        return await cache.match('/index.html') ?? Response.error();
      }));
      return;
    }
    if (shellFiles.has(url.pathname) && url.pathname !== '/index.html') {
      event.respondWith((async () => {
        const cache = await caches.open(shellCache);
        return await cache.match(request) ?? fetch(request);
      })());
      return;
    }
    if (url.pathname !== '/api/market') return;
    const action = url.searchParams.get('action');
    if (!['browse', 'discovery', 'listing', 'photo'].includes(action)) return;
    if (action === 'discovery' && (url.searchParams.get('test') === '1' || url.searchParams.get('sort') === 'personal')) return;
    event.respondWith(publicListing(request, action === 'photo'));
  });
}

async function publicListing(request, photo) {
  const cacheName = photo ? photosCache : listingsCache;
  let response;
  try {
    response = await fetch(request);
  } catch {
    if (request.cache === 'no-store') {
      return Response.json({ message: 'Vernieuwen is niet gelukt. Controleer je internetverbinding.' }, { status: 503 });
    }
    const cached = await caches.open(cacheName).then(cache => cache.match(request)).catch(() => undefined);
    const storedAt = Number(cached?.headers.get('x-baiseri-cached-at') ?? 0);
    if (!cached || Date.now() - storedAt > maxAge) {
      return Response.json({ message: 'Deze informatie is offline niet beschikbaar. Probeer opnieuw zodra je internet hebt.' }, { status: 503 });
    }
    return cached;
  }

  try {
    const cache = await caches.open(cacheName);
    if (response.ok && response.headers.get('x-baiseri-offline') === 'public') {
      const copy = response.clone();
      const headers = new Headers(copy.headers);
      headers.delete('content-encoding');
      headers.delete('content-length');
      headers.set('x-baiseri-cached-at', String(Date.now()));
      await cache.put(request, new Response(copy.body, { headers }));
      const entries = await cache.keys();
      await Promise.all(entries.slice(0, Math.max(0, entries.length - (photo ? 60 : 40)))
        .map(entry => cache.delete(entry)));
    } else if (response.status < 500) {
      await cache.delete(request);
    }
  } catch {
    // Storage restrictions should not block an online response.
  }
  return response;
}
