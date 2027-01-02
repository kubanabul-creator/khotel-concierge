// Раздел «Номера»: статусы уборки («Убрано» сразу делает номер готовым к заселению, решение владельца 31.12.2026), мини-бар, заметки и фото, поручения, сводка смены.
// Данные в Supabase: room_state, room_events, minibar_items (мини-бар и штрафы), room_bills (проверка номера и счёт гостю),
// фото в бакете room-photos. Права через RLS (is_staff).
// Сводка ресепшна (room_today) с именами гостей и заметками видна только тем, у кого право hk_front, hk_inspect, hk_stay
// или tickets_all; остальным — функция rooms_today_lite() без имён и заметок (и без событий realtime).

import { som, daysHtml, whenText, listText, noPrice, closeBills, errText } from './bills.js';

const HK = {
  dirty: ['Грязный', 'red'], cleaning: ['Убирается', 'orange'], cleaned: ['Готов к заселению', 'green'],
  inspected: ['Готов к заселению', 'green'], ooo: ['Не продаётся', 'grey'],
};
const TYPES = { std: 'Стандарт', sup: 'Улучшенный', lux: 'Делюкс', fam: 'Семейный' };
const NOTE_CAT = { damage: 'Поломка', harm: 'Порча имущества', lost: 'Забытые вещи', other: 'Другое' };
const NOTE_IC = { damage: 'wrench', harm: 'alert', lost: 'luggage', other: 'note' };
// Отметки номера (room_state.flag): поздний выезд, «выехал, вещи в номере», «не беспокоить» (до времени гостя, без него сутки)
const FLAG = { late_out: ['Поздний выезд', 'out'], luggage: ['Вещи в номере · не убирать', 'late'], dnd: ['Не беспокоить', 'dnd'] };
// «Уборка» — грязные и убираемые вместе (на плитке их различают цвет и подпись); «Сегодня» — выезды и заезды дня
const FILTERS = [['all', 'Все'], ['today', 'Сегодня'], ['left', 'Выехали'], ['dirty', 'Уборка'], ['ready', 'Готовы'], ['occ', 'Гость живёт'], ['ooo', 'Не продаются']];
// отметки о генеральной пишутся событием «статус»: уборкой «Убрано» они не считаются
const UNDONE = 'Отмена: «Убрано»'; // «Убрано» нажали по ошибке и отменили: уборкой не считается
const DEEP_TEXT = ['нужна генеральная уборка', 'генеральная уборка снята'];
// готовые причины в листе вопроса, чтобы не печатать
const WHY_BACK = ['Пыль', 'Постель', 'Санузел', 'Мусор', 'Полотенца', 'Пол'];
const WHY_OOO = ['Ремонт', 'Сантехника', 'Кондиционер', 'Запах'];
// в ilike знаки % и _ означают «что угодно»: в адресе это обычные буквы
const likeExact = s => String(s).replace(/[\\%_]/g, '\\$&');

const wait = ms => new Promise(r => setTimeout(r, ms));
// Запрос, который не бросает исключение: обрыв связи возвращается как { error }, и каждое место записи может его проверить
const run = async p => { try { return await p; } catch (e) { return { data: null, error: e || { message: 'fetch' } }; } };
// Чтение с пределом ожидания: после сна телефона запрос может висеть минуту, а экран должен честно сказать «нет связи».
// Для записи предела нет: запись, которая «не дождалась», могла дойти, и повтор создал бы вторую.
const read = (p, ms = 15000) => Promise.race([run(p), wait(ms).then(() => ({ data: null, error: { message: 'timeout' } }))]);
// Обрыв сети у supabase-js выглядит как «TypeError: Failed to fetch» (в Safari «Load failed») без кода ошибки
const netFail = e => (typeof navigator !== 'undefined' && navigator.onLine === false) || (!!e && !e.code && /fetch|load failed|network|timeout|abort/i.test(e.message || String(e)));
// Ошибка записи простыми словами: чаще всего это связь; отказ базы по правам повтором не лечится, об этом говорим прямо
const failText = (e, what = 'Не сохранилось') => netFail(e) ? `${what}: нет связи. Повторите.`
  : /42501|row-level security|permission denied/i.test(`${e && e.code} ${e && e.message}`) ? `${what}: на это действие нет доступа. Обратитесь к владельцу.`
    : `${what}. Повторите. Если не поможет, покажите это сообщение владельцу: ${(e && e.message) || e}`;

/* ── Форма «Новое поручение»: одна и та же в карточке номера и во вкладке «Заявки» ──
   p — префикс id полей, чтобы на странице могли жить две формы (в карточке номера 'hkT', в панели свой).
   Как пользоваться:
     box.innerHTML = taskFormHtml(esc, 'tk') + '<button class="btn hk-task-send" id="tkSend">Отправить поручение</button>';
     taskFormBind(box, 'tk');                      // один раз после вставки разметки: выбор службы, кнопки «Что», счётчики, день
     const f = taskFormRead(box, 'tk');            // { role, text, due } или { error: 'что не так, по-русски' }
     if (f.error) показать f.error;
     else { const { error } = await sendTask(sb, me, { room, ...f }); if (error) показать error; else taskFormReset(box, 'tk'); }
   taskFormHtml отдаёт только поля («Кому», «Что», «Свой текст», «К какому времени»): кнопку отправки и место
   для сообщения ставит тот, кто вставляет форму. Состояние формы живёт в самой разметке (data-n у кнопок «Что»),
   поэтому читать и сбрасывать её можно из любого места. Стили — hk.css, классы hk-task*; нужны общие .seg, .btn и .hide страницы. */
export const TASK_ROLES = [['maid', 'Хаускипинг'], ['waiter', 'Официант'], ['bell', 'Беллбой'], ['front', 'Ресепшн'], ['eng', 'Инженер']];
// Что носит официант отеля. По словам «Завтрак в номер» база показывает поручение и кухне: ×2 — две порции
const TASK_WAITER = ['Завтрак в номер', 'Посуда и приборы', 'Кипяток', 'Забрать посуду'];
export const TASK_ITEMS = ['Полотенца', 'Вода', 'Тапочки', 'Одеяло', 'Подушка', 'Халат', 'Зубной набор', 'Переходник', 'Утюг', 'Гладильная доска',
  'Доп. кровать', 'Детская кроватка', 'Забрать вещи в прачечную', 'Уборка по просьбе гостя', ...TASK_WAITER];
const TASK_LAUNDRY = 'Забрать вещи в прачечную';
// это действия, а не предметы: количество у них не спрашиваем
const TASK_ONCE = ['Забрать посуду', 'Кипяток', TASK_LAUNDRY, 'Уборка по просьбе гостя'];
const taskEl = (box, p) => box.querySelector('#' + p + 'Form');
const taskN = (b, n) => { b.dataset.n = n; b.classList.toggle('on', n > 0); b.setAttribute('aria-pressed', n > 0 ? 'true' : 'false'); };
// Список выбранного со счётчиками стоит под кнопками, а не внутри них: кнопки не прыгают под пальцем, когда что-то выбрали
// (названия — наши константы без спецсимволов, экранировать нечего)
function taskSel(f, p) {
  const on = [...f.querySelectorAll('[data-ti]')].filter(b => +b.dataset.n > 0 && !TASK_ONCE.includes(TASK_ITEMS[+b.dataset.ti]));
  f.querySelector('#' + p + 'Sel').innerHTML = on.map(b => `<div class="hk-task-row"><span>${TASK_ITEMS[+b.dataset.ti]}</span><span class="hk-cnt"><button type="button" data-tq="-1" data-i="${b.dataset.ti}" aria-label="Меньше">−</button><b>${b.dataset.n}</b><button type="button" data-tq="1" data-i="${b.dataset.ti}" aria-label="Больше">+</button></span></div>`).join('');
}
// У официанта свой набор кнопок «Что», у остальных служб — общий: лишнее прячем и снимаем с него выбор
const taskHid = (n, role) => TASK_WAITER.includes(n) !== (role === 'waiter');
function taskItems(f, p) {
  const rb = f.querySelector('[data-trole].on'), role = rb ? rb.dataset.trole : TASK_ROLES[0][0];
  f.querySelectorAll('[data-ti]').forEach(b => { const off = taskHid(TASK_ITEMS[+b.dataset.ti], role); b.classList.toggle('hide', off); if (off) taskN(b, 0); });
  taskSel(f, p);
}
// «Сегодня / Завтра» и «Без времени» имеют смысл, только когда время выбрано
function taskWhen(f, p) {
  const on = !!f.querySelector('#' + p + 'Time').value;
  f.querySelector('#' + p + 'Day').classList.toggle('off', !on);
  f.querySelector('[data-tclr]').classList.toggle('hide', !on);
}

// Разметка полей формы; esc — экранирование текста страницы, p — префикс id
export function taskFormHtml(esc, p) {
  return `<div class="hk-task" id="${p}Form">
    <div class="hk-task-f"><span class="hk-task-l">Кому</span>
      <div class="seg hk-task-seg" id="${p}Role">${TASK_ROLES.map(([k, v], i) => `<button type="button" data-trole="${k}" class="${i ? '' : 'on'}">${esc(v)}</button>`).join('')}</div></div>
    <div class="hk-task-f"><span class="hk-task-l">Что</span>
      <div class="hk-task-items">${TASK_ITEMS.map((n, i) => `<button type="button" class="btn ghost${taskHid(n, TASK_ROLES[0][0]) ? ' hide' : ''}" data-ti="${i}" data-n="0" aria-pressed="false">${esc(n)}</button>`).join('')}</div>
      <div class="hk-task-sel" id="${p}Sel"></div>
      <input id="${p}Text" maxlength="300" autocomplete="off" placeholder="Свой текст: что ещё нужно" aria-label="Свой текст"></div>
    <div class="hk-task-f"><div class="hk-task-lr"><span class="hk-task-l">К какому времени <i>(необязательно)</i></span><button type="button" class="hk-task-clr hide" data-tclr="1">Без времени</button></div>
      <div class="hk-task-when"><input type="time" id="${p}Time" aria-label="Время">
        <div class="seg off" id="${p}Day"><button type="button" data-tday="0" class="on">Сегодня</button><button type="button" data-tday="1">Завтра</button></div></div></div>
  </div>`;
}

// Обработчики внутри формы; box — любой контейнер, в котором она лежит. Повторный вызов для той же формы ничего не делает
export function taskFormBind(box, p) {
  const f = taskEl(box, p); if (!f || f.dataset.bound) return;
  f.dataset.bound = '1';
  const pick = (sel, b) => f.querySelectorAll(sel).forEach(x => x.classList.toggle('on', x === b));
  f.addEventListener('click', e => {
    const role = e.target.closest('[data-trole]'), day = e.target.closest('[data-tday]'), it = e.target.closest('[data-ti]'), st = e.target.closest('[data-tq]');
    if (role) { pick('[data-trole]', role); taskItems(f, p); }
    else if (day) pick('[data-tday]', day);
    else if (it) { taskN(it, +it.dataset.n ? 0 : 1); taskSel(f, p); }
    // «минус» у единицы снимает выбор
    else if (st) { const b = f.querySelector(`[data-ti="${st.dataset.i}"]`); if (b) { taskN(b, Math.max(0, Math.min(20, +b.dataset.n + +st.dataset.tq))); taskSel(f, p); } }
    else if (e.target.closest('[data-tclr]')) { f.querySelector('#' + p + 'Time').value = ''; taskWhen(f, p); }
  });
  const when = e => { if (e.target.id === p + 'Time') taskWhen(f, p); };
  f.addEventListener('input', when); f.addEventListener('change', when);
}

// «К какому времени»: часы и минуты по Бишкеку (UTC+6, часы там не переводят) → ISO. Время в прошлом не принимаем
export function taskDue(hm, tomorrow, now = Date.now()) {
  const m = /^(\d{1,2})[:.](\d{2})/.exec(String(hm || '').trim());
  if (!m || +m[1] > 23 || +m[2] > 59) return { error: 'Укажите время, например 15:30' };
  const hhmm = m[1].padStart(2, '0') + ':' + m[2];
  const day = new Date(now + 6 * 3600e3 + (tomorrow ? 864e5 : 0)).toISOString().slice(0, 10);
  const at = new Date(`${day}T${hhmm}:00+06:00`);
  if (!(at.getTime() > now)) return { error: `Время ${hhmm} сегодня уже прошло. Выберите «Завтра» или другое время` };
  return { due: at.toISOString() };
}

// Что набрано в форме → { role, text, due } или { error }. text — «Полотенца ×2, Вода» плюс свой текст; due — ISO или null
export function taskFormRead(box, p) {
  const f = taskEl(box, p); if (!f) return { error: 'Форма поручения не найдена' };
  const rb = f.querySelector('[data-trole].on');
  let role = rb ? rb.dataset.trole : TASK_ROLES[0][0];
  const picked = [...f.querySelectorAll('[data-ti]')].filter(b => +b.dataset.n > 0).map(b => [TASK_ITEMS[+b.dataset.ti], +b.dataset.n]);
  const own = f.querySelector('#' + p + 'Text').value.replace(/\s+/g, ' ').trim();
  if (!picked.length && !own) return { error: 'Выберите, что нужно, или напишите своими словами' };
  // свой текст идёт после списка отдельной фразой, поэтому с заглавной буквы: «Полотенца ×2, Вода. И вешалки»
  const text = [picked.map(([n, k]) => n + (k > 1 ? ' ×' + k : '')).join(', '), picked.length && own ? own[0].toUpperCase() + own.slice(1) : own].filter(Boolean).join('. ');
  // прачечная у нас вид заявки хаускипинга: ставим его, когда из кнопок выбрано только «забрать вещи в прачечную»
  if (role === 'maid' && picked.length === 1 && picked[0][0] === TASK_LAUNDRY) role = 'laundry';
  const tm = f.querySelector('#' + p + 'Time').value;
  if (!tm) return { role, text, due: null };
  const db = f.querySelector('[data-tday].on'), w = taskDue(tm, !!db && db.dataset.tday === '1');
  return w.error ? { error: w.error } : { role, text, due: w.due };
}

// Вернуть форму к началу: первая служба, ничего не выбрано, без времени
export function taskFormReset(box, p) {
  const f = taskEl(box, p); if (!f) return;
  for (const sel of ['[data-trole]', '[data-tday]']) f.querySelectorAll(sel).forEach((b, i) => b.classList.toggle('on', !i));
  f.querySelectorAll('[data-ti]').forEach(b => taskN(b, 0));
  f.querySelector('#' + p + 'Text').value = ''; f.querySelector('#' + p + 'Time').value = '';
  taskItems(f, p); taskWhen(f, p);
}

// Записать поручение заявкой. room может быть пустым (поручение без номера). Возвращает { error }: null или готовый
// русский текст для показа. Без .select(): читать заявку чужой службы сотрудник может не иметь права
// people — [{ login, name }]: поручение лично им, у каждого своя заявка (for_login), вместе их держит group_id
export async function sendTask(sb, me, { room, role, text, due, people = [] }) {
  const r = String(room || '').trim();
  const row = {
    room: r || '—', lang: 'ru', guest_text: text, guest_text_ru: text, staff_role: role,
    task_ru: `${r ? `Номер ${r} · ` : ''}${text} (поручил(а) ${me.name})`, urgent: false, reason: 'staff', status: 'new', due_at: due || null,
  };
  const group_id = people.length > 1 ? crypto.randomUUID() : null;
  const { error } = await run(sb.from('tickets').insert(people.length ? people.map(p => ({ ...row, for_login: p.login, for_name: p.name, group_id })) : row));
  return { error: error ? failText(error, 'Поручение не отправлено') : null };
}

export function initHK({ sb, me, esc, root, can, chat, canChat, askBox }) {
  if (root._hkStop) root._hkStop(); // раздел запускают второй раз без перезагрузки страницы: снимаем прежние обработчики и таймер
  let rooms = [], state = {}, today = {}, items = [], filter = 'all', openRoom = null, login = '', chan = null, minibar = {};
  // доска: когда данные удачно загружены в последний раз и чем кончилась последняя попытка
  let loadedAt = 0, loadErr = null, loading = null, again = false;
  // карточка: tok меняется при каждой полной перерисовке (действие, начатое в прежней карточке, не тронет поля новой);
  // evs — история открытого номера, stays — его последние события проживания; flying — сколько своих действий ещё выполняется
  let tok = 0, evs = [], evsFail = false, stays = [], wishBase = '', flying = 0, repaint = false, seq = 0, noteUp = null, shiftH = 0;
  // bills — открытые счета и просьбы проверить номер плюс недавние; mbPics — фото порчи, ещё не отправленные
  let bills = [], mbPics = [];
  // barAsk — номер, где нажали «Убрано» и сначала отмечают мини-бар живущего гостя
  let barAsk = '';
  const touched = {}, touchedT = {}, tried = new Set(), signed = {};
  // undo — что можно отменить одним нажатием; doneAt — когда в номере последний раз нажали «Убрано»;
  // pick — номера, отмеченные в режиме «Выбрать несколько» (null — режим выключен); askQ — очередь листов вопроса
  let undo = null, undoT = 0, guardT = 0, histN = 40, pick = null, picking = false, askQ = Promise.resolve(), askHit = null;
  const doneAt = {}, leftAt = {}; // leftAt — кто выехал сегодня: { at, auto } (auto — отметила сводка, время не настоящее)
  const canInspect = () => can ? can('hk_inspect') : me.owner || ['all', 'senior'].includes(me.role);
  const canClean = () => ['maid', 'senior'].includes(me.role) || canInspect() || canFront(); // кому нужна отметка «Убрано» сразу в нескольких номерах
  const canFront = () => can ? can('hk_front') : me.owner || ['all', 'front'].includes(me.role);
  // уточнить статус гостя (выехал / продлил) может и старшая горничная; снять с продажи и назначить генеральную — не рядовая горничная
  const canStay = () => canFront() || (can ? can('hk_stay') : me.role === 'senior');
  const canManage = () => can ? can('hk_manage') : true;
  const canBill = () => can ? can('bills') : me.owner; // отмечает оплату и списание
  const askedOf = room => bills.find(b => b.room === room && b.status === 'asked');
  // счета нынешнего гостя: долг выехавшего, когда в номере уже новый гость, ему не показываем (он остаётся в «Мини-бар и штрафы»)
  const dueOf = room => bills.filter(b => b.room === room && b.status === 'sent' && !(b.guest_left && state[room] && state[room].occupied)).sort((a, b) => a.id - b.id);
  // Проверка перед выездом: её попросил ресепшн (asked_at), прошло не больше 6 часов и после неё никто не заселился (то же правило —
  // room_checked в базе). Записанное при обычной уборке проверкой не считается: гость ещё живёт. После выезда годится любая.
  const checksOf = room => { const c = stays.find(e => e.kind === 'checkin'); return bills.filter(b => b.room === room && ['ok', 'sent', 'paid', 'waived'].includes(b.status) && (b.asked_at || b.guest_left || !state[room].occupied) && Date.now() - new Date(b.sent_at) < 6 * 3600e3 && !(c && new Date(c.created_at) > new Date(b.sent_at))).sort((a, b) => b.id - a.id); };
  const checkOf = room => checksOf(room).find(b => b.status !== 'sent');
  // Мини-бар живущего гостя (решение 02.01.2027): сколько не хватает до полного набора, столько записывают в счёт и столько же
  // докладывают. mb_short — чего в номере сейчас не хватает и что уже записано: прибавляет база, снимает «Убрано» или «Мини-бар пополнен».
  const shortOf = s => Object.entries((s && s.mb_short) || {}).map(([id, n]) => ({ i: items.find(x => String(x.id) === id), n: +n })).filter(x => x.i && x.n > 0);
  const shortText = L => L.map(x => x.i.name + (x.n > 1 ? ' ×' + x.n : '')).join(', ');
  const todayBills = room => bills.filter(b => b.room === room && ['ok', 'sent', 'paid', 'waived'].includes(b.status) && b.sent_at && dayOf(b.sent_at) === bishkek() && !!b.guest_left === !state[room].occupied);
  // «Убрано» у живущего: спросить про мини-бар, если сегодня его ещё не отмечали
  const needBar = s => !!s.occupied && items.some(i => (i.kind || 'bar') === 'bar') && !todayBills(s.room).length;
  const putBill = b => { const i = bills.findIndex(x => x.id === b.id); if (i < 0) bills.unshift(b); else bills[i] = b; };
  // кому база отдаёт сводку с именами гостей (то же условие, что в политике чтения room_today)
  const fullToday = () => canFront() || canInspect() || canStay() || !!(can && can('tickets_all'));
  const dayOf = v => new Date(v).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bishkek' });
  const bishkek = () => dayOf(Date.now());
  // события дня по порядку: «Убрано», его отмена, заезд и выезд
  const mark = e => { if (e.kind === 'status' && e.hk === 'cleaned') markDone(e); else if (e.kind === 'note' && (e.text || '').startsWith(UNDONE)) delete doneAt[e.room]; else if (e.kind === 'checkin' || e.kind === 'checkout') markLeft(e); };
  const markDone = e => { if (!DEEP_TEXT.includes(e.text) && !(new Date(doneAt[e.room]) >= new Date(e.created_at))) doneAt[e.room] = e.created_at; };
  const markLeft = e => { if (e.kind === 'checkin') delete leftAt[e.room]; else leftAt[e.room] = { at: e.created_at, auto: ['svodka', 'exely'].includes(e.by_login) }; };
  // гость сегодня выехал, номер свободен: горничным это видно на плитке и в списке «Выехали»
  const leftOf = s => { const x = leftAt[s.room]; return x && !s.occupied && dayOf(x.at) === bishkek() ? x : null; };
  const leftText = x => 'гость выехал' + (x.auto ? '' : ' в ' + clock(x.at));
  // гость продлил: отметка действует до названной даты, а без даты — только в день отметки
  const extOn = s => { const day = bishkek(); return !!s.occupied && !!s.ext_on && (s.ext_to ? day <= s.ext_to : day <= s.ext_on); };
  const q = s => root.querySelector(s);
  const t = d => new Date(d).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const clock = d => new Date(d).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const d = v => v && v >= '2000' ? v.slice(8, 10) + '.' + v.slice(5, 7) : '—';
  const short = n => { const w = String(n || '').trim().split(/\s+/); return w.length > 1 ? w[0] + ' ' + w[1][0] + '.' : w[0]; };
  const floor = n => /^\d{3}$/.test(n) ? n[0] : '—';
  // «Не беспокоить до 14:00»: сервер пишет срок в flag_note («до ЧЧ:ММ ДД.ММ», по Бишкеку); без срока отметка держится сутки
  const DND_NOTE = /^до (\d\d):(\d\d) (\d\d)\.(\d\d)$/;
  const dndEnd = s => {
    const at = +new Date(s.flag_at || 0), m = DND_NOTE.exec(s.flag_note || '');
    if (!m) return at + 864e5;
    const y = new Date(at + 6 * 3600e3).getUTCFullYear(), t = k => Date.UTC(k, m[4] - 1, +m[3], +m[1], +m[2]) - 6 * 3600e3;
    return t(y) > at ? t(y) : t(y + 1); // поставили 31 декабря на 1 января
  };
  // дату показываем, только если она не сегодняшняя: «до 14:00», «до 12:00 завтра»
  const dndNote = note => {
    const m = DND_NOTE.exec(note || ''); if (!m) return note;
    const day = n => { const d = new Date(Date.now() + n * 864e5 + 6 * 3600e3); return d.getUTCDate() === +m[3] && d.getUTCMonth() + 1 === +m[4]; };
    return `до ${m[1]}:${m[2]}` + (day(0) ? '' : day(1) ? ' завтра' : ` ${m[3]}.${m[4]}`);
  };
  const flagOf = s => s.flag && FLAG[s.flag] && (s.flag !== 'dnd' || Date.now() < dndEnd(s)) ? s.flag : null;
  const flagText = s => FLAG[s.flag][0].split(' · ')[0] + (s.flag_note ? ' ' + (s.flag === 'dnd' ? dndNote(s.flag_note) : s.flag_note) : '') + (s.flag === 'luggage' ? ' · не убирать' : '');
  const money = n => n ? som(n) : 'цена не задана';
  const nextDay = v => { const x = new Date(v + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  // сводка с именами и без: есть ли гость в номере и ждём ли заезд следом
  const hasGuest = td => td.lite ? !!td.has_guest : !!td.guest;
  const hasArr = td => td.lite ? !!td.arr : !!td.arr_guest;
  // Вставляем разметку, только если она изменилась: лишняя перерисовка сбивает нажатие и заново грузит фото.
  // Фокус на кнопке действия возвращаем на ту же кнопку.
  const put = (el, html) => {
    if (!el || el._h === html) return false;
    const f = document.activeElement, a = f && f !== el && el.contains(f) && f.dataset ? f.dataset.a : '';
    el._h = html; el.innerHTML = html;
    if (a) { const n = el.querySelector(`[data-a="${a}"]`); if (n) n.focus({ preventScroll: true }); }
    return true;
  };
  // Уборка у живущего гостя: статус номера — «Гость живёт» (решение владельца 31.12.2026), поэтому уборка пишется отдельной
  // строкой под ним, а «убран» и «не убирали» берём из «Убрано» за сегодня. Если уборку начали заново или вернули, прежнее
  // «убран» не показываем. [класс строки на плитке, текст, цвет метки в карточке]
  const cleanMark = s => {
    if (!s.occupied) return null;
    if (s.hk === 'ooo') return ['', 'не продаётся', 'grey'];
    if (s.hk === 'cleaning') return ['todo', 'идёт уборка', 'orange'];
    if (s.hk === 'dirty') return ['late', 'нужна уборка', 'red'];
    const at = doneAt[s.room];
    if (at && dayOf(at) === bishkek()) return ['ext', 'убран в ' + clock(at), 'green'];
    return flagOf(s) !== 'dnd' ? ['todo', 'сегодня не убирали', 'orange'] : null;
  };
  // Сообщение рядом с формой: ошибка остаётся, пока не повторят; подтверждение само гаснет
  const say = (sel, text, kind) => {
    const el = q(sel); if (!el) return;
    clearTimeout(el._t); el.textContent = text || ''; el.className = 'hk-msg' + (kind ? ' ' + kind : '');
    if (kind === 'ok') el._t = setTimeout(() => { el.textContent = ''; }, 10000);
  };

  root.innerHTML = `
    <div class="hk-top">
      <div class="seg hk-filter" id="hkFilter">${FILTERS.map(([v, l]) => `<button data-v="${v}" class="${v === 'all' ? 'on' : ''}">${l}<span data-c="${v}"></span></button>`).join('')}</div>
      <button class="btn ghost" id="hkShiftBtn">${ic('clipboard')} Сводка смены</button>
      <button class="btn ghost hide" id="hkPickBtn">${ic('checkc')} Выбрать несколько</button>
      <span class="hk-upd" id="hkUpd"></span>
    </div>
    <div class="hk-net hide" id="hkNet" role="status"><span id="hkNetTx"></span><button class="btn ghost" id="hkReload">Обновить</button></div>
    <div class="hk-net hide" id="hkOld" role="status"></div>
    <p class="hk-msg" id="hkPickMsg" role="status"></p>
    <div id="hkBoard" class="hk-board"></div>
    <div class="hk-pick hide" id="hkPickBar"></div>
    <div class="hk-sheet hide" id="hkSheet"><div class="hk-card" role="dialog" aria-modal="true"></div></div>
    <div class="hk-ask hide" id="hkAsk" role="alertdialog" aria-modal="true"></div>`;

  /* Свой лист вопроса вместо окон браузера (как лист действий на iPhone). Отвечает true или набранной строкой,
     если подтвердили, и null, если отменили. input: { type, value, placeholder, options, single, required, need } */
  const ask = o => (askQ = askQ.then(() => askNow(o))); // пока открыт один вопрос, следующий ждёт
  const inform = (title, text) => ask({ title, text, cancel: null, ok: 'Понятно' });
  function askNow({ title, text = '', ok = 'OK', cancel = 'Отмена', danger, input }) {
    return new Promise(done => {
      const box = q('#hkAsk'), opts = (input && input.options) || [];
      box.innerHTML = `<div class="hk-askbox"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}
        ${opts.length ? `<div class="hk-askopts">${opts.map(v => `<button class="btn ghost" data-o="${esc(v)}" aria-pressed="false">${esc(v)}</button>`).join('')}</div>` : ''}
        ${input && input.type ? `<input id="hkAskIn" type="${input.type}" maxlength="300" autocomplete="off" value="${esc(input.value || '')}" placeholder="${esc(input.placeholder || '')}" aria-label="${esc(input.placeholder || title)}">` : ''}
        <p class="hk-msg err" id="hkAskErr" role="alert"></p>
        <div class="hk-askbtns">${cancel ? `<button class="btn ghost" data-k="no">${esc(cancel)}</button>` : ''}<button class="btn${danger ? ' danger' : ''}" data-k="ok">${esc(ok)}</button></div></div>`;
      const end = v => { askHit = null; box.classList.add('hide'); box.innerHTML = ''; done(v); };
      const mark = (b, on) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); };
      askHit = el => {
        if (el === box) return end(null); // касание фона — отмена
        const o = el.closest('[data-o]');
        if (o) {
          const on = !o.classList.contains('on');
          if (input.single) box.querySelectorAll('[data-o]').forEach(b => mark(b, false));
          mark(o, on); q('#hkAskErr').textContent = ''; return;
        }
        const k = el.closest('[data-k]'); if (!k) return;
        if (k.dataset.k === 'no') return end(null);
        if (!input) return end(true);
        const field = q('#hkAskIn');
        const val = [[...box.querySelectorAll('[data-o]')].filter(b => b.classList.contains('on')).map(b => b.dataset.o).join(', '), field ? field.value.trim() : ''].filter(Boolean).join('. ');
        if (!val && input.required) { q('#hkAskErr').textContent = input.need || 'Напишите причину'; return; }
        end(val || true);
      };
      box.classList.remove('hide');
    });
  }
  // свой обработчик: общий обработчик раздела эти нажатия видеть не должен
  q('#hkAsk').addEventListener('click', e => { e.stopPropagation(); if (askHit) askHit(e.target); });

  // Перечитать доску. Вызовы, пришедшие во время загрузки (таймер, возврат в приложение, «Обновить»), не плодят запросы:
  // они ждут идущую загрузку, а после неё делается ещё одна, свежая.
  function load() {
    if (loading) { again = true; return loading; }
    loading = (async () => { let ok; do { again = false; ok = await pull(); } while (again); return ok; })()
      .catch(e => { console.error(e); return false; }).finally(() => { loading = null; });
    return loading;
  }
  async function pull() {
    const t0 = Date.now(), full = fullToday();
    const [r, s, mi, sess, td, bl, day] = await Promise.all([
      read(sb.from('rooms').select('number,type,active').eq('active', true).neq('number', 'TEST').order('number')),
      read(sb.from('room_state').select('*')),
      read(sb.from('minibar_items').select('*').eq('active', true).order('sort')),
      read(sb.auth.getSession()),
      read(full ? sb.from('room_today').select('*') : sb.rpc('rooms_today_lite')),
      read(sb.from('room_bills').select('*').or(`status.in.(asked,sent),sent_at.gte."${new Date(t0 - 12 * 3600e3).toISOString()}"`).order('id', { ascending: false }).limit(300)),
      read(sb.from('room_events').select('room,kind,hk,text,by_login,created_at').in('kind', ['status', 'note', 'checkin', 'checkout']).gte('created_at', bishkek() + 'T00:00:00+06:00').order('created_at', { ascending: true }).limit(1000)),
    ]);
    // не прочитались номера, статусы или сводка: прежние данные остаются на экране, сверху плашка с временем этих данных.
    // Если сводку не отдала сама база (не сеть), доску статусов всё равно показываем: она важнее, сводка остаётся прежней.
    const bad = r.error || s.error || (td.error && netFail(td.error) ? td.error : null);
    if (bad) { loadErr = bad; render(); return false; }
    if (td.error) console.error('hk: сводка ресепшна не прочиталась', td.error);
    rooms = r.data || []; if (!mi.error && mi.data) items = mi.data; if (!bl.error && bl.data) bills = bl.data;
    // строку, которую уже после начала этой загрузки обновил realtime или своя запись, старым снимком не затираем
    const keep = (cur, mark, x) => mark[x.room] > t0 && cur[x.room] ? cur[x.room] : x;
    const ns = {}, nt = {};
    (s.data || []).forEach(x => { ns[x.room] = keep(state, touched, x); });
    (td.data || []).forEach(x => { nt[x.room] = keep(today, touchedT, full ? x : { ...x, lite: true }); });
    state = ns; if (!td.error) today = nt;
    if (!day.error) { for (const o of [leftAt, doneAt]) for (const k in o) delete o[k]; (day.data || []).forEach(mark); } // не прочиталось — остаётся то, что знали
    const email = (sess.data && sess.data.session && sess.data.session.user && sess.data.session.user.email) || '';
    if (!login && email) { const st = await read(sb.from('staff').select('login').ilike('email', likeExact(email)).maybeSingle()); if (!st.error) login = (st.data && st.data.login) || email; }
    // номер, которого ещё нет в room_state (добавили позже), создаём со статусом «Готов»; пробуем один раз, а не при каждом перечитывании
    for (const rm of rooms) if (!state[rm.number] && !tried.has(rm.number)) { tried.add(rm.number); const { data } = await run(sb.from('room_state').insert({ room: rm.number }).select().maybeSingle()); if (data) state[rm.number] = data; }
    loadedAt = Date.now(); loadErr = null;
    render();
    if (openRoom) drawRoom(openRoom); // открытую карточку не сбрасываем: в ней обновятся только шапка, сводка и история
    if (!chan) chan = sb.channel('hk').on('postgres_changes', { event: '*', schema: 'public', table: 'room_state' }, p => {
      if (p.new && p.new.room) { state[p.new.room] = p.new; touched[p.new.room] = Date.now(); render(); if (openRoom === p.new.room) drawRoom(openRoom); }
    }).on('postgres_changes', { event: '*', schema: 'public', table: 'room_today' }, p => {
      if (p.new && p.new.room && fullToday()) { today[p.new.room] = p.new; touchedT[p.new.room] = Date.now(); render(); if (openRoom === p.new.room) drawRoom(openRoom); }
    }).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_events' }, p => {
      mark(p.new); render();
      if (openRoom && p.new.room === openRoom) drawRoom(openRoom);
    }).on('postgres_changes', { event: '*', schema: 'public', table: 'room_bills' }, p => {
      if (p.new && p.new.id) { putBill(p.new); render(); if (openRoom === p.new.room) repaintCard(); }
    }).subscribe();
    return true;
  }

  // номер с гостем всегда фиолетовый, что бы ни было с уборкой: про неё отдельная строка (cleanMark)
  const label = s => s.occupied ? ['Гость живёт', 'violet'] : HK[s.hk];
  const is = (v, s) => {
    if (v === 'today') { const td = today[s.room] || {}; return td.status === 'Выезд' || hasArr(td); }
    if (v === 'left') return !!leftOf(s) && (s.hk === 'dirty' || s.hk === 'cleaning');
    if (v === 'dirty') return s.hk === 'dirty' || s.hk === 'cleaning';
    return v === 'all' || (v === 'ready' ? s.hk === 'inspected' && !s.occupied : v === 'occ' ? s.occupied : s.hk === v);
  };
  const match = s => is(filter, s);
  // есть что убирать: грязный, убирается или живой гость, у которого сегодня ещё не убирали
  const toClean = s => s.hk === 'dirty' || s.hk === 'cleaning' || s.hk === 'inspected' && !!s.occupied && !(doneAt[s.room] && dayOf(doneAt[s.room]) === bishkek());

  function render() {
    // «Обновлено в 14:32» — время последней удачной загрузки; при сбое вместо подписи плашка с тем же временем и кнопкой
    q('#hkUpd').textContent = loadedAt && !loadErr ? 'Обновлено в ' + clock(loadedAt) : '';
    q('#hkNet').classList.toggle('hide', !loadErr);
    if (loadErr) q('#hkNetTx').textContent = (netFail(loadErr) ? 'Нет связи. ' : 'Не удалось обновить. ') + (loadedAt ? 'Данные на ' + clock(loadedAt) : 'Данные не загрузились');
    // сводка ресепшна за прошлый день: выезды и заезды на плитках не сегодняшние
    const sheet = Object.values(today).reduce((a, x) => (x.date > a ? x.date : a), ''), stale = !!sheet && sheet !== bishkek();
    q('#hkOld').classList.toggle('hide', !stale);
    if (stale) q('#hkOld').textContent = `Сводка ресепшна за ${d(sheet)}: сегодняшней ещё нет. Выезды и заезды на плитках — за этот день.`;
    // ещё ни одной удачной загрузки: о пустой доске не говорим «нет номеров»
    if (!loadedAt) { put(q('#hkBoard'), loadErr ? '' : '<p class="orig">Загрузка…</p>'); return; }
    const counts = {};
    for (const [v] of FILTERS) counts[v] = rooms.filter(r => state[r.number] && is(v, state[r.number])).length;
    root.querySelectorAll('#hkFilter [data-c]').forEach(e => e.textContent = counts[e.dataset.c] ? ' ' + counts[e.dataset.c] : '');
    q('#hkFilter [data-v="ooo"]').classList.toggle('hide', !counts.ooo && filter !== 'ooo');
    fade();
    // пока все номера одного типа, строка типа на плитке ничего не говорит
    const showType = new Set(rooms.map(r => r.type || 'std')).size > 1;
    const floors = {};
    for (const rm of rooms) { const s = state[rm.number]; if (!s || !match(s)) continue; (floors[floor(rm.number)] ||= []).push(rm); }
    const keys = Object.keys(floors).sort();
    put(q('#hkBoard'), keys.length ? keys.map(f => `<section><h3>${f === '—' ? 'Другие' : f + ' этаж'}</h3><div class="hk-grid">${floors[f].map(rm => {
      const s = state[rm.number], [l, c] = label(s), td = today[rm.number] || {};
      const due = dueOf(rm.number);
      const late = td.status === 'Выезд' && td.check_out && td.check_out >= '2000' && td.date && td.check_out < td.date;
      // сводка и доска расходятся: говорим об этом прямо на плитке
      const st = String(td.status || '').trim().toLowerCase(), cm = cleanMark(s), sel = !!pick && pick.has(rm.number);
      const lf = leftOf(s);
      const diff = (st === 'занят' || st === 'выезд') && !s.occupied && (!lf || lf.auto) ? 'по сводке занят' : st === 'свободен' && s.occupied && !extOn(s) ? 'по сводке свободен' : '';
      // без права видеть имена гостей вместо фамилии заезжающего — «заезд» и число гостей
      const arr = !hasArr(td) ? '' : `<span class="td in">${ic('arrowr')} ${td.lite ? 'заезд' + (td.arr_pax ? ' · ' + td.arr_pax + ' чел.' : '') : esc(short(td.arr_guest)) + (td.arr_pax ? ' · ' + td.arr_pax : '')}</span>`;
      const tags = (lf ? s.hk === 'dirty' || s.hk === 'cleaning' ? `<span class="td left">${ic('door')} ${leftText(lf)}</span>` : '' : td.status === 'Выезд' ? extOn(s) ? `<span class="td ext">${ic('checkc')} продлил${s.ext_to ? ' до ' + d(s.ext_to) : ''}</span>` : (late ? `<span class="td late">${ic('alert')} выезд просрочен (${d(td.check_out)})</span>` : `<span class="td out">${ic('luggage')} выезд ${td.date === bishkek() ? 'сегодня' : d(td.date)}</span>`) : '') + arr
        + (diff ? `<span class="td late">${ic('alert')} ${diff}</span>` : '')
        + (flagOf(s) ? `<span class="td ${FLAG[s.flag][1]}">${ic(s.flag === 'luggage' ? 'luggage' : s.flag === 'dnd' ? 'moon' : 'clock')} ${esc(flagText(s))}</span>` : '')
        + (due.length ? `<span class="td due">к оплате ${som(due.reduce((a, b) => a + b.total, 0))}</span>` : '')
        + (askedOf(rm.number) ? `<span class="td mb">${ic('candy')} гость уходит: проверить</span>` : s.mb_check && !s.occupied ? `<span class="td mb">${ic('candy')} ${s.hk === 'inspected' ? 'мини-бар не отмечен' : 'проверить номер'}</span>` : '')
        + (shortOf(s).length && s.hk !== 'ooo' ? `<span class="td mb">${ic('candy')} доложить: ${esc(shortText(shortOf(s)))}</span>` : '')
        + (cm ? `<span class="td ${cm[0]}">${cm[1]}</span>` : '')
        + (s.deep ? '<span class="td deep">генеральная уборка</span>' : '')
        + (s.wish ? `<span class="td wish"><span>${ic('star')} ${esc(s.wish)}</span></span>` : '');
      return `<button class="hk-tile ${c}${sel ? ' sel' : ''}" data-room="${esc(rm.number)}"${pick ? ` aria-pressed="${sel}"` : ''}><span class="n">${esc(rm.number)}</span>${showType ? `<span class="ty">${TYPES[rm.type] || ''}</span>` : ''}<span class="st">${l}</span>${tags}<span class="ic">${sel ? ic('checkc') : td.breakfast && hasGuest(td) ? ic('coffee') : ''}</span></button>`;
    }).join('')}</div></section>`).join('') : '<p class="orig">Нет номеров с таким статусом</p>');
    pickBar();
  }
  // фильтры не помещаются в ширину телефона: край растворяется, пока справа есть ещё
  function fade() { const f = q('#hkFilter'); f.classList.toggle('more', f.scrollWidth > f.clientWidth + f.scrollLeft + 4); }
  q('#hkFilter').addEventListener('scroll', fade, { passive: true });

  // ---- Несколько номеров сразу: кнопка в панели есть, только когда действие подходит всем выбранным ----
  const PICK = {
    // генеральную и «вещи в номере» отмечают по одному: там есть о чём спросить
    clean: { name: 'Убрано', title: 'Отметить «Убрано»', text: 'Номера станут «Готов к заселению».', fit: s => !s.deep && s.flag !== 'luggage' && toClean(s) && !needBar(s) && !shortOf(s).length, may: canClean,
      patch: { hk: 'inspected' }, ev: { kind: 'status', hk: 'cleaned' } },
    checkin: { name: 'Гость заселился', title: 'Заезд', text: 'Номера станут фиолетовыми: «Гость живёт».', fit: s => !s.occupied && s.hk !== 'ooo', may: canFront,
      patch: { occupied: true, ext_on: null, ext_to: null }, ev: { kind: 'checkin' } },
  };
  function pickBar() {
    const bar = q('#hkPickBar'), btn = q('#hkPickBtn');
    bar.classList.toggle('hide', !pick); q('#hkBoard').classList.toggle('picking', !!pick);
    btn.classList.toggle('hide', !!pick || !canClean()); // права загружаются позже раздела
    if (!pick) return;
    const list = [...pick].map(n => state[n]).filter(Boolean);
    const acts = Object.entries(PICK).filter(([, a]) => list.length && a.may() && list.every(a.fit));
    const hint = !list.length ? 'Коснитесь плиток нужных номеров' : acts.length ? ''
      : canClean() && list.every(toClean) && list.some(s => needBar(s) || shortOf(s).length) ? 'Откройте эти номера по одному: нужно отметить мини-бар'
      : new Set(list.map(s => s.hk + !!s.occupied)).size > 1 ? 'Выберите номера с одним статусом' : 'Для этих номеров общего действия нет';
    put(bar, `<div class="hk-pick-in"><b>Выбрано: ${list.length}</b>${hint ? `<span class="orig">${hint}</span>` : ''}
      <div class="hk-pick-btns">${acts.map(([k, a]) => `<button class="btn" data-p="${k}"${picking ? ' disabled' : ''}>${a.name}</button>`).join('')}<button class="btn ghost" data-p="done"${picking ? ' disabled' : ''}>Готово</button></div></div>`);
  }
  // по очереди, теми же записями, что и одиночные кнопки; не записавшиеся остаются выбранными для повтора
  async function pickDo(k) {
    if (picking) return;
    if (k === 'done') { pick = null; render(); return; }
    const a = PICK[k], list = [...pick].sort();
    picking = true; render();
    try {
      if (!(await ask({ title: `${a.title} в ${list.join(', ')}?`, text: a.text, ok: a.name }))) return;
      say('#hkPickMsg', 'Записываю…');
      const done = [], bad = [], mute = [];
      for (const n of list) {
        if (!state[n] || !a.fit(state[n])) { bad.push([n, 'статус уже изменили']); continue; }
        const r = await setState(n, a.patch, a.ev, true);
        if (r && r.fail) bad.push([n, /нет связи/.test(r.fail) ? 'нет связи' : /нет доступа/.test(r.fail) ? 'нет доступа' : 'ошибка']);
        else { done.push(n); if (r) mute.push(n); }
      }
      pick = bad.length ? new Set(bad.map(x => x[0])) : null;
      say('#hkPickMsg', [done.length ? `Готово: ${done.join(', ')}.` : '', bad.length ? `Не записалось: ${bad.map(([n, why]) => `${n} — ${why}`).join(', ')}. Повторите.` : '',
        mute.length ? `Уведомление коллегам не ушло: ${mute.join(', ')}. Сообщите им сами.` : ''].filter(Boolean).join(' '), bad.length || mute.length ? 'err' : 'ok');
    } finally { picking = false; render(); }
  }

  // возвращает ошибку записи (или null): отметки вроде «мини-бар проверен» снимаем только после удачной записи
  async function log(room, ev) { const { error } = await run(sb.from('room_events').insert({ room, by_name: me.name, by_login: login, ...ev })); return error || null; }
  // Статус номера и событие о нём — две записи. От события зависят уведомления коллегам и «Лента смены», поэтому при сбое
  // пробуем записать его ещё раз. Возвращает null (всё записано), { fail: текст } (статус не сохранён) или { noev: текст }
  // (статус сохранён, событие не ушло). quiet — не показывать окно: вызывающий сам покажет текст рядом с формой.
  async function setState(room, patch, ev, quiet) {
    const { data, error } = await run(sb.from('room_state').update({ ...patch, by_name: me.name, updated_at: new Date().toISOString() }).eq('room', room).select().maybeSingle());
    // без ошибки, но и без строки в ответе: база не дала изменить номер (нет права) — событие о несделанном не пишем
    if (error || !data) { const fail = failText(error || { code: '42501' }); if (!quiet) inform('Не сохранилось', fail); return { fail }; }
    state[room] = data; touched[room] = Date.now();
    let err = ev ? await log(room, ev) : null;
    if (err) { await wait(1500); err = await log(room, ev); }
    if (!err && ev) mark({ ...ev, room, created_at: new Date().toISOString() });
    render();
    // ждём перерисовку карточки (не дольше 4 секунд), чтобы нажатая кнопка не успела снова стать доступной со старым статусом
    if (openRoom === room) await Promise.race([drawRoom(room), wait(4000)]);
    if (!err) return null;
    const noev = 'Отметка сохранена, но уведомление коллегам не ушло: нет связи. Сообщите им сами.';
    if (!quiet) inform('Уведомление не ушло', noev);
    return { noev };
  }

  // Фото: уменьшаем до 1600 px, JPEG
  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    } catch (e) { return file; }
  }

  function evText(e) {
    const who = e.by_name ? `<b>${esc(e.by_name)}</b> · ` : '';
    let x = '';
    if (e.kind === 'status' && e.hk === 'cleaned' && !DEEP_TEXT.includes(e.text)) x = ic('checkc') + ' Убрано' + (e.text ? ': ' + esc(e.text) : '');
    else if (e.kind === 'status') x = `→ ${HK[e.hk] ? HK[e.hk][0] : e.hk}${e.text ? ': ' + esc(e.text) : ''}`;
    else if (e.kind === 'inspect') x = e.ok ? ic('checkc') + ' Проверка: принято' + (e.text ? ': ' + esc(e.text) : '') : `${ic('undo')} Вернула на уборку${e.text ? ': ' + esc(e.text) : ''}`;
    else if (e.kind === 'minibar') x = (e.items || []).length ? `${ic('candy')} ${(e.items || []).some(i => i.kind === 'fine') ? 'Мини-бар и штрафы' : 'Мини-бар'}: ${esc(listText(e.items))}${e.total ? ' = ' + som(e.total) : ''}${e.text ? '. ' + esc(e.text) : ''}` : `${ic('candy')} ${e.bill_id ? 'Номер проверен: всё в порядке' : 'Мини-бар: норма'}${e.text ? '. ' + esc(e.text) : ''}`;
    else if (e.kind === 'note') { const k = Object.keys(NOTE_CAT).find(k => (e.text || '').startsWith(NOTE_CAT[k])); x = (k ? ic(NOTE_IC[k]) + ' ' : '') + esc(e.text || ''); }
    else if (e.kind === 'checkin') x = ic('user') + ' Гость заселился' + (e.text ? ' · ' + esc(e.text) : '');
    else if (e.kind === 'checkout') x = ic('door') + ' Гость выехал' + (e.text ? ' · ' + esc(e.text) : ', номер в уборку');
    else if (e.kind === 'extend') x = `${ic('checkc')} Гость продлил${e.text ? ' ' + esc(e.text) : ''}`;
    else if (e.kind === 'wish') x = `${ic('chat')} Пожелание: ${esc(e.text || '—')}`;
    else if (e.kind === 'handover') x = `${ic('clipboard')} ${esc(e.text || '')}`;
    return `<div class="hk-ev"><span class="tm">${t(e.created_at)}</span><div>${who}${x}${e.photo ? `<img data-photo="${esc(e.photo)}" alt="фото">` : ''}</div></div>`;
  }
  // Ссылки на фото действуют час; полученные помним 50 минут, чтобы при каждом обновлении истории не просить их заново
  async function photos(box) {
    const need = [], show = (im, url) => { im.src = url; im.onclick = () => window.open(url, '_blank'); };
    for (const im of box.querySelectorAll('img[data-photo]')) { const c = signed[im.dataset.photo]; if (c && c.till > Date.now()) show(im, c.url); else need.push(im); }
    if (!need.length) return;
    const { data } = await run(sb.storage.from('room-photos').createSignedUrls(need.map(i => i.dataset.photo), 3600));
    (data || []).forEach((x, i) => { if (x && x.signedUrl && need[i]) { signed[need[i].dataset.photo] = { url: x.signedUrl, till: Date.now() + 50 * 60e3 }; show(need[i], x.signedUrl); } });
  }

  // Данные сводки ресепшна (обновляется сама). Без права видеть имена: сколько человек живёт, даты, завтрак, заезд следом
  function guestBlock(room) {
    const td = today[room]; if (!td) return '';
    const kv = (k, v) => `<div class="hk-kv"><span>${k}</span><b>${v}</b></div>`, rows = [];
    if (hasGuest(td)) rows.push(td.lite ? kv('Проживают', td.pax ? td.pax + ' чел.' : 'гость в номере') : kv('Гость', esc(td.guest) + (td.pax ? ` · ${td.pax} чел.` : '')),
      kv('Даты', `${d(td.check_in)} → ${d(td.check_out)}`), kv('Завтрак', td.breakfast ? ic('coffee') + ' да' : 'нет'));
    if (!td.lite && td.note) rows.push(kv('Заметка', esc(td.note)));
    if (hasArr(td)) rows.push(kv('Заезд следом', td.lite ? [td.arr_pax ? td.arr_pax + ' чел.' : '', `${d(td.arr_in)} → ${d(td.arr_out)}`].filter(Boolean).join(', ')
      : `${esc(td.arr_guest)}${td.arr_pax ? ` · ${td.arr_pax} чел.` : ''} · ${d(td.arr_in)} → ${d(td.arr_out)}`));
    if (!rows.length) rows.push('<p class="orig">Гостя нет</p>');
    return `<div class="hk-grp"><h4>Сводка ресепшна · ${esc(td.status || '')}</h4>${rows.join('')}${td.loaded_at ? `<p class="orig">Обновлено ${t(td.loaded_at)}</p>` : ''}</div>`;
  }

  // Ручная отметка «заселился / выехал» спорит со сводкой ресепшна: объясняем, почему номер выглядит не так, как в сводке.
  // Синхронизация не трогает номер, пока сводка по нему не изменилась после отметки (room_today.sig_at); если уже изменилась,
  // она применится при ближайшей сверке, и строка не нужна.
  function manualNote(s, td) {
    const e = stays.find(x => x.kind !== 'extend'), st = String(td.status || '').trim().toLowerCase();
    if (!e || ['svodka', 'exely'].includes(e.by_login) || (e.kind === 'checkin') !== !!s.occupied) return '';
    if (!((st === 'занят' || st === 'выезд') && !s.occupied || st === 'свободен' && s.occupied)) return '';
    if (td.sig_at && new Date(td.sig_at) > new Date(e.created_at)) return '';
    return `<div class="hk-man">${ic('alert')}<span>Отмечено вручную ${t(e.created_at)} (${esc(e.by_name || e.by_login || 'сотрудник')}). Сводка ресепшна${td.loaded_at ? ' от ' + t(td.loaded_at) : ''} говорит иначе: «${esc(td.status)}». Действует ручная отметка, пока сводку не изменят.</span></div>`;
  }

  // Верх карточки: шапка, отметки, кнопки действий. Перерисовывается при любом обновлении номера
  function topHtml(room) {
    const rm = rooms.find(r => r.number === room) || { number: room, type: 'std' }, s = state[room], td = today[room] || {};
    const [l, c] = label(s);
    const acts = [];
    // в занятом номере главное действие ресепшна — «Гость выехал»: оно первое и синее, а кнопки уборки (их нажимает горничная) белые и ниже
    const outFirst = canFront() && canStay() && s.occupied;
    const out = [['checkout', ic('door') + ' Гость выехал'], ['checkout_lug', ic('luggage') + ' Выехал, вещи в номере']];
    // порядок выезда (26.12.2026): сначала горничная проверяет номер, гость платит, и только потом «Гость выехал»
    const toAsk = canFront() && s.occupied && !askedOf(room) && !checksOf(room).length;
    if (toAsk) acts.push(['check_ask', ic('candy') + ' Гость уходит: проверить номер']);
    if (outFirst) acts.push(...out);
    if (s.hk === 'dirty' || s.hk === 'inspected' && s.occupied) acts.push(['clean_start', ic('broom') + ' Начать уборку']);
    // «Убрано» можно нажать и без «Начать уборку»: про первую кнопку забывают, и убранный номер оставался «Грязным»
    if (toClean(s)) acts.push(['clean_done', ic('sparkles') + ' Убрано']);
    if (shortOf(s).length && !toClean(s) && s.hk !== 'ooo' && canClean()) acts.push(['bar_full', ic('candy') + ' Мини-бар пополнен']);
    if (s.hk === 'inspected' && !s.occupied && (canInspect() || canFront())) acts.push(['back', ic('undo') + ' Вернуть на уборку']);
    // выезд по сводке ещё стоит, а номер уже отмечен выехавшим (последнее событие проживания — выезд): кнопки статуса гостя не нужны
    const lastStay = stays[0];
    const leaving = td.status === 'Выезд' && !(!s.occupied && lastStay && lastStay.kind === 'checkout');
    if (canFront() && !s.occupied) acts.push(['checkin', ic('user') + ' Гость заселился']);
    if (!outFirst && canStay() && (s.occupied || leaving && s.hk === 'inspected')) acts.push(...out);
    if (s.flag === 'luggage') acts.push(['flag_off', ic('checkc') + ' Вещи забрали: можно убирать']);
    else if (flagOf(s)) acts.push(['flag_off', ic('undo') + ' Снять отметку «' + FLAG[s.flag][0].toLowerCase() + '»']);
    if (canStay() && s.occupied && s.flag !== 'late_out') acts.push(['late_out', ic('clock') + ' Поздний выезд…']);
    if (s.occupied && flagOf(s) !== 'dnd') acts.push(['dnd', ic('moon') + ' Не беспокоить']);
    if (canFront() && s.occupied) acts.push(['move', ic('arrowr') + ' Переселить гостя…']);
    if (canStay() && (s.occupied || leaving) && s.hk !== 'ooo') acts.push(['extend', ic('checkc') + (extOn(s) ? ' Продление: изменить дату' : ' Гость продлил')]);
    // переписка с гостем номера: открывает окно «Сообщения»
    if (chat && s.occupied && (!canChat || canChat())) acts.push(['chat', ic('chat') + ' Написать гостю']);
    if (canManage()) acts.push(s.hk === 'ooo' ? ['ooo_off', ic('undo') + ' Вернуть в продажу'] : ['ooo', ic('ban') + ' Снять с продажи']);
    if (canManage()) acts.push([s.deep ? 'deep_off' : 'deep', s.deep ? ic('sparkles') + ' Генеральная уборка: снять' : ic('sparkles') + ' Нужна генеральная уборка']);
    const cm = cleanMark(s), u = undo && undo.room === room && Date.now() < undo.till ? undo : null;
    const showType = new Set(rooms.map(r => r.type || 'std')).size > 1;
    const about = [showType ? TYPES[rm.type] || '' : '', s.by_name ? `обновил(а) ${esc(s.by_name)}, ${t(s.updated_at)}` : ''].filter(Boolean).join(' · ');
    const solid = outFirst ? (toAsk ? ['check_ask'] : askedOf(room) || dueOf(room).length ? [] : ['checkout']) : [s.hk === 'cleaning' ? 'clean_done' : 'clean_start'];
    const head = `
      <div class="hk-hd"><div><h2>Номер ${esc(room)}</h2><span class="hk-st ${c}">${l}</span>${cm ? ` <span class="hk-st ${cm[2]}">${cm[1]}</span>` : ''}${s.deep ? ' <span class="hk-st orange">генеральная</span>' : ''}</div><button class="hk-x" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      ${about ? `<p class="orig">${about}</p>` : ''}
      ${leftOf(s) && s.flag !== 'luggage' && (s.hk === 'dirty' || s.hk === 'cleaning') ? `<div class="hk-flag out">${ic('door')} ${leftText(leftOf(s)).replace('г', 'Г')}: можно убирать</div>` : ''}
      ${manualNote(s, td)}
      ${s.wish ? `<div class="hk-flag">${ic('star')} Пожелание гостя: ${esc(s.wish)}</div>` : ''}
      ${flagOf(s) ? `<div class="hk-flag ${FLAG[s.flag][1]}">${ic(s.flag === 'luggage' ? 'luggage' : s.flag === 'dnd' ? 'moon' : 'clock')} ${esc(flagText(s))}</div>` : ''}
      ${shortOf(s).length ? `<div class="hk-flag bar">${ic('candy')} Доложить в мини-бар: ${esc(shortText(shortOf(s)))}</div>` : ''}
      ${u ? `<div class="hk-undo"><span>${u.label}</span><button class="btn ghost" data-a="undo">Отменить</button></div>` : ''}`;
    return [head, `<div class="hk-acts">${acts.map(([a, txt]) => `<button class="btn ${solid.includes(a) ? '' : 'ghost'}" data-a="${a}" ${a ? '' : 'disabled'}>${txt}</button>`).join('')}</div>`];
  }

  // Проверка номера и счёт: что сейчас ждём и сколько гость должен
  function billTop(room) {
    const s = state[room], a = askedOf(room), due = dueOf(room), last = checkOf(room), front = canFront();
    // гость живёт, а перед выездом номер ещё не проверили: записанное — не вся сумма
    const part = !!s.occupied && !checksOf(room).length;
    // утренний счёт и счёт при выезде закрывают вместе: показываем всю сумму
    const closed = last && last.closed_at ? bills.filter(b => b.room === room && b.status === last.status && b.closed_at && Math.abs(new Date(b.closed_at) - new Date(last.closed_at)) < 60e3).reduce((x, b) => x + b.total, 0) : 0;
    let h = '', ask = '';
    if (due.length) {
      const total = due.reduce((x, b) => x + b.total, 0), all = due.flatMap(b => b.items), free = noPrice(all), b = due[due.length - 1];
      const notes = due.map(x => x.note).filter(Boolean), pics = due.flatMap(x => x.photos || []);
      h += `<div class="hk-bill due"><div class="bl-tot"><small>${part ? 'Записано за время проживания' : canBill() ? (s.occupied ? 'Гость должен оплатить' : 'Гость выехал, не оплачено') : 'Отправлено ресепшну'}</small><b>${som(total)}</b></div>
        ${daysHtml(due, esc)}${free.length ? `<p class="bl-m bad">Без цены: ${esc(listText(free))}. В сумму не вошло.</p>` : ''}
        ${notes.map(n => `<p class="bl-note">${esc(n)}</p>`).join('')}${pics.length ? `<div class="bl-pics">${pics.map(p => `<img data-photo="${esc(p)}" alt="Фото из номера">`).join('')}</div>` : ''}
        ${due.length > 1 ? '' : `<p class="bl-m">Проверил(а) ${esc(b.sent_by || '')} · ${whenText(b.sent_at)}</p>`}
        ${part && canBill() ? `<p class="bl-part">${a ? 'Это ещё не вся сумма: горничная проверяет номер.' : 'Это может быть не вся сумма: перед выездом номер ещё не проверяли.'}</p>` : ''}
        ${canBill() && !a ? `<div class="bl-act"><button class="btn${part ? ' ghost' : ''}" data-a="bill_paid">Оплачено</button><button class="btn ghost" data-a="bill_waived">Списать…</button></div>` : ''}
        ${canBill() || b.sent_login === login ? '<button class="bl-lnk" data-a="bill_fix">Исправить отметки</button>' : ''}</div>`;
    }
    if (a) {
      const m = Math.max(0, Math.round((Date.now() - new Date(a.asked_at)) / 60000));
      ask = front ? `<div class="hk-bill ask"><h3>Горничная проверяет номер</h3><p class="bl-m">Попросил(а) ${esc(a.asked_by || '')} · ${m < 1 ? 'только что' : m + ' мин назад'}. Сумма появится здесь сама. Если долго не отвечают, переотправьте заявку в «Заявках».</p><button class="bl-lnk" data-a="check_cancel">Отменить проверку</button></div>`
        : `<div class="hk-bill ask"><h3>Гость уходит: проверьте номер</h3><p class="bl-m">Отметьте, что взяли из мини-бара и что испорчено, и нажмите «Отправить ресепшну». Гость ждёт на ресепшне.</p></div>`;
    } else if (s.mb_check && !s.occupied && !due.length) h += `<div class="hk-bill ask"><h3>${s.hk === 'inspected' ? 'Мини-бар не отмечен' : 'Гость выехал: проверьте номер'}</h3><p class="bl-m">${front ? 'Горничная ещё не прислала результат.' : 'Отметьте, что взяли из мини-бара и что испорчено, и отправьте ресепшну.'}</p></div>`;
    else if (last && !due.length) h += `<div class="hk-bill fine"><h3>${last.status === 'ok' ? 'Номер проверен: всё в порядке' : last.status === 'paid' ? `Оплачено ${som(closed)}${last.how ? ' · ' + esc(last.how) : ''}` : `Списано ${som(closed)}`}</h3><p class="bl-m">Проверил(а) ${esc(last.sent_by || '')} в ${clock(last.sent_at)}${s.occupied && front ? '. Можно отмечать «Гость выехал».' : ''}</p>${!s.occupied && ['dirty', 'cleaning'].includes(s.hk) ? '<p class="bl-m"><b>Уборка ещё не отмечена.</b> Когда уберёте, нажмите «Убрано».</p>' : ''}</div>`;
    // отмечают мини-бар перед «Убрано»: прежние записи не показываем, список нужен сразу
    if (barAsk === room) return `<div class="hk-bill ask"><h3>Что взяли из мини-бара?</h3><p class="bl-m">Отметьте, чего не хватает: это попадёт в счёт гостя.${shortOf(s).length ? ` <b>${esc(shortText(shortOf(s)))}</b> не доложили раньше, уже в счёте: не отмечайте.` : ''}</p><button class="bl-lnk" data-a="bar_back">Отмена</button></div>`;
    return ask + h;
  }

  // Постоянная часть карточки: формы. Рисуется один раз при открытии номера и больше не трогается, поэтому набранный текст,
  // выбранное фото (тот же input), счётчики мини-бара и поля поручения переживают любые обновления извне.
  function shellHtml(s, room) {
    const rm = rooms.find(r => r.number === room) || { type: 'std' };
    return `
      <div class="hk-dyn" id="hkTop"></div>
      <div class="hk-dyn" id="hkBill"></div>
      <div class="hk-dyn" id="hkActs"></div>
      <div class="hk-grp hk-ext hide" id="hkExt"><h4>Гость продлил: до какого числа</h4>
        <div class="hk-row"><input type="date" id="hkExtTo" min="${nextDay(bishkek())}" value="${esc(s.ext_to || '')}"><button class="btn" data-a="extend_ok">Сохранить</button></div>
        <button class="btn ghost hide" id="hkExtOff" data-a="extend_off">Снять продление</button>
        <p class="orig">Не знаете дату — оставьте пустым: отметка «продлил» будет стоять до конца дня. Ресепшн получит уведомление.</p></div>
      <div class="hk-dyn" id="hkGuest"></div>
      <div class="hk-grp" id="hkWishGrp"><h4>Пожелание гостя</h4>
        <div class="hk-row"><input id="hkWish" placeholder="Например: уборка после 12:00, аллергия на перо" value="${esc(s.wish || '')}"><button class="btn ghost" data-a="wish">Сохранить</button></div>
        <p class="hk-msg" id="hkWishMsg" role="status"></p></div>

      <div class="hk-grp" id="hkMbGrp"><h4>Мини-бар и штрафы</h4>
        <p class="bl-part" id="hkMbToday"></p>
        ${mbList('bar', 'Взято из мини-бара')}${mbList('fine', 'Испорчено или пропало')}
        <div class="bl-pics" id="hkMbPics"></div>
        <div class="hk-row"><label class="btn ghost hk-file">${ic('camera')} Фото порчи<input type="file" id="hkMbPhoto" accept="image/*" multiple hidden></label></div>
        <input id="hkMbNote" maxlength="300" autocomplete="off" placeholder="Комментарий ресепшну (необязательно)" aria-label="Комментарий ресепшну">
        <div class="hk-mbfoot"><div class="hk-total"><span>Итого</span><b id="hkMbSum">0 сом</b></div>
        <button class="btn hk-task-send" data-a="minibar" id="hkMbSend">Отправить ресепшну</button>
        <button class="btn ghost hk-task-send" data-a="mb_ok" id="hkMbOk">${ic('checkc')} Ничего не взято, всё цело</button>
        <p class="hk-msg" id="hkMbMsg" role="status"></p></div></div>

      <div class="hk-grp"><h4>Комментарий или фото</h4>
        <div class="hk-cat">${Object.entries(NOTE_CAT).map(([k, v], i) => `<button data-cat="${k}">${ic(NOTE_IC[k])} ${v}</button>`).join('')}</div>
        <p class="orig">Поломка сразу уходит заявкой инженеру (если его нет на смене — ресепшну). Если за порчу платит гость, отметьте её выше, в «Мини-бар и штрафы».</p>
        <textarea id="hkNote" rows="2" placeholder="Что случилось: порвана штора, сломан фен, гость забыл зарядку…"></textarea>
        <div class="hk-row"><label class="btn ghost hk-file">${ic('camera')} Фото<input type="file" id="hkPhoto" accept="image/*" hidden></label><span id="hkPhotoName" class="orig"></span><button class="btn" data-a="note">Добавить</button></div>
        <p class="hk-msg" id="hkNoteMsg" role="status"></p></div>

      <div class="hk-grp"><h4>Новое поручение</h4>
        ${taskFormHtml(esc, 'hkT')}
        <button class="btn hk-task-send" data-a="task">Отправить поручение</button>
        <p class="hk-msg" id="hkTMsg" role="status"></p>
        <p class="orig">Попадёт во вкладку «Заявки» выбранной службе.</p></div>

      ${me.owner ? `<div class="hk-grp"><h4>Тип номера</h4><div class="seg hk-type">${Object.entries(TYPES).map(([k, v]) => `<button data-type="${k}" class="${rm.type === k ? 'on' : ''}">${v}</button>`).join('')}</div></div>` : ''}

      <div class="hk-grp"><h4>История</h4><div class="hk-hist" id="hkHist"></div></div>`;
  }

  // Список позиций со счётчиками; сумму внизу считает mbDraw, окончательную — база по своим ценам
  function mbList(kind, title) {
    const L = items.filter(i => (i.kind || 'bar') === kind); if (!L.length) return '';
    return `<p class="hk-sub">${title}</p><div class="hk-mb">${L.map(i => `<div class="hk-mbi${minibar[i.id] ? ' on' : ''}"><span>${esc(i.name)}<small>${money(i.price)}</small><small class="hk-must"></small></span><span class="hk-cnt"><button data-mb="${i.id}" data-d="-1" aria-label="Меньше">−</button><b>${minibar[i.id] || 0}</b><button data-mb="${i.id}" data-d="1" aria-label="Больше">+</button></span></div>`).join('')}</div>`;
  }
  const mbPicked = () => items.filter(i => minibar[i.id] > 0).map(i => ({ id: i.id, kind: i.kind || 'bar', name: i.name, n: minibar[i.id], price: i.price }));
  function mbDraw() {
    if (!q('#hkMbGrp')) return;
    const L = mbPicked(), free = noPrice(L);
    root.querySelectorAll('.hk-mbi').forEach(r => { const n = minibar[r.querySelector('[data-mb]').dataset.mb] || 0; r.classList.toggle('on', n > 0); r.querySelector('b').textContent = n; });
    // сколько должно стоять сейчас: норма минус то, что не доложили (оно уже в счёте гостя)
    const s = state[openRoom] || {}, lack = shortOf(s), now = openRoom && state[openRoom] ? todayBills(openRoom).filter(b => b.items.length) : [], bar = barAsk === openRoom;
    root.querySelectorAll('.hk-mbi').forEach(r => {
      const i = items.find(x => String(x.id) === r.querySelector('[data-mb]').dataset.mb), miss = (lack.find(x => x.i === i) || {}).n || 0, el = r.querySelector('.hk-must');
      el.textContent = i && i.par ? `должно быть ${Math.max(0, i.par - miss)}` + (miss ? `, ${miss} не доложили` : '') : miss ? `${miss} не доложили, уже в счёте` : '';
      el.classList.toggle('miss', miss > 0);
    });
    q('#hkMbToday').classList.toggle('hide', !now.length);
    q('#hkMbToday').textContent = now.length ? `Сегодня уже записано: ${now.map(b => `${listText(b.items)} (${b.sent_by || 'сотрудник'}, ${clock(b.sent_at)})`).join('; ')}. Отмечайте только новое.` : '';
    q('#hkMbSend').textContent = bar ? 'Записать и отметить «Убрано»' : 'Отправить ресепшну';
    put(q('#hkMbOk'), ic('checkc') + (bar ? ' Ничего не взято, убрано' : ' Ничего не взято, всё цело'));
    q('#hkMbSum').innerHTML = som(L.reduce((a, i) => a + i.n * i.price, 0)) + (free.length ? `<small>и без цены: ${free.length}</small>` : '');
    q('#hkMbSend').classList.toggle('hide', !L.length);
    q('#hkMbOk').classList.toggle('hide', L.length > 0);
    q('#hkMbGrp').classList.toggle('has', L.length > 0);
    q('#hkMbOk').classList.toggle('ghost', !(bar || askedOf(openRoom) || s.mb_check));
    put(q('#hkMbPics'), mbPics.map((p, i) => `<span><img src="${p.url}" alt="Фото порчи"><button type="button" data-pic="${i}" aria-label="Убрать фото">×</button></span>`).join(''));
  }
  const mbClear = () => { minibar = {}; mbPics.forEach(p => p.blob && URL.revokeObjectURL(p.url)); mbPics = []; };

  // Открыть номер или обновить открытый: читаем историю и рисуем. Полная перерисовка — только для другого номера
  async function drawRoom(room) {
    openRoom = room;
    if (!state[room]) return;
    // другой номер: лист открываем сразу, не дожидаясь истории; кнопок прежнего номера на экране не остаётся
    const sheet = q('#hkSheet .hk-card');
    if (sheet.dataset.kind !== 'room' || sheet.dataset.room !== room) {
      const [l, c] = label(state[room]);
      tok++; mbClear(); barAsk = ''; histN = 40; sheet.dataset.kind = 'wait'; sheet.dataset.room = '';
      sheet.innerHTML = `<div class="hk-hd"><div><h2>Номер ${esc(room)}</h2><span class="hk-st ${c}">${l}</span></div><button class="hk-x" data-a="close" aria-label="Закрыть">${ic('x')}</button></div><p class="orig">Загрузка…</p>`;
      q('#hkSheet').classList.remove('hide');
    }
    const my = ++seq;
    const ev = () => sb.from('room_events').select('*').eq('room', room);
    const [a, b] = await Promise.all([
      read(ev().order('created_at', { ascending: false }).limit(histN + 1)), // одна лишняя запись говорит, что есть «ещё»
      // последние события проживания отдельно: в окно из 40 событий они могут не попасть, а от них зависят кнопки и строка о ручной отметке
      read(ev().in('kind', ['checkin', 'checkout', 'extend']).order('created_at', { ascending: false }).limit(5)),
    ]);
    if (my !== seq || openRoom !== room) return; // пока шёл запрос, открыли другой номер или пришло обновление новее
    const card = q('#hkSheet .hk-card'), same = card.dataset.kind === 'room' && card.dataset.room === room;
    // история не прочиталась: в открытой карточке оставляем прежнюю, в новой честно пишем, что её нет
    if (!a.error) { evs = a.data || []; evsFail = false; } else { if (!same) evs = []; evsFail = true; }
    const win = evs.filter(e => ['checkin', 'checkout', 'extend'].includes(e.kind));
    if (!b.error) stays = (b.data || []).length ? b.data : win; else if (!same || !a.error) stays = win;
    stays = [...stays].sort((x, y) => new Date(y.created_at) - new Date(x.created_at));
    paintRoom(room);
  }
  function paintRoom(room) {
    const card = q('#hkSheet .hk-card'), s = state[room]; if (!s) return;
    const fresh = card.dataset.kind !== 'room' || card.dataset.room !== room;
    // своё действие ещё выполняется: кнопки под пальцем не меняем, перерисуем, когда оно закончится
    if (!fresh && flying) { repaint = true; return; }
    if (fresh) {
      tok++; mbClear(); noteUp = null; wishBase = s.wish || '';
      card.dataset.kind = 'room'; card.dataset.room = room;
      card.innerHTML = shellHtml(s, room);
      taskFormBind(card, 'hkT');
      card.scrollTop = 0;
    }
    // если верх карточки стал выше или ниже, формы под ним не должны уехать из-под пальца: возвращаем их на прежнее место
    const mark = q('#hkWishGrp'), y0 = mark.getBoundingClientRect().top, sc = card.scrollTop;
    // просят проверить номер: горничной список отметок показываем сразу под шапкой
    if (barAsk === room && (!toClean(s) || !s.occupied)) barAsk = ''; // пока отмечали, номер убрал другой или гость выехал
    card.classList.toggle('checking', barAsk === room || !canFront() && !!(askedOf(room) || (s.mb_check && !s.occupied)));
    card.classList.toggle('bar', barAsk === room);
    // гость уже выехал: «Убрано» стоит над мини-баром. Раньше оно пряталось под списком, и «Всё в порядке» принимали за «Убрано»
    card.classList.toggle('vacant', !askedOf(room) && !s.occupied);
    const [head, acts] = topHtml(room);
    put(q('#hkTop'), head); if (put(q('#hkBill'), billTop(room))) photos(q('#hkBill'));
    if (put(q('#hkActs'), acts) && !fresh) guard();
    put(q('#hkGuest'), guestBlock(room));
    if (put(q('#hkHist'), (evsFail ? '<p class="orig">История не обновилась: нет связи</p>' : '') + (evs.slice(0, histN).map(evText).join('') || (evsFail ? '' : '<p class="orig">Пока пусто</p>'))
      + (evs.length > histN ? '<button class="btn ghost" data-a="hist_more">Показать ещё</button>' : ''))) photos(q('#hkHist'));
    // пожелание изменил кто-то другой: показываем новое, только если своё здесь не начали править
    const w = q('#hkWish'), cur = s.wish || '';
    if (cur !== wishBase) { if (w.value.trim() === wishBase) w.value = cur; wishBase = cur; }
    mbDraw();
    q('#hkSheet').classList.remove('hide');
    if (!fresh && sc > 0) { const dy = mark.getBoundingClientRect().top - y0; if (dy) card.scrollTop += dy; }
  }
  // кнопки только что сменились под пальцем: секунду яркие не нажимаются, чтобы второе касание не отметило следующий шаг
  function guard() {
    const solid = () => [...root.querySelectorAll('#hkActs .btn')].filter(b => !b.classList.contains('ghost') && b.dataset.a);
    solid().forEach(b => { b.disabled = true; });
    clearTimeout(guardT); guardT = setTimeout(() => solid().forEach(b => { b.disabled = false; }), 1000);
  }
  // перерисовать открытую карточку; пока вместо неё «Загрузка…», это сделает сама загрузка
  function repaintCard() {
    const card = q('#hkSheet .hk-card');
    if (openRoom && card.dataset.kind === 'room' && card.dataset.room === openRoom) paintRoom(openRoom);
  }
  // полоса «Отменить»: одна на раздел, сама пропадает по истечении срока
  function offerUndo(u, ms) {
    clearTimeout(undoT); undo = { ...u, till: Date.now() + ms };
    undoT = setTimeout(dropUndo, ms);
    repaintCard();
  }
  function dropUndo() { clearTimeout(undoT); undo = null; repaintCard(); }
  function closeSheet() {
    const card = q('#hkSheet .hk-card');
    q('#hkSheet').classList.add('hide'); openRoom = null; mbClear(); barAsk = ''; tok++; card.classList.remove('checking', 'vacant', 'bar');
    card.dataset.kind = ''; card.dataset.room = ''; card.innerHTML = '';
  }
  // набранное и не записанное в карточке номера или в сводке смены
  function unsaved() {
    const card = q('#hkSheet .hk-card'), kind = card.dataset.kind;
    if (kind === 'shift') { const h = q('#hkHand'); return !!h && !!h.value.trim(); }
    if (kind !== 'room') return false;
    return !!(q('#hkNote').value.trim() || q('#hkPhoto').files.length || q('#hkWish').value.trim() !== wishBase.trim()
      || q('#hkTText').value.trim() || q('#hkTTime').value || [...card.querySelectorAll('[data-ti]')].some(b => b.classList.contains('on'))
      || Object.values(minibar).some(n => n > 0) || mbPics.length || q('#hkMbNote').value.trim());
  }
  // крестик, касание фона и свайп вниз: набранное молча не выбрасываем
  async function tryClose() {
    if (!unsaved()) { closeSheet(); return true; }
    const at = tok;
    if (await ask({ title: 'Закрыть карточку?', text: 'Набранное не сохранено и пропадёт.', ok: 'Закрыть', cancel: 'Вернуться', danger: true }) && at === tok) { closeSheet(); return true; }
    return false;
  }
  // свайп за шапку, как у листов iPhone: лист едет за пальцем, дальше 90 px — закрываем, иначе возвращаем на место
  const sheetCard = q('#hkSheet .hk-card');
  let swipeY = null, swipeD = 0;
  const swipeEnd = () => {
    if (swipeY === null) return;
    swipeY = null; sheetCard.style.transition = 'transform .2s'; sheetCard.style.transform = '';
    if (swipeD > 90) tryClose();
  };
  sheetCard.addEventListener('touchstart', e => {
    swipeY = e.touches.length === 1 && e.target.closest('.hk-hd') && !e.target.closest('button') ? e.touches[0].clientY : null; swipeD = 0;
  }, { passive: true });
  sheetCard.addEventListener('touchmove', e => {
    if (swipeY === null) return;
    swipeD = Math.max(0, e.touches[0].clientY - swipeY);
    sheetCard.style.transition = 'none'; sheetCard.style.transform = `translateY(${swipeD}px)`;
  }, { passive: true });
  sheetCard.addEventListener('touchend', swipeEnd); sheetCard.addEventListener('touchcancel', swipeEnd);

  // my — карточка, в которой нажали кнопку: если за время записи её закрыли или открыли другой номер, чужие поля не трогаем
  async function action(a, room, my) {
    const s = state[room], mine = () => my === tok && openRoom === room;
    // сообщение рядом с формой; если карточку уже закрыли, об ошибке всё равно надо сказать
    const tell = (sel, text, kind) => mine() ? say(sel, text, kind) : kind === 'err' ? inform('Не сохранилось', `Номер ${room}. ${text}`) : null;
    // шаг уборки можно отменить минуту: запоминаем, что было до нажатия
    const step = async (patch, ev, name) => {
      const w = state[room], prev = { hk: w.hk, deep: w.deep, ...('flag' in patch ? { flag: w.flag, flag_note: w.flag_note, flag_at: w.flag_at } : {}) };
      const r = await setState(room, patch, ev);
      if (!(r && r.fail)) offerUndo({ room, patch: prev, hk: patch.hk, label: `Отмечено: ${name}.`, text: name }, 60e3);
      return r;
    };
    // заезд и выезд можно отменить 10 минут; без записанного события отменять нечего
    const stay = async (patch, ev) => {
      const w = state[room], came = ev.kind === 'checkin';
      const prev = { occupied: !!w.occupied, hk: w.hk, wish: w.wish || null, ext_on: w.ext_on || null, ext_to: w.ext_to || null, flag: w.flag || null, flag_note: w.flag_note || null, flag_at: w.flag_at || null };
      const r = await setState(room, patch, ev);
      if (!r) offerUndo({ room, stay: ev.kind, patch: prev, hk: patch.hk || prev.hk, occupied: patch.occupied,
        label: `Отмечено: гость ${came ? 'заселился' : 'выехал'}.`, text: came ? '«Гость заселился»' : '«Гость выехал»' }, 10 * 60e3);
      return r;
    };
    // Записать «Убрано». bar — что взяли из мини-бара (список, пустой — ничего), null — сегодня уже отмечено или гость выехал.
    // Порядок важен: сначала вопросы, потом счёт, потом статус. Сорвётся статус — счёт уже есть, второй раз он не спросится.
    const cleaned = async bar => {
      const luggage = s.flag === 'luggage' ? { flag: null, flag_note: null, flag_at: null } : {}, patch = { hk: 'inspected', ...luggage }, text = [];
      if (s.deep) {
        const kind = await ask({ title: `Номер ${room}: какая уборка?`, text: 'Номеру назначена генеральная.', ok: 'Убрано', input: { options: ['Генеральная сделана', 'Обычная уборка'], single: true, required: true, need: 'Выберите, какая уборка сделана' } });
        if (!kind) return;
        if (kind === 'Генеральная сделана') patch.deep = false;
        text.push(kind === 'Генеральная сделана' ? 'генеральная сделана' : 'обычная, генеральная ещё нужна');
      }
      const miss = shortOf(s).map(x => ({ ...x }));
      (bar || []).filter(x => x.kind === 'bar').forEach(x => { const m = miss.find(y => y.i.id === x.id); if (m) m.n += x.n; else miss.push({ i: items.find(y => y.id === x.id), n: x.n }); });
      if (bar && !bar.length) text.push('из мини-бара ничего не взято');
      if (miss.length && 'mb_short' in s) {
        const left = await askRefill(room, miss); if (!left) return;
        patch.mb_short = left.short; if (left.text) text.push('не доложено: ' + left.text);
      }
      if (bar && bar.length && !(await mbSend(room, bar, mine, tell))) return;
      if (barAsk === room) barAsk = '';
      return step(patch, { kind: 'status', hk: 'cleaned', ...(text.length ? { text: text.join('; ') } : {}) }, '«Убрано»');
    };
    if (a === 'chat') { closeSheet(); return chat(room); }
    if (a === 'undo') {
      const u = undo;
      // срок прошёл или номер уже изменил кто-то другой: ничего не переписываем
      if (!u || u.room !== room || Date.now() > u.till || s.hk !== u.hk || (u.stay && !!s.occupied !== u.occupied)) return dropUndo();
      if (u.stay) {
        const found = await read(sb.from('room_events').select('id').eq('room', room).eq('kind', u.stay).order('created_at', { ascending: false }).limit(1));
        if (found.error) return inform('Не отменилось', failText(found.error, 'Не отменилось'));
        const { error } = await run(sb.rpc('room_event_cancel', { p_id: found.data && found.data[0] ? found.data[0].id : null }));
        // пока функции нет в базе: заезд отменяем и без неё (лишняя запись чат гостя не сдвигает), выезд — нет
        const none = !!error && error.code === 'PGRST202';
        if (error && !(none && u.stay === 'checkin')) return inform('Не отменилось', error.code === 'P0001' ? error.message
          : none ? 'Отмена выезда пока не подключена. Сообщите владельцу.' : failText(error, 'Не отменилось'));
        u.stay = ''; // событие уже отменено: при сбое записи статуса повторяем только её
      }
      const r = await setState(room, u.patch, { kind: 'note', text: `Отмена: ${u.text} нажали по ошибке` });
      if (!(r && r.fail) && undo === u) dropUndo();
      return;
    }
    if (a === 'clean_start') {
      if (s.flag === 'luggage' && !(await ask({ title: `Номер ${room}: начать уборку?`, text: 'В номере остались вещи гостя, отметка «не убирать». Всё равно начать уборку?', ok: 'Начать уборку' }))) return;
      return step({ hk: 'cleaning' }, { kind: 'status', hk: 'cleaning', text: s.deep ? 'генеральная' : null }, '«Начать уборку»');
    }
    // «Убрано» сразу делает номер готовым (решение владельца 31.12.2026): приёмки старшей горничной больше нет, вернуть на уборку можно
    if (a === 'clean_done') {
      if (s.flag === 'luggage' && !(await ask({ title: `Номер ${room}: вещи гостя забрали?`, text: 'Стоит отметка «не убирать»: в номере оставались вещи.', ok: 'Забрали, номер убран' }))) return;
      // гость живёт, а мини-бар сегодня не отмечали: сначала он, «Убрано» поставит кнопка под списком
      if (needBar(s)) { barAsk = room; repaint = true; q('#hkSheet .hk-card').scrollTo({ top: 0 }); return; }
      return cleaned(null);
    }
    if (a === 'bar_back') { barAsk = ''; mbClear(); repaint = true; return; }
    if (a === 'bar_full') {
      const left = await askRefill(room, shortOf(s)); if (!left) return;
      await setState(room, { mb_short: left.short }, null); return;
    }
    if (a === 'back') {
      const why = await ask({ title: `Номер ${room}: что переделать?`, text: 'Горничная увидит это в истории', ok: 'Вернуть на уборку', input: { type: 'text', options: WHY_BACK, placeholder: 'Своими словами', required: true } });
      if (!why) return;
      return setState(room, { hk: 'dirty' }, { kind: 'inspect', ok: false, text: why });
    }
    if (a === 'checkin') {
      if (!(await ask({ title: `Заезд в ${room}?`, text: 'Номер станет фиолетовым: «Гость живёт».', ok: 'Гость заселился' }))) return;
      return stay({ occupied: true, ext_on: null, ext_to: null }, { kind: 'checkin' });
    }
    if (a === 'extend') {
      const b = q('#hkExt'); b.classList.toggle('hide');
      q('#hkExtOff').classList.toggle('hide', !extOn(s));
      if (!b.classList.contains('hide')) { const i = q('#hkExtTo'); i.min = nextDay(bishkek()); if (!i.value) i.value = s.ext_to || ''; b.scrollIntoView({ block: 'nearest' }); }
      return;
    }
    if (a === 'extend_ok') {
      const day = bishkek(), to = q('#hkExtTo').value || null;
      if (to && to <= day) return inform('Проверьте дату', 'Дата выезда должна быть позже сегодняшнего дня');
      // блок с датой прячем только после удачной записи: при сбое выбранная дата остаётся на экране
      const r = await setState(room, { occupied: true, ext_on: day, ext_to: to }, { kind: 'extend', text: to ? 'до ' + d(to) : null });
      if (!(r && r.fail) && mine()) q('#hkExt').classList.add('hide');
      return;
    }
    if (a === 'extend_off') {
      const r = await setState(room, { ext_on: null, ext_to: null }, { kind: 'note', text: 'Продление снято: выезд по сводке' });
      if (!(r && r.fail) && mine()) q('#hkExt').classList.add('hide');
      return;
    }
    const gone = { occupied: false, hk: 'dirty', wish: null, ext_on: null, ext_to: null };
    // номер убрали ещё до отметки о выезде: сам «Грязным» он не становится, об этом спрашиваем; начатую уборку не прерываем
    const came = stays.find(e => e.kind === 'checkin'), cleanAt = doneAt[room];
    const tidy = s.hk === 'inspected' && cleanAt && dayOf(cleanAt) === bishkek() && !(came && new Date(came.created_at) > new Date(cleanAt));
    if (a === 'checkout') {
      const due = dueOf(room).reduce((x, b) => x + b.total, 0);
      const yes = await ask({ title: `Выезд из ${room}?`, danger: due > 0, ok: due ? 'Выехал без оплаты' : 'Гость выехал',
        ...(tidy ? { input: { options: ['Готов к заселению', 'Нужна уборка'], single: true, required: true, need: 'Выберите, что с номером' } } : {}),
        text: due ? `${checksOf(room).length ? '' : askedOf(room) ? 'Горничная ещё не ответила. ' : 'Номер перед выездом не проверяли. '}Не оплачено ${som(due)}. Счёт останется в «Мини-бар и штрафы».`
          : (askedOf(room) ? 'Горничная ещё не ответила, всё ли в порядке в номере. ' : checkOf(room) ? 'Номер проверен, долгов нет. ' : 'Номер ещё не проверяли: горничные получат просьбу проверить его, но гость уже уйдёт. ') + (tidy ? `Горничная убрала номер сегодня в ${clock(cleanAt)}. Что с ним сейчас?` : s.hk === 'cleaning' ? 'Уборка уже идёт, она не прервётся.' : 'Номер станет «Грязный», пожелание гостя очистится.') });
      if (!yes) return;
      const ready = tidy && yes === 'Готов к заселению', { hk, ...rest } = gone;
      return stay({ ...rest, ...(ready || s.hk === 'cleaning' ? {} : { hk }), flag: null, flag_note: null, flag_at: null }, { kind: 'checkout', ...(ready ? { text: `номер уже убран в ${clock(cleanAt)}` } : {}) });
    }
    // гость сдал ключ, но вещи ещё в номере: убирать нельзя, пока не заберут
    if (a === 'checkout_lug') {
      if (!(await ask({ title: `Выезд из ${room}?`, text: 'Гость выехал, но вещи остались в номере. На доске появится отметка «не убирать».', ok: 'Выехал, вещи в номере' }))) return;
      return stay({ ...gone, flag: 'luggage', flag_note: null, flag_at: new Date().toISOString() }, { kind: 'checkout', text: 'вещи в номере, не убирать' });
    }
    if (a === 'late_out') {
      const till = await ask({ title: `Номер ${room}: поздний выезд`, text: 'До которого часа?', ok: 'Сохранить', input: { type: 'time', value: '15:00', required: true, need: 'Укажите время' } });
      if (!till) return;
      const note = 'до ' + String(till).slice(0, 5);
      return setState(room, { flag: 'late_out', flag_note: note, flag_at: new Date().toISOString() }, { kind: 'note', text: 'Поздний выезд: ' + note });
    }
    if (a === 'dnd') return setState(room, { flag: 'dnd', flag_note: null, flag_at: new Date().toISOString() }, { kind: 'note', text: 'Не беспокоить: гость просит не входить' });
    if (a === 'flag_off') { const was = s.flag; return setState(room, { flag: null, flag_note: null, flag_at: null }, { kind: 'note', text: was === 'luggage' ? 'Вещи забрали: можно убирать' : 'Отметка снята: ' + (FLAG[was] ? FLAG[was][0].toLowerCase() : '') }); }
    if (a === 'move') {
      const free = rooms.filter(r => state[r.number] && !state[r.number].occupied && state[r.number].hk !== 'ooo').map(r => r.number);
      if (!free.length) return inform(`Переселить из ${room}`, 'Свободных номеров сейчас нет.');
      const n = await ask({ title: `Переселить гостя из ${room}`, text: 'В какой номер? Свободные:', ok: 'Переселить', input: { options: free, single: true, required: true, need: 'Выберите номер' } });
      if (!n) return;
      // пока выбирали, номер могли занять
      if (!state[n] || state[n].occupied) return inform('Переселить не получилось', `Номер ${n} уже заняли.`);
      if (state[n].hk !== 'inspected' && !(await ask({ title: `Переселить в ${n}?`, text: `Номер ${n} сейчас «${HK[state[n].hk][0]}», не «Готов к заселению».`, ok: 'Переселить' }))) return;
      const debt = dueOf(room).map(b => b.id);
      const { error } = await run(sb.rpc('move_guest', { p_from: room, p_to: n }));
      if (error) return inform('Переселить не получилось', failText(error, 'Переселить не получилось'));
      inform(`Гость переселён в ${n}`, 'Открытые заявки переехали вместе с ним. Попросите гостя отсканировать QR-код в новом номере: чат консьержа привязан к номеру.');
      if (mine()) drawRoom(n); // карточка нового номера открывается сразу, кнопки прежнего не остаются под пальцем
      await load();
      // счёт за мини-бар должен уйти с гостем; если база оставила его в старом номере, ресепшн об этом узнаёт сразу
      const stuck = bills.filter(b => debt.includes(b.id) && b.room === room && b.status === 'sent');
      if (stuck.length) inform('Счёт остался в прежнем номере', `Не оплачено ${som(stuck.reduce((x, b) => x + b.total, 0))} за мини-бар и штрафы. Счёт записан на номер ${room}: при выезде из ${n} возьмите и эту сумму.`);
      return;
    }
    if (a === 'mb_ok') return barAsk === room ? cleaned([]) : mbSend(room, [], mine, tell);
    if (a === 'check_ask') {
      const { data, error } = await run(sb.rpc('room_check_ask', { p_room: room }));
      if (error) { await load(); return inform('Не отправлено', errText(error)); }
      putBill(data); render(); repaintCard(); return;
    }
    if (a === 'check_cancel') {
      const b = askedOf(room); if (!b || !(await ask({ title: 'Отменить проверку?', text: 'Горничная увидит, что проверять номер не нужно.', ok: 'Отменить проверку', cancel: 'Оставить' }))) return;
      const { data, error } = await run(sb.rpc('room_bill_close', { p_id: b.id, p_status: 'cancelled', p_how: null, p_reason: 'проверка отменена' }));
      if (error) { await load(); return inform('Не отменилось', errText(error)); }
      putBill(data); render(); repaintCard(); return;
    }
    if (a === 'bill_paid' || a === 'bill_waived') {
      const r = await closeBills(a.slice(5), dueOf(room), { sb, ask: askBox, esc });
      if (!r) return;
      (r.done || r).forEach(putBill); render(); repaintCard();
      if (r.error) { await load(); inform('Не получилось', r.error); }
      return;
    }
    // ошиблись в отметках: запись отменяется, а отметки возвращаются в список, чтобы поправить и отправить снова
    if (a === 'bill_fix') {
      const b = dueOf(room).slice(-1)[0];
      if (!b || !(await ask({ title: 'Исправить отметки?', text: `Счёт на ${som(b.total)} отменится, отметки вернутся в список. Поправьте их и отправьте снова.`, ok: 'Исправить' }))) return;
      const { data, error } = await run(sb.rpc('room_bill_close', { p_id: b.id, p_status: 'cancelled', p_how: null, p_reason: 'исправление' }));
      if (error) { await load(); return inform('Не получилось', errText(error)); }
      putBill(data); render(); if (!mine()) return;
      mbClear(); b.items.forEach(i => { if (items.some(x => x.id === i.id)) minibar[i.id] = i.n; });
      q('#hkMbNote').value = b.note || '';
      if ((b.photos || []).length) {
        const u = await run(sb.storage.from('room-photos').createSignedUrls(b.photos, 3600));
        mbPics = b.photos.map((path, i) => ({ path, url: (u.data && u.data[i] && u.data[i].signedUrl) || '' }));
      }
      if (!mine()) return;
      repaintCard(); mbDraw(); q('#hkMbGrp').scrollIntoView({ block: 'start', behavior: 'smooth' }); return;
    }
    if (a === 'ooo') {
      const why = await ask({ title: `Номер ${room}: почему снимаем с продажи?`, ok: 'Снять с продажи', danger: true, input: { type: 'text', options: WHY_OOO, placeholder: 'Своими словами', required: true } });
      if (!why) return;
      return setState(room, { hk: 'ooo' }, { kind: 'status', hk: 'ooo', text: why });
    }
    if (a === 'ooo_off') return setState(room, { hk: 'dirty' }, { kind: 'status', hk: 'dirty', text: 'вернули в продажу, нужна уборка' });
    if (a === 'deep' || a === 'deep_off') return setState(room, { deep: a === 'deep' }, { kind: 'status', hk: s.hk, text: a === 'deep' ? 'нужна генеральная уборка' : 'генеральная уборка снята' });
    if (a === 'wish') {
      const w = q('#hkWish').value.trim();
      // заметкой: заметки уже идут в историю, ленту и уведомления коллегам
      const r = await setState(room, { wish: w || null }, { kind: 'note', text: w ? 'Пожелание гостя: ' + w : 'Пожелание гостя снято' }, true);
      if (r && r.fail) return tell('#hkWishMsg', r.fail, 'err'); // набранное пожелание остаётся в поле
      if (mine()) { wishBase = w; q('#hkWish').value = w; }
      return r && r.noev ? tell('#hkWishMsg', 'Пожелание сохранено, но уведомление коллегам не ушло: нет связи. Сообщите им сами.', 'err') : tell('#hkWishMsg', w ? 'Сохранено' : 'Пожелание снято', 'ok');
    }
    if (a === 'minibar') {
      const list = mbPicked();
      if (!list.length) return say('#hkMbMsg', 'Отметьте, что взято или испорчено (кнопка +)', 'err');
      if (list.some(i => i.kind === 'fine') && !mbPics.length && !(await ask({ title: 'Отправить без фото?', text: 'Фото порчи поможет, если гость не согласится платить.', ok: 'Отправить без фото', cancel: 'Добавить фото' }))) return;
      if (!(await barSure(room, list))) return;
      return barAsk === room ? cleaned(list) : mbSend(room, list, mine, tell);
    }
    if (a === 'note') {
      const text = q('#hkNote').value.trim(), file = q('#hkPhoto').files[0], cb = q('.hk-cat button.on'), cat = cb ? cb.dataset.cat : '';
      if (!text && !file) return say('#hkNoteMsg', 'Напишите комментарий или добавьте фото', 'err');
      // категорию выбирают явно: «Поломка» сразу становится заявкой инженеру, случайной она быть не должна
      if (!cat) return say('#hkNoteMsg', 'Выберите, что это: поломка, порча имущества, забытые вещи или другое', 'err');
      let photo = null;
      if (file) {
        // фото могло загрузиться в прошлую попытку, когда сама заметка не записалась: второй раз его не грузим
        const key = [room, file.name, file.size, file.lastModified].join('|');
        if (noteUp && noteUp.key === key) photo = noteUp.path;
        else {
          say('#hkNoteMsg', 'Загружаю фото…');
          const blob = await shrink(file), path = `${room}/${Date.now()}.jpg`;
          const { error } = await run(sb.storage.from('room-photos').upload(path, blob, { contentType: 'image/jpeg' }));
          if (error) return tell('#hkNoteMsg', failText(error, 'Фото не загрузилось'), 'err');
          photo = path; if (mine()) noteUp = { key, path };
        }
      }
      const err = await log(room, { kind: 'note', text: NOTE_CAT[cat] + (text ? ': ' + text : ''), photo });
      if (err) return tell('#hkNoteMsg', failText(err), 'err'); // текст, категория и фото остаются на экране
      if (mine()) {
        noteUp = null; q('#hkNote').value = ''; q('#hkPhoto').value = ''; q('#hkPhotoName').textContent = '';
        root.querySelectorAll('.hk-cat button').forEach(b => b.classList.remove('on'));
        say('#hkNoteMsg', cat === 'damage' ? 'Записано. Заявка инженеру создана во вкладке «Заявки»' : 'Записано', 'ok');
        await Promise.race([drawRoom(room), wait(4000)]);
      }
      return;
    }
    if (a === 'task') {
      const card = q('#hkSheet .hk-card'), f = taskFormRead(card, 'hkT');
      if (f.error) return say('#hkTMsg', f.error, 'err');
      say('#hkTMsg', 'Отправляю…');
      const { error } = await sendTask(sb, me, { room, ...f });
      if (error) return tell('#hkTMsg', error, 'err'); // выбранное и набранное остаётся в форме
      if (mine()) taskFormReset(card, 'hkT');
      const to = TASK_ROLES.find(x => x[0] === (f.role === 'laundry' ? 'maid' : f.role));
      const tmr = f.due && new Date(f.due).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bishkek' }) !== bishkek();
      return tell('#hkTMsg', `Поручение отправлено${to ? ': ' + to[1] : ''}${f.due ? `, ${tmr ? 'завтра ' : ''}к ${clock(f.due)}` : ''}`, 'ok');
    }
  }
  // «Мини-бар пополнен?»: чего из недостающего не доложили. Возвращает { short, text } или null, если передумали
  async function askRefill(room, miss) {
    const no = {}, row = x => `<div class="hk-mbi"><span>${esc(x.i.name)}<small>нужно ${x.n}</small></span><span class="hk-cnt"><button type="button" data-no="${x.i.id}" data-d="-1" aria-label="Меньше">−</button><b>0</b><button type="button" data-no="${x.i.id}" data-d="1" aria-label="Больше">+</button></span></div>`;
    const wait = askBox('Всё доложили в мини-бар?', `Номер ${room}. Если чего-то не хватило, отметьте, сколько НЕ доложили.`, 'Доложили всё', 'Назад', `<div class="hk-mb hk-refill">${miss.map(row).join('')}</div>`);
    const box = [...document.querySelectorAll('dialog.ask')].pop();
    box.addEventListener('click', e => {
      const b = e.target.closest('[data-no]'); if (!b) return;
      const x = miss.find(y => String(y.i.id) === b.dataset.no), n = no[x.i.id] = Math.min(x.n, Math.max(0, (no[x.i.id] || 0) + +b.dataset.d));
      b.parentNode.querySelector('b').textContent = n; b.closest('.hk-mbi').classList.toggle('on', n > 0);
      box.querySelector('[data-v="ok"]').textContent = Object.values(no).some(v => v > 0) ? 'Сохранить' : 'Доложили всё';
    });
    if (!(await wait)) return null;
    const left = miss.filter(x => no[x.i.id] > 0).map(x => ({ i: x.i, n: no[x.i.id] }));
    return { short: left.length ? Object.fromEntries(left.map(x => [x.i.id, x.n])) : null, text: shortText(left) };
  }
  // Переспросить, если то же самое сегодня уже записали или отмечено больше, чем стоит в номере
  async function barSure(room, list) {
    const s = state[room], lack = shortOf(s), odd = [];
    for (const x of list.filter(x => x.kind === 'bar')) {
      const i = items.find(y => y.id === x.id), b = todayBills(room).find(b => b.items.some(y => y.id === x.id)), must = i && i.par ? Math.max(0, i.par - (lack.find(y => y.i === i) || { n: 0 }).n) : null;
      if (b) odd.push(`${x.name}: сегодня уже записано ${b.items.find(y => y.id === x.id).n} (${b.sent_by || 'сотрудник'}, ${clock(b.sent_at)}).`);
      if (must !== null && x.n > must) odd.push(`${x.name}: отмечено ${x.n}, а в номере должно быть ${must}.`);
    }
    return !odd.length || !!(await ask({ title: 'Всё верно?', text: odd.join(' ') + ' Записать ещё?', ok: 'Записать', cancel: 'Поправить' }));
  }
  // Отправить результат проверки: сначала фото, потом сам счёт. Пустой список — «всё в порядке»
  async function mbSend(room, list, mine, tell) {
    const note = q('#hkMbNote').value.trim(), pics = mbPics;
    say('#hkMbMsg', pics.some(p => !p.path) ? 'Загружаю фото…' : 'Отправляю…');
    for (const [i, p] of pics.entries()) {
      if (p.path) continue; // уже загружено в прошлую попытку
      const path = `${room}/${Date.now()}-${i}.jpg`, up = await run(sb.storage.from('room-photos').upload(path, await shrink(p.blob), { contentType: 'image/jpeg' }));
      if (up.error) return tell('#hkMbMsg', failText(up.error, 'Фото не загрузилось'), 'err');
      p.path = path;
    }
    const at = Date.now();
    let { data, error } = await run(sb.rpc('room_bill_send', { p_room: room, p_items: list.map(i => ({ id: i.id, n: i.n })), p_note: note || null, p_photos: pics.map(p => p.path) }));
    // связь оборвалась на ответе: запись могла дойти. Проверяем, чтобы не выставить гостю второй такой же счёт
    if (error && netFail(error)) {
      await wait(1500);
      const was = await read(sb.from('room_bills').select('*').eq('room', room).order('id', { ascending: false }).limit(5));
      const hit = (was.data || []).find(b => b.sent_login === login && new Date(b.sent_at) - at > -5 * 60e3 && !['asked', 'cancelled'].includes(b.status) && !bills.some(x => x.id === b.id && x.status !== 'asked') && b.items.length === list.length && list.every(i => b.items.some(x => x.id === i.id && x.n === i.n)));
      if (hit) { data = hit; error = null; }
    }
    if (error) return tell('#hkMbMsg', errText(error), 'err'); // отметки не обнуляем: запись не прошла
    putBill(data);
    if (state[room]) { state[room].mb_check = false; touched[room] = Date.now(); }
    if (mine()) { mbClear(); q('#hkMbNote').value = ''; mbDraw(); say('#hkMbMsg', list.length ? `Отправлено ресепшну: ${som(data.total)}` : 'Отправлено: мини-бар и вещи в порядке', 'ok'); }
    render();
    if (openRoom !== room) return true;
    await Promise.race([drawRoom(room), wait(4000)]);
    repaint = false; if (openRoom === room) { flying--; try { repaintCard(); } finally { flying++; } q('#hkSheet .hk-card').scrollTo({ top: 0, behavior: 'smooth' }); } // наверху — подтверждение с суммой
    return true;
  }

  // ---- Сводка смены: дневная 08–20, ночная 20–08 ----
  // начало смены по Бишкеку (UTC+6), а не по часам телефона
  function shiftStart() { const b = new Date(Date.now() + 6 * 3600e3), h = b.getUTCHours(); b.setUTCMinutes(0, 0, 0); if (h >= 8 && h < 20) b.setUTCHours(8); else { if (h < 8) b.setUTCDate(b.getUTCDate() - 1); b.setUTCHours(20); } return new Date(b.getTime() - 6 * 3600e3); }
  async function drawShift(hours) {
    shiftH = hours;
    const from = hours ? new Date(Date.now() - hours * 3600e3) : shiftStart();
    const [re, rt, rh] = await Promise.all([
      read(sb.from('room_events').select('*').gte('created_at', from.toISOString()).order('created_at', { ascending: false }).limit(1000)),
      read(sb.from('tickets').select('id,room,task_ru,status,accepted_by').gte('created_at', from.toISOString()).eq('demo', false)),
      // переданное смене читаем за сутки при любом периоде: запись от 19:50 нужна и тем, кто пришёл в 20:00
      read(sb.from('room_events').select('*').eq('kind', 'handover').gte('created_at', new Date(Date.now() - 864e5).toISOString()).order('created_at', { ascending: false }).limit(20)),
    ]);
    const card = q('#hkSheet .hk-card');
    // «Эта смена / Сутки» перерисовывает сводку: набранное «передать следующей смене» при этом не теряем
    const typed = card.dataset.kind === 'shift' && q('#hkHand') ? q('#hkHand').value : '';
    tok++; card.dataset.kind = 'shift'; card.dataset.room = ''; openRoom = null;
    const hd = `<div class="hk-hd"><div><h2>Сводка смены</h2><span class="orig">с ${t(from)}</span></div><button class="hk-x" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="seg" id="hkShiftSeg"><button data-h="0" class="${hours ? '' : 'on'}">Эта смена</button><button data-h="24" class="${hours === 24 ? 'on' : ''}">Сутки</button></div>`;
    // события не прочитались: пустая сводка выглядела бы как «за смену ничего не сделано»
    if (re.error) {
      card.innerHTML = hd + `<div class="hk-grp"><p class="hk-msg err">Сводка не загрузилась: ${netFail(re.error) ? 'нет связи' : 'ошибка'}.</p><div class="hk-row"><button class="btn" data-a="shift_again">Повторить</button></div>
        <textarea id="hkHand" class="hide"></textarea></div>`;
      q('#hkHand').value = typed; q('#hkSheet').classList.remove('hide'); return;
    }
    const E = re.data || [];
    const cleaned = {}; E.filter(e => e.kind === 'status' && e.hk === 'cleaned').forEach(e => (cleaned[e.by_name || '—'] ||= []).push(e.room));
    const inspBack = E.filter(e => e.kind === 'inspect' && !e.ok);
    const mb = E.filter(e => e.kind === 'minibar'), notes = E.filter(e => e.kind === 'note' && !/^(Поздний выезд|Не беспокоить|Отметка снята|Вещи забрали|Пожелание гостя|Отмена|Отменено|Продление снято)/.test(e.text || '')), hand = E.filter(e => e.kind === 'handover');
    const st = Object.values(state), cnt = k => st.filter(s => s.hk === k).length;
    const T = rt.data || [], open = T.filter(x => x.status !== 'done' && x.status !== 'cancelled');
    const li = a => a.length ? '<ul class="an-list">' + a.join('') + '</ul>' : '<p class="orig">—</p>';
    const passed = rh.error ? hand : rh.data || [], since = shiftStart();
    card.innerHTML = `${hd}
      ${passed.length ? `<div class="hk-grp"><h4>Передано следующей смене · за сутки</h4>${li(passed.map(e => `<li>${t(e.created_at)} · <b>${esc(e.by_name || '')}</b>: ${esc(e.text || '')}${new Date(e.created_at) < since ? ' <span class="orig">от прошлой смены</span>' : ''}</li>`))}</div>` : ''}
      <div class="hk-grp"><h4>Сейчас</h4><p>Готовы: <b>${st.filter(s => s.hk === 'inspected' && !s.occupied).length}</b> · Гость живёт: <b>${st.filter(s => s.occupied).length}</b> · Грязные: <b>${cnt('dirty')}</b> · Убираются: <b>${cnt('cleaning')}</b> · Не продаются: <b>${cnt('ooo')}</b></p></div>
      <div class="hk-grp"><h4>Убрано</h4>${li(Object.entries(cleaned).map(([w, r]) => `<li><b>${esc(w)}</b>: ${r.length} — ${r.map(esc).join(', ')}</li>`))}
        ${inspBack.length ? `<p>Вернули на уборку: <b>${inspBack.length}</b></p>` : ''}${!inspBack.length ? '' : li(inspBack.map(e => `<li>${esc(e.room)}: ${esc(e.text || '')}</li>`))}</div>
      <div class="hk-grp"><h4>Мини-бар и штрафы</h4>${li(mb.map(e => `<li>${esc(e.room)}: ${(e.items || []).length ? esc(listText(e.items)) + (e.total ? ` = <b>${som(e.total)}</b>` : '') : 'норма'}</li>`))}</div>
      <div class="hk-grp"><h4>Поломки, порча, забытые вещи</h4>${li(notes.map(e => `<li>${esc(e.room)}: ${esc(e.text || '')}${e.photo ? ' ' + ic('camera') : ''}</li>`))}</div>
      <div class="hk-grp"><h4>Заявки и поручения</h4>${rt.error ? '<p class="orig">Заявки не загрузились: нет связи</p>' : `<p>Всего <b>${T.length}</b>, не закрыто <b>${open.length}</b></p>${li(open.map(x => `<li>${esc(x.task_ru)}${x.accepted_by ? ' · ' + esc(x.accepted_by) : ' · <b>никто не взял</b>'}</li>`))}`}</div>
      <div class="hk-grp"><h4>Передать следующей смене</h4><textarea id="hkHand" rows="3" placeholder="Что важно знать следующей смене"></textarea><div class="hk-row"><button class="btn" data-a="handover">Сохранить</button></div><p class="hk-msg" id="hkHandMsg" role="status"></p></div>`;
    q('#hkHand').value = typed;
    q('#hkSheet').classList.remove('hide');
  }

  const onClick = async e => {
    const f = e.target.closest('#hkFilter button');
    if (f) { filter = f.dataset.v; root.querySelectorAll('#hkFilter button').forEach(b => b.classList.toggle('on', b === f)); render(); return; }
    if (e.target.closest('#hkPickBtn')) { pick = new Set(); say('#hkPickMsg', ''); render(); return; }
    const pa = e.target.closest('[data-p]'); if (pa) { if (!pa.disabled) await pickDo(pa.dataset.p); return; }
    const tile = e.target.closest('.hk-tile');
    if (tile) {
      const n = tile.dataset.room;
      if (!pick) drawRoom(n);
      else if (!picking) { if (pick.has(n)) pick.delete(n); else pick.add(n); render(); }
      return;
    }
    const re = e.target.closest('#hkReload'); if (re) { re.disabled = true; try { await load(); } finally { re.disabled = false; } return; }
    if (e.target.closest('#hkShiftBtn')) { drawShift(0); return; }
    if (e.target.id === 'hkSheet') { tryClose(); return; }
    const sh = e.target.closest('#hkShiftSeg button'); if (sh) { drawShift(+sh.dataset.h); return; }
    const cat = e.target.closest('.hk-cat button'); if (cat) { root.querySelectorAll('.hk-cat button').forEach(b => b.classList.toggle('on', b === cat)); return; }
    const ty = e.target.closest('.hk-type button');
    if (ty) {
      const room = openRoom, type = ty.dataset.type;
      if (ty.classList.contains('on')) return; // касание уже выбранного типа ничего не делает
      if (!(await ask({ title: `Номер ${room}: тип «${TYPES[type]}»?`, ok: 'Изменить' }))) return;
      const { error } = await run(sb.rpc('set_room_type', { p_room: room, p_type: type }));
      if (error) return inform('Не сохранилось', failText(error));
      const rm = rooms.find(r => r.number === room); if (rm) rm.type = type;
      // переключатель лежит в постоянной части карточки: отметку переносим сами
      ty.parentNode.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === ty));
      render(); if (openRoom === room) drawRoom(room); return;
    }
    const m = e.target.closest('[data-mb]');
    if (m) { const id = m.dataset.mb; minibar[id] = Math.min(99, Math.max(0, (minibar[id] || 0) + +m.dataset.d)); mbDraw(); return; }
    const pc = e.target.closest('[data-pic]'); if (pc && pc.tagName === 'BUTTON') { const [x] = mbPics.splice(+pc.dataset.pic, 1); if (x && x.blob) URL.revokeObjectURL(x.url); mbDraw(); return; }
    const b = e.target.closest('[data-a]'); if (!b || !b.dataset.a || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'close') { tryClose(); return; }
    if (a === 'hist_more') { histN += 40; drawRoom(openRoom); return; }
    if (a === 'shift_again') { drawShift(shiftH); return; }
    if (a === 'handover') {
      const x = q('#hkHand').value.trim(); if (!x) return;
      b.disabled = true; const err = await log(null, { kind: 'handover', text: x }); b.disabled = false;
      if (err) { say('#hkHandMsg', failText(err), 'err'); return; } // текст остаётся в поле
      const ta = q('#hkHand'); if (ta) ta.value = '';
      drawShift(shiftH); return;
    }
    // номер берём из самой карточки: кнопка относится к тому, что нарисовано под пальцем
    const card = q('#hkSheet .hk-card'), room = card.dataset.kind === 'room' ? card.dataset.room : '';
    if (!room || room !== openRoom) return;
    flying++; b.disabled = true;
    try { await action(a, room, tok); } finally {
      flying--; b.disabled = false;
      if (!flying && repaint) { repaint = false; repaintCard(); }
    }
  };
  const onChange = e => {
    if (e.target.id === 'hkMbPhoto') { for (const f of [...e.target.files].slice(0, 6 - mbPics.length)) mbPics.push({ blob: f, url: URL.createObjectURL(f) }); e.target.value = ''; mbDraw(); return; }
    if (e.target.id === 'hkPhoto') { q('#hkPhotoName').innerHTML = e.target.files[0] ? ic('clip') + ' ' + esc(e.target.files[0].name) : ''; say('#hkNoteMsg', ''); }
  };
  root.addEventListener('click', onClick);
  root.addEventListener('change', onChange);

  // Доска не должна врать после сна телефона: перечитываем при возвращении в приложение, при появлении сети
  // и раз в минуту, пока раздел на экране. Realtime за время сна события пропускает.
  const seen = () => !document.hidden && root.offsetParent !== null;
  const wake = () => { if (seen()) load(); };
  const lost = () => { if (!loadErr) { loadErr = { message: 'fetch' }; render(); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('offline', lost);
  const tick = setInterval(wake, 60000);
  root._hkStop = () => {
    clearInterval(tick); clearTimeout(undoT); clearTimeout(guardT);
    document.removeEventListener('visibilitychange', wake); window.removeEventListener('online', wake); window.removeEventListener('offline', lost);
    root.removeEventListener('click', onClick); root.removeEventListener('change', onChange);
    if (chan) sb.removeChannel(chan);
  };

  render(); // до первой загрузки на доске «Загрузка…»
  // busy: открыта карточка номера или сводка смены, выбирают несколько номеров — панель в это время
  // не перезагружает страницу сама. open: открыть карточку номера снаружи (по уведомлению или из ленты)
  return {
    // для «назад» (nav.js): что открыто поверх раздела — номер, '*' (сводка смены) или ничего; close — с вопросом о несохранённом
    sheet: () => q('#hkSheet').classList.contains('hide') ? null : openRoom || '*', close: tryClose,
    load, busy: () => !!pick || !q('#hkSheet').classList.contains('hide'),
    open: async room => {
      await load();
      if (!state[room]) return;
      // набранное в другой карточке молча не выбрасываем
      if (q('#hkSheet .hk-card').dataset.room !== String(room) && unsaved() &&
        !(await ask({ title: 'Закрыть карточку?', text: 'Набранное не сохранено и пропадёт.', ok: 'Закрыть', cancel: 'Вернуться', danger: true }))) return;
      drawRoom(String(room));
    },
  };
}
