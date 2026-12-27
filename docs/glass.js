// «Стекло» гостевой: ставит класс html.glass и следит за высотой плавающих шапки и низа,
// чтобы переписка не пряталась под ними. Где браузер так не умеет, страница остаётся прежней.
// Выключить стекло целиком: убрать из index.html подключение glass.css и glass.js.
(() => {
  if (!window.ResizeObserver || !window.CSS || !(CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)'))) return;
  const root = document.documentElement, head = document.querySelector('header'), foot = document.querySelector('footer'), chat = document.querySelector('#chat');
  if (!head || !foot || !chat) return;
  root.classList.add('glass');
  // без этого iPhone не показывает нажатие у ссылок-кнопок («Позвонить»)
  document.addEventListener('touchstart', () => {}, { passive: true });
  const theme = document.querySelector('meta[name="theme-color"]');
  if (theme) theme.content = '#dbe4fb';
  const fit = () => {
    if (!foot.isConnected) return; // экран «Отсканируйте QR» заменяет страницу целиком
    const atEnd = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 40;
    // offsetTop учитывает вырез экрана: в приложении с главного экрана шапка стоит ниже
    const h = head.offsetTop + head.offsetHeight, pin = document.querySelector('.adpin');
    root.style.setProperty('--head', h + 'px');
    // под шапкой закреплена реклама (ads.js): лента начинается ниже неё
    root.style.setProperty('--top', (pin && pin.offsetHeight ? pin.offsetTop + pin.offsetHeight : h) + 'px');
    root.style.setProperty('--bot', (foot.offsetHeight ? document.body.clientHeight - foot.offsetTop : 0) + 'px');
    if (atEnd) chat.scrollTop = chat.scrollHeight;
  };
  const ro = new ResizeObserver(fit);
  [head, foot, document.body].forEach(el => ro.observe(el, { box: 'border-box' }));
  addEventListener('load', fit);
  window.glassFit = el => { ro.observe(el, { box: 'border-box' }); fit(); };
})();
