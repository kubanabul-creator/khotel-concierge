// Раздел «Лента смены»: общая лента хаускипинга и ресепшна вместо группы WhatsApp.
// События раздела «Номера» (заезд, выезд, убрано, принято, продлил, мини-бар, заметки) попадают сюда сами — триггер в базе.
// Сотрудники пишут текст, прикладывают фото и голосовые, под объявлениями и происшествиями отмечают «Прочитал(а)».
// «@Имя» в тексте адресует сообщение сотруднику: его видят все, а названный получает отметку «Вам» и своё уведомление.
// Отдельного поля в базе нет: кому адресовано, читается из текста (так же считает feedHook в функции concierge).
// Данные: таблица feed, файлы в бакете feed-media.

import { initVoice, meter } from './voice.js';
import { keepPlace, seen, settle } from './keep.js';

const EV = {
  checkin: ['user', 'blue'], checkout: ['door', 'orange'], extend: ['checkc', 'green'], cleaning: ['broom', 'grey'],
  cleaned: ['sparkles', 'violet'], ready: ['checkc', 'green'], back: ['undo', 'red'], ooo: ['ban', 'grey'], sale: ['undo', 'grey'],
  minibar: ['candy', 'grey'], note: ['note', 'grey'], handover: ['clipboard', 'grey'],
};
const KINDS = [['msg', 'Сообщение'], ['announce', 'Объявление'], ['incident', 'Происшествие']];
const LATE_MIN = 3, PAGE = 150;
// объявление и происшествие уходят уведомлением всем: перед отправкой переспрашиваем
const SURE = { incident: ['Отправить как происшествие?', 'Срочное уведомление получат все сотрудники, включая тех, кто отдыхает.'], announce: ['Отправить объявление всем?', 'Уведомление получат все сотрудники.'] };

// onRoom(номер) — открыть карточку в «Номерах» (canRoom — открыт ли сотруднику этот раздел), ask — окно вопроса панели
export function initFeed({ sb, me, esc, root, roleName, onUnread, onNew, onRoom, canRoom, ask, work, acts, sees, onTask }) {
  let items = [], rooms = [], loaded = false, loading = false, chan = null, pres = null, subbed = false, kind = 'msg', file = null, rec = null, recT = 0, recBusy = false, online = [], busy = false, more = true, moreBusy = false, pinUntil = 0, peekN = 0, peekAt = 0, recCancel = false, voiceUp = 0, staffRows = [], people = [], alias = [], byFn = false, peopleAt = 0, at = null, atSkip = -1;
  // подписанные ссылки на фото и голосовые: выдаются на 6 часов, через 5 берём заново
  const urls = {}, TTL = 5 * 3600e3;
  const url = m => urls[m] && Date.now() - urls[m].at < TTL ? urls[m].u : '';
  const q = s => root.querySelector(s);
  const ic = window.ic;
  const seenKey = 'kh-feed-seen-' + me.login;
  const visible = () => !root.classList.contains('hide') && document.visibilityState === 'visible';
  const hm = v => new Date(v).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const dayKey = v => new Date(v).toLocaleDateString('sv-SE');
  const dayName = v => { const k = dayKey(v), t = dayKey(Date.now()), y = dayKey(Date.now() - 864e5); return k === t ? 'Сегодня' : k === y ? 'Вчера' : new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }); };
  const mine = x => x.by_login === me.login;
  const acked = x => (x.acks || []).some(a => a.login === me.login);
  // отметку ждём только от объявлений и происшествий: состояние заездов и выездов видно в «Номерах»
  const needAck = x => x.kind === 'announce' || x.kind === 'incident';
  // в непрочитанное идут только сообщения людей: автособытия из «Номеров» копились бы десятками
  const counts = x => x.kind !== 'event' && !mine(x);
  const late = x => needAck(x) && !(x.acks || []).length && Date.now() - new Date(x.created_at).getTime() > LATE_MIN * 60000;
  const short = n => { const w = String(n || '').trim().split(/\s+/); return w.length > 1 ? w[0] + ' ' + w[1][0] + '.' : w[0] || ''; };
  const who = x => x.by_name ? esc(short(x.by_name)) + (x.by_role && roleName ? ` <i>${esc(roleName(x.by_role))}</i>` : '') : 'Система';

  // ---- «@Имя»: кому адресовано сообщение ----
  const lc = s => String(s || '').toLowerCase().replace(/ё/g, 'е');
  const norm = s => lc(s).replace(/\s+/g, ' ').trim();
  const isWord = c => !!c && /[\p{L}\p{N}_]/u.test(c);
  const rname = r => r && roleName ? roleName(r) : '';
  // Справочник: у каждого сотрудника подпись после «@» — самое короткое из «Имя», «Имя Ф.», полного имени и логина,
  // что не совпадает ни с кем другим. alias — все варианты, длинные первыми; общий для двоих вариант никого не называет.
  function index(list) {
    const seen = new Map();
    for (const p of list) if (p && p.login && p.name && !seen.has(p.login)) seen.set(p.login, { login: p.login, name: String(p.name).trim(), role: p.role || '', on: p.on_shift, rest: p.rest_until, seen: p.seen_at });
    people = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    const m = new Map(), forms = p => [p.name.split(/\s+/)[0], short(p.name), p.name, p.login];
    for (const p of people) for (const a of new Set(forms(p).map(norm))) if (a) m.set(a, m.has(a) && m.get(a) !== p ? null : p);
    // список неполный — тёзку можем не видеть: подставляем полное имя, сервер по нему не ошибётся
    for (const p of people) p.h = (staffRows.length < 2 ? [p.name] : forms(p)).find(v => m.get(norm(v)) === p) || p.login;
    alias = [...m.entries()].sort((a, b) => b[0].length - a[0].length);
  }
  // Полного списка нет (функции feed_people в базе ещё нет, а таблица staff отдаёт сотруднику только его строку):
  // берём всех, кого видно в ленте — кто писал, кто отмечал события в «Номерах», кто нажимал «Прочитал(а)», кто сейчас в программе.
  // Записи сводки и PMS (без службы) — не люди.
  const SYS = ['svodka', 'exely'];
  function reindex() {
    let known = staffRows;
    if (staffRows.length < 2) {
      const seen = items.filter(x => x.by_login && x.by_name && !SYS.includes(x.by_login) && (x.kind !== 'event' || x.by_role)).map(x => ({ login: x.by_login, name: x.by_name, role: x.by_role }));
      const acks = items.flatMap(x => x.acks || []).filter(a => a && a.login && a.name).map(a => ({ login: a.login, name: a.name, role: '' }));
      // сначала те, у кого известна служба: при повторе логина остаётся первая запись
      known = [...staffRows, ...online, ...seen, ...acks];
    }
    index([...known, { login: me.login, name: me.name, role: me.role }]);
  }
  // Кто на смене: не нажал «Смена закончена» и за последние 12 часов был в программе или работал — отметил номер, написал,
  // прочитал, принял или закрыл заявку. Одного онлайна мало: телефон в кармане, а человек на смене.
  const SHIFT = 12 * 3600e3;
  const restsNow = p => (p.rest && new Date(p.rest) > Date.now()) || online.some(v => v.login === p.login && v.rest) || (p.login === me.login && !!me.rest_until && new Date(me.rest_until) > Date.now());
  // когда человека видели последний раз: сейчас в сети — сейчас, иначе заход в панель (база) или последнее его действие
  function seenBy() {
    const m = new Map(), put = (k, v) => { const t = +new Date(v); if (k && t && t > (m.get(k) || 0)) m.set(k, t); };
    for (const x of items) { put(x.by_login, x.created_at); for (const a of x.acks || []) put(a.login, a.at); }
    for (const a of acts ? acts() : []) put('n:' + a.name, a.at);
    const on = new Set([...online.map(o => o.login), me.login]);
    return p => on.has(p.login) ? Date.now() : Math.max(m.get(p.login) || 0, m.get('n:' + p.name) || 0, p.seen ? +new Date(p.seen) : 0);
  }
  const onShift = (p, at) => !restsNow(p) && (p.on === true || Date.now() - at(p) < SHIFT);
  let peopleJob = null;
  function loadPeople() {
    return peopleJob ||= (async () => {
      // все действующие сотрудники: функция базы feed_people() (login, name, role, on_shift); нет её — таблица staff
      let rows = [];
      try { const r = await sb.rpc('feed_people'); if (!r.error && Array.isArray(r.data)) { rows = r.data; byFn = rows.length > 1; } } catch (e) {}
      peopleAt = Date.now();
      if (rows.length < 2) try { const { data } = await sb.from('staff').select('login,name,role,rest_until').eq('active', true).order('name'); if ((data || []).length > rows.length) rows = data; } catch (e) {}
      staffRows = rows; reindex();
    })();
  }
  // смена меняется в течение дня: открыли подсказку, а списку больше минуты — перечитываем
  async function freshPeople() {
    if (!byFn || Date.now() - peopleAt < 60e3) return;
    peopleAt = Date.now();
    try { const r = await sb.rpc('feed_people'); if (r.error || !Array.isArray(r.data) || r.data.length < 2) return; staffRows = r.data; reindex(); if (at) atSync(); } catch (e) {}
  }
  // Текст по кускам: строка или { p: сотрудник, t: как написано }
  function parts(text) {
    const s = String(text || ''), out = []; let from = 0;
    for (let i = s.indexOf('@'); i >= 0; i = s.indexOf('@', i + 1)) {
      if (isWord(s[i - 1])) continue;
      for (const [a, p] of alias) {
        if (lc(s.substr(i + 1, a.length)) !== a || (isWord(a[a.length - 1]) && isWord(s[i + 1 + a.length]))) continue;
        if (p) { if (i > from) out.push(s.slice(from, i)); out.push({ p, t: s.substr(i, a.length + 1) }); from = i + 1 + a.length; i = from - 1; }
        break;
      }
    }
    if (from < s.length) out.push(s.slice(from));
    return out;
  }
  const mentions = x => [...new Set(parts(x && x.text).filter(v => v.p).map(v => v.p.login))];
  // ---- ответ на сообщение (feed.reply_to): цитата над текстом, адресован автору исходного ----
  // исходное может быть старше загруженного — такие дочитываем в quotes (null — удалено). Колонки в базе ещё нет — кнопки «Ответить» нет
  const quotes = {}; let reTo = null;
  const canReply = () => items.some(x => 'reply_to' in x);
  const source = x => x.reply_to ? items.find(y => y.id === x.reply_to) || quotes[x.reply_to] : null;
  const brief = x => String(x.text || '').replace(/\s+/g, ' ').trim().slice(0, 140) || (x.audio ? 'Голосовое сообщение' : x.photo ? 'Фото' : 'Сообщение');
  const answersMe = x => { const s = source(x); return !!s && s.by_login === me.login; };
  const toMe = x => !!x && !mine(x) && (answersMe(x) || (String(x.text || '').includes('@') && mentions(x).includes(me.login)));
  const textHtml = x => parts(x.text).map(v => v.p ? `<span class="fd-at${v.p.login === me.login ? ' you' : ''}">${esc(v.t)}</span>` : esc(v).replace(/\n/g, '<br>')).join('');

  root.innerHTML = `
    <div class="fd"><div class="fd-main">
      <div class="fd-on" id="fdOn"></div>
      <div class="fd-list" id="fdList"><p class="orig">Загрузка…</p></div>
      <form class="fd-form" id="fdForm" autocomplete="off">
        <button type="button" class="fd-new hide" id="fdNew">Новые сообщения</button>
        <div class="fd-atl hide" id="fdAtl" role="listbox" aria-label="Кому"></div>
        <div class="fd-atl fd-rl hide" id="fdRl" role="dialog" aria-label="Номер, о котором сообщение"></div>
        <div class="fd-opts">
          <button type="button" class="fd-rm" id="fdRoom" aria-haspopup="dialog" aria-expanded="false"></button>
          <button type="button" class="fd-to" id="fdTo" title="Написать сотруднику">@ Кому</button>
          <div class="seg fd-kind" id="fdKind">${KINDS.map(([k, n]) => `<button type="button" data-k="${k}" class="${k === 'msg' ? 'on' : ''}">${n}</button>`).join('')}</div>
        </div>
        <div class="fd-re-bar hide" id="fdRe"></div>
        <div class="fd-pv hide" id="fdPv"></div>
        <div class="fd-row">
          <label class="fd-ib" title="Фото">${ic('camera')}<input type="file" id="fdFile" accept="image/*" hidden></label>
          <textarea id="fdText" rows="1" placeholder="Сообщение" enterkeyhint="enter"></textarea>
          <div class="fd-rb hide" id="fdRecBar"><b></b><span id="fdRecT" role="timer">0:00</span><div class="vo-w live" id="fdRecW" aria-hidden="true"></div></div>
          <button type="button" class="fd-ib hide" id="fdRecX" title="Отменить запись" aria-label="Отменить запись">${ic('x')}</button>
          <button type="button" class="fd-ib" id="fdMic" title="Голосовое сообщение">${ic('mic')}</button>
          <button type="submit" class="fd-send" id="fdSend" aria-label="Отправить">${ic('send')}</button>
        </div>
        <p class="err" id="fdErr"></p>
      </form></div>
      <aside class="fd-team" id="fdTeam" aria-label="Кто на смене"></aside>
    </div>`;

  // ---- данные ----
  async function load() {
    if (loading) return;
    if (!loaded) {
      loading = true;
      try {
        const [a, b] = await Promise.all([
          sb.from('feed').select('*').order('id', { ascending: false }).limit(PAGE),
          sb.from('rooms').select('number').eq('active', true).neq('number', 'TEST').order('number'),
          loadPeople(),
        ]);
        if (a.error || b.error) throw new Error((a.error || b.error).message);
        items = (a.data || []).slice().sort((x, y) => x.id - y.id); more = (a.data || []).length >= PAGE;
        rooms = (b.data || []).map(x => x.number); reindex();
        loaded = true; listen(); presence(); draw(true);
      } catch (e) {
        q('#fdList').innerHTML = '<p class="empty">Лента не загрузилась. Проверьте интернет.<br><button type="button" class="btn ghost" id="fdRetry">Повторить</button></p>';
        loading = false; return;
      }
      loading = false;
    } else { draw(true); catchUp(); }
    markSeen(); team();
  }
  // realtime не досылает пропущенное (телефон был заблокирован, пропала сеть): дочитываем последние записи
  async function catchUp() {
    if (!loaded) return;
    const { data, error } = await sb.from('feed').select('*').order('id', { ascending: false }).limit(PAGE);
    if (error || !data) return;
    const m = new Map(items.map(x => [x.id, x])); for (const x of data) m.set(x.id, x);
    const before = items.length ? items[items.length - 1].id : 0;
    items = [...m.values()].sort((x, y) => x.id - y.id); reindex();
    const fresh = items.length && items[items.length - 1].id > before;
    // лента прокручена вверх: новое не видно, прочитанным не помечаем (кнопка «Новые сообщения»)
    const end = visible() && nearBottom();
    draw(fresh && end);
    if (end) markSeen(); else unread();
  }

  function listen() {
    if (chan) return;
    chan = sb.channel('feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'feed' }, p => {
        const x = p.new; if (!x || !x.id) return;
        const i = items.findIndex(y => y.id === x.id);
        // при изменении (отметка «Прочитал(а)») длинный текст в событии не приходит — дополняем тем, что уже есть
        if (i >= 0) items[i] = { ...items[i], ...x }; else { items.push(x); items.sort((a, b) => a.id - b.id); if (staffRows.length < 2) reindex(); }
        if (i < 0 && x.kind === 'event') team(); // начали или закончили уборку
        const show = visible(), end = show && (nearBottom() || (i < 0 && mine(x)));
        draw(i < 0 && end);
        if (end) markSeen(); else unread();
        // новая запись, пока лента не на экране: панель даёт звук и плашку
        if (i < 0 && p.eventType === 'INSERT' && !show && !mine(x) && onNew) onNew(x, toMe(x));
      });
    // после обрыва связи подписка восстанавливается сама — дочитываем пропущенное
    chan.subscribe(s => { if (s === 'SUBSCRIBED') { if (subbed) catchUp(); subbed = true; } });
  }
  // кто сейчас в программе: отдельный канал, подключается сразу после входа
  function presence() {
    if (pres) return;
    try {
      pres = sb.channel('feed-on', { config: { presence: { key: me.login } } });
      pres.on('presence', { event: 'sync' }, () => {
        const st = pres.presenceState ? pres.presenceState() : {};
        online = Object.values(st).map(a => a[0]).filter(Boolean);
        if (staffRows.length < 2) reindex();
        drawOnline(); drawTeam(); if (at) atSync();
      });
      pres.subscribe(s => { if (s === 'SUBSCRIBED' && pres.track) track(); });
    } catch (e) {}
  }

  // rest — нажал «Смена закончена»: в подсказку «@ Кому» не попадает, даже если панель открыта
  function track() { try { if (pres && pres.track) Promise.resolve(pres.track({ login: me.login, name: me.name, role: me.role, rest: !!me.rest_until && new Date(me.rest_until) > Date.now() })).catch(() => {}); } catch (e) {} }

  // ---- панель справа (только на компьютере): кто на смене, в сети ли он, чем занят хаускипинг и беллбой ----
  // Занятость отдельно не отмечают: это принятые заявки (work() из staff.html) и начатая в «Номерах» уборка.
  const HK = ['senior', 'maid', 'laundry'], BUSY = [...HK, 'bell'], wide = matchMedia('(min-width:1100px)');
  let cleaning = [];
  async function loadCleaning() {
    if (!wide.matches) return;
    try {
      const { data, error } = await sb.from('room_state').select('room,by_name,updated_at').eq('hk', 'cleaning'); if (error) return;
      // кто начал уборку, точнее знает событие ленты: строку номера мог потом поменять ресепшн
      cleaning = (data || []).map(r => { const e = items.filter(x => x.ev === 'cleaning' && x.room === r.room).pop(); return { room: r.room, login: e && e.by_login, name: e ? e.by_name : r.by_name, at: e ? e.created_at : r.updated_at }; });
    } catch (e) {}
  }
  const since = v => { const m = Math.max(0, Math.round((Date.now() - new Date(v)) / 6e4)); return m < 1 ? 'только что' : m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + m % 60 + ' мин' : ''); };
  function drawTeam() {
    const box = q('#fdTeam'); if (!wide.matches || !loaded || !visible()) return;
    const on = new Set([...online.map(o => o.login), me.login]), tasks = work ? work() : [];
    const seenAt = seenBy(), l = people.filter(p => onShift(p, seenAt));
    const net = p => { if (on.has(p.login)) return 'в сети'; const t = seenAt(p); return t ? 'в сети ' + (Date.now() - t < 6e4 ? 'только что' : since(t) + ' назад') : 'в сети не был(а)'; };
    const groups = new Map();
    for (const p of l) { const g = HK.includes(p.role) ? 'hk' : p.role; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
    const order = ['hk', 'bell', 'front'], at = g => { const i = order.indexOf(g); return i < 0 ? 9 : i; };
    const busy = p => {
      if (!BUSY.includes(p.role)) return '';
      const c = cleaning.filter(r => r.login ? r.login === p.login : r.name === p.name).map(r => `<button type="button" class="fd-job" data-room="${esc(r.room)}"${onRoom && (!canRoom || canRoom()) ? '' : ' disabled'}>Убирает <b>№ ${esc(r.room)}</b> · ${since(r.at)}</button>`);
      const t = tasks.filter(x => x.who === p.name).map(x => `<button type="button" class="fd-job" data-task="${x.id}">${x.room ? `<b>№ ${esc(x.room)}</b> ` : ''}${esc(x.text)} · ${since(x.at)}</button>`);
      // чужие заявки сотруднику могут быть не видны: тогда «без задач» не утверждаем
      return [...c, ...t].join('') || (!sees || sees(p.role) ? '<small class="free">Без задач</small>' : '');
    };
    const st = box.scrollTop;
    box.innerHTML = `<h3>На смене <b>${l.length}</b><small>в сети ${l.filter(p => on.has(p.login)).length}</small></h3>` + [...groups].sort((a, b) => at(a[0]) - at(b[0]) || rname(a[0]).localeCompare(rname(b[0]), 'ru')).map(([g, ps]) =>
      `<h4>${g === 'hk' ? 'Хаускипинг' : esc(rname(g)) || 'Без службы'}</h4>` + ps.sort((a, b) => on.has(b.login) - on.has(a.login) || seenAt(b) - seenAt(a) || a.name.localeCompare(b.name, 'ru')).map(p => `<div class="fd-p${on.has(p.login) ? ' net' : ''}"><span class="fd-ava">${esc(p.name.split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase())}</span><div>
        ${p.login === me.login ? `<span class="fd-pn">${esc(p.name)} <i>вы</i></span>` : `<button type="button" class="fd-pn" data-say="${esc(p.login)}" title="Написать в ленту">${esc(p.name)}</button>`}
        <small class="st">${net(p)}${p.role === 'senior' ? ' · старшая' : ''}</small>${busy(p)}</div></div>`).join('')).join('');
    box.scrollTop = st;
  }
  const team = async () => { await loadCleaning(); drawTeam(); };
  setInterval(() => { if (loaded && visible() && wide.matches) freshPeople().then(team); }, 60e3);
  wide.addEventListener('change', () => { if (loaded) team(); });

  function drawOnline() {
    const seen = new Set(), list = online.filter(o => o.login && !seen.has(o.login) && seen.add(o.login));
    q('#fdOn').innerHTML = list.length ? `<span class="fd-dot"></span>Сейчас в программе: ${list.map(o => `<b>${esc(short(o.name))}</b>${o.role && roleName ? ` <i>${esc(roleName(o.role))}</i>` : ''}`).join(', ')}` : '';
  }

  // ---- непрочитанное ----
  const lastSeen = () => Number(localStorage.getItem(seenKey) || 0);
  function unread() { const l = items.filter(x => x.id > lastSeen() && counts(x)); if (onUnread) onUnread(l.length, l.filter(toMe).length); newBtn(); }
  function markSeen() { if (items.length) localStorage.setItem(seenKey, String(items[items.length - 1].id)); if (onUnread) onUnread(0, 0); newBtn(); }
  // кнопка «Новые сообщения»: лента на экране, прокручена вверх, а внизу есть чужое непрочитанное
  function newBtn() { q('#fdNew').classList.toggle('hide', !(loaded && visible() && !nearBottom() && items.some(x => x.id > lastSeen() && counts(x)))); }

  // ---- вывод ----
  const nearBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
  function media(x) {
    let h = '';
    if (x.photo) h += `<img class="fd-img" data-m="${esc(x.media_bucket + '|' + x.photo)}" alt="фото" loading="lazy">`;
    if (x.audio) h += `<div data-vo="${esc(x.media_bucket + '|' + x.audio)}"></div>`;
    return h;
  }
  // Кто прочитал. В переписке прочтение отмечается само (autoRead), как в группе Telegram: у своих сообщений — галочки и число,
  // имена по нажатию. Кнопкой подтверждают только объявления и происшествия: там важно, что человек принял это к сведению
  const readsOpen = new Set();
  function ticks(x) {
    if (!mine(x) || needAck(x)) return '';
    const n = (x.acks || []).length;
    return n ? `<button type="button" class="fd-tk on" data-reads="${x.id}" aria-expanded="${readsOpen.has(x.id)}" aria-label="Прочитали: ${n}">${ic('checkc')}${n}</button>` : `<span class="fd-tk" title="Отправлено, ещё никто не прочитал">${ic('check')}</span>`;
  }
  function acksLine(x, extra = '') {
    const a = needAck(x) || (mine(x) && readsOpen.has(x.id)) ? x.acks || [] : [];
    const names = a.length ? `<span class="fd-acks">${needAck(x) ? ic('check') + ' ' : 'Прочитали: '}${a.map(v => `${esc(short(v.name))} ${hm(v.at)}`).join(', ')}</span>` : '';
    const btn = needAck(x) && !mine(x) && !acked(x) ? `<button type="button" class="fd-ok" data-ack="${x.id}">Прочитал(а)</button>` : '';
    return names || btn || extra ? `<div class="fd-foot">${names}${btn}${extra}</div>` : '';
  }
  // Сообщение побыло на экране у вошедшего — он его прочитал. Окно должно быть активным: панель, открытая позади других окон, не считается
  let readT = 0, reading = false;
  const autoRead = () => { clearTimeout(readT); readT = setTimeout(readNow, 700); };
  async function readNow() {
    if (reading || !loaded || !visible() || !document.hasFocus()) return;
    const low = q('#fdForm').getBoundingClientRect().top + 4;
    const l = items.filter(x => x.kind === 'msg' && !mine(x) && !acked(x)).filter(x => { const e = q(`#fdList [data-id="${x.id}"]`), r = e && e.getBoundingClientRect(); return r && r.height && r.bottom > 90 && r.bottom <= low; });
    if (!l.length) return;
    reading = true;
    for (const x of l) {
      const { error } = await sb.rpc('feed_ack', { p_id: x.id });
      if (error) break; // нет связи — отметим при следующем просмотре
      if (!acked(x)) { const y = items.find(v => v.id === x.id); if (y && !acked(y)) y.acks = [...(y.acks || []), { login: me.login, name: me.name, at: new Date().toISOString() }]; }
    }
    reading = false;
  }
  window.addEventListener('focus', autoRead);
  function quote(x) {
    if (!x.reply_to) return '';
    const s = source(x);
    if (!s) return `<div class="fd-q">${s === null ? 'Сообщение удалено' : '…'}</div>`;
    return `<button type="button" class="fd-q" data-q="${s.id}" title="Показать сообщение"><b>${s.by_login === me.login ? 'Вы' : esc(short(s.by_name))}</b><span>${esc(brief(s))}</span></button>`;
  }
  async function loadQuotes() {
    const ids = [...new Set(items.filter(x => x.reply_to && source(x) === undefined).map(x => x.reply_to))]; if (!ids.length) return;
    const { data, error } = await sb.from('feed').select('*').in('id', ids); if (error) return;
    for (const id of ids) quotes[id] = (data || []).find(y => y.id === id) || null;
    draw(false);
  }
  // перейти к исходному; если оно выше загруженного — сначала дочитываем до него
  async function goMsg(id) {
    const find = () => q(`#fdList [data-id="${id}"]`);
    if (!find() && items.length) {
      const { data } = await sb.from('feed').select('*').gte('id', id).lt('id', items[0].id).order('id', { ascending: false }).limit(500);
      if (data && data.some(y => y.id === id)) { items = [...data.filter(v => !items.some(y => y.id === v.id)).sort((a, b) => a.id - b.id), ...items]; draw(false); }
    }
    const el = find(); if (!el) { err('Это сообщение слишком старое, в ленте его уже не показать.'); return; }
    pinUntil = 0; el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 1800);
  }
  function setReply(x) {
    reTo = x || null; const b = q('#fdRe'); b.classList.toggle('hide', !reTo);
    b.innerHTML = reTo ? `${ic('undo')}<div><b>${mine(reTo) ? 'Ответ на своё сообщение' : 'Ответ: ' + esc(short(reTo.by_name))}</b><span>${esc(brief(reTo))}</span></div><button type="button" id="fdReX" aria-label="Не отвечать">${ic('x')}</button>` : '';
    if (reTo) q('#fdText').focus();
  }
  function item(x) {
    const room = x.room ? `<span class="fd-room">№ ${esc(x.room)}</span>` : '';
    if (x.kind === 'event') {
      const [icon, col] = EV[x.ev] || ['dot', 'grey'];
      const go = onRoom && x.room && (!canRoom || canRoom()) ? `<button type="button" class="fd-go" data-room="${esc(x.room)}">Открыть номер</button>` : '';
      return `<div class="fd-ev ${col}" data-id="${x.id}"><span class="fd-ei">${ic(icon)}</span><div class="fd-eb"><p>${room}<b>${esc(x.text || '')}</b></p>${media(x)}<small>${who(x)} · ${hm(x.created_at)}</small>${acksLine(x, go)}</div></div>`;
    }
    const head = x.kind === 'announce' ? `<div class="fd-tag">${ic('megaphone')} Объявление всем</div>` : x.kind === 'incident' ? `<div class="fd-tag">${ic('alert')} Происшествие</div>` : '';
    const me2 = toMe(x), you = me2 ? `<div class="fd-tag you">${ic('user')} ${answersMe(x) ? 'Ответ вам' : 'Вам'}</div>` : '';
    return `<div class="fd-msg ${x.kind}${mine(x) ? ' mine' : ''}${late(x) ? ' late' : ''}${me2 ? ' tome' : ''}" data-id="${x.id}"><div class="fd-b">${head}${you}<div class="fd-who"${x.by_login && !mine(x) ? ` data-who="${esc(x.by_login)}" title="Написать ему (ей)"` : ''}>${who(x)}</div>${quote(x)}${room}${x.text ? `<p>${textHtml(x)}</p>` : ''}${media(x)}<div class="fd-ft">${canReply() ? `<button type="button" class="fd-re" data-re="${x.id}">${ic('undo')}Ответить</button>` : ''}<small>${hm(x.created_at)}</small>${ticks(x)}</div>${acksLine(x)}</div></div>`;
  }
  // Лента стоит там, где её оставили: внизу — внизу и остаётся (у сообщений появляются отметки, и они растут),
  // читают старое — прочитанное не уезжает. mark — где стояли, для фото, которые догружаются позже
  const ROW = '[data-id]'; let mark = [];
  const setMark = () => { mark = loaded && visible() && !nearBottom() ? seen(q('#fdList'), ROW).slice(0, 3) : []; autoRead(); };
  function draw(toBottom) {
    if (toBottom || !visible() || !loaded) paint(toBottom);
    else if (nearBottom()) { paint(false); toEnd(); }
    else keepPlace(q('#fdList'), ROW, () => paint(false));
    setMark();
  }
  // Меняем только то, что изменилось: строка с прежней разметкой остаётся на месте вместе с фото и играющим голосовым
  let rowsNow = new Map();
  function patch(box, list) {
    const next = new Map(); let cur = box.firstChild;
    for (const [k, h] of list) {
      const old = rowsNow.get(k); let el = old && old.h === h ? old.el : null;
      if (!el) {
        const t = document.createElement('template'); t.innerHTML = h; el = t.content.firstElementChild;
        // фото уже загружено — переносим, иначе оно мигнёт
        if (old) for (const n of el.querySelectorAll('[data-m]')) { const o = [...old.el.querySelectorAll('[data-m]')].find(v => v.dataset.m === n.dataset.m && v.getAttribute('src')); if (o && url(o.dataset.m)) n.replaceWith(o); }
        for (const n of el.querySelectorAll('[data-vo]')) n.replaceWith(voice.node(n.dataset.vo));
        if (old && old.el === cur) { cur.replaceWith(el); cur = el; }
      }
      next.set(k, { h, el });
      if (el === cur) cur = cur.nextSibling; else box.insertBefore(el, cur);
    }
    while (cur) { const n = cur.nextSibling; cur.remove(); cur = n; }
    rowsNow = next;
  }
  function paint(toBottom) {
    drawTeam();
    const box = q('#fdList');
    if (!items.length) { box.innerHTML = '<p class="empty">Пока пусто. Отметьте заезд или выезд в «Номерах» — событие появится здесь само. Или напишите сообщение ниже.</p>'; return; }
    const list = more ? [['more', '<button type="button" class="btn ghost fd-more" id="fdMore">Показать раньше</button>']] : []; let last = '';
    for (const x of items) { const k = dayKey(x.created_at); if (k !== last) { list.push(['d' + k, `<div class="fd-day"><span>${dayName(x.created_at)}</span></div>`]); last = k; } list.push(['i' + x.id, item(x)]); }
    patch(box, list);
    sign(box); loadQuotes();
    if (toBottom && visible()) { pinUntil = Date.now() + 5000; requestAnimationFrame(toEnd); }
  }
  const toEnd = () => window.scrollTo({ top: document.documentElement.scrollHeight });
  // подписанные ссылки на файлы (бакеты закрытые)
  async function sign(box) {
    const els = [...box.querySelectorAll('[data-m]')], need = {};
    const put = el => { const u = url(el.dataset.m); if (u && el.getAttribute('src') !== u) el.src = u; };
    for (const el of els) { const m = el.dataset.m; if (url(m)) put(el); else { const i = m.indexOf('|'); (need[m.slice(0, i)] ||= new Set()).add(m.slice(i + 1)); } }
    for (const b of Object.keys(need)) {
      const paths = [...need[b]];
      const { data } = await sb.storage.from(b).createSignedUrls(paths, 6 * 3600);
      (data || []).forEach((d, i) => { if (d && d.signedUrl) urls[b + '|' + paths[i]] = { u: d.signedUrl, at: Date.now() }; });
    }
    for (const el of root.querySelectorAll('[data-m]')) put(el);
  }
  const voice = initVoice(async m => {
    if (url(m)) return url(m);
    const i = m.indexOf('|'), { data } = await sb.storage.from(m.slice(0, i)).createSignedUrls([m.slice(i + 1)], 6 * 3600);
    const u = data && data[0] && data[0].signedUrl; if (u) urls[m] = { u, at: Date.now() };
    return u;
  });
  // подсветка «никто не отметил» появляется со временем
  setInterval(() => { if (loaded && visible() && items.some(x => late(x) && !root.querySelector(`[data-id="${x.id}"]`)?.classList.contains('late'))) draw(false); }, 30000);

  // ---- отправка ----
  const err = t => { q('#fdErr').textContent = t || ''; };
  async function shrink(f) {
    try {
      const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    } catch (e) { return f; }
  }
  async function upload(blob, ext, type) {
    const path = `${new Date().toISOString().slice(0, 10)}/${me.login}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('feed-media').upload(path, blob, { contentType: type });
    if (error) throw new Error(error.message);
    return path;
  }
  async function send(extra) {
    if (busy) return;
    const text = q('#fdText').value.trim();
    if (!text && !file && !(extra && extra.audio)) return;
    busy = true; q('#fdSend').disabled = true; err('');
    // у голосового спросили ещё до загрузки записи
    if (!extra && !(await sure(kind))) { busy = false; q('#fdSend').disabled = false; return; }
    try {
      const row = { kind, room: roomNo || null, text: text || null, ...(reTo ? { reply_to: reTo.id } : {}), ...(extra || {}) };
      if (file) { const b = await shrink(file); row.photo = await upload(b, 'jpg', 'image/jpeg'); }
      const { data, error } = await sb.from('feed').insert(row).select().maybeSingle();
      if (error) throw new Error(error.message);
      if (data && data.id && !items.some(y => y.id === data.id)) { items.push(data); }
      q('#fdText').value = ''; setRoom(''); setReply(null); grow(); setFile(null); setKind('msg'); atClose();
      draw(true); markSeen();
    } catch (e) { err('Не отправилось: ' + e.message + '. Проверьте интернет и попробуйте ещё раз.'); }
    busy = false; q('#fdSend').disabled = false;
  }
  async function sure(k) { return !ask || !SURE[k] || !!(await ask(...SURE[k], 'Отправить', 'Отмена')); }
  function setKind(k) { kind = k; root.querySelectorAll('#fdKind button').forEach(b => b.classList.toggle('on', b.dataset.k === k)); q('#fdForm').dataset.kind = k; }
  function setFile(f) {
    file = f || null; if (!f) q('#fdFile').value = '';
    const pv = q('#fdPv'); pv.classList.toggle('hide', !f);
    pv.innerHTML = f ? `${ic('clip')} <span>${esc(f.name || 'Фото')}</span><button type="button" id="fdNoFile" aria-label="Убрать фото">${ic('x')}</button>` : '';
  }
  const grow = () => { const t = q('#fdText'), y = scrollY; t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 132) + 'px'; if (Math.abs(scrollY - y) > 1) window.scrollTo({ top: y }); };

  // ---- номер, о котором сообщение: сетка по этажам над полем ввода вместо системного списка ----
  let roomNo = '';
  function setRoom(n) {
    roomNo = n; const b = q('#fdRoom');
    b.innerHTML = `${n ? '№ ' + esc(n) : 'Без номера'}<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`; b.classList.toggle('on', !!n);
    roomList(false);
  }
  function roomList(open) {
    const box = q('#fdRl'); box.classList.toggle('hide', !open); q('#fdRoom').setAttribute('aria-expanded', open);
    if (!open) return;
    atClose();
    const fl = new Map(); for (const n of rooms) if (n !== '—') { const f = /^\d{3,4}$/.test(n) ? n.slice(0, -2) + ' этаж' : 'Другие'; if (!fl.has(f)) fl.set(f, []); fl.get(f).push(n); }
    const btn = (n, t) => `<button type="button" data-rm="${esc(n)}" aria-pressed="${n === roomNo}" class="${n === roomNo ? 'on' : ''}">${t}</button>`;
    box.innerHTML = `<div class="fd-rg all">${btn('', 'Без номера')}</div>` + [...fl].map(([f, l]) => `<h5>${esc(f)}</h5><div class="fd-rg">${l.map(n => btn(n, esc(n))).join('')}</div>`).join('');
    const c = box.querySelector('.on'); if (c) { c.focus({ preventScroll: true }); c.scrollIntoView({ block: 'nearest' }); }
  }
  setRoom('');
  document.addEventListener('click', e => { if (q('#fdRoom').getAttribute('aria-expanded') === 'true' && !e.target.closest('#fdRl,#fdRoom')) roomList(false); });
  q('#fdForm').addEventListener('keydown', e => { if (e.key === 'Escape' && q('#fdRoom').getAttribute('aria-expanded') === 'true') { roomList(false); q('#fdRoom').focus(); } });

  // ---- подсказка после «@»: кому написать ----
  // «@запрос» перед курсором; null, если «@» стоит внутри слова или упоминание уже дописано
  function atFind() {
    const t = q('#fdText'), pos = t.selectionStart, s = t.value.slice(0, pos), i = s.lastIndexOf('@');
    if (i < 0 || isWord(s[i - 1])) return null;
    const raw = s.slice(i + 1);
    if (raw.length > 40 || /\n/.test(raw) || /^\s/.test(raw) || (raw.match(/\s/g) || []).length > 2) return null;
    const done = parts(s.slice(i)).find(v => v.p);
    if (done && done.t.length < s.length - i) return null;
    return { start: i, end: pos, q: norm(raw) };
  }
  // Поиск: сначала имя с этих букв, потом фамилия или другое слово имени, потом логин, потом служба; кто в программе — выше
  function atList(qn, off = false) {
    const on = new Set(online.map(o => o.login));
    const rank = p => { const n = norm(p.name); return !qn ? 1 : n.startsWith(qn) ? 0 : n.split(' ').some(w => w.startsWith(qn)) ? 1 : lc(p.login).startsWith(qn) ? 2 : norm(rname(p.role)).split(' ').some(w => w.startsWith(qn)) ? 3 : -1; };
    const at = seenBy();
    return people.filter(p => p.login !== me.login && onShift(p, at) !== off).map(p => [rank(p), p]).filter(v => v[0] >= 0)
      .sort((a, b) => a[0] - b[0] || on.has(b[1].login) - on.has(a[1].login) || a[1].name.localeCompare(b[1].name, 'ru')).map(v => v[1]);
  }
  function atDraw() {
    const box = q('#fdAtl'); box.classList.toggle('hide', !at);
    if (!at) { box.innerHTML = ''; return; }
    const on = new Set(online.map(o => o.login)), ini = n => n.split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
    box.innerHTML = at.list.length ? at.list.map((p, i) => `<button type="button" role="option" aria-selected="${i === at.i}" class="fd-ato${i === at.i ? ' on' : ''}" data-at="${i}"><span class="fd-ava">${esc(ini(p.name))}</span><span class="fd-atn"><b>${esc(p.name)}</b>${rname(p.role) ? `<i>${esc(rname(p.role))}</i>` : ''}</span>${on.has(p.login) ? '<span class="fd-dot" title="Сейчас в программе"></span>' : ''}</button>`).join('')
      : `<p class="fd-atz">${at.off ? esc(at.off) + ' — сейчас не на смене' : 'Кроме вас, на смене никого нет'}</p>`;
    if (at.list.length && !at.q) box.insertAdjacentHTML('beforeend', '<p class="fd-atz">Показаны те, кто сейчас на смене</p>');
    const cur = box.querySelector('.on'); if (cur && cur.scrollIntoView) cur.scrollIntoView({ block: 'nearest' });
  }
  function atClose() { at = null; atDraw(); }
  function atSync() {
    const f = atFind();
    if (!f || f.start === atSkip) { if (!f) atSkip = -1; if (at) atClose(); return; }
    atSkip = -1;
    if (!at) freshPeople();
    const list = atList(f.q), off = !list.length && f.q ? atList(f.q, true).slice(0, 3).map(p => p.name).join(', ') : '';
    // по буквам никого нет — подсказку прячем; пустой запрос («@» или кнопка «Кому») показывает всех, кто на смене
    if (!list.length && f.q && !off) { if (at) atClose(); return; }
    const keep = at && at.list[at.i] ? list.findIndex(p => p.login === at.list[at.i].login) : -1;
    at = { ...f, list, off, i: keep >= 0 && at.q === f.q ? keep : 0 }; atDraw();
  }
  function atPick(p) {
    const t = q('#fdText'); if (!at || !p) return;
    const ins = '@' + p.h + ' ', v = t.value;
    t.value = v.slice(0, at.start) + ins + v.slice(at.end).replace(/^ /, '');
    const c = at.start + ins.length; atClose(); t.focus(); t.setSelectionRange(c, c); grow();
  }
  // «@» в поле по кнопке «Кому» или нажатию на имя автора (тогда сразу с его именем)
  function atInsert(p) {
    const t = q('#fdText'), v = t.value, pos = document.activeElement === t ? t.selectionStart : v.length;
    const pre = v.slice(0, pos), gap = pre && !/\s$/.test(pre) ? ' ' : '', ins = gap + '@' + (p ? p.h + ' ' : '');
    t.value = pre + ins + v.slice(pos); const c = pos + ins.length;
    t.focus(); t.setSelectionRange(c, c); grow(); atSkip = -1; atSync();
  }

  // ---- голосовое: пока идёт запись, вместо поля — полоса с временем и громкостью; самолётик отправляет, крестик отменяет ----
  let stopMeter = () => {};
  function recUi() {
    q('.fd-row').classList.toggle('rec', !!rec); q('#fdRecBar').classList.toggle('hide', !rec); q('#fdRecX').classList.toggle('hide', !rec);
    q('#fdRecT').textContent = `${Math.floor(recT / 60)}:${String(recT % 60).padStart(2, '0')}`;
    q('#fdSend').setAttribute('aria-label', rec ? 'Отправить голосовое' : 'Отправить');
    q('#fdText').placeholder = voiceUp ? 'Отправляю голосовое…' : 'Сообщение';
    window.khRec = !!rec; // пока идёт запись, «звонок» не играет (ring.js)
  }
  async function toggleRec() {
    if (rec) { rec.stop(); return; }
    if (recBusy) return;
    err('');
    if (!navigator.mediaDevices || !window.MediaRecorder) { err('Этот браузер не умеет записывать голос. Напишите текстом.'); return; }
    let stream, timer;
    recBusy = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { recBusy = false; err('Нет доступа к микрофону: разрешите его в настройках браузера.'); return; }
    recBusy = false;
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    const chunks = []; const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    r.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      stream.getTracks().forEach(t => t.stop()); clearInterval(timer); const secs = recT; rec = null; recT = 0; stopMeter(); recUi();
      if (recCancel) { recCancel = false; return; }
      const mime = (r.mimeType || type || 'audio/webm').split(';')[0], ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const blob = new Blob(chunks, { type: mime });
      if (secs < 1 || !blob.size) { err('Запись слишком короткая.'); return; }
      // вид сообщения запоминаем: пока запись загружается, переключатель могли тронуть
      const k = kind; voiceUp++; recUi();
      try { if (await sure(k)) { const path = await upload(blob, ext, mime); while (busy) await new Promise(ok => setTimeout(ok, 150)); await send({ audio: path, kind: k }); } } catch (e) { err('Голосовое не отправилось: ' + e.message); }
      voiceUp--; recUi();
    };
    rec = r; recT = 0; recCancel = false; r.start(); recUi(); stopMeter = meter(stream, q('#fdRecW'));
    timer = setInterval(() => { recT++; recUi(); if (recT >= 120 && r.state !== 'inactive') r.stop(); }, 1000);
  }

  // ---- события интерфейса ----
  q('#fdForm').addEventListener('submit', e => { e.preventDefault(); if (rec) rec.stop(); else send(); });
  q('#fdText').addEventListener('input', () => { grow(); atSync(); });
  // курсор переставили мышью или стрелками влево-вправо
  q('#fdText').addEventListener('click', atSync);
  q('#fdText').addEventListener('keyup', e => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) atSync(); });
  q('#fdText').addEventListener('blur', () => setTimeout(() => { if (at && document.activeElement !== q('#fdText')) atClose(); }, 200));
  q('#fdText').addEventListener('keydown', e => {
    if (e.key === 'Escape' && !at && reTo) { e.preventDefault(); setReply(null); return; }
    if (!at) return;
    const n = at.list.length;
    if (n && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); at.i = (at.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; atDraw(); }
    else if (n && (e.key === 'Enter' || e.key === 'Tab') && !e.isComposing) { e.preventDefault(); e.stopImmediatePropagation(); atPick(at.list[at.i]); }
    else if (e.key === 'Escape') { e.preventDefault(); atSkip = at.start; atClose(); }
  });
  // палец или мышь по строке подсказки: поле ввода не теряет курсор
  q('#fdAtl').addEventListener('pointerdown', e => { if (e.target.closest('.fd-ato')) e.preventDefault(); });
  q('#fdText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(max-width:999px)').matches) { e.preventDefault(); send(); } });
  q('#fdFile').addEventListener('change', e => setFile(e.target.files[0]));
  q('#fdMic').addEventListener('click', toggleRec);
  q('#fdRecX').addEventListener('click', () => { if (rec) { recCancel = true; rec.stop(); } });
  q('#fdNew').addEventListener('click', () => { toEnd(); markSeen(); });
  // докрутили до конца — всё прочитано
  window.addEventListener('scroll', () => { if (loaded && items.length && visible() && items[items.length - 1].id > lastSeen() && nearBottom()) markSeen(); }, { passive: true });
  root.addEventListener('click', async e => {
    const k = e.target.closest('#fdKind button'); if (k) { setKind(k.dataset.k); return; }
    const rd = e.target.closest('[data-reads]'); if (rd) { const k = +rd.dataset.reads; if (!readsOpen.delete(k)) readsOpen.add(k); draw(false); return; }
    const re = e.target.closest('[data-re]'); if (re) { setReply(items.find(y => y.id === +re.dataset.re)); return; }
    if (e.target.closest('#fdReX')) { setReply(null); q('#fdText').focus(); return; }
    const qt = e.target.closest('[data-q]'); if (qt) { goMsg(+qt.dataset.q); return; }
    if (e.target.closest('#fdNoFile')) { setFile(null); return; }
    const o = e.target.closest('.fd-ato'); if (o) { if (at) atPick(at.list[Number(o.dataset.at)]); return; }
    if (e.target.closest('#fdRoom')) { roomList(q('#fdRoom').getAttribute('aria-expanded') !== 'true'); return; }
    const rm = e.target.closest('[data-rm]'); if (rm) { setRoom(rm.dataset.rm); q('#fdText').focus(); return; }
    if (e.target.closest('#fdTo')) { if (at) { atSkip = at.start; atClose(); q('#fdText').focus(); } else atInsert(null); return; }
    const w = e.target.closest('.fd-who[data-who]'); if (w) { const p = people.find(v => v.login === w.dataset.who); if (p) atInsert(p); return; }
    const say = e.target.closest('[data-say]'); if (say) { const p = people.find(v => v.login === say.dataset.say); if (p) atInsert(p); return; }
    const job = e.target.closest('.fd-job'); if (job) { if (job.dataset.task) { if (onTask) onTask(+job.dataset.task); } else onRoom(job.dataset.room); return; }
    if (e.target.closest('#fdRetry')) { load(); return; }
    const go = e.target.closest('.fd-go'); if (go) { onRoom(go.dataset.room); return; }
    const img = e.target.closest('.fd-img'); if (img && img.src) { window.open(img.src, '_blank'); return; }
    if (e.target.closest('#fdMore')) {
      const first = items[0]; if (!first || moreBusy) return;
      moreBusy = true;
      const { data, error } = await sb.from('feed').select('*').lt('id', first.id).order('id', { ascending: false }).limit(PAGE);
      moreBusy = false;
      if (error) { err('Не загрузилось: ' + error.message); return; }
      more = (data || []).length >= PAGE;
      items = [...(data || []).filter(v => !items.some(y => y.id === v.id)).sort((a, b) => a.id - b.id), ...items];
      // прежние сообщения встают сверху, а то, что читали, остаётся на месте
      const was = seen(q('#fdList'), ROW); paint(false); settle(q('#fdList'), ROW, was); setMark(); return;
    }
    const a = e.target.closest('[data-ack]');
    if (a) {
      a.disabled = true; const id = Number(a.dataset.ack), x = items.find(y => y.id === id);
      const { error } = await sb.rpc('feed_ack', { p_id: id });
      if (error) { a.disabled = false; err('Не сохранилось: ' + error.message); return; }
      if (x && !acked(x)) { x.acks = [...(x.acks || []), { login: me.login, name: me.name, at: new Date().toISOString() }]; draw(false); }
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && loaded) catchUp(); });
  // пока догружаются фото, держим ленту у последнего сообщения; любое движение пальцем или колесом это отменяет
  root.addEventListener('load', e => { if (e.target.matches && e.target.matches('.fd-img') && visible()) { if (Date.now() < pinUntil) toEnd(); else { settle(q('#fdList'), ROW, mark); setMark(); } } }, true);
  let markT = 0; window.addEventListener('scroll', () => { if (!markT) markT = setTimeout(() => { markT = 0; setMark(); }, 120); }, { passive: true });
  ['wheel', 'touchmove'].forEach(t => window.addEventListener(t, () => { pinUntil = 0; }, { passive: true }));

  // непрочитанное считаем и до первого открытия вкладки
  async function peek() {
    presence();
    if (loaded) return unread();
    let list = [];
    if (localStorage.getItem(seenKey) === null) {
      // новое устройство: всё, что уже в ленте, считаем прочитанным, а не показываем «99»
      const { data, error } = await sb.from('feed').select('id').order('id', { ascending: false }).limit(1);
      if (!error) localStorage.setItem(seenKey, String(data && data[0] ? data[0].id : 0));
    } else list = (await sb.from('feed').select('id,by_login,text').neq('kind', 'event').gt('id', lastSeen()).order('id', { ascending: false }).limit(99)).data || [];
    await loadPeople();
    list = list.filter(x => x.by_login !== me.login); peekN = list.length; peekAt = list.filter(toMe).length;
    if (onUnread) onUnread(peekN, peekAt);
    if (!chan) sb.channel('feed-peek').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'feed' }, p => {
      if (loaded || !p.new || p.new.by_login === me.login) return;
      if (p.new.kind !== 'event') { peekN++; if (toMe(p.new)) peekAt++; if (onUnread) onUnread(peekN, peekAt); }
      if (onNew) onNew(p.new, toMe(p.new));
    }).subscribe();
  }

  // busy: пишется или загружается голосовое, выбрано фото, есть недописанный текст — панель не перезагружает страницу сама
  return { load, peek, team: drawTeam, hold: () => { pinUntil = 0; }, shift: () => { track(); peopleAt = 0; drawTeam(); }, busy: () => !!rec || voice.playing() || recBusy || !!voiceUp || !!file || busy || !!q('#fdText').value.trim() || !!roomNo, mentions };
}
