// Service worker K Hotel: делает страницы устанавливаемыми как приложение
// и показывает пуш-уведомления о новых заявках на телефоне сотрудника.
const VERSION = 'khotel-4';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Сеть всегда в приоритете, и мимо кэша браузера (GitHub Pages держит копию 10 минут):
// каждое открытие приложения сверяется с сайтом и сразу получает новую версию.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const fresh = req.mode === 'navigate'
    ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
    : fetch(req, { cache: 'no-cache' });
  e.respondWith(fresh.catch(() => caches.match(req)));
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
    // панель уже открыта: просим её перейти в нужный раздел (например, «Лента смены») и выводим вперёд
    for (const c of list) if (c.url.includes('staff.html') === toStaff && 'focus' in c) { c.postMessage({ khOpen: new URL(url).hash }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
