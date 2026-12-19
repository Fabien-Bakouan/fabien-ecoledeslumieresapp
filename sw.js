/* Service worker de l'École des Lumières : reçoit les notifications et ouvre la bonne page.
   Pas de cache hors ligne : le site reste toujours à jour. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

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
