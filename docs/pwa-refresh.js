// K Hotel: приложение на главном экране всегда со свежей версией сайта.
// 1) Потянуть экран вниз — страница обновляется (в приложении на главном экране iPhone такого жеста нет).
// 2) Новая версия сайта подхватывается сама: при возвращении в приложение и раз в 5 минут
//    проверяем, изменилась ли страница, и тихо перезагружаем, если гость или сотрудник ничего не вводит.
//    Страница может запретить перезагрузку в важный момент: window.khCanReload = () => false.
(() => {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  // ── Автообновление ──
  const page = location.pathname;
  let base = null;
  const etag = async () => {
    try {
      const r = await fetch(page, { method: 'HEAD', cache: 'no-store' });
      return r.ok ? (r.headers.get('etag') || r.headers.get('last-modified')) : null;
    } catch (e) { return null; }
  };
  // человек сейчас листает, нажимает или печатает — не перезагружаем у него под рукой, ждём полминуты тишины
  let touched = 0;
  ['pointerdown', 'touchstart', 'wheel', 'keydown', 'scroll'].forEach(t => addEventListener(t, () => { touched = Date.now(); }, { passive: true, capture: true }));
  const busy = () => {
    if (Date.now() - touched < 30e3) return true;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    if (typeof window.khCanReload === 'function' && !window.khCanReload()) return true;
    return false;
  };
  let pending = false;
  async function check() {
    if (document.hidden) return;
    const now = await etag();
    if (!now) return;
    if (!base) { base = now; return; }
    if (now !== base) pending = true;
    if (pending && !busy()) location.reload();
  }
  etag().then(v => { base = v; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 5 * 60e3);
  setInterval(() => { if (pending && !document.hidden && !busy()) location.reload(); }, 10e3);

  // ── Потянуть вниз, чтобы обновить ──
  if (!standalone) return; // в браузере этот жест уже есть
  const css = document.createElement('style');
  css.textContent = `.ptr{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 6px);z-index:60;width:40px;height:40px;margin-left:-20px;border-radius:50%;
    background:#fff;box-shadow:0 4px 16px rgba(21,27,52,.18);display:grid;place-items:center;transform:translateY(-70px);opacity:0;pointer-events:none}
    .ptr svg{width:22px;height:22px;fill:none;stroke:#3360f2;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
    .ptr.go svg{animation:ptrspin .8s linear infinite}@keyframes ptrspin{to{transform:rotate(360deg)}}`;
  document.head.appendChild(css);
  const ind = document.createElement('div');
  ind.className = 'ptr';
  ind.innerHTML = '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';
  document.addEventListener('DOMContentLoaded', () => document.body.appendChild(ind));
  if (document.body) document.body.appendChild(ind);

  const NEED = 80; // сколько тянуть, точек экрана
  let y0 = null, dy = 0;
  const atTop = el => {
    if ((document.scrollingElement || document.documentElement).scrollTop > 0) return false;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight && n.scrollTop > 0) return false;
    }
    return true;
  };
  const show = d => {
    const k = Math.min(d / NEED, 1);
    ind.style.opacity = String(k);
    ind.style.transform = `translateY(${Math.min(d, NEED) - 60}px) rotate(${d * 3}deg)`;
  };
  document.addEventListener('touchstart', e => {
    const t = e.target;
    if (e.touches.length !== 1 || (t.closest && t.closest('.sheetbg,.scan,.driver,.sheet,.hk-sheet,.hk-ask,.cfe,.chat-win,input,textarea,select'))) { y0 = null; return; }
    y0 = atTop(t) ? e.touches[0].clientY : null; dy = 0;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (y0 === null) return;
    dy = (e.touches[0].clientY - y0) * 0.55; // «тугой» жест, как в iOS
    if (dy <= 0) { show(0); return; }
    show(dy);
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (y0 === null) return;
    y0 = null;
    if (dy >= NEED) {
      ind.classList.add('go'); ind.style.opacity = '1'; ind.style.transform = `translateY(${NEED - 60}px)`;
      setTimeout(() => location.reload(), 250);
    } else { ind.style.transition = 'transform .2s, opacity .2s'; show(0); setTimeout(() => { ind.style.transition = ''; }, 220); }
    dy = 0;
  });
})();
