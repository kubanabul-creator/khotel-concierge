// Подставные данные для гостевой страницы без сервера: переписка номера 204 и ответы сервера в памяти.
// window.__read = [id…] — какие сообщения гостя «прочитал» сотрудник; window.__newMsgs — новые ответы сотрудника.
(function () {
  var now = Date.now(), room = '204', m = function (x) { return now - x * 60000; };
  if (!sessionStorage.getItem('g-seeded')) {
    sessionStorage.setItem('g-seeded', '1');
    var set = function (k, v) { localStorage.setItem(k, JSON.stringify(v)); };
    set('kh-auth', { room: room, token: 'test' }); set('kh-ui', 'en'); set('kh-guide', true); set('kh-lang', true);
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
  window.fetch = function (url, opt) {
    if (String(url).indexOf('/functions/v1/') >= 0) {
      var b = {}; try { b = JSON.parse(opt.body); } catch (e) {}
      window.__calls.push(b);
      var out = b.action === 'hello' ? { card: {}, services: [] }
        : b.action === 'status' ? { tickets: [{ id: 101, status: 'accepted', accepted_by: 'Айгуль', guest_rating: null }], messages: window.__newMsgs, read: window.__read }
        : b.action === 'ask' ? { reply: 'Thank you, I have passed your reply to our staff member.', lang: 'en', verdict: 'clarify', ticket: null, relayed: true, msg: 7 } : {};
      return new Promise(function (res) { setTimeout(function () { res(new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } })); }, b.action === 'ask' ? 1200 : 50); });
    }
    return rf(url, opt);
  };
})();
