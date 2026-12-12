// Service worker K Hotel: делает страницы устанавливаемыми как приложение
// и показывает пуш-уведомления о новых заявках на телефоне сотрудника.
const VERSION = 'khotel-2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Сеть всегда в приоритете: страницы обновляются сразу, без старых копий.
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'K Hotel', body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'K Hotel · новая заявка', {
    body: d.body || '',
    tag: d.tag || 'khotel',
    renotify: true,
    requireInteraction: !!d.urgent,
    vibrate: d.urgent ? [300, 100, 300, 100, 300] : [200, 100, 200],
    icon: d.icon || 'icons/staff-192.png',
    badge: d.icon || 'icons/staff-192.png',
    data: { url: d.url || './staff.html' },
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data && e.notification.data.url || './staff.html', self.registration.scope).href;
  const toStaff = url.includes('staff.html');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    // панель для сотрудника, чат для гостя
    for (const c of list) if (c.url.includes('staff.html') === toStaff && 'focus' in c) return c.focus();
    return self.clients.openWindow(url);
  }));
});
