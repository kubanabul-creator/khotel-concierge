// Вкладка «Кафе» в панели персонала: отчёт по заказам гостей в кафе при отеле.
// «Заказы и отчёт» видят те, кому владелец дал раздел «Кафе» в доступах; «Меню» видят все сотрудники.
// Данные: таблица cafe_orders (сервер пишет её при заказе) + статус заявки из tickets.
// Заказы приходят только службе «Кафе» (решение владельца 26.12.2026). Владелец видит их здесь, а сверху — доходят ли до кафе уведомления;
// сотрудник кафе там же включает их кнопкой, а в списке заказов принимает и закрывает заказы.
// «Архив» — все прошлые дни. Ничего переносить не нужно: в полночь день сам становится прошлым (roll), незакрытые заказы остаются на «Сегодня».
// Оформление в стиле iOS: сегменты, «пилюля» с датами и календарь-попап, как в приложении «Календарь».
// Подраздел «Меню» (все сотрудники): всё меню кафе с ценами, вариантами, гарнирами и переводами названий.
// Кнопка «Изменить» в «Меню» — у тех, кому владелец дал «Меняет меню кафе и фото блюд» (редактор — cafe-edit.js).
// «Часы приёма заказов» (settings.cafe_hours): «с» и «до» или «Круглосуточно» задают владелец и те, у кого право «Меняет часы приёма заказов»,
// остальные видят строку с часами. Записывает функция базы cafe_hours_save.
import { initCafeEdit, PHOTOS } from './cafe-edit.js';
export function initCafe({ sb, esc, root, canReport = () => true, isOwner = () => false, canEdit = () => false, canHours = () => false, toast, ask, translate, push = null, act = null }) {
  const P = { // линейные иконки (Lucide)
    cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M3 10h18M8 2v4M16 2v4"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
    cash: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    trend: '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    phone: '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    box: '<rect x="2" y="4" width="20" height="5" rx="2"/><path d="M4 9v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9"/><path d="M10 13h4"/>',
    cam: '<path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/>',
    bell: '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    door: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
    cup: '<path d="M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
    book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 16V11M12 16V7M17 16v-3"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
    bowl: '<path d="M7 21h10"/><path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1"/>',
    soup: '<path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M7 21h10"/><path d="M19.5 12 22 6"/><path d="M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62"/><path d="M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62"/><path d="M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62"/>',
    burger: '<path d="M4 11a8 8 0 0 1 16 0Z"/><path d="M3 15h18"/><path d="M5 19h14a1 1 0 0 0 1-1v-1H4v1a1 1 0 0 0 1 1Z"/>',
    fork: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3M12 8v3M17 8v3"/><path d="M7 4h.01M12 4h.01M17 4h.01"/>',
    mug: '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v3M10 2v3M14 2v3"/>',
    glass: '<path d="M5 3h14l-1.6 17.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8Z"/><path d="M5.7 10h12.6"/>',
  };
  // иконка и цвет раздела меню
  const COL = { orange: ['#ff8a00', '#ffae45'], green: ['#21b05f', '#3ad07a'], teal: ['#12a8b8', '#4fd6d0'], red: ['#ff3b30', '#ff6b63'], blue: ['#1f6bff', '#4f8cff'], pink: ['#ff3d7f', '#ff7aa8'], brown: ['#a2733f', '#c49a6c'], violet: ['#7b5cf5', '#a07bff'] };
  const SHORT = { mains: 'Горячее', coffee: 'Кофе', sandwiches: 'Сэндвичи', lemonades: 'Лимонады', breakfast: 'Завтраки' }; // короткие подписи плиток на телефоне
  const SEC = { breakfast: ['sun', 'orange'], salads: ['leaf', 'green'], bowls: ['bowl', 'teal'], soups: ['soup', 'red'], sandwiches: ['burger', 'orange'], mains: ['fork', 'blue'], desserts: ['cake', 'pink'], coffee: ['cup', 'brown'], tea: ['mug', 'green'], lemonades: ['glass', 'violet'] };
  const I = (n, c = '') => `<svg class="cf-i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
  const MON = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MON_G = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const CUR = { USD: '$', RUB: '₽', CNY: '¥', KGS: 'сом' };
  const ST = { new: ['Ждёт', 'new'], accepted: ['Принят', 'accepted'], done: ['Выполнен', 'done'], cancelled: ['Отменён', 'off'] };
  const som = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' сом';
  const day0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const same = (a, b) => a && b && a.getTime() === b.getTime();
  const dm = d => `${d.getDate()} ${MON_G[d.getMonth()]}`;
  const hm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c;

  let today = day0(new Date());
  let mode = 'today', from = today, to = today, roomQ = '', showTest = false;
  let cal = { open: false, month: new Date(today.getFullYear(), today.getMonth(), 1), a: null, b: null };

  const css = document.createElement('style');
  css.textContent = `
  #tab-cafe{--ios:#007aff;--ios-red:#ff3b30;font-feature-settings:"tnum"}
  .cf-i{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
  .cf-pillbtn{position:relative;display:inline-flex;align-items:center;gap:7px;background:#eeeef0;border:0;border-radius:9px;padding:7px 12px;font:inherit;font-size:15px;font-weight:600;color:var(--ios);cursor:pointer}
  .cf-pillbtn .cf-i{width:16px;height:16px}
  .cf-calwrap{position:relative}
  .cf-cal{position:absolute;top:calc(100% + 8px);left:0;z-index:30;width:320px;background:rgba(255,255,255,.96);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.08);padding:14px 14px 12px;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",Helvetica,Arial,sans-serif}
  .cf-cal .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
  .cf-cal .hd b{font-size:17px;font-weight:600;color:#1c1c1e}
  .cf-cal .hd b span{color:var(--ios)}
  .cf-cal .nav{display:flex;gap:6px}
  .cf-cal .nav button{border:0;background:transparent;color:var(--ios);width:30px;height:30px;border-radius:50%;cursor:pointer;display:grid;place-items:center}
  .cf-cal .nav button:hover{background:#f2f2f7}
  .cf-cal .wd,.cf-cal .gd{display:grid;grid-template-columns:repeat(7,1fr)}
  .cf-cal .wd span{font-size:11.5px;font-weight:600;color:#8e8e93;text-align:center;text-transform:uppercase;padding:4px 0 6px}
  .cf-cal .gd button{position:relative;border:0;background:transparent;height:40px;font:inherit;font-size:17px;color:#1c1c1e;cursor:pointer;display:grid;place-items:center;padding:0}
  .cf-cal .gd button i{position:relative;z-index:1;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-style:normal}
  .cf-cal .gd button:hover i{background:#f2f2f7}
  .cf-cal .gd button.out{color:#c7c7cc}
  .cf-cal .gd button.fut{color:#c7c7cc;cursor:default}
  .cf-cal .gd button.td i{color:var(--ios-red);font-weight:600}
  .cf-cal .gd button.in::before{content:"";position:absolute;inset:2px 0;background:rgba(0,122,255,.12)}
  .cf-cal .gd button.s::before{left:50%}.cf-cal .gd button.e::before{right:50%}
  .cf-cal .gd button.s.e::before{display:none}
  .cf-cal .gd button.s i,.cf-cal .gd button.e i{background:var(--ios)!important;color:#fff!important;font-weight:600}
  .cf-cal .ft{display:flex;align-items:center;justify-content:space-between;margin-top:10px;padding-top:10px;border-top:.5px solid #e5e5ea}
  .cf-cal .ft small{color:#8e8e93;font-size:13px}
  .cf-cal .ft button{border:0;background:var(--ios);color:#fff;border-radius:10px;padding:8px 16px;font:inherit;font-size:15px;font-weight:600;cursor:pointer}
  .cf-cal .ft button:disabled{opacity:.4}
  .cf-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:16px}
  .cf-kpi{background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:16px;display:flex;flex-direction:column;gap:10px}
  .cf-kpi .top{display:flex;align-items:center;gap:10px;color:#8e8e93;font-size:14px;font-weight:600}
  .cf-ic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;color:#fff;flex:none}
  .cf-ic .cf-i{width:19px;height:19px}
  .cf-ic.blue{background:linear-gradient(160deg,#4f8cff,#1f6bff)}.cf-ic.green{background:linear-gradient(160deg,#3ad07a,#21b05f)}
  .cf-ic.violet{background:linear-gradient(160deg,#a07bff,#7b5cf5)}.cf-ic.orange{background:linear-gradient(160deg,#ffae45,#ff8a00)}.cf-ic.red{background:linear-gradient(160deg,#ff6b63,#ff3b30)}
  .cf-kpi .v{font-size:26px;font-weight:800;letter-spacing:-.02em;line-height:1.1;color:var(--ink)}
  .cf-kpi small{color:#8e8e93;font-size:13px}
  .cf-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
  .cf-card{background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:18px;min-width:0}
  .cf-card.wide{grid-column:1/-1}
  .cf-card h2{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:700;margin-bottom:12px}
  .cf-card h2 .cf-ic{width:28px;height:28px;border-radius:8px}.cf-card h2 .cf-ic .cf-i{width:16px;height:16px}
  .cf-card h2 small{margin-left:auto;color:#8e8e93;font-size:13px;font-weight:500}
  .cf-day{font-size:12.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#8e8e93;padding:14px 4px 6px}
  .cf-day:first-child{padding-top:0}
  .cf-ord{display:grid;grid-template-columns:auto 58px minmax(0,1fr) auto;gap:14px;align-items:start;padding:12px 10px;border-radius:14px}
  .cf-ord:nth-child(even){background:#f6f7fa}
  .cf-ord .tm{font-size:15px;font-weight:600;color:#8e8e93;padding-top:6px;min-width:44px}
  .cf-room{background:var(--blue-s);color:var(--blue);border-radius:12px;padding:6px 0;text-align:center;font-weight:800;font-size:17px;line-height:1.1}
  .cf-room small{display:block;font-size:10.5px;font-weight:600;opacity:.75;text-transform:uppercase;letter-spacing:.04em}
  .cf-items{display:flex;flex-wrap:wrap;gap:6px}
  .cf-chip{display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:5px 9px;font-size:14.5px;line-height:1.3}
  .cf-chip b{color:var(--blue);font-weight:800}
  .cf-note{margin-top:6px;font-size:13.5px;color:#8e8e93}
  .cf-note b{display:block;font-size:15px;line-height:1.35;color:#b25000;font-weight:600}
  .cf-sum{text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
  .cf-sum b{font-size:17px;font-weight:800;white-space:nowrap}
  .cf-sum small{font-size:12.5px;color:#8e8e93;white-space:nowrap}
  .cf-st{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;border-radius:99px;padding:3px 10px;white-space:nowrap}
  .cf-st::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
  .cf-st.new{color:#ff8a00;background:#fff4e5}.cf-st.accepted{color:var(--ios);background:#e5f0ff}.cf-st.done{color:#21a35a;background:#e6f7ee}.cf-st.off{color:#8e8e93;background:#f2f2f7}
  .cf-bars{display:flex;flex-direction:column;gap:10px}
  .cf-bar .t{display:flex;justify-content:space-between;gap:10px;font-size:14.5px;margin-bottom:5px}
  .cf-bar .t span:last-child{color:#8e8e93;white-space:nowrap}
  .cf-bar .tr{height:8px;border-radius:99px;background:#f0f1f5;overflow:hidden}
  .cf-bar .tr i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#4f8cff,#1f6bff)}
  .cf-rooms{display:flex;flex-direction:column}
  .cf-rr{display:grid;grid-template-columns:58px 1fr auto;gap:12px;align-items:center;padding:9px 4px;border-top:.5px solid #e5e5ea}
  .cf-rr:first-child{border-top:0}
  .cf-rr span{color:#8e8e93;font-size:14px}.cf-rr b{font-size:15.5px;white-space:nowrap}
  .cf-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:34px 10px;color:#8e8e93;text-align:center}
  .cf-empty .cf-ic{width:52px;height:52px;border-radius:16px}.cf-empty .cf-ic .cf-i{width:26px;height:26px}
  .cf-ic.teal{background:linear-gradient(160deg,#4fd6d0,#12a8b8)}.cf-ic.pink{background:linear-gradient(160deg,#ff7aa8,#ff3d7f)}.cf-ic.brown{background:linear-gradient(160deg,#c49a6c,#a2733f)}
  .cf-views{display:flex;justify-content:center;margin-bottom:14px}
  .cf-views .seg{padding:3px;border-radius:12px}
  .cf-views .seg button{display:inline-flex;align-items:center;gap:7px;font-size:15px;padding:8px 22px;border-radius:9px}
  .cf-views .seg button .cf-i{width:17px;height:17px}
  .cf-mhead{display:flex;align-items:center;gap:16px;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:18px 20px;margin-bottom:14px}
  .cf-mhead .cf-ic{width:52px;height:52px;border-radius:15px}.cf-mhead .cf-ic .cf-i{width:27px;height:27px}
  .cf-mhead h1{font-size:22px;font-weight:800;letter-spacing:-.01em;margin:0 0 3px}
  .cf-mhead p{margin:0;color:#8e8e93;font-size:14.5px;line-height:1.4}
  .cf-mhead .cnt{margin-left:auto;text-align:right;color:#8e8e93;font-size:13.5px;white-space:nowrap}
  .cf-mhead .cnt b{display:block;color:var(--ink);font-size:20px;font-weight:800}
  #tab-cafe [hidden]{display:none!important}
  /* Меню как на сайтах ресторанов: плитки разделов → раскрывающиеся разделы → строки «название ····· цена» */
  .cf-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-bottom:16px}
  .cf-tile{--c:#1f6bff;--c2:#4f8cff;display:flex;flex-direction:column;align-items:flex-start;gap:12px;border:1px solid var(--line);background:var(--panel);border-radius:20px;padding:16px;font:inherit;text-align:left;color:var(--ink);cursor:pointer;box-shadow:var(--shadow);transition:background .18s,color .18s,transform .18s,box-shadow .18s,border-color .18s}
  .cf-tile .ti{width:52px;height:52px;border-radius:15px;display:grid;place-items:center;color:#fff;background:linear-gradient(160deg,var(--c2),var(--c));transition:background .18s}
  .cf-tile .ti .cf-i{width:28px;height:28px;stroke-width:1.9}
  .cf-tile b{font-size:16px;font-weight:700;line-height:1.2}
  .cf-tile small{display:block;margin-top:3px;font-size:13px;color:#8e8e93;transition:color .18s}
  .cf-tile:hover,.cf-tile:focus-visible{background:linear-gradient(160deg,var(--c2),var(--c));border-color:transparent;color:#fff;transform:translateY(-3px);box-shadow:0 12px 26px -8px var(--c);outline:0}
  .cf-tile:hover .ti,.cf-tile:focus-visible .ti{background:rgba(255,255,255,.22)}
  .cf-tile:hover small,.cf-tile:focus-visible small{color:rgba(255,255,255,.85)}
  .cf-tile.on{border-color:var(--c);box-shadow:0 0 0 1px var(--c),var(--shadow)}
  .cf-tile:active{transform:scale(.97)}
  .cf-tile b.s{display:none}
  .cf-acts{display:flex;justify-content:flex-end;gap:6px;margin:-4px 2px 10px}
  .cf-acts button{border:0;background:transparent;color:var(--ios);font:inherit;font-size:14.5px;font-weight:600;padding:6px 8px;border-radius:8px;cursor:pointer}
  .cf-acts button:hover{background:#e9effd}
  .cf-acc{display:flex;flex-direction:column;gap:12px}
  .cf-msec{--c:#1f6bff;--c2:#4f8cff;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);overflow:hidden;scroll-margin-top:16px}
  .cf-sh{width:100%;display:grid;grid-template-columns:48px minmax(0,1fr) auto 30px;gap:14px;align-items:center;border:0;background:transparent;font:inherit;text-align:left;color:var(--ink);padding:14px 16px;cursor:pointer;transition:background .15s}
  .cf-sh:hover{background:#f7f8fb}
  .cf-sh .ti{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;color:#fff;background:linear-gradient(160deg,var(--c2),var(--c))}
  .cf-sh .ti .cf-i{width:26px;height:26px;stroke-width:1.9}
  .cf-sh b{display:block;font-size:19px;font-weight:800;letter-spacing:-.01em}
  .cf-sh small{display:block;margin-top:2px;font-size:13.5px;color:#8e8e93}
  .cf-sh .rg{font-size:14.5px;font-weight:600;color:#3a3a3c;white-space:nowrap}
  .cf-sh .ch{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:#f2f2f7;color:#8e8e93;transition:transform .25s,background .15s,color .15s}
  .cf-sh .ch .cf-i{width:16px;height:16px;stroke-width:2.5}
  .cf-msec.open .cf-sh .ch{transform:rotate(90deg);background:var(--c);color:#fff}
  .cf-sb{display:grid;grid-template-rows:0fr;transition:grid-template-rows .28s ease}
  .cf-msec.open .cf-sb{grid-template-rows:1fr}
  .cf-sb>div{overflow:hidden;min-height:0}
  .cf-sb .in{padding:2px 20px 10px 78px;border-top:.5px solid #e5e5ea}
  .cf-mi{display:grid;grid-template-columns:auto minmax(24px,1fr) auto;column-gap:10px;align-items:baseline;padding:13px 0;border-top:.5px solid #eef0f4}
  .cf-mi:first-child{border-top:0}
  .cf-mi .nm{font-size:16.5px;font-weight:600;line-height:1.3;color:var(--ink);max-width:560px}
  .cf-mi .ld{border-bottom:2px dotted #d1d1d6;transform:translateY(-4px)}
  .cf-mi .tr,.cf-mi .ds,.cf-mi .ops{grid-column:1/-1}
  .cf-mi .tr{margin-top:3px;font-size:13px;color:#8e8e93;line-height:1.35}
  .cf-mi .ds{margin-top:4px;font-size:14px;color:#3a3a3c;line-height:1.4}
  .cf-mi .ops{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  .cf-op{display:inline-flex;align-items:center;gap:6px;background:#f2f2f7;border-radius:8px;padding:4px 9px;font-size:13.5px;color:#3a3a3c}
  .cf-op b{font-weight:700;color:var(--ink)}
  .cf-op.lbl{background:transparent;padding-left:0;color:#8e8e93}
  .cf-mi .pr{text-align:right;white-space:nowrap;font-size:17px;font-weight:800;color:var(--ink)}
  .cf-mi .pr small{display:block;text-align:right;font-size:12.5px;font-weight:500;color:#8e8e93;margin-top:2px}
  .cf-mfoot{display:flex;gap:10px;align-items:flex-start;color:#8e8e93;font-size:13.5px;line-height:1.45;padding:4px 6px 10px}
  .cf-mfoot .cf-i{width:16px;height:16px;margin-top:2px}
  .cf-edit{margin-left:auto;border:0;background:transparent;color:var(--ios);font:inherit;font-size:17px;font-weight:600;min-height:40px;padding:0 6px;cursor:pointer}
  .cf-mi.ed{cursor:pointer;margin:0 -8px;padding-left:8px;padding-right:8px;border-radius:10px}
  .cf-mi.ed:hover,.cf-mi.ed:focus-visible{background:#f2f2f7;outline:0}
  .cf-mi.ed .pr::after{content:"›";color:#c7c7cc;font-weight:600;font-size:22px;line-height:1;margin-left:10px}
  .cf-mi.off .nm,.cf-mi.off .pr{color:#8e8e93}
  .cf-badge{display:inline-block;margin-left:8px;background:#ffe5e3;color:#c01c12;border-radius:6px;padding:1px 7px;font-size:12px;font-weight:700;vertical-align:2px;white-space:nowrap}
  .cf-add{display:flex;align-items:center;gap:8px;width:100%;min-height:48px;border:0;border-top:.5px solid #eef0f4;background:transparent;color:var(--ios);font:inherit;font-size:16px;font-weight:600;text-align:left;cursor:pointer;padding:0}
  #cfRepV{display:flex;flex-direction:column}
  .cf-list{display:flex;flex-direction:column;gap:14px;margin-bottom:14px}
  .cf-list.after,.cf-list.after~.cf-grid{order:1}
  #tab-cafe .cf-who,#tab-cafe .cf-hours,#tab-cafe .cf-views{margin-bottom:0}
  @media(max-width:560px){#tab-cafe{gap:16px}.cf-ord .cf-room small{font-size:9px;letter-spacing:0}.cf-ord .cf-sum{flex-wrap:wrap}.cf-ord .cf-sum .cu{order:1;flex:1 1 100%;text-align:left}}
  .cf-tools{display:flex;gap:10px;margin:0 0 14px}
  .cf-tools button,.cf-who button,.cf-go button{border:0;border-radius:14px;background:#e5f0ff;color:var(--ios);font:inherit;font-size:16px;font-weight:600;min-height:46px;padding:0 16px;cursor:pointer;touch-action:manipulation}
  .cf-tools button{flex:1}
  .cf-tools button.pri,.cf-who button.pri,.cf-go button{background:var(--ios);color:#fff}
  .cf-who button{margin-top:10px;width:100%;max-width:340px}
  .cf-who button:disabled,.cf-go button:disabled{opacity:.5}
  .cf-go button{width:100%;margin-top:4px}.cf-go button.ok{background:#249a48}
  .cf-go{grid-column:1/-1}
  .cf-ord .tmm{display:none}
  .cf-ord.late{background:#fff4e5}
  .cf-mi.wp{grid-template-columns:64px auto minmax(12px,1fr) auto;column-gap:12px}
  .cf-mi.wp>.ph{grid-column:1;grid-row:1/span 4;align-self:start;width:64px;height:64px;border-radius:14px;object-fit:cover;background:#f2f2f7;display:grid;place-items:center;color:#aeaeb2}
  .cf-mi.wp>.ph.no{border:1px dashed #c7c7cc}
  .cf-mi.wp .tr,.cf-mi.wp .ds,.cf-mi.wp .ops{grid-column:2/-1}
  .cf-amon{font-size:20px;font-weight:700;letter-spacing:-.01em;color:var(--ink);margin:22px 4px 10px}
  .cf-amon:first-child{margin-top:6px}
  .cf-agrp{background:var(--panel);border-radius:20px;box-shadow:var(--shadow);overflow:hidden}
  .cf-aday{border-top:.5px solid #e5e5ea}.cf-aday:first-child{border-top:0}
  .cf-aday>button{display:grid;grid-template-columns:minmax(0,1fr) auto 20px;gap:10px;align-items:center;width:100%;min-height:62px;border:0;background:none;font:inherit;color:var(--ink);text-align:left;padding:10px 14px 10px 16px;cursor:pointer}
  .cf-aday b{display:block;font-size:17px;font-weight:600;line-height:1.25}
  .cf-aday small{display:block;font-size:14px;color:#8e8e93;margin-top:2px}
  .cf-aday .s{font-size:17px;font-weight:700;white-space:nowrap}
  .cf-aday .cf-i{color:#c7c7cc;transition:transform .2s}
  .cf-aday.open .cf-i{transform:rotate(90deg)}
  .cf-aday .in{padding:0 8px 10px}
  .cf-more{display:block;margin:16px auto 4px;border:0;background:none;color:var(--ios);font:inherit;font-size:17px;font-weight:600;min-height:44px;padding:0 16px;cursor:pointer}
  mark.cf-hl{background:#fff2a8;color:inherit;border-radius:3px;padding:0 1px}
  .cf-hours{display:flex;flex-wrap:wrap;align-items:center;gap:10px 12px;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:12px 14px;margin-bottom:14px;font-size:15px}
  .cf-hours>b{display:flex;flex:1 1 100%;align-items:center;gap:8px;font-weight:700}
  .cf-hours>b .cf-i{color:var(--ios)}
  .cf-hours label{display:inline-flex;align-items:center;gap:8px;color:#8e8e93;font-weight:600}
  .cf-hours input[type=time]{border:0;border-radius:9px;background:#eeeef0;color:var(--ios);font:inherit;font-size:16px;font-weight:600;padding:7px 10px;min-height:38px;min-width:104px}
  .cf-hours .orig{flex:1 1 220px}
  .cf-hours.ro{color:var(--ink);font-weight:600}
  .cf-hours.ro .cf-i{color:var(--ios)}
  .cf-hed{margin-left:auto;border:0;background:none;color:var(--ios);font:inherit;font-size:16px;font-weight:600;min-height:40px;padding:0 4px;cursor:pointer}
  .cf-who{display:flex;align-items:flex-start;gap:12px;background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:14px;margin-bottom:14px;font-size:15px;line-height:1.4;color:#6b6b70}
  .cf-who b{display:block;font-size:16px;color:var(--ink);margin-bottom:2px}
  .cf-who .cf-ic{flex:none}
  @media(max-width:560px){.cf-views .seg{width:100%;display:flex}.cf-views .seg button{flex:1;justify-content:center;padding:8px 6px;font-size:14px}.cf-mhead{padding:14px}.cf-mhead .cf-ic{width:42px;height:42px;border-radius:12px}.cf-mhead h1{font-size:18px}.cf-mhead .cnt{display:none}.cf-tiles{display:flex;overflow-x:auto;scrollbar-width:none;gap:10px;margin:0 -16px 12px;padding:2px 16px 8px}.cf-tiles::-webkit-scrollbar{display:none}.cf-tile{flex:none;width:96px;align-items:center;text-align:center;gap:8px;padding:12px 6px;border-radius:18px}.cf-tile .ti{width:46px;height:46px;border-radius:13px}.cf-tile .ti .cf-i{width:25px;height:25px}.cf-tile b{font-size:13.5px;white-space:nowrap}.cf-tile b.f{display:none}.cf-tile b.s{display:block}.cf-tiles{align-items:flex-start}.cf-tile small{font-size:12px}.cf-tile:hover{transform:none}.cf-sh{grid-template-columns:42px minmax(0,1fr) 28px;gap:12px;padding:12px}.cf-sh .ti{width:42px;height:42px;border-radius:12px}.cf-sh .ti .cf-i{width:23px;height:23px}.cf-sh b{font-size:17px}.cf-sh .rg{display:none}.cf-sb .in{padding:2px 14px 8px}.cf-mi .nm{font-size:15.5px}.cf-mi .pr{font-size:16px}#tab-cafe #cfMenuQ{width:100%}}
  @media(max-width:1000px){.cf-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.cf-grid{grid-template-columns:1fr}}
  @media(max-width:560px){.cf-kpi .v{font-size:21px;white-space:nowrap}.cf-kpi{padding:14px}#cfSeg{display:flex;width:100%;overflow-x:auto;scrollbar-width:none}#cfSeg::-webkit-scrollbar{display:none}#cfSeg button{flex:none;padding:7px 11px;font-size:13.5px}#tab-cafe .search{flex:1 1 130px;min-width:130px}#tab-cafe .search input{width:100%}.cf-ord{grid-template-columns:52px minmax(0,1fr);}.cf-ord .tm{display:none}.cf-ord .tmm{display:inline}.cf-sum{grid-column:2;flex-direction:row;align-items:center;justify-content:space-between}.cf-cal{width:min(320px,calc(100vw - 40px))}}
  `;
  document.head.appendChild(css);

  root.innerHTML = `
    <div class="cf-who" id="cfWho" hidden></div>
    <div class="cf-hours" id="cfHours" hidden></div>
    <div class="cf-views" id="cfViewsWrap"><div class="seg" id="cfViews"><button data-v="rep">${I('receipt')}Заказы</button><button data-v="arc">${I('box')}Архив</button><button data-v="menu">${I('book')}Меню</button></div></div>
    <div id="cfMenuV" hidden>
      <div class="ios-bar">
        <label class="search" style="flex:1;min-width:200px">${I('search')}<input id="cfMenuQ" placeholder="Найти блюдо или напиток" autocomplete="off" style="width:100%"></label>
        <div class="seg" id="cfCur"><button data-c="KGS" class="on">сом</button><button data-c="USD">$</button><button data-c="RUB">₽</button><button data-c="CNY">¥</button></div>
        <label class="sw"><input type="checkbox" id="cfTr" checked><i></i>Переводы</label>
        <span class="orig" id="cfMenuInfo"></span>
      </div>
      <div id="cfMenuBody"></div>
    </div>
    <div id="cfRepV" hidden>
    <div class="ios-bar">
      <div class="seg" id="cfSeg"><button data-m="today" class="on">Сегодня</button><button data-m="yest">Вчера</button><button data-m="week">7 дней</button><button data-m="month">30 дней</button><button data-m="range">Период…</button></div>
      <div class="cf-calwrap"><button class="cf-pillbtn" id="cfPill">${I('cal')}<span id="cfPillTxt"></span></button><div class="cf-cal" id="cfCal" hidden></div></div>
      <label class="search">${I('search')}<input id="cfRoom" placeholder="Номер" inputmode="numeric" autocomplete="off"></label>
      <label class="sw" id="cfTestL"><input type="checkbox" id="cfTest"><i></i>Тестовый номер</label>
      <span class="orig" id="cfInfo"></span>
    </div>
    <div id="cfList"></div>
    <div class="cf-kpis" id="cfKpis"></div>
    <div class="cf-grid" id="cfGrid"></div>
    </div>
    <div id="cfArcV" hidden>
      <div class="ios-bar"><label class="search">${I('search')}<input id="cfArcQ" placeholder="Номер" inputmode="numeric" autocomplete="off"></label><span class="orig" id="cfArcInfo"></span></div>
      <div id="cfArc"></div>
    </div>`;
  const $ = s => root.querySelector(s);

  function setMode(m) {
    mode = m;
    if (m === 'today') { from = today; to = today; }
    if (m === 'yest') { from = addD(today, -1); to = from; }
    if (m === 'week') { from = addD(today, -6); to = today; }
    if (m === 'month') { from = addD(today, -29); to = today; }
    root.querySelectorAll('#cfSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    pillTxt();
  }
  // Наступил новый день: «Сегодня» и «Вчера» сдвигаются сами, прошедший день уходит в «Архив»
  function roll() {
    const d = day0(new Date()); if (same(d, today)) return false;
    today = d; if (mode !== 'range') setMode(mode);
    return true;
  }
  const tick = () => { if (roll() && !root.classList.contains('hide') && view) load(); };
  setInterval(tick, 30e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  function pillTxt() {
    const y = from.getFullYear() !== today.getFullYear() ? ' ' + from.getFullYear() : '';
    $('#cfPillTxt').textContent = same(from, to) ? dm(from) + y : `${dm(from)} – ${dm(to)}${y}`;
  }

  // Календарь в стиле iOS: первое нажатие — начало, второе — конец периода
  function drawCal() {
    const m = cal.month, first = new Date(m.getFullYear(), m.getMonth(), 1);
    const start = addD(first, -((first.getDay() + 6) % 7));
    const a = cal.a, b = cal.b || cal.a;
    let cells = '';
    const off = (first.getDay() + 6) % 7, dim = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const nCells = Math.ceil((off + dim) / 7) * 7;
    for (let i = 0; i < nCells; i++) {
      const d = addD(start, i), out = d.getMonth() !== m.getMonth(), fut = d > today;
      const inR = a && b && d >= a && d <= b;
      const cls = [out && 'out', fut && 'fut', same(d, today) && 'td', inR && 'in', same(d, a) && 's', same(d, b) && 'e'].filter(Boolean).join(' ');
      cells += `<button data-d="${d.getTime()}" class="${cls}" ${fut ? 'disabled' : ''}><i>${d.getDate()}</i></button>`;
    }
    const canNext = new Date(m.getFullYear(), m.getMonth() + 1, 1) <= today;
    const hint = !a ? 'Выберите первый день' : !cal.b ? 'Выберите последний день или нажмите «Готово»' : `${dm(a)} – ${dm(b)}`;
    $('#cfCal').innerHTML = `<div class="hd"><b>${MON[m.getMonth()]} <span>${m.getFullYear()}</span></b><div class="nav"><button data-nav="-1" aria-label="Предыдущий месяц">${I('left')}</button><button data-nav="1" aria-label="Следующий месяц" ${canNext ? '' : 'disabled style="opacity:.3"'}>${I('right')}</button></div></div>
      <div class="wd">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(w => `<span>${w}</span>`).join('')}</div><div class="gd">${cells}</div>
      <div class="ft"><small>${hint}</small><button data-done ${a ? '' : 'disabled'}>Готово</button></div>`;
  }
  function openCal() {
    cal = { open: true, month: new Date(to.getFullYear(), to.getMonth(), 1), a: from, b: to };
    $('#cfCal').hidden = false; drawCal();
  }
  const closeCal = () => { cal.open = false; $('#cfCal').hidden = true; };
  $('#cfPill').onclick = e => { e.stopPropagation(); cal.open ? closeCal() : openCal(); };
  $('#cfCal').onclick = e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.nav) { cal.month = new Date(cal.month.getFullYear(), cal.month.getMonth() + +b.dataset.nav, 1); return drawCal(); }
    if (b.dataset.d) {
      const d = new Date(+b.dataset.d);
      if (!cal.a || cal.b) { cal.a = d; cal.b = null; } else if (d < cal.a) { cal.b = cal.a; cal.a = d; } else cal.b = d;
      return drawCal();
    }
    if (b.hasAttribute('data-done')) { from = cal.a; to = cal.b || cal.a; setMode('range'); closeCal(); loadRep(); }
  };
  document.addEventListener('click', e => { if (cal.open && !e.target.closest('.cf-calwrap')) closeCal(); });
  $('#cfSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.m === 'range') { openCal(); return; } setMode(b.dataset.m); loadRep(); };
  $('#cfTest').onchange = () => { showTest = $('#cfTest').checked; loadRep(); };
  let tmr; $('#cfRoom').oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { roomQ = $('#cfRoom').value.trim(); loadRep(); }, 300); };

  const COLS = 'id,created_at,room,lang,items,total_kgs,currency,total_cur,note,note_ru,ticket_id';
  // статусы заявок по заказам; частями, чтобы длинный список не упёрся в предел адреса
  async function statuses(orders) {
    const ids = orders.map(o => o.ticket_id).filter(Boolean), parts = [];
    for (let i = 0; i < ids.length; i += 200) parts.push(sb.from('tickets').select('id,status,accepted_by').in('id', ids.slice(i, i + 200)));
    return Object.fromEntries((await Promise.all(parts)).flatMap(r => r.data || []).map(t => [t.id, t]));
  }
  // Строка заказа: номер, что заказал, комментарий по-русски, сумма, статус. go — кнопки «Принять» и «Сделано» (только у самого кафе)
  function ordRow(o, t, { go = false, late = false } = {}) {
    const st = ST[(t || {}).status || 'new'] || ST.new;
    const chips = (o.items || []).map(l => `<span class="cf-chip"><b>${l.qty}×</b>${esc(l.ru)}</span>`).join('');
    const cur = o.currency !== 'KGS' && o.total_cur != null ? `<small class="cu">гость видел ≈ ${CUR[o.currency] || ''}${o.total_cur} ${o.currency}</small>` : '';
    const when = late ? `${dm(new Date(o.created_at))}, ${hm(o.created_at)}` : hm(o.created_at);
    const b = !go || !t ? '' : t.status === 'new' ? `<button type="button" data-go="accept" data-id="${t.id}">Принять</button>` : t.status === 'accepted' ? `<button type="button" class="ok" data-go="done" data-id="${t.id}">Сделано</button>` : '';
    return `<div class="cf-ord${late ? ' late' : ''}"><span class="tm">${when}</span><div class="cf-room"><small>номер</small>${esc(o.room)}</div>
        <div><div class="cf-items">${chips}</div>${o.note ? `<div class="cf-note"><b>${esc(o.note_ru || o.note)}</b>${o.note_ru && o.note_ru.toLowerCase().replace(/[.!\s]+$/, '') !== o.note.toLowerCase().replace(/[.!\s]+$/, '') ? `гость написал: «${esc(o.note)}»` : ''}</div>` : ''}</div>
        <div class="cf-sum"><b>${som(o.total_kgs)}</b>${cur}<small class="tmm">${when}</small><span class="cf-st ${st[1]}">${st[0]}${t && t.accepted_by ? ' · ' + esc(String(t.accepted_by).split(/\s+/)[0]) : ''}</span></div>${b ? `<div class="cf-go">${b}</div>` : ''}</div>`;
  }
  let repN = 0;
  async function loadRep() {
    const info = $('#cfInfo'), run = ++repN; info.textContent = 'Считаю…';
    let q = sb.from('cafe_orders').select(COLS)
      .gte('created_at', day0(from).toISOString()).lt('created_at', addD(day0(to), 1).toISOString())
      .eq('demo', false).order('created_at', { ascending: false }).limit(1000);
    if (!showTest) q = q.neq('room', 'TEST');
    if (roomQ) q = q.eq('room', roomQ);
    // на «Сегодня» — ещё и то, что осталось незакрытым с прошлых дней: иначе в полночь такой заказ пропал бы из виду
    const old = mode !== 'today' || roomQ ? null : sb.from('tickets').select('id,status,accepted_by').eq('staff_role', 'Кафе').in('status', ['new', 'accepted']).eq('demo', false).lt('created_at', today.toISOString()).limit(50);
    const [{ data: orders, error }, oldT] = await Promise.all([q, old]);
    if (run !== repN) return; // пока ждали, выбрали другой период
    if (error) { info.textContent = error.message; return; }
    const oldM = Object.fromEntries(((oldT && oldT.data) || []).map(t => [t.id, t]));
    const [tmap, oldO] = await Promise.all([statuses(orders), Object.keys(oldM).length ? sb.from('cafe_orders').select(COLS).in('ticket_id', Object.keys(oldM)).order('created_at', { ascending: false }) : { data: [] }]);
    if (run !== repN) return;
    const open = (oldO.data || []).filter(o => showTest || o.room !== 'TEST'), go = !!(act && act.can());
    const stOf = o => (tmap[o.ticket_id] || {}).status || 'new';
    const live = orders.filter(o => stOf(o) !== 'cancelled');
    // выручка — только выполненные заказы: непринятый ещё могут не сделать
    const total = list => list.reduce((s, o) => s + o.total_kgs, 0);
    const doneO = live.filter(o => stOf(o) === 'done'), sumDone = total(doneO);
    const sumWork = total(live.filter(o => stOf(o) === 'accepted')), sumWait = total(live.filter(o => stOf(o) === 'new'));
    const rest = [sumWork && `в работе на ${som(sumWork)}`, sumWait && `не принято на ${som(sumWait)}`].filter(Boolean).join(' · ');
    const rooms = new Set(live.map(o => o.room)).size;
    const waiting = live.filter(o => stOf(o) === 'new').length;

    const kpi = (icon, color, label, v, sub) => `<div class="cf-kpi"><div class="top"><span class="cf-ic ${color}">${I(icon)}</span>${label}</div><div class="v">${v}</div><small>${sub}</small></div>`;
    $('#cfKpis').innerHTML =
      kpi('receipt', 'blue', 'Заказов', live.length, orders.length - live.length ? `${orders.length - live.length} отменено` : 'без отмен') +
      kpi('cash', 'green', 'Выручка кафе', som(sumDone), rest || 'по выполненным заказам') +
      kpi('trend', 'violet', 'Средний чек', doneO.length ? som(sumDone / doneO.length) : '—', `${rooms} ${rooms % 10 === 1 && rooms % 100 !== 11 ? 'номер' : rooms % 10 >= 2 && rooms % 10 <= 4 && (rooms % 100 < 12 || rooms % 100 > 14) ? 'номера' : 'номеров'}`) +
      kpi('clock', waiting ? 'red' : 'orange', 'Ждут принятия', waiting, waiting ? 'кафе ещё не взяло в работу' : 'все заказы приняты');

    const empty = (icon, txt) => `<div class="cf-empty"><span class="cf-ic blue">${I(icon)}</span>${txt}</div>`;
    // Заказы, сгруппированные по дням
    let list = '', lastDay = '';
    for (const o of orders) {
      const d = new Date(o.created_at), dk = d.toDateString();
      if (dk !== lastDay) { lastDay = dk; const dd = day0(d); list += `<div class="cf-day">${same(dd, today) ? 'Сегодня' : same(dd, addD(today, -1)) ? 'Вчера' : dm(d) + (d.getFullYear() !== today.getFullYear() ? ' ' + d.getFullYear() : '')}</div>`; }
      list += ordRow(o, tmap[o.ticket_id], { go });
    }
    // Популярные блюда
    const top = {};
    for (const o of live) for (const l of o.items || []) { const x = top[l.ru] ||= { n: 0, s: 0 }; x.n += l.qty; x.s += l.sum; }
    const topRows = Object.entries(top).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
    const maxN = Math.max(1, ...topRows.map(([, v]) => v.n));
    const bars = topRows.map(([n, v]) => `<div class="cf-bar"><div class="t"><span>${esc(n)}</span><span>${v.n} шт · ${som(v.s)}</span></div><div class="tr"><i style="width:${Math.round(v.n / maxN * 100)}%"></i></div></div>`).join('');
    // По номерам
    const byRoom = {};
    for (const o of live) { const r = byRoom[o.room] ||= { n: 0, s: 0 }; r.n++; r.s += o.total_kgs; }
    const rr = Object.entries(byRoom).sort((a, b) => b[1].s - a[1].s).map(([r, v]) => `<div class="cf-rr"><div class="cf-room">${esc(r)}</div><span>${v.n} ${v.n % 10 === 1 && v.n % 100 !== 11 ? 'заказ' : v.n % 10 >= 2 && v.n % 10 <= 4 && (v.n % 100 < 12 || v.n % 100 > 14) ? 'заказа' : 'заказов'}</span><b>${som(v.s)}</b></div>`).join('');

    const card = (icon, color, title, body, sub = '', wide = false) => `<div class="cf-card${wide ? ' wide' : ''}"><h2><span class="cf-ic ${color}">${I(icon)}</span>${title}${sub ? `<small>${sub}</small>` : ''}</h2>${body}</div>`;
    // кафе сначала видит сами заказы, владелец — итоги
    $('#cfList').className = 'cf-list' + (go ? '' : ' after');
    $('#cfList').innerHTML =
      (open.length ? card('clock', 'red', 'Не закрыты с прошлых дней', open.map(o => ordRow(o, oldM[o.ticket_id], { go, late: true })).join(''), `${open.length}`, true) : '') +
      card('list', 'blue', 'Заказы', orders.length ? list : empty('cup', 'За этот период заказов нет'), orders.length ? `${orders.length}` : '', true);
    $('#cfGrid').innerHTML =
      card('star', 'orange', 'Чаще всего заказывают', topRows.length ? `<div class="cf-bars">${bars}</div>` : empty('star', 'Пока нет данных')) +
      card('door', 'violet', 'По номерам', rr ? `<div class="cf-rooms">${rr}</div>` : empty('door', 'Пока нет данных'));
    info.textContent = orders.length >= 1000 ? 'Показаны последние 1000 заказов.' : '';
  }
  setMode('today');
  // «Принять» и «Сделано» прямо в списке: заявка та же, что на доске, статус меняется там и здесь
  $('#cfList').onclick = async e => {
    const b = e.target.closest('button[data-go]'); if (!b || !act) return;
    b.disabled = true;
    try { await act[b.dataset.go](+b.dataset.id); } finally { loadRep(); }
  };

  // ---------- Архив ----------
  // Прошлые дни, новые сверху; по нажатию раскрываются заказы дня. Читаем частями, «Показать раньше» догружает.
  const PAGE = 500;
  let arc = null, arcQ = '', arcN = 0;
  async function loadArc(more = false) {
    const run = ++arcN, info = $('#cfArcInfo');
    if (!more) arc = { rows: [], tm: {}, before: null, more: false, open: arc ? arc.open : new Set() };
    const a = arc; info.textContent = 'Загружаю…';
    let q = sb.from('cafe_orders').select(COLS).eq('demo', false).lt('created_at', (a.before || today).toISOString()).order('created_at', { ascending: false }).limit(PAGE);
    if (!showTest) q = q.neq('room', 'TEST');
    if (arcQ) q = q.eq('room', arcQ);
    const { data, error } = await q;
    if (run !== arcN) return;
    if (error) { info.textContent = error.message; return; }
    let rows = data; a.more = rows.length === PAGE;
    if (a.more) {
      // последний день страницы мог оборваться посередине: целиком он придёт со следующей частью
      const last = day0(rows[rows.length - 1].created_at), whole = rows.filter(o => day0(o.created_at) > last);
      a.before = whole.length ? addD(last, 1) : new Date(rows[rows.length - 1].created_at);
      if (whole.length) rows = whole;
    }
    const tm = await statuses(rows);
    if (run !== arcN) return;
    a.rows.push(...rows); Object.assign(a.tm, tm);
    info.textContent = ''; drawArc();
  }
  function drawArc() {
    const days = new Map();
    for (const o of arc.rows) { const k = +day0(o.created_at); if (!days.has(k)) days.set(k, []); days.get(k).push(o); }
    let html = '', mon = '';
    for (const [k, list] of days) {
      const d = new Date(k), m = `${MON[d.getMonth()]} ${d.getFullYear()}`, on = !!arcQ || arc.open.has(k);
      if (m !== mon) { html += `${mon ? '</div>' : ''}<h3 class="cf-amon">${m}</h3><div class="cf-agrp">`; mon = m; }
      const st = o => (arc.tm[o.ticket_id] || {}).status || 'new', off = list.filter(o => st(o) === 'cancelled').length, n = list.length - off, wait = list.filter(o => ['new', 'accepted'].includes(st(o))).length;
      const sum = list.filter(o => st(o) === 'done').reduce((x, o) => x + o.total_kgs, 0);
      const sub = [d.toLocaleDateString('ru-RU', { weekday: 'long' }), `${n} ${plural(n, 'заказ', 'заказа', 'заказов')}`, off && `отменено ${off}`, wait && `не закрыто ${wait}`].filter(Boolean).join(' · ');
      html += `<div class="cf-aday${on ? ' open' : ''}"><button type="button" data-day="${k}" aria-expanded="${on}"><span><b>${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</b><small>${sub}</small></span><span class="s">${som(sum)}</span>${I('right')}</button>${on ? `<div class="in">${list.map(o => ordRow(o, arc.tm[o.ticket_id])).join('')}</div>` : ''}</div>`;
    }
    if (mon) html += '</div>';
    $('#cfArc').innerHTML = html ? html + (arc.more ? '<button type="button" class="cf-more" data-more>Показать раньше</button>' : '')
      : `<div class="cf-card"><div class="cf-empty"><span class="cf-ic blue">${I('box')}</span>${arcQ ? `У номера ${esc(arcQ)} прошлых заказов нет` : 'Архив пока пуст. Сегодняшние заказы появятся здесь завтра'}</div></div>`;
  }
  $('#cfArc').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-more')) { b.disabled = true; return loadArc(true); }
    if (b.dataset.day && !arcQ) { const k = +b.dataset.day; arc.open.has(k) ? arc.open.delete(k) : arc.open.add(k); drawArc(); }
  };
  let at; $('#cfArcQ').oninput = () => { clearTimeout(at); at = setTimeout(() => { arcQ = $('#cfArcQ').value.trim(); loadArc(); }, 300); };

  // ---------- Меню ----------
  let menu = null, fx = null, cur = 'KGS', mq = '', editing = false;
  const editor = initCafeEdit({ sb, esc, toast, ask, translate, onSaved: (m, sec) => { menu = m; if (sec) { openSet.add(sec); saveOpen(); } drawMenu(); } });
  const fmtCur = (kgs, c) => {
    const r = fx && fx[c]; if (!r) return '';
    const v = kgs / r;
    return c === 'RUB' ? `≈ ${Math.round(v).toLocaleString('ru-RU').replace(/\s/g, ' ')} ₽` : `≈ ${c === 'USD' ? '$' : '¥'}${v.toFixed(2)}`;
  };
  const price = kgs => `${som(kgs)}${cur !== 'KGS' && fx ? `<small>${fmtCur(kgs, cur)}</small>` : ''}`;
  const hl = t => { const e = esc(t || ''); if (!mq) return e; const i = e.toLowerCase().indexOf(esc(mq).toLowerCase()); return i < 0 ? e : e.slice(0, i) + '<mark class="cf-hl">' + e.slice(i, i + esc(mq).length) + '</mark>' + e.slice(i + esc(mq).length); };
  const nm = (o, l) => (o && (o[l] || o.ru)) || '';
  // меню перечитываем при каждом заходе: его могли изменить с другого телефона
  async function loadMenu() {
    const info = $('#cfMenuInfo');
    if (menu) drawMenu(); else info.textContent = 'Загружаю…';
    const { data, error } = await sb.from('settings').select('key,value').in('key', ['cafe_menu', 'fx_rates']);
    if (error) { if (!menu) info.textContent = error.message; return; }
    const get = k => { try { return JSON.parse((data.find(r => r.key === k) || {}).value || 'null'); } catch (e) { return null; } };
    menu = get('cafe_menu'); fx = get('fx_rates');
    if (!fx || !fx.USD) fx = null;
    info.textContent = fx && fx.date ? `Курс Нацбанка на ${fx.date}` : '';
    $('#cfCur').hidden = !fx; if (!fx) cur = 'KGS';
    drawMenu();
  }
  function drawMenu() {
    const body = $('#cfMenuBody');
    if (!menu || !menu.sections) { body.innerHTML = `<div class="cf-card"><div class="cf-empty"><span class="cf-ic blue">${I('book')}</span>Меню кафе пока не заполнено</div></div>`; return; }
    const tr = $('#cfTr').checked, q = mq.toLowerCase();
    const match = it => !q || [it.n && it.n.ru, it.n && it.n.en, it.n && it.n.zh, it.n && it.n.tr, it.n && it.n.ky, it.d && it.d.ru].some(x => x && x.toLowerCase().includes(q));
    const can = canEdit(); if (!can) editing = false;
    const total = menu.sections.reduce((s, x) => s + x.items.length, 0);
    let tiles = '', secs = '', shown = 0;
    const opened = id => !!q || openSet.has(id);
    for (const s of menu.sections) {
      // сначала то, что есть, потом «нет в наличии»
      const items = s.items.filter(match), off = (s.off || []).filter(match);
      if (!items.length && !off.length && !(editing && !q)) continue;
      shown += items.length + off.length;
      const [ic, col] = SEC[s.id] || ['fork', 'blue'];
      const [c1, c2] = COL[col] || COL.blue, vars = `--c:${c1};--c2:${c2}`;
      const ps = items.flatMap(it => it.v && it.v.length ? it.v.map(v => v.p) : [it.p]);
      const lo = Math.min(...ps), hi = Math.max(...ps);
      const cnt = `${items.length} ${items.length % 10 === 1 && items.length % 100 !== 11 ? 'позиция' : items.length % 10 >= 2 && items.length % 10 <= 4 && (items.length % 100 < 12 || items.length % 100 > 14) ? 'позиции' : 'позиций'}${off.length ? ` · нет: ${off.length}` : ''}`;
      tiles += `<button class="cf-tile${opened(s.id) && !q ? ' on' : ''}" data-sec="${esc(s.id)}" style="${vars}"><span class="ti">${I(ic)}</span><span><b class="f">${esc(nm(s.n, 'ru'))}</b><b class="s">${esc(SHORT[s.id] || nm(s.n, 'ru'))}</b><small>${cnt}</small></span></button>`;
      const rows = [...items.map(it => [it, false]), ...off.map(it => [it, true])].map(([it, gone]) => {
        const trl = tr ? [it.n.en, it.n.zh].filter(Boolean).map(esc).join(' · ') : '';
        const ds = it.d && (it.d.ru || it.d.en);
        let ops = '';
        if (it.v && it.v.length) ops += it.v.map(v => `<span class="cf-op">${esc(nm(v.n, 'ru'))} <b>${som(v.p)}</b>${cur !== 'KGS' && fx ? ` <span style="color:#8e8e93">${fmtCur(v.p, cur)}</span>` : ''}</span>`).join('');
        if (it.o && it.o.c) ops += `<span class="cf-op lbl">${esc(nm(it.o.n, 'ru'))} на выбор:</span>` + it.o.c.map(c => `<span class="cf-op">${esc(nm(c.n, 'ru'))}</span>`).join('');
        const ips = it.v && it.v.length ? it.v.map(v => v.p) : [it.p];
        const a = Math.min(...ips), b = Math.max(...ips);
        const pr = a === b ? price(a) : `от ${som(a)}${cur !== 'KGS' && fx ? `<small>${fmtCur(a, cur)}</small>` : ''}`;
        const pic = it.ph ? `<img class="ph" src="${PHOTOS}${esc(it.ph)}-s.jpg" alt="" loading="lazy">` : editing ? `<span class="ph no">${I('cam')}</span>` : '';
        const attr = editing ? ` role="button" tabindex="0" data-edit="${esc(it.id)}"` : '';
        return `<div class="cf-mi${editing ? ' ed' : ''}${gone ? ' off' : ''}${pic ? ' wp' : ''}"${attr}>${pic}<div class="nm">${hl(nm(it.n, 'ru'))}${gone ? '<span class="cf-badge">Нет в наличии</span>' : ''}</div><span class="ld"></span><div class="pr">${pr}</div>${trl ? `<div class="tr">${trl}</div>` : ''}${ds ? `<div class="ds">${esc(ds)}</div>` : ''}${ops ? `<div class="ops">${ops}</div>` : ''}</div>`;
      }).join('') + (editing && !q ? `<button type="button" class="cf-add" data-add="${esc(s.id)}">＋ Добавить блюдо</button>` : '');
      secs += `<section class="cf-msec${opened(s.id) ? ' open' : ''}" id="cfsec-${esc(s.id)}" style="${vars}">
        <button class="cf-sh" data-tog="${esc(s.id)}" aria-expanded="${opened(s.id)}"><span class="ti">${I(ic)}</span><span><b>${esc(nm(s.n, 'ru'))}</b><small>${tr && s.n.en ? esc(s.n.en) + ' · ' : ''}${cnt}</small></span><span class="rg">${!ps.length ? '' : lo === hi ? som(lo) : `${som(lo).replace(' сом', '')}–${som(hi)}`}</span><span class="ch">${I('right')}</span></button>
        <div class="cf-sb"><div><div class="in">${rows}</div></div></div></section>`;
    }
    const head = `<div class="cf-mhead"><span class="cf-ic brown">${I('cup')}</span><div><h1>${esc(nm(menu.name, 'ru')) || 'Меню кафе'}</h1><p>${editing ? 'Нажмите на блюдо, чтобы изменить фото, цену, название или наличие. Изменения гости видят сразу.' : 'Цены в сомах, как видят гости в консьерже. Заказы гостей приходят сотрудникам службы «Кафе».'}</p></div><div class="cnt"><b>${total}</b>позиций в ${menu.sections.length} разделах</div></div>`;
    const foot = menu.note ? `<div class="cf-mfoot">${I('info')}<span>${esc(nm(menu.note, 'ru'))}</span></div>` : '';
    const tools = can ? `<div class="cf-tools"><button type="button" class="pri" data-new>＋ Добавить блюдо</button><button type="button" data-editmode>${editing ? 'Готово' : 'Изменить меню'}</button></div>` : '';
    const acts = q ? '' : `<div class="cf-acts">${q ? '' : '<button data-all="1">Развернуть всё</button><button data-all="0">Свернуть всё</button>'}</div>`;
    body.innerHTML = head + tools + (shown ? `<div class="cf-tiles">${tiles}</div>${acts}<div class="cf-acc">${secs}</div>${foot}` : `<div class="cf-card"><div class="cf-empty"><span class="cf-ic blue">${I('search')}</span>Ничего не нашлось по «${esc(mq)}»</div></div>`);
  }
  // раскрытые разделы запоминаются на этом устройстве
  let openSet; try { openSet = new Set(JSON.parse(localStorage.getItem('kh-cafe-open') || 'null') || ['breakfast']); } catch (e) { openSet = new Set(['breakfast']); }
  const saveOpen = () => localStorage.setItem('kh-cafe-open', JSON.stringify([...openSet]));
  function setOpen(id, on) {
    on ? openSet.add(id) : openSet.delete(id); saveOpen();
    const el = root.querySelector('#cfsec-' + id); if (!el) return;
    el.classList.toggle('open', on); el.querySelector('.cf-sh').setAttribute('aria-expanded', on);
    const t = root.querySelector(`.cf-tile[data-sec="${id}"]`); if (t) t.classList.toggle('on', on);
  }
  $('#cfMenuBody').onclick = e => {
    const t = e.target.closest('.cf-tile'), h = e.target.closest('.cf-sh'), all = e.target.closest('[data-all]');
    const row = e.target.closest('[data-edit]'), add = e.target.closest('[data-add]');
    if (e.target.closest('[data-editmode]')) { editing = !editing; return drawMenu(); }
    if (e.target.closest('[data-new]')) return editor.open(menu, (menu.sections.find(x => openSet.has(x.id)) || menu.sections[0]).id);
    if (row) return editor.open(menu, null, row.dataset.edit);
    if (add) return editor.open(menu, add.dataset.add);
    if (t) { const id = t.dataset.sec; setOpen(id, true); const el = root.querySelector('#cfsec-' + id); setTimeout(() => el && el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); return; }
    if (h) { if (mq) return; const id = h.dataset.tog; setOpen(id, !openSet.has(id)); return; }
    if (all) { const on = all.dataset.all === '1'; (menu.sections || []).forEach(s => setOpen(s.id, on)); }
  };
  $('#cfMenuBody').onkeydown = e => { const row = e.target.closest('[data-edit]'); if (row && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); editor.open(menu, null, row.dataset.edit); } };
  $('#cfCur').onclick = e => { const b = e.target.closest('button'); if (!b) return; cur = b.dataset.c; root.querySelectorAll('#cfCur button').forEach(x => x.classList.toggle('on', x === b)); drawMenu(); };
  $('#cfTr').onchange = drawMenu;
  let mt; $('#cfMenuQ').oninput = () => { clearTimeout(mt); mt = setTimeout(() => { mq = $('#cfMenuQ').value.trim(); drawMenu(); }, 150); };

  // ---------- Часы приёма заказов ----------
  // settings.cafe_hours: {"open":"08:00","close":"22:00"} по времени Бишкека или {} — круглосуточно. Вне часов гость видит меню,
  // но заказ не отправит. Закрытие после полуночи («10:00–02:00») сервер тоже понимает.
  const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
  let hours = null, hoursSeen = false, hoursOpen = false; // hoursOpen — сотрудник кафе раскрыл поля кнопкой «Изменить»
  const hoursForm = () => canHours() && (isOwner() || hoursOpen);
  const hoursOn = h => !!h && HM.test(h.open || '') && HM.test(h.close || '') && h.open !== h.close;
  const hoursText = h => hoursOn(h) ? `Заказы принимаются с ${h.open} до ${h.close}` : 'Заказы принимаются круглосуточно';
  // попадает ли нынешнее время в часы приёма (после полуночи — «10:00–02:00»)
  const hoursNow = h => { if (!hoursOn(h)) return true; const t = hm(new Date()); return h.open < h.close ? t >= h.open && t < h.close : t >= h.open || t < h.close; };
  function drawHours(msg = '') {
    const box = $('#cfHours'); box.hidden = false;
    if (!hoursForm()) {
      delete box.dataset.own; hoursSeen = false; box.className = 'cf-hours ro';
      box.innerHTML = `${I('clock')}<span>${hoursText(hours)}</span>${canHours() ? '<button type="button" class="cf-hed" id="cfHEdit">Изменить</button>' : ''}`;
      if (canHours()) $('#cfHEdit').onclick = () => { hoursOpen = true; drawHours(); };
      return;
    }
    // поля рисуем один раз: перечитывание при каждом заходе на вкладку не должно стирать то, что он набирает
    if (!box.dataset.own) {
      box.dataset.own = '1'; box.className = 'cf-hours';
      box.innerHTML = `<b>${I('clock')}Часы приёма заказов</b>
        <label>с <input type="time" id="cfHFrom" aria-label="Заказы принимаются с"></label>
        <label>до <input type="time" id="cfHTo" aria-label="Заказы принимаются до"></label>
        <button type="button" class="btn" id="cfHSave">Сохранить</button><button type="button" class="btn ghost" id="cfH24">Круглосуточно</button>${isOwner() ? '' : '<button type="button" class="cf-hed" id="cfHNo">Отмена</button>'}
        <span class="orig" id="cfHMsg" role="status"></span>`;
      $('#cfHSave').onclick = () => {
        const open = $('#cfHFrom').value.slice(0, 5), close = $('#cfHTo').value.slice(0, 5);
        if (!HM.test(open) || !HM.test(close)) return drawHours('Укажите оба времени: с какого и до какого часа кафе принимает заказы.');
        if (open === close) return drawHours('Время «с» и «до» совпадает. Если кафе работает без перерыва, нажмите «Круглосуточно».');
        saveHours({ open, close });
      };
      $('#cfH24').onclick = () => saveHours({});
      if ($('#cfHNo')) $('#cfHNo').onclick = () => { hoursOpen = false; drawHours(); };
    }
    if (!hoursSeen || !msg) { $('#cfHFrom').value = hoursOn(hours) ? hours.open : ''; $('#cfHTo').value = hoursOn(hours) ? hours.close : ''; hoursSeen = true; }
    $('#cfHMsg').textContent = msg || 'Сейчас: ' + hoursText(hours).toLowerCase() + '.';
  }
  async function loadHours() {
    const { data, error } = await sb.from('settings').select('value').eq('key', 'cafe_hours').maybeSingle();
    if (error) { if (hours) return; $('#cfHours').hidden = true; return; } // не прочиталось: неверные часы не показываем
    let h = {}; try { h = JSON.parse((data && data.value) || '{}') || {}; } catch (e) {}
    // поля раскрыты: то, что человек набрал и ещё не сохранил, перечитыванием не затираем
    const typing = hoursForm() && hoursSeen && ($('#cfHFrom').value.slice(0, 5) !== (hoursOn(hours) ? hours.open : '') || $('#cfHTo').value.slice(0, 5) !== (hoursOn(hours) ? hours.close : ''));
    hours = h;
    if (typing) $('#cfHMsg').textContent = 'Сейчас: ' + hoursText(hours).toLowerCase() + '. Изменения в полях не сохранены.'; else drawHours();
  }
  async function saveHours(h) {
    const btns = [$('#cfHSave'), $('#cfH24')];
    btns.forEach(b => { b.disabled = true; });
    let err = '';
    try {
      const r = await sb.rpc('cafe_hours_save', { p_open: h.open || '', p_close: h.close || '' });
      if (r.error) err = /fetch|network|load failed/i.test(r.error.message || '') ? 'нет связи. Повторите' : (r.error.message || 'ошибка базы');
    } catch (e) { err = 'нет связи. Повторите'; }
    btns.forEach(b => { b.disabled = false; });
    if (err) return drawHours('Не сохранилось: ' + err);
    hours = h; hoursSeen = false; hoursOpen = false;
    // время «с – до» не включает сейчас: гости уже не могут заказать, и это могла быть опечатка
    const now = hoursNow(h) ? 'Гости увидят это сразу.' : 'Сейчас не это время: гости видят меню, но заказать не могут.';
    drawHours('Сохранено. ' + hoursText(hours) + '. ' + now);
    if (!isOwner()) toast('Часы сохранены', hoursText(hours) + '. ' + now);
  }

  // ---------- Уведомления о заказах ----------
  // Сотрудник кафе включает их здесь на своём телефоне; владелец видит, включены ли они там (функция базы task_services()).
  async function loadWho() {
    const box = $('#cfWho');
    const put = (color, icon, title, text, btn = '', cls = '') => { box.innerHTML = `<span class="cf-ic ${color}">${I(icon)}</span><div style="flex:1;min-width:0"><b>${esc(title)}</b>${esc(text)}${btn ? `<button type="button" class="${cls}" data-w>${btn}</button>` : ''}</div>`; box.hidden = false; };
    if (push && push.own()) {
      const k = push.kind(), at = push.phone ? 'телефоне' : 'компьютере';
      if (k === 'on') return put('green', 'bell', 'Уведомления включены', 'Новый заказ позвонит сюда, даже когда панель закрыта.', 'Проверить звук');
      if (k === 'none') return put('red', 'bell', 'Этот браузер не показывает уведомления', 'Откройте панель в Chrome или Safari, там появится кнопка.');
      return put('red', 'bell', `Уведомления на этом ${at} выключены`, 'Пока они выключены, заказ слышно, только если панель открыта на экране.', 'Включить уведомления', 'pri');
    }
    if (!isOwner()) { box.hidden = true; return; }
    const [sv, st] = await Promise.all([sb.rpc('task_services'), sb.from('staff').select('name').eq('role', 'Кафе').eq('active', true)]);
    if (sv.error) return; // не прочиталось (нет связи): прежнюю строку не трогаем
    const s = (sv.data || []).find(x => x.role === 'Кафе') || { people: 0, phones: 0 };
    const who = (st.data || []).map(x => x.name).filter(Boolean).join(', ');
    if (!s.people) return put('red', 'phone', 'В службе «Кафе» никого нет', 'Пока сотрудника нет, заказы принимает ресепшн. Добавьте человека в «Сотрудниках» и выберите службу «Кафе».');
    if (!s.phones) return put('red', 'phone', 'На телефоне кафе уведомления не включены', `Заказы идут только туда (${who || 'служба «Кафе»'}), но слышно их, лишь пока панель открыта.`, 'Включить уведомления', 'pri');
    put('green', 'phone', `Заказы получает ${who || 'служба «Кафе»'}`, `Уведомления включены, устройств: ${s.phones}. Вам заказы не приходят, они в списке ниже.`);
  }
  $('#cfWho').onclick = async e => {
    const b = e.target.closest('[data-w]'); if (!b || !push) return;
    if (!push.own()) return push.remote();
    if (push.kind() !== 'on') return push.ask();
    b.disabled = true;
    let n = 0; try { n = (await push.test()).sent; } catch (er) {}
    b.disabled = false;
    toast(n ? 'Пробное уведомление отправлено' : 'Уведомление не дошло', n ? 'Не слышно? Выключите беззвучный режим и прибавьте громкость.' : 'Выключите уведомления в меню панели и включите снова.');
  };
  // Заказ пришёл или сменил статус, пока открыт отчёт: перечитываем (строка cafe_orders появляется чуть позже заявки)
  let chT;
  function changed() {
    if (root.classList.contains('hide') || view !== 'rep') return;
    clearTimeout(chT); chT = setTimeout(() => { if (!root.classList.contains('hide') && view === 'rep') loadRep(); }, 1200);
  }

  // ---------- Переключатель «Заказы» / «Архив» / «Меню» ----------
  let view = null;
  function load() {
    roll(); loadHours(); loadWho();
    const rep = canReport();
    $('#cfViewsWrap').hidden = !rep;
    // тестовый номер нужен только владельцу
    $('#cfTestL').hidden = !isOwner();
    if (!view) view = rep && localStorage.getItem('kh-cafe-view') !== 'menu' ? 'rep' : 'menu'; // «Архив» сам не открывается: сначала заказы
    if (!rep) view = 'menu';
    root.querySelectorAll('#cfViews button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
    $('#cfMenuV').hidden = view !== 'menu'; $('#cfRepV').hidden = view !== 'rep'; $('#cfArcV').hidden = view !== 'arc';
    return view === 'menu' ? loadMenu() : view === 'arc' ? loadArc() : loadRep();
  }
  $('#cfViews').onclick = e => { const b = e.target.closest('button'); if (!b) return; view = b.dataset.v; localStorage.setItem('kh-cafe-view', view); load(); };
  return { load, changed, who: () => { if (!root.classList.contains('hide')) loadWho(); }, busy: () => editor.busy(), redraw: () => { if (view && !root.classList.contains('hide')) load(); } };
}
