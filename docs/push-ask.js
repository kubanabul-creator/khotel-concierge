// Окно «Включите уведомления»: открывается само в начале смены у любого сотрудника, ни одно устройство которого не получает уведомлений
// (когда и сколько раз — shiftAsk в staff.html). cafe: true — тексты о заказах кафе, иначе о заявках; note — строка мелко под текстом.
// Заказ кафе приходит только ему (OWN_ONLY в staff.html): без уведомлений закрытая панель молчит, и заказ никто не услышит.
// Что показать, решает панель: kind() — 'ask' (можно включить кнопкой), 'ios' (iPhone, панель открыта в браузере),
// 'inapp' (браузер внутри Telegram или WhatsApp), 'denied' (запрещены в телефоне), 'remote' (владелец: включать нужно на телефоне кафе).
// enable() включает и возвращает { sent } или { denied }; для 'remote' — отправляет ссылку: { title } или { back } (передумал).
const css = `
dialog.pa{margin:auto auto 0;border:0;padding:26px 20px calc(env(safe-area-inset-bottom) + 18px);width:100%;max-width:440px;max-height:94dvh;overflow:auto;border-radius:34px 34px 0 0;background:#f2f2f7;color:#000;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Helvetica,Arial,sans-serif;text-align:center;animation:paup .32s cubic-bezier(.2,.9,.3,1)}
@media(min-width:641px){dialog.pa{margin:auto;border-radius:30px;padding-bottom:20px}}
@keyframes paup{from{transform:translateY(40px);opacity:0}}
dialog.pa::backdrop{background:rgba(0,0,0,.36)}
.pa .pi{width:64px;height:64px;margin:0 auto 14px;border-radius:16px;display:grid;place-items:center;color:#fff;background:#ff3b30}
.pa .pi.ok{background:#34c759}
.pa svg{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;width:22px;height:22px;flex:none}
.pa .pi svg{width:34px;height:34px}
.pa h2{font-size:24px;line-height:1.2;font-weight:700;letter-spacing:-.3px;margin:0 0 8px}
.pa p{font-size:16px;line-height:1.38;color:#3c3c43;margin:0 auto 18px;max-width:23em}
.pa ol{list-style:none;margin:0 0 18px;padding:0;background:#fff;border-radius:22px;text-align:left}
.pa li{display:grid;grid-template-columns:28px minmax(0,1fr) 24px;gap:12px;align-items:center;padding:13px 16px;position:relative}
.pa li+li::before{content:"";position:absolute;left:56px;right:16px;top:0;border-top:.5px solid rgba(60,60,67,.29)}
.pa li>i{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font:600 15px/1 inherit;font-style:normal;color:#fff;background:#007aff}
.pa li b{display:block;font-size:17px;line-height:1.28;font-weight:600}
.pa li span{display:block;font-size:14px;line-height:1.35;color:#6c6c70;margin-top:2px}
.pa li>svg{color:#007aff}
.pa button{display:block;width:100%;min-height:52px;border:0;border-radius:26px;font:600 17px/1.2 inherit;font-family:inherit;background:none;color:#007aff;cursor:pointer;touch-action:manipulation}
.pa button.go{background:#007aff;color:#fff}
.pa button:disabled{opacity:.5}
.pa .er{color:#d70015;font-size:15px;margin:-6px auto 14px}
.pa .er:empty{display:none}
.pa .nt{font-size:14px;line-height:1.35;color:#6c6c70;margin:-4px auto 14px}
@media(prefers-reduced-motion:reduce){dialog.pa{animation:none}}`;
const P = {
  bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
  ok: '<path d="M20 6 9 17l-5-5"/>', share: '<path d="M12 15V3"/><path d="m8 7 4-4 4 4"/><path d="M7 11H5v10h14V11h-2"/>',
  plus: '<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>', phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>', dots: '<path d="M5 12h.01M12 12h.01M19 12h.01"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', vol: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[k]}</svg>`;
const steps = list => `<ol>${list.map(([t, s, ic], i) => `<li><i>${i + 1}</i><div><b>${t}</b><span>${s}</span></div>${svg(ic)}</li>`).join('')}</ol>`;

export function pushAsk({ kind, enable, ios, android, onClose, cafe = false, note = '' }) {
  const k = kind();
  if (!['ask', 'ios', 'inapp', 'denied', 'remote'].includes(k) || document.querySelector('dialog.pa[open]')) return;
  if (!document.getElementById('paCss')) document.head.append(Object.assign(document.createElement('style'), { id: 'paCss', textContent: css }));
  const d = document.createElement('dialog'); d.className = 'pa';
  let gone = false;
  const shut = () => { if (gone) return; gone = true; if (d.open) d.close(); d.remove(); if (onClose) onClose(); };
  const why = cafe ? 'Заказы гостей приходят только вам. ' : 'Вы на смене. ', about = cafe ? 'заказах' : 'заявках';
  const draw = (icon, title, text, body, go, no) => {
    d.innerHTML = `<div class="pi${icon === 'ok' ? ' ok' : ''}">${svg(icon)}</div><h2>${title}</h2><p>${text}</p>${body}${note && icon !== 'ok' ? `<div class="nt">${note}</div>` : ''}<div class="er" role="alert"></div>${go ? `<button type="button" class="go" data-p="go">${go}</button>` : ''}${no ? `<button type="button" data-p="no">${no}</button>` : ''}`;
  };
  const denied = () => draw('bell', 'Уведомления запрещены', `Сейчас панели запрещено сообщать вам о ${about}. Разрешите это один раз.`, steps(ios
    ? [['Откройте «Настройки» iPhone', 'Раздел «Уведомления»', 'gear'], ['Найдите «K Персонал»', 'Он в общем списке приложений', 'phone'], ['Включите «Допуск уведомлений»', 'И «Звуки», чтобы было слышно', 'bell']]
    : [['Нажмите значок слева от адреса', 'Вверху браузера, рядом с адресом страницы', 'globe'], ['Откройте «Разрешения»', 'Включите «Уведомления»', 'gear'], ['Вернитесь и обновите страницу', 'Окно закроется само', 'bell']]), '', 'Понятно');
  if (k === 'ask') draw('bell', cafe ? 'Включите уведомления о заказах' : 'Включите уведомления', cafe ? why + 'Без уведомлений телефон молчит, когда панель закрыта.' : why + 'Без уведомлений вы не услышите просьбу гостя, когда панель закрыта.', '', 'Включить', 'Не сейчас');
  if (k === 'denied') denied();
  if (k === 'ios') draw('bell', 'Поставьте панель на экран «Домой»', why + `В браузере iPhone молчит о ${about}, в приложении сообщает со звуком.`, steps([
    ['Нажмите «Поделиться»', 'Внизу экрана. Если кнопки нет, сначала нажмите «•••»', 'share'],
    ['Выберите «На экран «Домой»»', 'Затем «Добавить»', 'plus'],
    ['Откройте «K Персонал» с экрана телефона', 'Войдите ещё раз и нажмите «Включить»', 'phone']]), '', 'Понятно');
  if (k === 'inapp') draw('bell', 'Откройте панель в браузере', why + `Внутри мессенджера телефон молчит о ${about}.`, steps([
    ['Нажмите «•••»', 'В углу экрана', 'dots'],
    [android ? 'Выберите «Открыть в Chrome»' : 'Выберите «Открыть в Safari»', 'Или «Открыть в браузере»', 'globe'],
    ['Войдите под своим логином', 'Дальше панель подскажет сама', 'phone']]), '', 'Понятно');
  const LINK = 'Отправить ссылку сотруднику';
  if (k === 'remote') draw('phone', 'Включите на телефоне кафе', 'Уведомления приходят на тот телефон, на котором их включили. Поэтому нажать кнопку должен сотрудник кафе у себя.', steps([
    ['Отправьте ему ссылку', 'Кнопка ниже: WhatsApp или сообщение', 'share'],
    ['Он входит под своим логином', 'На своём телефоне, не на вашем', 'phone'],
    ['И нажимает «Включить»', 'Панель сама подскажет, что делать', 'bell']]), LINK, 'Закрыть');
  d.onclick = async e => {
    const b = e.target.closest('button[data-p]'); if (!b) return;
    if (b.dataset.p === 'no') return shut();
    const was = b.textContent; b.disabled = true; if (k !== 'remote') b.textContent = 'Включаем…';
    try {
      const r = await enable();
      if (r.back) { b.disabled = false; return; }
      if (r.denied) return denied();
      if (k === 'remote') { b.disabled = false; b.textContent = r.title; setTimeout(() => { b.textContent = was; }, 2500); return; }
      draw('ok', r.sent ? (cafe ? 'Готово, заказы придут со звуком' : 'Готово, заявки придут со звуком') : 'Уведомления включены', r.sent ? 'На этот телефон сейчас пришло пробное уведомление.' : 'Но пробное уведомление не дошло. Сообщите об этом владельцу.', steps([
        ['Звука не было?', 'Выключите беззвучный режим и прибавьте громкость', 'vol'],
        ...(ios ? [['Проверьте настройки iPhone', '«Уведомления» → «K Персонал» → «Звуки»', 'gear']] : [])]), '', 'Готово');
    } catch (err) {
      b.disabled = false; b.textContent = was;
      d.querySelector('.er').textContent = 'Не получилось: ' + (err.message || err);
    }
  };
  d.addEventListener('close', shut); // закрыли кнопкой «назад» или Esc
  document.body.append(d); d.showModal();
}
