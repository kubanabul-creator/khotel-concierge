// Service worker K Hotel: делает страницы устанавливаемыми как приложение
// и показывает пуш-уведомления о новых заявках на телефоне сотрудника.
const VERSION = 'khotel-5';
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

// Без звука — на устройствах владельца (его решение 26.12.2026). Метку «quiet» ставит и снимает сама панель (quietSync в staff.html):
// владелец вошёл — без звука, вошёл другой сотрудник — со звуком. Не прочиталась за секунду — показываем как обычно, со звуком.
const isQuiet = async () => {
  try {
    return await Promise.race([
      caches.open('kh-set').then(c => c.match('quiet')).then(r => !!r),
      new Promise(r => setTimeout(() => r(false), 1000)),
    ]);
  } catch (e) { return false; }
};

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { title: 'K Hotel', body: e.data && e.data.text() }; }
  const url = d.url || './staff.html';
  // уведомления гостевой страницы метка владельца не касается
  e.waitUntil((url.includes('staff.html') ? isQuiet() : Promise.resolve(false)).then(quiet => self.registration.showNotification(d.title || 'K Hotel · новая заявка', {
    body: d.body || '',
    tag: d.tag || 'khotel',
    renotify: true,
    requireInteraction: !!d.urgent,
    // беззвучному вибрация запрещена: вместе с silent браузер откажется показать уведомление
    ...(quiet ? { silent: true } : { vibrate: d.urgent ? [300, 100, 300, 100, 300] : [200, 100, 200] }),
    icon: d.icon || 'icons/staff-192.png',
    badge: d.icon || 'icons/staff-192.png',
    data: { url },
  })));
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
