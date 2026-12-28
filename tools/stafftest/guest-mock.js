// Подставные данные для гостевой страницы без сервера: переписка номера 204 и ответы сервера в памяти.
// window.__read = [id…] — какие сообщения гостя «прочитал» сотрудник; window.__newMsgs — новые ответы сотрудника.
// Шаг 5 аудита — что можно включить из консоли:
//   window.__newMsgs.push({ id: 5, text_guest: 'Merhaba', text_ru: 'Здравствуйте', by: 'Айгуль', created_at: new Date().toISOString(), lang: 'tr' })
//     — сообщение сотрудника с языком перевода (lang): вслух читается на нём; без text_guest — по-русски;
//   window.__done = true — заявка 101 выполнена: появляются 👍 / 👎 (оценка запоминается и возвращается в status);
//   window.__told = false — «старый сервер»: «Больше не нужно» по принятой заявке 101 отвечает { ok:false } без told;
//   window.__cafeFail = 'busy' | 'err' — заказ в кафе не проходит (плашка и кнопка звонка в корзине);
//   window.__card = { … } — своя карточка отеля вместо подставной (в подставной пароль Wi-Fi со знаками < & ").
(function () {
  var now = Date.now(), room = '204', m = function (x) { return now - x * 60000; };
  if (!sessionStorage.getItem('g-seeded')) {
    sessionStorage.setItem('g-seeded', '1');
    var set = function (k, v) { localStorage.setItem(k, JSON.stringify(v)); };
    set('kh-auth', { room: room, token: 'test', out: 0 }); set('kh-ui', 'en'); set('kh-guide', true); set('kh-lang', true);
    set('kh-chat-' + room, { ts: now, lastMsg: 1, readUpto: 1, seen: true, msgs: [
      { k: 'me', text: 'What time is breakfast?', at: m(40), tk: 'read' },
      { k: 'bot', text: 'Breakfast is served from 7:00 to 10:30 on the first floor.', at: m(40) },
      { k: 'me', text: 'Could you bring two towels to my room, please?', at: m(15), tk: 'read' },
      { k: 'bot', draft: 'd1', summary: 'Bring 2 towels to room 204', state: 'confirmed', text: 'Bring 2 towels to room 204', at: m(15) },
      { k: 'bot', text: 'Your request has been sent to housekeeping.', ticket: 101, at: m(14) },
      { k: 'staff', text: 'Do you need large or small towels?', name: 'Айгуль', at: m(11) },
      { k: 'me', text: 'Large ones, please', at: m(9), tk: 'dlv', mid: 2 },
      { k: 'bot', text: 'Thank you, I have passed your reply to our staff member.', at: m(9) }
    ] });
  }
  var rf = window.fetch.bind(window);
  window.__read = []; window.__calls = []; window.__newMsgs = [];
  var rated = {}; // оценки гостя по заявкам: status отдаёт их обратно, как настоящий сервер
  window.fetch = function (url, opt) {
    if (String(url).indexOf('/functions/v1/') >= 0) {
      var b = {}; try { b = JSON.parse(opt.body); } catch (e) {}
      window.__calls.push(b);
      // функция cafe: маленькое меню и часы работы (window.__hours = { open:false, from:'08:00', till:'22:00' } — «закрыто»)
      if (String(url).indexOf('/functions/v1/cafe') >= 0) {
        var hh = window.__hours || { open: true };
        var cm = { name: { ru: 'Кафе', en: 'Café', zh: '咖啡厅', ky: 'Кафе', tr: 'Kafe' }, sections: [{ id: 'hot', n: { ru: 'Горячее', en: 'Hot dishes', zh: '热菜', ky: 'Ысык тамактар', tr: 'Sıcak yemekler' }, items: [
          { id: 'plov', n: { ru: 'Плов', en: 'Plov', zh: '抓饭', ky: 'Палоо', tr: 'Pilav' }, p: 350, ph: 'plovplovplovplov', d: { ru: 'Рис, говядина, жёлтая морковь', en: 'Rice, beef and yellow carrots', zh: '米饭、牛肉和黄胡萝卜', ky: 'Күрүч, уй эти, сары сабиз' } }, { id: 'lagman', n: { ru: 'Лагман', en: 'Lagman', zh: '拉条子', ky: 'Лагман', tr: 'Lagman' }, p: 320 }] },
          { id: 'coffee', n: { ru: 'Кофе и горячие напитки', en: 'Coffee & hot drinks', ky: 'Кофе жана ысык суусундуктар', tr: 'Kahve ve sıcak içecekler', zh: '咖啡和热饮' }, items: [{ id: 'latte', n: { ru: 'Латте', en: 'Latte' }, p: 220 }] }] };
        // sessionStorage 'mock-gone' = id блюда (или 'all') — его сняли с наличия; переживает перезагрузку
        var gone = sessionStorage.getItem('mock-gone');
        if (gone) { cm.sections.forEach(function (x) { x.items = x.items.filter(function (d) { return gone !== 'all' && d.id !== gone; }); }); cm.sections = cm.sections.filter(function (x) { return x.items.length; }); }
        if (gone === 'all' && b.action === 'menu') return Promise.resolve(new Response(JSON.stringify({ menu: null, fx: null, hours: hh }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
        // window.__cafeFail = 'changed' — меню обновилось, пока гость собирал заказ: плов подорожал, лагман сняли
        if (b.action === 'order' && window.__cafeFail === 'changed') { window.__cafeFail = ''; var nm2 = JSON.parse(JSON.stringify(cm)); nm2.sections[0].items = [{ id: 'plov', n: { ru: 'Плов', en: 'Plov' }, p: 390 }]; return new Promise(function (res) { setTimeout(function () { res(new Response(JSON.stringify({ error: 'changed', menu: nm2 }), { status: 409, headers: { 'Content-Type': 'application/json' } })); }, 80); }); }
        var co = b.action === 'menu' ? { menu: cm, fx: { USD: 87.4, RUB: 1.05, CNY: 12.1, date: '26.12.2026' }, hours: hh }
          : b.action === 'order' ? (window.__cafeFail ? { __status: window.__cafeFail === 'busy' ? 429 : 500, error: window.__cafeFail === 'busy' ? 'busy' : 'ticket' } : hh.open ? { ok: true, ticket: 700, total_kgs: 350, currency: 'KGS', total_cur: null, lines: [{ name: 'Plov', qty: 1, sum: 350 }] } : { __status: 409, error: 'closed', hours: hh }) : {};
        var cst = co.__status || 200; delete co.__status;
        return new Promise(function (res) { setTimeout(function () { res(new Response(JSON.stringify(co), { status: cst, headers: { 'Content-Type': 'application/json' } })); }, 80); });
      }
      // sessionStorage 'mock-left' = 'new' | 'final' — гость выехал только что или больше 10 минут назад (сервер отвечает 410)
      var gl = sessionStorage.getItem('mock-left');
      if (gl && b.out === 0) return Promise.resolve(new Response(JSON.stringify({ error: 'left', final: gl === 'final' }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
      var out = b.action === 'hello' ? { out: gl ? 9 : 0, card: window.__card || { phone: '+996 555 000 000', wifi_name: 'KHotel', wifi_pass: 'te<st>&"1234' }, services: [], breakfast: window.__bf === undefined ? { from: '07:00', to: '10:00', floor: 1 } : window.__bf }
        // завтрак в номер: window.__bfFail = 409 | 429 | 500 — просьба не проходит
        : b.action === 'breakfast' ? (window.__bfFail ? { __status: window.__bfFail, error: 'time' } : (window.__tk = (window.__tk || []).concat({ id: 800, status: 'new', staff_role: 'waiter', due_at: b.at, created_at: new Date().toISOString() }), { ok: true, ticket: 800, parts: [{ id: 800, staff_role: 'waiter', due_at: b.at }] }))
        : b.action === 'status' ? { tickets: [{ id: 101, status: window.__done ? 'done' : 'accepted', accepted_by: 'Айгуль', guest_rating: null }].concat(window.__tk || []).map(function (t) { return rated[t.id] ? Object.assign({}, t, { guest_rating: rated[t.id] }) : t; }), messages: window.__newMsgs, read: window.__read, stay: window.__stay === undefined ? new Date(Date.now() - 3 * 86400e3).toISOString() : window.__stay }
        : b.action === 'ask' ? (window.__ask ? window.__ask(b) : b.tile ? { reply: 'Your request has been passed to our staff. We will take care of it shortly.', lang: 'en', verdict: 'ok', ticket: 200 + window.__calls.length }
          : /help|плохо|fire/i.test(b.text) ? { reply: 'I have urgently passed this to our staff. Someone is coming to you now.', lang: 'en', verdict: 'urgent', ticket: 300 + window.__calls.length }
          : /fail/i.test(b.text) ? null
          : /towels and pizza/i.test(b.text) ? { draft: 'd11', summary: 'Bring 2 towels', lang: 'en', verdict: 'confirm', note: 'Food and drinks are ordered from the café menu: tap the button below to see the dishes and prices.', cafe: true }
          : /pizza/i.test(b.text) ? { reply: 'Food and drinks are ordered from the café menu: tap the button below to see the dishes and prices.', lang: 'en', verdict: 'ok', ticket: null, tickets: [], parts: [], cafe: true }
          : /busy/i.test(b.text) ? { reply: 'Too many messages from this room. Please call reception.', lang: 'en', verdict: 'busy', ticket: null, tickets: [], parts: [], call: 'rec' }
          : /mumble/i.test(b.text) ? { reply: 'Could you please tell me a bit more about what you need?', lang: 'en', verdict: 'clarify', ticket: null }
          : /breakfast time/i.test(b.text) ? { reply: 'Breakfast is included in your rate. Let me check this with our reception. They will reply to you here shortly.', lang: 'en', verdict: 'human', ticket: 620, tickets: [620], parts: [{ id: 620, staff_role: 'front', due_at: null }] }
          : /towels and taxi/i.test(b.text) ? { reply: 'I have passed both requests to our staff.', lang: 'en', verdict: 'ok', ticket: 501, tickets: [501, 502], parts: [{ id: 501, staff_role: 'maid', due_at: null }, { id: 502, staff_role: 'front', due_at: new Date(Date.now() + 9 * 3600e3).toISOString() }] }
          : /late check/i.test(b.text) ? { reply: 'This needs a decision by our reception. I have passed your message to them.', lang: 'en', verdict: 'human', ticket: 503, tickets: [503], parts: [{ id: 503, staff_role: 'front', due_at: null, ask_decision: true }] }
          : /until 20/i.test(b.text) ? { draft: 'd10', summary: 'Bring 2 towels', lang: 'en', verdict: 'confirm', note: 'Sorry, late check-out is possible until 18:00 only.' }
          : /pillow/i.test(b.text) ? { draft: 'd9', summary: 'Bring 1 extra pillow to room 204', lang: 'en', verdict: 'confirm' }
          : { reply: 'Thank you, I have passed your reply to our staff member.', lang: 'en', verdict: 'clarify', ticket: null, relayed: true, msg: 7 })
        : b.action === 'confirm' ? (window.__expired ? { state: 'expired' } : { state: 'confirmed', ticket: 400, reply: 'Your request has been passed to our staff.' })
        : b.action === 'cancel' ? { state: 'cancelled' }
        // принятую заявку (101) сервер не отменяет, а передаёт сотруднику «больше не нужно»: { ok:false, told:true }; остальные отменяет
        : b.action === 'guest_cancel' ? (b.ticket === 101 && !window.__done ? (window.__told === false ? { ok: false } : { ok: false, told: true }) : { ok: true })
        : b.action === 'rate' ? (rated[b.ticket] = b.value, { ok: true }) : {};
      if (out === null) return Promise.reject(new TypeError('Failed to fetch'));
      var st = (out && out.__status) || 200; if (out) delete out.__status;
      return new Promise(function (res) { setTimeout(function () { res(new Response(JSON.stringify(out), { status: st, headers: { 'Content-Type': 'application/json' } })); }, b.action === 'ask' ? 1200 : 50); });
    }
    return rf(url, opt);
  };
})();
