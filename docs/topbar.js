// Полоса с часами вверху приложения на iPhone. Рисовать под ней веб-приложению нельзя (iOS 26.1+), но её цвет задаёт страница.
// Держим его таким же, как верх экрана: белая шапка, затемнение под меню или окном, цвет «звонка». Иначе сверху торчит белая плашка.
// Цвет iPhone берёт либо из theme-color, либо из полоски, прижатой к верху страницы, поэтому меняем оба.
(() => {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const bar = document.createElement('div');
  bar.setAttribute('aria-hidden', 'true');
  bar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:6px;z-index:96;pointer-events:none;display:none';
  document.body.append(bar);
  const rgba = s => { const m = (s.match(/[\d.]+/g) || []).map(Number); return m.length < 3 ? [0, 0, 0, 0] : [m[0], m[1], m[2], m[3] ?? 1]; };
  const over = (c, s) => { const t = rgba(s); return c.map((v, i) => v * (1 - t[3]) + t[i] * t[3]); };
  const bg = (el, pseudo) => getComputedStyle(el, pseudo).backgroundColor;
  const seen = el => el && el.getClientRects().length > 0;
  let last = '', timers = [];
  function draw() {
    const side = document.querySelector('#side'), phone = innerWidth < 1000;
    let c = [255, 255, 255], layer = false;
    if (!seen(side) || !phone) c = over(c, bg(document.body));
    if (phone) for (const el of document.querySelectorAll('.side.open .side-bg,.hk-sheet,.hk-ask')) if (seen(el)) { c = over(c, bg(el)); layer = true; }
    const dlgs = [...document.querySelectorAll('dialog[open]')];
    for (const d of dlgs) c = over(c, bg(d, '::backdrop'));
    const ring = document.querySelector('.ring:not(.mini)');
    if (seen(ring)) { c = ring.classList.contains('urg') ? [156, 31, 43] : [36, 64, 127]; layer = true; } // верх градиента из ring.js
    const hex = '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    bar.style.display = layer && !dlgs.length ? 'block' : 'none'; // окно <dialog> затемняет и саму полоску
    if (hex === last) return;
    last = hex; bar.style.background = hex; meta.content = hex;
  }
  // затемнение под окнами появляется плавно (press.js, 0,3 с): идём за ним до конца
  const plan = () => { timers.forEach(clearTimeout); timers = [0, 100, 200, 350, 600, 1200].map(ms => setTimeout(draw, ms)); };
  new MutationObserver(plan).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class', 'open'], childList: true });
  addEventListener('resize', plan);
  // телефон занят и затемнение запоздало: последний цвет снимаем, когда оно точно закончилось
  document.addEventListener('animationend', e => { if (e.animationName === 'p3fade') draw(); }, true);
  draw();
})();
