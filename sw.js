/* Service worker de l'École des Lumières : reçoit les notifications et ouvre la bonne page.
   Pas de cache pour les pages et le code : le site reste toujours à jour.
   Seules les PHOTOS stockées dans Supabase sont gardées sur le téléphone : leur nom de fichier est unique
   (une nouvelle photo = un nouveau nom), donc la copie gardée ne devient jamais fausse. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const IMG_CACHE = 'edl-photos-v1';
const IMG_MAX = 400;
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || r.headers.has('range') || r.destination !== 'image') return;
  const u = new URL(r.url);
  if (u.hostname !== 'goccsmugyxyygcpqhfhq.supabase.co' || !u.pathname.startsWith('/storage/v1/object/')) return;
  const key = u.origin + u.pathname.replace('/object/sign/', '/object/');
  e.respondWith((async () => {
    const cache = await caches.open(IMG_CACHE);
    const hit = await cache.match(key);
    if (hit) return hit;
    const res = await fetch(r.url, { mode: 'cors', credentials: 'omit' }).catch(() => null);
    if (!res) return fetch(r);
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.startsWith('image/') && +(res.headers.get('content-length') || 0) < 6e6) {
      await cache.put(key, res.clone()).catch(() => {});
      cache.keys().then((ks) => { for (let i = 0; i < ks.length - IMG_MAX; i++) cache.delete(ks[i]); }).catch(() => {});
    }
    return res;
  })());
});

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const title = d.title || 'École des Lumières';
  e.waitUntil(self.registration.showNotification(title, {
    body: d.body || '',
    icon: 'assets/logo-192.png',
    badge: 'assets/favicon-64.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || '#/accueil' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = new URL(self.registration.scope + (e.notification.data && e.notification.data.url || '#/accueil')).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); try { await w.navigate(target); } catch { w.postMessage({ type: 'go', url: target }); } return; }
    }
    await self.clients.openWindow(target);
  })());
});
