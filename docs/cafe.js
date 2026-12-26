// Кафе при отеле: меню, корзина, сумма в сомах / долларах / рублях / юанях и заказ сотруднику кафе.
// Подключается после icons.js; использует общие переменные страницы гостя: room, token, ui, S, tickets, save, render, esc, ic.
// Меню и курсы (Нацбанк КР) приходят из функции cafe; цены при заказе пересчитывает сервер.
(function () {
  const CAFE = 'https://drbgghnbymqosxeijxhh.supabase.co/functions/v1/cafe';
  Object.assign(window.IC || {}, {
    utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    bag: '<path d="M16 10a4 4 0 0 1-8 0"/><path d="M3.103 6.034h17.794"/><path d="M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z"/>',
    minus: '<path d="M5 12h14"/>',
    cf_globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    cf_sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    cf_leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
    cf_bowl: '<path d="M7 21h10"/><path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M11.38 12a2.4 2.4 0 0 1-.4-4.77 2.4 2.4 0 0 1 3.2-2.77 2.4 2.4 0 0 1 3.47-.63 2.4 2.4 0 0 1 3.37 3.37 2.4 2.4 0 0 1-1.1 3.7 2.51 2.51 0 0 1 .03 1.1"/>',
    cf_soup: '<path d="M12 21a9 9 0 0 0 9-9H3a9 9 0 0 0 9 9Z"/><path d="M7 21h10"/><path d="M19.5 12 22 6"/><path d="M16.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.73 1.62"/><path d="M11.25 3c.27.1.8.53.74 1.36-.05.83-.93 1.2-.98 2.02-.06.78.33 1.24.72 1.62"/><path d="M6.25 3c.27.1.8.53.75 1.36-.06.83-.93 1.2-1 2.02-.05.78.34 1.24.74 1.62"/>',
    cf_burger: '<path d="M4 11a8 8 0 0 1 16 0Z"/><path d="M3 15h18"/><path d="M5 19h14a1 1 0 0 0 1-1v-1H4v1a1 1 0 0 0 1 1Z"/>',
    cf_cake: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3M12 8v3M17 8v3"/><path d="M7 4h.01M12 4h.01M17 4h.01"/>',
    cf_cup: '<path d="M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
    cf_mug: '<path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><path d="M6 2v3M10 2v3M14 2v3"/>',
    cf_glass: '<path d="M5 3h14l-1.6 17.2a2 2 0 0 1-2 1.8H8.6a2 2 0 0 1-2-1.8Z"/><path d="M5.7 10h12.6"/>',
  });
  // иконка и цвета раздела меню (как в панели персонала)
  const SEC = { breakfast: ['cf_sun', '#ff8a00', '#ffae45'], salads: ['cf_leaf', '#21b05f', '#3ad07a'], bowls: ['cf_bowl', '#12a8b8', '#4fd6d0'], soups: ['cf_soup', '#ff3b30', '#ff6b63'], sandwiches: ['cf_burger', '#ff8a00', '#ffae45'], mains: ['utensils', '#1f6bff', '#4f8cff'], desserts: ['cf_cake', '#ff3d7f', '#ff7aa8'], coffee: ['cf_cup', '#a2733f', '#c49a6c'], tea: ['cf_mug', '#21b05f', '#3ad07a'], lemonades: ['cf_glass', '#7b5cf5', '#a07bff'] };
  const secv = s => { const [i, c, c2] = SEC[s.id] || ['utensils', '#1f6bff', '#4f8cff']; return { i, st: `--c:${c};--c2:${c2}` }; };

  const TX = {
    en: { tile: 'Café', title: 'Café', cart: 'Cart', empty: 'Cart is empty', total: 'Total', order: 'Place order', note: 'Comment for the café (optional)', pay: 'You pay the café in Kyrgyz som (KGS) when you receive your order.', fx: d => `Other currencies are approximate, National Bank of Kyrgyzstan rate${d ? ' for ' + d : ''}.`, choose: 'Choose', done: (s) => `Order sent to the café: ${s}. Café staff will contact you.`, err: 'Could not send the order. Please try again or write in the chat.', busy: 'Too many orders from this room. Please call reception.', load: 'Loading menu…', noload: 'Menu is unavailable right now.', changed: 'The menu has just been updated. Please check your order and the total.', add: 'Add', items: n => n + (n === 1 ? ' item' : ' items'), cur: 'Currency', back: 'Menu', closed: (f, t) => 'The café is closed now.' + (f && t ? ` Orders are accepted from ${f} to ${t}.` : ''), opens: f => f ? `Opens at ${f}` : 'Closed' },
    zh: { tile: '咖啡厅', title: '咖啡厅', cart: '购物车', empty: '购物车是空的', total: '合计', order: '下单', note: '给咖啡厅的备注（可选）', pay: '收到餐点时，以吉尔吉斯索姆（KGS）向咖啡厅付款。', fx: d => `其他货币为约数，按吉尔吉斯斯坦国家银行${d ? d + ' ' : ''}汇率换算。`, choose: '请选择', done: (s) => `订单已发送至咖啡厅：${s}。咖啡厅工作人员会与您联系。`, err: '订单发送失败，请重试或在聊天中留言。', busy: '此房间订单过多，请致电前台。', load: '正在加载菜单…', noload: '菜单暂时无法显示。', changed: '菜单刚刚更新，请核对订单和金额。', add: '添加', items: n => n + ' 件', cur: '货币', back: '菜单', closed: (f, t) => '咖啡厅现在已关门。' + (f && t ? `点单时间：${f}–${t}。` : ''), opens: f => f ? `${f} 开始营业` : '已关门' },
    tr: { tile: 'Kafe', title: 'Kafe', cart: 'Sepet', empty: 'Sepet boş', total: 'Toplam', order: 'Sipariş ver', note: 'Kafeye not (isteğe bağlı)', pay: 'Ödeme, siparişi teslim alırken kafeye Kırgız somu (KGS) ile yapılır.', fx: d => `Diğer para birimleri yaklaşıktır, Kırgızistan Merkez Bankası kuru${d ? ' (' + d + ')' : ''}.`, choose: 'Seçin', done: (s) => `Sipariş kafeye iletildi: ${s}. Kafe personeli sizinle iletişime geçecek.`, err: 'Sipariş gönderilemedi. Tekrar deneyin veya sohbete yazın.', busy: 'Bu odadan çok fazla sipariş geldi. Lütfen resepsiyonu arayın.', load: 'Menü yükleniyor…', noload: 'Menü şu anda görüntülenemiyor.', changed: 'Menü az önce güncellendi. Lütfen siparişi ve tutarı kontrol edin.', add: 'Ekle', items: n => n + ' ürün', cur: 'Para birimi', back: 'Menü', closed: (f, t) => 'Kafe şu anda kapalı.' + (f && t ? ` Sipariş saatleri: ${f}–${t}.` : ''), opens: f => f ? `Açılış: ${f}` : 'Kapalı' },
    ru: { tile: 'Кафе', title: 'Кафе', cart: 'Корзина', empty: 'Корзина пуста', total: 'Итого', order: 'Заказать', note: 'Комментарий для кафе (необязательно)', pay: 'Оплата — кафе в сомах при получении заказа.', fx: d => `Другие валюты — примерно, по курсу Нацбанка КР${d ? ' на ' + d : ''}.`, choose: 'Выберите', done: (s) => `Заказ передан в кафе: ${s}. Сотрудник кафе свяжется с вами.`, err: 'Не получилось отправить заказ. Попробуйте ещё раз или напишите в чат.', busy: 'Слишком много заказов из номера. Позвоните на ресепшн.', load: 'Загружаем меню…', noload: 'Меню сейчас недоступно.', changed: 'Меню только что обновилось. Проверьте заказ и сумму.', add: 'Добавить', items: n => n + ' ' + (n % 10 === 1 && n % 100 !== 11 ? 'позиция' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'позиции' : 'позиций'), cur: 'Валюта', back: 'Меню', closed: (f, t) => 'Кафе сейчас закрыто.' + (f && t ? ` Заказы принимаются с ${f} до ${t}.` : ''), opens: f => f ? `Откроется в ${f}` : 'Закрыто' },
    ky: { tile: 'Кафе', title: 'Кафе', cart: 'Себет', empty: 'Себет бош', total: 'Жалпы', order: 'Буйрутма берүү', note: 'Кафеге комментарий (милдеттүү эмес)', pay: 'Төлөм — буйрутманы алганда кафеге сом менен.', fx: d => `Башка валюталар болжолдуу, КР Улуттук банкынын курсу${d ? ' (' + d + ')' : ''}.`, choose: 'Тандаңыз', done: (s) => `Буйрутма кафеге жөнөтүлдү: ${s}. Кафенин кызматкери сиз менен байланышат.`, err: 'Буйрутма жөнөтүлгөн жок. Кайра аракет кылыңыз же чатка жазыңыз.', busy: 'Бөлмөдөн өтө көп буйрутма келди. Ресепшнге чалыңыз.', load: 'Меню жүктөлүүдө…', noload: 'Меню азыр жеткиликсиз.', changed: 'Меню жаңы эле жаңыртылды. Буйрутманы жана сумманы текшериңиз.', add: 'Кошуу', items: n => n + ' даана', cur: 'Валюта', back: 'Меню', closed: (f, t) => 'Кафе азыр жабык.' + (f && t ? ` Буйрутма кабыл алуу убактысы: ${f}–${t}.` : ''), opens: f => f ? `Ачылат: ${f}` : 'Жабык' },
  };
  // Язык меню кафе. Открывается на языке гостя, а выбор валюты вверху переключает и язык (решение владельца 26.12.2026):
  // сом — кыргызский, доллар — английский, рубль — русский, юань — китайский. Любой другой язык — кнопкой рядом с крестиком.
  // Остальная страница и чат остаются на языке гостя (ui); сотруднику кафе заказ всегда уходит по-русски (функция cafe).
  const CUR_LANG = { KGS: 'ky', USD: 'en', RUB: 'ru', CNY: 'zh' };
  const LNAME = { ky: 'Кыргызча', en: 'English', zh: '中文', tr: 'Türkçe', ru: 'Русский' };
  let cl = 'en';
  // выбор помним до смены языка самой страницы
  const langLoad = () => { let v = null; try { v = JSON.parse(sessionStorage.getItem('kh-cafe-lang') || 'null'); } catch (e) {} cl = v && v.ui === ui && TX[v.l] ? v.l : TX[ui] ? ui : 'en'; };
  const langSet2 = l => { cl = l; sessionStorage.setItem('kh-cafe-lang', JSON.stringify({ ui, l })); };
  const asGuest = f => { const was = cl; cl = TX[ui] ? ui : 'en'; try { return f(); } finally { cl = was; } };
  const tx = k => (TX[cl] || TX.en)[k];
  const nm = n => (n && (n[cl] || n.en || n.ru)) || '';
  const CURS = [['KGS', 'сом'], ['USD', '$'], ['RUB', '₽'], ['CNY', '¥']];
  const som = () => (cl === 'ru' || cl === 'ky' ? 'сом' : 'KGS'); // функция, а не константа: язык меняется при открытой странице

  let menu = null, fx = null, cur = localStorage.getItem('kh-cafe-cur') || 'KGS', sec = null, view = 'menu', sending = false;
  let cart = {}; // ключ id|v|o → {id, v, o, q}
  let fail = ''; // заказ не прошёл: 'busy' (лимит заказов с номера), 'err' или 'changed' (меню обновилось) — плашка в корзине
  // Часы приёма заказов (по времени Бишкека) приходят вместе с меню: {open:true} или {open:false, from, till}.
  // Старый сервер их не присылает — тогда считаем, что кафе открыто. Решает всегда сервер: вне часов заказ он не примет.
  let hours = null, hoursT = null;
  const shut = () => !!(hours && hours.open === false);
  const key = (id, v, o) => [id, v || '', o || ''].join('|');

  const items = () => { const m = new Map(); (menu?.sections || []).forEach(s => s.items.forEach(i => m.set(i.id, i))); return m; };
  const priceOf = (it, v) => (it.v && it.v.length ? (it.v.find(x => x.id === v) || it.v[0]).p : it.p);
  const totalKgs = () => { const all = items(); return Object.values(cart).reduce((s, c) => { const it = all.get(c.id); return s + (it ? priceOf(it, c.v) * c.q : 0); }, 0); };
  const count = () => Object.values(cart).reduce((s, c) => s + c.q, 0);
  const rate = c => c === 'KGS' ? 1 : (fx && fx[c]) || null;
  const grp = s => s.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  function money(kgs, c = cur) {
    const r = rate(c); if (!r) c = 'KGS';
    const v = kgs / (rate(c) || 1);
    if (c === 'KGS') return grp(String(Math.round(v))) + ' ' + som();
    if (c === 'RUB') return '≈ ' + grp(String(Math.round(v))) + ' ₽';
    if (c === 'USD') return '≈ $' + v.toFixed(2);
    return '≈ ¥' + v.toFixed(2);
  }

  // Оформление (iOS: сегменты, круглые кнопки ±, нижняя панель корзины)
  const css = document.createElement('style');
  css.textContent = `
  .cafe{position:fixed;inset:0;z-index:30;background:var(--bg);display:none;flex-direction:column}
  .cafe.on{display:flex}
  .cafe .ch{background:var(--panel);border-bottom:1px solid var(--line);padding:max(10px,env(safe-area-inset-top)) 12px 10px;display:flex;flex-direction:column;gap:10px;box-shadow:0 4px 16px rgba(21,27,52,.06)}
  .cafe .cht{display:flex;align-items:center;gap:8px}
  .cafe .cht b{flex:1;font-size:18px;font-weight:800;letter-spacing:-.02em;line-height:1.2}
  .cafe .cht b small{display:block;font-size:12.5px;font-weight:500;color:var(--mute);letter-spacing:0}
  .cafe .xbtn{border:0;background:var(--soft);width:36px;height:36px;border-radius:50%;display:grid;place-items:center;color:var(--ink);cursor:pointer;flex:none;font-size:18px}
  .cafe .seg{display:flex;background:var(--soft);border:1px solid var(--line);border-radius:11px;padding:2px;gap:2px}
  .cafe .seg button{flex:1;border:0;background:transparent;border-radius:9px;padding:6px 4px;font:inherit;font-size:14px;font-weight:700;color:var(--mute);cursor:pointer}
  .cafe .seg button.on{background:var(--panel);color:var(--ink);box-shadow:var(--shadow)}
  .cafe .chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 -12px;padding:0 12px}
  .cafe .chips::-webkit-scrollbar{display:none}
  .cafe .chips{gap:8px;padding:2px 12px 2px}
  .cafe .chips button{flex:none;width:84px;min-width:min-content;display:flex;flex-direction:column;align-items:center;gap:6px;border:0;background:transparent;padding:2px 0;font:inherit;font-size:12.5px;font-weight:600;color:var(--ink);cursor:pointer;text-align:center;line-height:1.2}
  .cafe .chips button .ti{width:52px;height:52px;border-radius:16px;display:grid;place-items:center;color:var(--c);background:color-mix(in srgb,var(--c) 13%,#fff);transition:background .18s,color .18s,transform .18s,box-shadow .18s}
  .cafe .chips button .ti .ico{width:27px;height:27px;stroke-width:1.9}
  .cafe .chips button span.l{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:break-word;min-height:2.4em;color:var(--mute)}
  .cafe .chips button.on .ti{background:linear-gradient(160deg,var(--c2),var(--c));color:#fff;box-shadow:0 8px 16px -6px var(--c);transform:translateY(-1px)}
  .cafe .chips button.on span.l{color:var(--ink);font-weight:700}
  .cafe .chips button:active .ti{transform:scale(.94)}
  .cafe .sh{display:flex;align-items:center;gap:12px;margin:4px 4px 12px}
  .cafe .sh .ti{width:44px;height:44px;border-radius:13px;display:grid;place-items:center;color:#fff;background:linear-gradient(160deg,var(--c2),var(--c));box-shadow:0 6px 14px -6px var(--c);flex:none}
  .cafe .sh .ti .ico{width:24px;height:24px;stroke-width:1.9}
  .cafe .sh b{display:block;font-size:20px;font-weight:800;letter-spacing:-.02em;line-height:1.2}
  .cafe .sh small{display:block;font-size:13px;color:var(--mute);margin-top:1px}
  .cafe .lng{position:relative;flex:none;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border-radius:18px;background:var(--soft);color:var(--ink);font-size:14.5px;font-weight:700}
  .cafe .lng .ico{width:17px;height:17px}
  .cafe .lng select{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px;cursor:pointer}
  .cafe .row .ph{width:84px;height:84px;border-radius:16px;flex:none;border:0;padding:0;overflow:hidden;background:color-mix(in srgb,var(--acc) 9%,#fff);display:grid;place-items:center;color:var(--acc);align-self:flex-start}
  .cafe .row button.ph{cursor:pointer}
  .cafe .row .ph img{width:100%;height:100%;object-fit:cover;display:block}
  .cafe .row .ph .ico{width:30px;height:30px;opacity:.55}
  .cafe .look{position:absolute;inset:0;z-index:3;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.42)}
  .cafe .look .lksh{width:100%;max-width:560px;max-height:92%;overflow-y:auto;background:var(--panel);border-radius:28px 28px 0 0;padding-bottom:calc(14px + env(safe-area-inset-bottom));position:relative}
  .cafe .look .big{display:block;width:100%;aspect-ratio:4/3;object-fit:cover;background:var(--soft)}
  .cafe .look .xbtn{position:absolute;right:14px;top:14px;background:rgba(255,255,255,.92);z-index:1}
  .cafe .look .row{border:0;padding:16px 18px 6px;align-items:flex-start}
  .cafe .look .row .t b{font-size:22px;font-weight:800;letter-spacing:-.01em}
  .cafe .look .row .t small.p{font-size:17px;margin-top:4px}
  .cafe .look .stp button{width:44px;height:44px}
  .cafe .look p{padding:2px 18px 8px;font-size:16px;line-height:1.45;color:var(--mute);margin:0}
  .cafe .cb{flex:1;overflow-y:auto;padding:12px 12px 110px}
  .cafe h3{font-size:13px;font-weight:700;color:var(--mute);text-transform:uppercase;letter-spacing:.05em;margin:16px 6px 8px}
  .cafe h3:first-child{margin-top:4px}
  .cafe .grp{background:var(--panel);border-radius:16px;border:1px solid var(--line);overflow:hidden}
  .cafe .row{display:flex;align-items:center;gap:10px;padding:12px 14px;border-top:1px solid var(--line)}
  .cafe .row:first-child{border-top:0}
  .cafe .row .t{flex:1;min-width:0}
  .cafe .row .t b{display:block;font-size:15.5px;font-weight:600;line-height:1.3}
  .cafe .row .t small{display:block;font-size:13.5px;color:var(--mute);margin-top:2px}
  .cafe .row .t small.p{color:var(--ink);font-weight:700}
  .cafe .stp{display:flex;align-items:center;gap:6px;flex:none}
  .cafe .stp button{width:32px;height:32px;border-radius:50%;border:0;display:grid;place-items:center;cursor:pointer;font-size:16px;background:var(--acc-s);color:var(--acc)}
  .cafe .stp button.add{background:var(--acc);color:#fff}
  .cafe .stp span{min-width:18px;text-align:center;font-weight:800;font-size:15px}
  .cafe .vars{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
  .cafe .vars button{border:1px solid var(--line);background:var(--soft);border-radius:10px;padding:6px 10px;font:inherit;font-size:13.5px;font-weight:600;cursor:pointer;color:var(--ink)}
  .cafe .vars button i{font-style:normal;color:var(--acc);margin-left:4px}
  .cafe .vars button.in{border-color:var(--acc);background:var(--acc-s)}
  .cafe .opt{display:flex;flex-direction:column;gap:6px;margin-top:8px}
  .cafe .opt button{text-align:left;border:1px solid var(--line);background:var(--soft);border-radius:10px;padding:9px 11px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;color:var(--ink)}
  .cafe .foot{position:absolute;left:0;right:0;bottom:0;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--bg) 30%)}
  .cafe .cartbtn{width:100%;display:flex;align-items:center;gap:12px;border:0;border-radius:18px;padding:14px 16px;background:linear-gradient(135deg,#5a7dff,#3360f2);color:#fff;font:inherit;cursor:pointer;box-shadow:0 8px 22px rgba(51,96,242,.32)}
  .cafe .cartbtn:disabled{background:#b9c3e3;box-shadow:none}
  .cafe .cartbtn .n{background:rgba(255,255,255,.22);border-radius:99px;padding:2px 9px;font-weight:800;font-size:14px}
  .cafe .cartbtn b{flex:1;text-align:left;font-size:16.5px;font-weight:800}
  .cafe .cartbtn span.s{font-weight:800;font-size:16.5px}
  .cafe .note{color:var(--mute);font-size:13px;line-height:1.45;padding:12px 6px 0}
  .cafe textarea{width:100%;border:1px solid var(--line);border-radius:14px;padding:11px 12px;font:inherit;font-size:15px;resize:none;background:var(--panel);margin-top:12px}
  .cafe .tot{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:14px;margin-top:12px;display:flex;flex-direction:column;gap:4px}
  .cafe .tot .big{display:flex;justify-content:space-between;font-size:20px;font-weight:800}
  .cafe .tot small{color:var(--mute);font-size:13.5px;text-align:right}
  .cafe .msgc{padding:40px 16px;text-align:center;color:var(--mute)}
  .cafe .shut{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#fff1dc;color:#7a3e00;font-size:14.5px;font-weight:600;line-height:1.35}
  .cafe .shut .ico{width:20px;height:20px;flex:none}
  .cafe .callrec{display:flex;width:100%;box-sizing:border-box;align-items:center;justify-content:center;gap:8px;margin-top:10px;min-height:48px;padding:10px 14px;border-radius:14px;background:var(--ok);color:#fff;font-size:16px;font-weight:800;text-decoration:none}
  `;
  document.head.appendChild(css);
  const box = document.createElement('div'); box.className = 'cafe'; document.body.appendChild(box);

  async function api(body) {
    const r = await fetch(CAFE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room, token, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'http'), { code: j.error, hours: j.hours, menu: j.menu });
    return j;
  }

  // Из корзины уходит то, чего в меню больше нет (блюдо сняли, убрали размер). Возвращает, убрали ли что-то
  function prune() {
    const all = items(); let gone = false;
    for (const [k, c] of Object.entries(cart)) {
      const it = all.get(c.id);
      if (!it || (it.v && it.v.length ? !it.v.some(v => v.id === c.v) : !!c.v)) { delete cart[k]; gone = true; }
    }
    if (gone) keep();
    return gone;
  }
  // Свежее меню. Возвращает, изменилось ли оно; если из-за этого изменилась корзина, гостю об этом скажем
  function fresh(m) {
    if (!m || !m.sections || !m.sections.length || JSON.stringify(m) === JSON.stringify(menu)) return false;
    const was = totalKgs();
    menu = m;
    if (prune() || totalKgs() !== was) fail = 'changed';
    if (!menu.sections.some(x => x.id === sec)) sec = menu.sections[0].id;
    pickOpt = null;
    return true;
  }

  window.openCafe = async function () {
    langLoad(); look = null;
    view = 'menu'; fail = ''; box.classList.add('on');
    window.khArmBack && window.khArmBack(); // системное «Назад» закроет кафе, а не уведёт со страницы
    try { cart = JSON.parse(sessionStorage.getItem('kh-cart') || '{}'); } catch (e) { cart = {}; }
    if (!menu) {
      box.innerHTML = head() + `<div class="cb"><div class="msgc">${tx('load')}</div></div>`;
      try { const r = await api({ action: 'menu' }); menu = r.menu; fx = r.fx; hours = r.hours || null; } catch (e) { menu = null; }
      if (!menu) { box.innerHTML = head() + `<div class="cb"><div class="msgc">${tx('noload')}</div></div>`; return; }
      sec = menu.sections[0].id;
      // корзина пережила перезагрузку страницы, а блюда из неё могли снять
      if (prune()) fail = 'changed';
      draw(); watchHours();
      return;
    }
    // меню уже в памяти страницы, а часы могли смениться (открылось или закрылось): показываем сразу и сверяем с сервером
    draw(); checkHours();
  };
  const close = () => { box.classList.remove('on'); clearTimeout(hoursT); };
  // системное «Назад» (вызывает страница): из корзины — в меню, корзина сохраняется; из меню — закрыть кафе. probe — только узнать, открыто ли
  window.cafeBack = probe => { if (!box.classList.contains('on')) return false; if (probe) return true; if (look) { look = null; draw(); } else if (view === 'cart') { view = 'menu'; draw(); } else close(); return true; };
  // Сверка часов с сервером. Экран перерисовываем, только если кафе открылось или закрылось: перерисовка сбрасывает прокрутку.
  async function checkHours() {
    clearTimeout(hoursT);
    try {
      const r = await api({ action: 'menu' }), was = shut();
      hours = r.hours || null;
      const news = r.menu === null ? (menu = null, true) : fresh(r.menu); // null — в кафе сейчас нет ни одного блюда
      if ((news || was !== shut()) && box.classList.contains('on') && !sending) draw();
    } catch (e) {}
    watchHours();
  }
  // Пока гость смотрит закрытое кафе, раз в минуту проверяем, не открылось ли оно: кнопка заказа оживёт сама
  function watchHours() { clearTimeout(hoursT); if (shut() && box.isConnected && box.classList.contains('on')) hoursT = setTimeout(checkHours, 60e3); }
  const shutBar = () => shut() ? `<div class="shut">${ic('clock')}<span>${esc(tx('closed')(hours.from, hours.till))}</span></div>` : '';
  // меню обновилось, и корзина или сумма изменились — плашка и в меню, и в корзине (опустевшую корзину не открыть)
  const changedBar = () => `<div class="shut" style="margin-top:12px">${ic('clock')}<span>${esc(tx('changed'))}</span></div>`;
  const keep = () => sessionStorage.setItem('kh-cart', JSON.stringify(cart));

  function head() {
    const back = view === 'cart' ? `<button class="xbtn" data-c="back" aria-label="back">${ic('back')}</button>` : '';
    const title = view === 'cart' ? tx('cart') : (menu ? nm(menu.name) : tx('title'));
    return `<div class="ch"><div class="cht">${back}<b>${esc(title)}</b><label class="lng">${ic('cf_globe')}<span>${cl.toUpperCase()}</span><select id="cafeLang" aria-label="Language">${Object.entries(LNAME).map(([l, n]) => `<option value="${l}"${l === cl ? ' selected' : ''}>${n}</option>`).join('')}</select></label><button class="xbtn" data-c="close" aria-label="close">${ic('x')}</button></div>
      ${shutBar()}<div class="seg">${CURS.filter(([c]) => rate(c)).map(([c, s]) => `<button data-cur="${c}" class="${c === cur ? 'on' : ''}">${s === 'сом' ? som() : s + ' ' + c}</button>`).join('')}</div>
      ${view === 'menu' && menu ? `<div class="chips">${menu.sections.map(s => { const v = secv(s); return `<button data-sec="${s.id}" class="${s.id === sec ? 'on' : ''}" style="${v.st}"><span class="ti">${ic(v.i)}</span><span class="l">${esc(nm(s.n))}</span></button>`; }).join('')}</div>` : ''}</div>`;
  }

  function qtyIn(id) { return Object.values(cart).filter(c => c.id === id).reduce((s, c) => s + c.q, 0); }
  // Фото блюда: квадрат в списке, по нажатию — большое. Хотя бы у одного блюда раздела есть фото — у остальных значок, чтобы названия стояли ровно
  const PHOTOS = 'https://drbgghnbymqosxeijxhh.supabase.co/storage/v1/object/public/cafe-photos/';
  let look = null; // блюдо, открытое большим фото
  const pic = (it, s) => it.ph ? `<button class="ph" data-look="${esc(it.id)}" aria-label="${esc(nm(it.n))}"><img src="${PHOTOS}${esc(it.ph)}-s.jpg" alt="" loading="lazy"></button>` : s.items.some(x => x.ph) ? `<span class="ph">${ic(secv(s).i)}</span>` : '';
  function lookSheet() {
    const it = look && items().get(look); if (!it) { look = null; return ''; }
    return `<div class="look" data-lookbg><div class="lksh" role="dialog" aria-label="${esc(nm(it.n))}"><button class="xbtn" data-c="unlook" aria-label="close">${ic('x')}</button>${it.ph ? `<img class="big" src="${PHOTOS}${esc(it.ph)}.jpg" alt="">` : ''}${itemRow(it)}${it.d ? `<p>${esc(nm(it.d))}</p>` : ''}</div></div>`;
  }
  function itemRow(it, s) {
    const q = qtyIn(it.id);
    let extra = '';
    if (it.v && it.v.length) {
      extra = `<div class="vars">${it.v.map(v => { const k = key(it.id, v.id); const n = cart[k]?.q || 0; return `<button data-addv="${it.id}" data-v="${v.id}" class="${n ? 'in' : ''}">${esc(nm(v.n))} <i>${money(v.p)}</i>${n ? ` · ${n}` : ''}</button>`; }).join('')}</div>`;
    } else if (it.o && pickOpt === it.id) {
      extra = `<div class="opt"><small style="color:var(--mute)">${tx('choose')}: ${esc(nm(it.o.n))}</small>${it.o.c.map(c => `<button data-addo="${it.id}" data-o="${c.id}">${esc(nm(c.n))}</button>`).join('')}</div>`;
    }
    const step = it.v && it.v.length ? (q ? `<div class="stp"><span>${q}</span></div>` : '')
      : `<div class="stp">${q ? `<button data-dec="${it.id}" aria-label="-">${ic('minus')}</button><span>${q}</span>` : ''}<button class="add" data-inc="${it.id}" aria-label="+">${ic('plus')}</button></div>`;
    const priceTxt = it.v && it.v.length ? it.v.map(v => `${nm(v.n)} ${money(v.p)}`).join(' · ') : money(it.p);
    return `<div class="row">${s ? pic(it, s) : ''}<div class="t"><b>${esc(nm(it.n))}</b><small class="p">${esc(priceTxt)}</small>${extra}</div>${step}</div>`;
  }
  let pickOpt = null;

  // перерисовка не должна возвращать список к началу: место прокрутки держим, пока открыт тот же раздел
  let drawn = '';
  function draw() {
    const at = view + '|' + sec, old = box.querySelector('.cb'), y = old && drawn === at ? old.scrollTop : 0;
    box.lang = cl; paint(); drawn = at;
    const cb = box.querySelector('.cb'); if (cb && y) cb.scrollTop = y;
  }
  function paint() {
    if (!menu) { box.innerHTML = head() + `<div class="cb"><div class="msgc">${tx('noload')}</div></div>`; return; }
    if (view === 'cart') return drawCart();
    const s = menu.sections.find(x => x.id === sec) || menu.sections[0];
    const n = count(), t = totalKgs();
    const sv = secv(s), oldCh = box.querySelector('.chips'), sl = oldCh ? oldCh.scrollLeft : 0;
    box.innerHTML = head() + `<div class="cb">${fail === 'changed' ? changedBar() : ''}<div class="sh" style="${sv.st}"><span class="ti">${ic(sv.i)}</span><b>${esc(nm(s.n))}</b></div><div class="grp">${s.items.map(it => itemRow(it, s)).join('')}</div>
      ${menu.note ? `<p class="note">${esc(nm(menu.note))}</p>` : ''}</div>
      <div class="foot"><button class="cartbtn" data-c="cart" ${n ? '' : 'disabled'}>${ic('bag')}<b>${n ? tx('cart') : tx('empty')}</b>${n ? `<span class="n">${n}</span><span class="s">${money(t)}</span>` : ''}</button></div>` + lookSheet();
    const ch = box.querySelector('.chips'); if (ch) { ch.scrollLeft = sl; const on = ch.querySelector('.on'); if (on) { const r = on.getBoundingClientRect(), cr = ch.getBoundingClientRect(); if (r.left < cr.left || r.right > cr.right) ch.scrollLeft += r.left - cr.left - 12; } }
  }

  function drawCart() {
    const all = items(), lines = Object.entries(cart).filter(([, c]) => all.get(c.id));
    const t = totalKgs();
    const rows = lines.map(([k, c]) => {
      const it = all.get(c.id), v = it.v?.find(x => x.id === c.v), o = it.o?.c.find(x => x.id === c.o);
      const sub = [v && nm(v.n), o && nm(o.n)].filter(Boolean).join(', ');
      return `<div class="row"><div class="t"><b>${esc(nm(it.n))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}<small class="p">${money(priceOf(it, c.v) * c.q)}</small></div>
        <div class="stp"><button data-kdec="${esc(k)}" aria-label="-">${ic('minus')}</button><span>${c.q}</span><button class="add" data-kinc="${esc(k)}" aria-label="+">${ic('plus')}</button></div></div>`;
    }).join('');
    const kgs = money(t, 'KGS');
    box.innerHTML = head() + `<div class="cb">${lines.length ? `<div class="grp">${rows}</div>
      <textarea id="cafeNote" rows="2" maxlength="200" placeholder="${esc(tx('note'))}">${esc(sessionStorage.getItem('kh-cart-note') || '')}</textarea>
      ${fail === 'changed' ? changedBar() : fail ? `<div class="shut" style="background:#ffe5e3;color:#8a1c16;margin-top:12px">${ic('phone')}<span>${esc(tx(fail))}</span></div>${typeof callBtn === 'function' ? callBtn(false) : ''}` : ''}
      <div class="tot"><div class="big"><span>${tx('total')}</span><span>${money(t)}</span></div>${cur !== 'KGS' && rate(cur) ? `<small>= ${kgs}</small>` : ''}</div>
      <p class="note">${tx('pay')}${cur !== 'KGS' ? ' ' + tx('fx')(fx && fx.date) : ''}</p>` : `<div class="msgc">${fail === 'changed' ? esc(tx('changed')) : tx('empty')}</div>`}</div>
      <div class="foot"><button class="cartbtn" data-c="order" ${lines.length && !sending && !shut() ? '' : 'disabled'}>${ic(shut() ? 'clock' : 'send')}<b>${esc(shut() ? tx('opens')(hours.from) : tx('order'))}</b><span class="s">${money(t)}</span></button></div>`;
  }

  function add(id, v, o) { const k = key(id, v, o); cart[k] = cart[k] || { id, v: v || null, o: o || null, q: 0 }; cart[k].q = Math.min(20, cart[k].q + 1); keep(); }
  function dec(k) { if (!cart[k]) return; cart[k].q--; if (cart[k].q <= 0) delete cart[k]; keep(); }

  box.addEventListener('change', e => { if (e.target.id === 'cafeLang') { langSet2(e.target.value); draw(); } });
  box.addEventListener('input', e => { if (e.target.id === 'cafeNote') sessionStorage.setItem('kh-cart-note', e.target.value); });
  box.addEventListener('click', async e => {
    if (e.target.hasAttribute('data-lookbg')) { look = null; return draw(); }
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset, all = items();
    if (d.look) { look = d.look; window.khArmBack && window.khArmBack(1); return draw(); } // большое фото — второй слой для «Назад»
    if (d.c === 'unlook') { look = null; return draw(); }
    if (d.c === 'close') return close();
    if (d.c === 'back') { view = 'menu'; return draw(); }
    if (d.c === 'cart') { view = 'cart'; window.khArmBack && window.khArmBack(1); return draw(); } // корзина — второй слой для «Назад»
    if (d.cur) { cur = d.cur; localStorage.setItem('kh-cafe-cur', cur); if (CUR_LANG[cur]) langSet2(CUR_LANG[cur]); return draw(); }
    if (d.sec) { sec = d.sec; pickOpt = null; draw(); box.querySelector('.cb').scrollTop = 0; return; }
    if (d.inc) { const it = all.get(d.inc); if (it.o) { pickOpt = pickOpt === it.id ? null : it.id; return draw(); } add(it.id); return draw(); }
    if (d.addo) { add(d.addo, null, d.o); pickOpt = null; return draw(); }
    if (d.addv) { add(d.addv, d.v); return draw(); }
    if (d.dec) { const ks = Object.keys(cart).filter(k => cart[k].id === d.dec); if (ks.length) dec(ks[ks.length - 1]); return draw(); }
    if (d.kinc) { cart[d.kinc].q = Math.min(20, cart[d.kinc].q + 1); keep(); return draw(); }
    if (d.kdec) { dec(d.kdec); return draw(); }
    if (d.c === 'order' && !sending && !shut()) {
      sending = true; fail = ''; drawCart();
      const note = (sessionStorage.getItem('kh-cart-note') || '').trim();
      try {
        const r = await api({ action: 'order', lang: ui, currency: cur, note, total: totalKgs(), items: Object.values(cart).map(c => ({ id: c.id, v: c.v, o: c.o, q: c.q })) });
        const [summary, doneTxt] = asGuest(() => { const x = r.lines.map(l => `${l.name} ×${l.qty}`).join(', ') + ` — ${money(r.total_kgs)}${cur !== 'KGS' && rate(cur) ? ` (${money(r.total_kgs, 'KGS')})` : ''}`; return [x, tx('done')(x)]; });
        cart = {}; keep(); sessionStorage.removeItem('kh-cart-note');
        if (typeof S !== 'undefined' && S && S.msgs) {
          S.msgs.push({ k: 'bot', text: doneTxt, ticket: r.ticket });
          if (typeof tickets !== 'undefined') tickets[r.ticket] = 'new';
          try { save(); render(); } catch (er) {}
        }
        close();
      } catch (er) {
        // кафе закрылось, пока гость выбирал: корзина остаётся, вверху появляется плашка с часами, кнопка заказа ждёт открытия
        if (er.code === 'closed') hours = { ...(er.hours || {}), open: false };
        else fail = er.code === 'busy' ? 'busy' : er.code === 'changed' ? 'changed' : 'err'; // корзина остаётся, причина — над итогом
        if (er.code === 'changed') { fresh(er.menu); prune(); }
        if (er.code === 'menu') menu = null; // все блюда сняты
        // гость закрыл кафе, пока заказ отправлялся: о неудаче говорим в чате, иначе он решит, что заказ ушёл
        if (!box.classList.contains('on') && typeof S !== 'undefined' && S && S.msgs) {
          S.msgs.push({ k: 'bot', text: asGuest(() => er.code === 'closed' ? tx('closed')(hours.from, hours.till) : tx(fail)), call: 'rec' });
          try { save(); render(); } catch (e2) {}
        }
      }
      sending = false; if (box.classList.contains('on')) draw();
      watchHours();
    }
  });
  window.cafeTileLabel = () => (TX[ui] || TX.en).tile;
})();
