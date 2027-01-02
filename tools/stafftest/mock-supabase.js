// Подставной Supabase для проверки панели без входа: данные в памяти, запись — в window.__LOG
import { tabelRpc } from './mock-tabel.js';
const now = Date.now(), ago = m => new Date(now - m * 60000).toISOString(), day = n => new Date(now + n * 864e5).toISOString().slice(0, 10);
const DB = window.__DB = {
  staff: [{ login: 'aigul', email: 'aigul@staff.khotel.internal', name: 'Айгуль Тестова', role: 'front', owner: false, active: true }],
  settings: [{ key: 'custom_roles', value: '["Кафе"]' }, { key: 'staff_import', value: JSON.stringify([{ name: 'Бурул Тестова', login: 'burul_kh', role: 'front', note: 'ресепшен' }, { name: 'Таалайбек Тестов', login: 'taalaibek_kh', role: 'bell', note: 'беллбой' }, { name: 'Азиза', login: 'aziza_kh', role: 'maid', note: 'флорист · вход не нужен', on: false }]) }],
  role_access: [{ role: 'front', items: ['tickets', 'feed', 'hk', 'bills', 'log', 'info', 'tickets_all', 'hk_front', 'info_edit'], name: null }],
  tickets: [
    { id: 101, room: '204', lang: 'en', guest_text: 'Could you bring two towels to my room please', guest_text_ru: 'Принесите, пожалуйста, два полотенца в номер', staff_role: 'maid', task_ru: 'Номер 204 · принести 2 полотенца', urgent: false, reason: null, status: 'accepted', accepted_by: 'Айгуль Тестова', created_at: ago(14), accepted_at: ago(12), done_at: null, demo: false },
    { id: 102, room: '301', lang: 'zh', guest_text: '房间的空调不工作', guest_text_ru: 'В номере не работает кондиционер', staff_role: 'eng', task_ru: 'Номер 301 · не работает кондиционер', urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(12), demo: false },
    { id: 103, room: '208', lang: 'tr', guest_text: 'Banyoda su sızıntısı var', guest_text_ru: 'В ванной протечка воды', staff_role: 'eng', task_ru: 'Номер 208 · протечка воды в ванной', urgent: true, reason: 'срочно', status: 'new', accepted_by: null, created_at: ago(4), demo: false },
    { id: 104, room: '212', lang: 'ru', guest_text: 'Можно поздний выезд до 15:00?', guest_text_ru: null, staff_role: 'front', task_ru: 'Номер 212 · поздний выезд до 15:00', urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(0.3), demo: false },
    { id: 105, room: '305', lang: 'en', guest_text: 'Is there a pharmacy nearby open at night?', guest_text_ru: 'Есть ли рядом аптека, открытая ночью?', staff_role: 'front', task_ru: 'Номер 305 · гость спросил: есть ли рядом ночная аптека', urgent: false, reason: 'в справке отеля нет ответа', status: 'accepted', accepted_by: 'Айгуль Тестова', created_at: ago(50), accepted_at: ago(48), demo: false },
    { id: 106, room: '203', lang: 'en', guest_text: 'Wake me up at 7', guest_text_ru: 'Разбудите меня в 7', staff_role: 'front', task_ru: 'Номер 203 · побудка в 07:00', urgent: false, reason: null, status: 'done', accepted_by: 'Айгуль Тестова', created_at: ago(200), accepted_at: ago(198), done_at: ago(60), guest_rating: 1, demo: false },
  ],
  guest_messages: [
    { id: 1, room: '204', ticket_id: 101, staff_name: 'Айгуль Тестова', text_ru: 'Большие или маленькие полотенца вам нужны?', text_guest: 'Do you need large or small towels?', lang: 'en', from_guest: false, created_at: ago(11), seen_at: ago(10), demo: false },
    { id: 2, room: '204', ticket_id: 101, staff_name: null, text_ru: 'Большие, пожалуйста', text_guest: 'Large ones please', lang: 'en', from_guest: true, created_at: ago(9), demo: false },
    // прежние гости: 207 выехал недавно, 204 — вчера (сейчас там уже новый)
    { id: -4, room: '204', ticket_id: null, staff_name: null, text_ru: 'Спасибо, номер отличный', text_guest: 'Danke, das Zimmer ist toll', lang: 'de', from_guest: true, created_at: ago(60 * 30), demo: false },
    { id: -3, room: '207', ticket_id: null, staff_name: null, text_ru: 'Можно оставить чемодан?', text_guest: 'Kann ich meinen Koffer hier lassen?', lang: 'de', from_guest: true, created_at: ago(90), demo: false },
    { id: -2, room: '207', ticket_id: null, staff_name: 'Айгуль Тестова', text_ru: 'Да, на ресепшне', text_guest: 'Ja, an der Rezeption', lang: 'de', from_guest: false, created_at: ago(80), demo: false },
    { id: 3, room: '305', ticket_id: 105, staff_name: 'Айгуль Тестова', text_ru: 'Да, круглосуточная аптека в 300 метрах, на углу.', text_guest: 'Yes, there is a 24-hour pharmacy 300 m away, on the corner.', lang: 'en', from_guest: false, created_at: ago(47), demo: false },
    // чат без заявки: ресепшн написал гостю первым, гость ответил
    { id: 4, room: '210', ticket_id: null, staff_name: 'Нурлан Ночной', text_ru: 'Добрый вечер! Ваше такси в аэропорт заказано на 05:30.', text_guest: 'Good evening! Your airport taxi is booked for 05:30.', lang: 'en', from_guest: false, created_at: ago(95), seen_at: ago(20), demo: false },
    { id: 5, room: '210', ticket_id: null, staff_name: null, text_ru: 'Спасибо! Можно разбудить меня в 04:45?', text_guest: 'Thank you! Could you wake me up at 04:45?', lang: 'en', from_guest: true, created_at: ago(3), demo: false },
    // переписка прошлого гостя номера 204 (до его выезда) — в чате её быть не должно
    { id: 0.5, room: '204', ticket_id: null, staff_name: 'Айгуль Тестова', text_ru: 'Счастливого пути!', text_guest: 'Have a safe trip!', lang: 'en', from_guest: false, created_at: ago(60 * 30), demo: false },
  ],
  // раздел «Номера»: пара номеров, чтобы открыть карточку номера
  rooms: [{ number: '204', type: 'std', active: true }, { number: '208', type: 'std', active: true }, { number: '211', type: 'std', active: true }],
  room_state: [{ room: '204', occupied: true, hk: 'inspected', deep: false, wish: null }, { room: '208', occupied: true, hk: 'inspected', deep: false, wish: null }, { room: '211', occupied: false, hk: 'inspected', deep: false, wish: null },
    ...['203', '207', '210', '212', '301', '302', '303', '304', '305'].map(room => ({ room, occupied: !['207', '304'].includes(room), hk: ['207', '304'].includes(room) ? 'dirty' : 'inspected', deep: false, wish: null, ...(room === '303' ? { ext_on: day(0), ext_to: day(5) } : {}) }))],
  minibar_items: [],
  // «Лента смены»: автособытия из «Номеров» и сообщения сотрудников
  feed: [
    { id: 1, created_at: ago(190), kind: 'event', ev: 'checkout', room: '211', text: 'Выезд — номер в уборку', by_name: 'Нурсултан Ресепшн', by_login: 'nursultan', by_role: 'front', media_bucket: 'room-photos', acks: [{ login: 'shirin', name: 'Ширин Борошова', at: ago(189) }] },
    { id: 2, created_at: ago(150), kind: 'event', ev: 'cleaned', room: '211', text: 'Убрано, номер готов к заселению', by_name: 'Ширин Борошова', by_login: 'shirin', by_role: 'maid', media_bucket: 'room-photos', acks: [] },
    { id: 3, created_at: ago(140), kind: 'event', ev: 'ready', room: '211', text: 'Готов к заселению', by_name: 'Гульнара Старшая', by_login: 'gulnara', by_role: 'senior', media_bucket: 'room-photos', acks: [] },
    { id: 4, created_at: ago(60), kind: 'announce', room: '309', text: 'К 18:00 подготовьте 309 и доп. кровать: приедет важный гость.', by_name: 'Нурсултан Ресепшн', by_login: 'nursultan', by_role: 'front', media_bucket: 'feed-media', acks: [{ login: 'gulnara', name: 'Гульнара Старшая', at: ago(58) }] },
    { id: 5, created_at: ago(31), kind: 'msg', room: '204', text: '204 просят ещё один халат и два полотенца', by_name: 'Нурсултан Ресепшн', by_login: 'nursultan', by_role: 'front', media_bucket: 'feed-media', acks: [] },
    { id: 6, created_at: ago(29), kind: 'msg', room: '204', text: 'Отнесла', by_name: 'Айгуль Тестова', by_login: 'aigul', by_role: 'maid', media_bucket: 'feed-media', acks: [] },
    { id: 7, created_at: ago(12), kind: 'msg', room: '306', text: 'Пятно на полотенце, не выходит', photo: 'demo/towel.jpg', by_name: 'Ширин Борошова', by_login: 'shirin', by_role: 'maid', media_bucket: 'feed-media', acks: [] },
    { id: 8, created_at: ago(6), kind: 'event', ev: 'checkout', room: '208', text: 'Выезд — номер в уборку', by_name: 'Нурсултан Ресепшн', by_login: 'nursultan', by_role: 'front', media_bucket: 'room-photos', acks: [] },
    { id: 9, created_at: ago(1), kind: 'event', ev: 'checkin', room: '212', text: 'Заезд', by_name: 'Нурсултан Ресепшн', by_login: 'nursultan', by_role: 'front', media_bucket: 'room-photos', acks: [] },
    // «@Имя»: сообщение адресовано вошедшему (отметка «Вам») и другому сотруднику
    { id: 10, created_at: ago(0.6), kind: 'msg', room: '204', text: '@Айгуль Т. гость 204 ждёт халат, занесите, пожалуйста', by_name: 'Нурсултан Ресепшн', by_login: 'nursultan', by_role: 'front', media_bucket: 'feed-media', acks: [] },
    { id: 11, created_at: ago(0.4), kind: 'msg', room: '306', text: '@Ширин полотенце из 306 отдайте в прачечную', by_name: 'Гульнара Старшая', by_login: 'gulnara', by_role: 'senior', media_bucket: 'feed-media', acks: [] },
  ],
  // заезды и выезды: с последнего начинается чат нынешнего гостя
  room_events: [
    { id: 1, room: '204', kind: 'checkout', created_at: ago(60 * 28) }, { id: 2, room: '204', kind: 'checkin', created_at: ago(60 * 26) },
    { id: 3, room: '210', kind: 'checkin', created_at: ago(60 * 50) },
    // выехали: 207 — только что, сводка ещё держит его «Выезд»; 211 — вчера
    { id: 4, room: '207', kind: 'checkout', created_at: ago(25) }, { id: 5, room: '211', kind: 'checkout', created_at: ago(60 * 27) }, { id: 6, room: '304', kind: 'checkout', created_at: ago(70) },
  ],
  room_today: [
    { room: '203', status: 'Занят', guest: 'Чен Вэй', check_in: day(-1), check_out: day(1) },
    { room: '204', status: 'Занят', guest: 'Смит Джон', check_in: day(-1), check_out: day(2) },
    { room: '207', status: 'Выезд', guest: 'Мюллер Анна', check_in: day(-2), check_out: day(0) },
    { room: '208', status: 'Выезд', guest: 'Йылмаз Мехмет', check_in: day(-3), check_out: day(0) },
    { room: '210', status: 'Занят', guest: 'Браун Эмили', check_in: day(-2), check_out: day(1) },
    { room: '211', status: 'Свободен', guest: null, check_in: null, check_out: null },
    { room: '212', status: 'Занят', guest: 'Иванов Пётр', check_in: day(0), check_out: day(2) },
    { room: '301', status: 'Занят', guest: 'Ли На', check_in: day(-1), check_out: day(4) },
    { room: '302', status: 'Выезд', guest: 'Росси Лука', check_in: day(-2), check_out: day(0) },
    { room: '303', status: 'Выезд', guest: 'Ким Минджи', check_in: day(-2), check_out: day(0) },
    { room: '304', status: 'Выезд', guest: 'Гарсия Ана', check_in: day(-1), check_out: day(0) },
    { room: '305', status: 'Выезд', guest: 'Джонсон Марк', check_in: day(-4), check_out: day(-1) },
  ],
  // разговор гостя с консьержем (ИИ): в чате показывается по кнопке
  conversation_log: [
    { id: 1, room: '204', lang: 'en', guest_text: 'What time is breakfast?', ru: 'Во сколько завтрак?', reply: 'Breakfast is served from 7:00 to 10:30 on the first floor.', created_at: ago(40), demo: false },
    { id: 2, room: '204', lang: 'en', guest_text: 'Could you bring two towels to my room please', ru: 'Принесите, пожалуйста, два полотенца в номер', reply: 'Of course, I have passed your request to housekeeping.', created_at: ago(15), demo: false },
    { id: 3, room: '204', lang: 'en', guest_text: 'Large ones please', ru: 'Большие, пожалуйста', reply: 'Thank you, I have passed this on to the staff member.', created_at: ago(9), demo: false },
  ],
};
// ?as=maid — войти горничной: видит только заявки своей службы и чаты номеров с ними
(DB.room_today || []).forEach(r => { r.date ??= day(0); }); // в настоящей сводке у каждой строки есть дата листа
if (new URLSearchParams(location.search).get('as') === 'maid') {
  Object.assign(DB.staff[0], { login: 'gulnara', email: 'gulnara@staff.khotel.internal', name: 'Гульнара Тестова', role: 'maid' });
  DB.role_access.push({ role: 'maid', items: ['tickets', 'feed', 'hk', 'info'], name: null });
}
// ?as=senior — войти старшей горничной: заявки хаускипинга и прачечной, приёмка уборки, «выехал / продлил»
if (new URLSearchParams(location.search).get('as') === 'senior') {
  Object.assign(DB.staff[0], { login: 'gulnara', email: 'gulnara@staff.khotel.internal', name: 'Гульнара Тестова', role: 'senior' });
  DB.role_access.push({ role: 'senior', items: ['tickets', 'feed', 'hk', 'log', 'info', 'hk_inspect', 'hk_stay', 'hk_manage', 'assign', 'tabel'], name: null });
}
if (['senior', 'maid'].includes(new URLSearchParams(location.search).get('as'))) DB.tickets.push({ id: 107, room: '208', lang: 'en', guest_text: 'Please pick up my clothes from the room for laundry', guest_text_ru: 'Заберите, пожалуйста, вещи в стирку', staff_role: 'laundry', task_ru: 'Номер 208 · забрать вещи в стирку', urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(2), demo: false });
// Часы техника: ?as=bell — беллбой, ?as=eng — техник; ?eng=off — техник не на смене (при этих входах и с ?eng=): 150 — обычная у беллбоя,
// 151 — авария у беллбоя, 152 — беллбой оставил технику, гостю ушёл автоответ. ?eng=on — техник на работе
{
  const Q = new URLSearchParams(location.search), as = Q.get('as');
  if (as === 'bell' || as === 'eng') {
    Object.assign(DB.staff[0], as === 'bell' ? { login: 'bell1', email: 'bell1@staff.khotel.internal', name: 'Эрмек Тестов', role: 'bell' } : { login: 'eng1', email: 'eng1@staff.khotel.internal', name: 'Марат Тестов', role: 'eng' });
    DB.role_access.push({ role: as, items: ['tickets', 'hk', 'info'], name: null });
  }
  if (Q.get('eng') || ['bell', 'eng'].includes(as)) {
    const b = new Date(now + 6 * 3600e3), nine = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), 3) + (b.getUTCHours() >= 9 ? 864e5 : 0), next = new Date(nine).toISOString();
    window.__ENG = { on: Q.get('eng') === 'on', next, any: true, bell: true };
    const T = (id, room, m, ru, x = {}) => ({ id, room, lang: 'en', guest_text: 'Request ' + id, guest_text_ru: ru, staff_role: 'bell', from_role: 'eng', task_ru: `Номер ${room} · ${ru}`, urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(m), push_sent: 2, demo: false, ...x });
    DB.tickets.push(T(150, '305', 2, 'не работает телевизор'), T(151, '210', 1, 'из-под раковины течёт вода', { urgent: true }),
      T(153, '407', 3, 'шумят соседи', { from_role: 'security' }),
      T(152, '212', 30, 'не греет кондиционер', { staff_role: 'eng', from_role: null, also_role: 'bell', held_by: 'Эрмек Тестов', held_note: 'Не включается наружный блок', held_at: ago(20), hold_until: next, push_sent: null, lang: 'zh' }));
    DB.guest_messages.push({ id: 60, room: '212', ticket_id: 152, staff_name: 'Программа', text_ru: 'Для этого нужен техник. Он придёт завтра после 9:00. Если ждать нельзя, напишите нам здесь или позвоните на ресепшн.', text_guest: '这个问题需要维修技师处理。技师将在明天9:00之后过来。如果不能等，请在这里留言或致电前台。', lang: 'zh', from_guest: false, created_at: ago(20), demo: false });
  }
}
// ?as=waiter — официант отеля, ?as=kitchen — кухня (завтраки видит, принять не может). Завтраки и посуда — при этих входах и с ?bf=1:
// 120 — завтрак к утру, который попросили с вечера; 121 — завтрак сейчас; 122 — посуда (кухне не видна)
{
  const Q = new URLSearchParams(location.search), as = Q.get('as');
  if (['waiter', 'kitchen'].includes(as)) {
    Object.assign(DB.staff[0], as === 'waiter' ? { login: 'waiter1', email: 'waiter1@staff.khotel.internal', name: 'Асель Тестова', role: 'waiter' } : { login: 'cook1', email: 'cook1@staff.khotel.internal', name: 'Нурлан Тестов', role: 'kitchen' });
    DB.role_access.push({ role: as, items: ['tickets', 'hk', 'info'], name: null });
  }
  if (Q.get('bf') || ['waiter', 'kitchen'].includes(as)) {
    // ближайшие 8:30 по времени отеля, до которых больше часа
    const b = new Date(now + 6 * 3600e3); let due = Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate(), 2, 30); while (due - now < 90 * 60e3) due += 864e5;
    const dd = new Date(due + 6 * 3600e3).toISOString(), T = (id, o) => ({ id, lang: 'en', staff_role: 'waiter', urgent: false, reason: null, status: 'new', accepted_by: null, demo: false, also_role: null, ...o });
    DB.tickets.push(
      T(120, { room: '305', lang: 'zh', guest_text: '请把2人份的早餐送到我的房间，时间：明天8:30。不吃肉', guest_text_ru: 'Завтрак в номер: 2 порции, ' + dd.slice(8, 10) + '.' + dd.slice(5, 7) + ' к 08:30 · без мяса', task_ru: 'Номер 305 · Завтрак в номер: 2 порции, ' + dd.slice(8, 10) + '.' + dd.slice(5, 7) + ' к 08:30 · без мяса', also_role: 'kitchen', created_at: ago(35), due_at: new Date(due).toISOString(), push_sent: 2 }),
      T(121, { room: '207', guest_text: 'Please bring breakfast for 1 to my room now', guest_text_ru: 'Завтрак в номер: 1 порция, сейчас', task_ru: 'Номер 207 · Завтрак в номер: 1 порция, сейчас', also_role: 'kitchen', created_at: ago(2), push_sent: 2 }),
      T(122, { room: '301', lang: 'tr', guest_text: 'İki şarap kadehi getirir misiniz?', guest_text_ru: 'Принесите, пожалуйста, два бокала', task_ru: 'Номер 301 · 2 бокала', created_at: ago(4), push_sent: 1 }));
  }
}
// ?as=owner — войти владельцем: видит всё, включая QR-коды номеров
if (new URLSearchParams(location.search).get('as') === 'owner') Object.assign(DB.staff[0], { owner: true });
// ?as=owner — войти владельцем: видны «Сотрудники» и «Доступы»
if (new URLSearchParams(location.search).get('as') === 'owner') Object.assign(DB.staff[0], { owner: true, role: 'all' });
// ?temp=1 — вход по одноразовому паролю
if (new URLSearchParams(location.search).get('temp')) DB.staff[0].must_change_pass = true;
window.__LOG = [];
// раздел «Поручения»: готовые списки и несколько отправленных
DB.settings.push({ key: 'stay_hours', value: '{"out":"12:00","in":"14:00","late":"18:00"}' });
DB.settings.push({ key: 'task_presets', value: '{}', updated_at: '2026-12-25T00:00:00Z' });
for (const [i, t] of [
  { room: '204', text: 'Сменить бельё и полотенца', staff_role: 'maid', status: 'done', m: 95, accepted_by: 'Гульнара', done_by: 'Гульнара' },
  { room: '—', text: 'Убрать холл и коридоры', staff_role: 'maid', status: 'accepted', m: 40, accepted_by: 'Ширин' },
  { room: '208', text: 'Подготовить номер к заезду', staff_role: 'maid', status: 'new', m: 6 },
].entries()) DB.tickets.push({ id: 90 + i, room: t.room, lang: 'ru', guest_text: t.text, guest_text_ru: t.text, staff_role: t.staff_role, task_ru: t.text + ' (поручил(а) ' + DB.staff[0].name + ')', urgent: false, reason: 'staff', status: t.status, demo: false,
  accepted_by: t.accepted_by || null, done_by: t.done_by || null, created_at: new Date(Date.now() - t.m * 6e4).toISOString(), accepted_at: t.accepted_by ? new Date(Date.now() - (t.m - 3) * 6e4).toISOString() : null, done_at: t.done_by ? new Date(Date.now() - (t.m - 30) * 6e4).toISOString() : null });
// меню кафе — из supabase/data/cafe_menu.json (build.sh кладёт копию рядом)
const CAFE_MENU = await (await fetch('./cafe_menu.json')).text();
// ?as=cafe — арендатор кафе: раздел «Кафе» и своё право менять меню
if (new URLSearchParams(location.search).get('as') === 'cafe') {
  Object.assign(DB.staff[0], { role: 'Кафе', owner: false, name: 'Алия Тестова' });
  DB.role_access.push({ role: 'user:' + DB.staff[0].login, items: ['tickets', 'cafe', 'cafe_edit', 'cafe_hours'], name: null });
}
// заказы кафе: два прежних и новый — window.__cafeOrder(). &cafepush=1 — на телефоне кафе включены уведомления
if (new URLSearchParams(location.search).get('as') !== 'cafe') DB.staff.push({ login: 'cafe_test', email: 'cafe_test@staff.khotel.internal', name: 'Алия Тестова', role: 'Кафе', owner: false, active: true });
const cafeTk = (id, room, m, status, items) => {
  const sum = items.reduce((s, i) => s + i.sum, 0), at = new Date(Date.now() - m * 6e4).toISOString(), list = items.map(i => `${i.ru} ×${i.qty}`), who = status === 'new' ? null : 'Алия Тестова';
  (DB.cafe_orders ||= []).push({ id, created_at: at, room, lang: 'en', items, total_kgs: sum, currency: 'KGS', total_cur: null, note: null, ticket_id: id, demo: false });
  return { id, room, lang: 'en', guest_text: '🍽 Chicken bowl ×1', guest_text_ru: 'Заказ в кафе: ' + list.join(', '), staff_role: 'Кафе', task_ru: `Номер ${room} · Кафе: ${list.join('; ')}. Итого ${sum} сом`, urgent: false, reason: null, status, demo: false, also_role: null,
    accepted_by: who, done_by: status === 'done' ? who : null, created_at: at, accepted_at: who ? new Date(Date.now() - (m - 2) * 6e4).toISOString() : null, done_at: status === 'done' ? new Date(Date.now() - (m - 25) * 6e4).toISOString() : null };
};
const dish = (ru, price, qty = 1) => ({ ru, qty, price, sum: price * qty });
DB.tickets.push(cafeTk(130, '212', 95, 'done', [dish('Боул с курицей', 600), dish('Капучино', 200, 2)]), cafeTk(131, '301', 14, 'accepted', [dish('Сырники', 350, 2)]));
// архив: заказы прошлых дней, один незакрытый со вчера и комментарий гостя с переводом
DB.tickets.push(cafeTk(140, '204', 1500, 'done', [dish('Авторский завтрак', 550), dish('Овсяная каша', 250)]), cafeTk(141, '208', 1440 + 300, 'accepted', [dish('Том ям', 480)]),
  cafeTk(142, '305', 2 * 1440 + 90, 'done', [dish('Стейк рибай (гарнир: овощи гриль)', 1450), dish('Лимонад облепиха', 250, 2)]), cafeTk(143, '201', 2 * 1440 + 200, 'cancelled', [dish('Капучино', 200)]), cafeTk(144, '301', 33 * 1440, 'done', [dish('Сырники', 350)]));
Object.assign(DB.cafe_orders.find(o => o.id === 131), { note: 'no onions please', note_ru: 'без лука, пожалуйста', currency: 'USD', total_cur: 8.01 });
window.__cafeOrder = (room = '205', m = 0, push = 0) => { const t = cafeTk(Date.now(), room, m, 'new', [dish('Овощной салат с курицей', 500), dish('Салат с уткой', 600)]); t.push_sent = push; window.__emit('tickets', 'INSERT', t); return t.id; };
// настройки, прежние значения которых база складывает в settings_history (30 последних на ключ)
// Сотрудники для подсказки «@ Кому» в «Ленте смены». Две Айгуль: подпись после «@» у них «Айгуль Т.» и «Айгуль К.»
for (const [login, name, role] of [['nursultan', 'Нурсултан Ресепшн', 'front'], ['gulnara', 'Гульнара Старшая', 'senior'], ['shirin', 'Ширин Борошова', 'maid'], ['aigul_k', 'Айгуль Кадырова', 'maid'], ['bakyt', 'Бакыт Инженеров', 'eng'], ['taal', 'Таалайбек Тестов', 'bell'], ['samat', 'Самат Тестов', 'bell']])
  if (!DB.staff.some(x => x.login === login)) DB.staff.push({ login, email: login + '@staff.khotel.internal', name, role, owner: false, active: true });
const HIST_KEYS = ['hotel_info', 'rules', 'guest_card', 'kb_learned'];
const KEY_OF = { settings: 'key', role_access: 'role' };
function q(table) {
  const filters = []; let single = false, op = 'select', patch = null, ord = null, lim = 0;
  const run = () => {
    const all = DB[table] || (DB[table] = []);
    let r = all.filter(row => filters.every(f => f(row)));
    if (op === 'update') {
      // как триггер базы: прежнее значение справки, правил, карточки гостя и ответов уходит в историю
      if (table === 'settings') r.forEach(x => { if (HIST_KEYS.includes(x.key) && 'value' in patch && patch.value !== x.value) DB.settings_history.push({ id: Date.now() + DB.settings_history.length, key: x.key, value: x.value, by_login: DB.staff[0].login, by_name: DB.staff[0].name, at: new Date().toISOString() }); });
      r.forEach(x => Object.assign(x, patch)); window.__LOG.push({ table, op, patch, n: r.length }); r = r.map(x => ({ ...x }));
    }
    if (op === 'insert' || op === 'upsert') {
      const rows = Array.isArray(patch) ? patch : [patch];
      rows.forEach((x, i) => { if (x.id == null && !KEY_OF[table]) x.id = Date.now() + i; if (!x.created_at) x.created_at = new Date().toISOString(); if (table === 'tickets' && x.demo == null) x.demo = false; if (table === 'feed') Object.assign(x, { by_login: DB.staff[0].login, by_name: DB.staff[0].name, by_role: DB.staff[0].role, media_bucket: 'feed-media', acks: [], reply_to: x.reply_to || null }); });
      // upsert по ключу таблицы: строка службы в «Доступах» или настройка заменяется, а не добавляется второй раз
      for (const x of rows) { const k = KEY_OF[table], old = op === 'upsert' && k ? all.find(y => y[k] === x[k]) : null; if (old) Object.assign(old, x); else all.push(x); }
      r = rows; window.__LOG.push({ table, op, patch });
    }
    if (op === 'delete') { r.forEach(x => all.splice(all.indexOf(x), 1)); window.__LOG.push({ table, op, n: r.length }); }
    if (op === 'select' && ord) r = [...r].sort((x, y) => (x[ord.c] > y[ord.c] ? 1 : x[ord.c] < y[ord.c] ? -1 : 0) * (ord.asc ? 1 : -1));
    if (op === 'select' && lim) r = r.slice(0, lim);
    return { data: single ? (r[0] || null) : r.map(x => ({ ...x })), error: null, count: r.length, status: 200 };
  };
  const api = new Proxy({}, { get(_, k) {
    if (k === 'then') return (res, rej) => Promise.resolve(run()).then(res, rej);
    if (k === 'update') return v => { op = 'update'; patch = v; return api; };
    if (k === 'insert' || k === 'upsert') return v => { op = k; patch = v; return api; };
    if (k === 'delete') return () => { op = 'delete'; return api; };
    if (k === 'eq') return (c, v) => { filters.push(r => String(r[c]) === String(v)); return api; };
    // даты сравниваем только в заказах кафе: остальные списки в этой копии от дат не зависят
    if (['gte', 'lt'].includes(k)) return (c, v) => { if (table === 'cafe_orders' || table === 'conversation_log' || (table === 'tickets' && k === 'lt')) filters.push(r => k === 'lt' ? new Date(r[c]) < new Date(v) : new Date(r[c]) >= new Date(v)); return api; };
    if (k === 'neq') return (c, v) => { filters.push(r => String(r[c]) !== String(v)); return api; };
    if (k === 'in') return (c, vs) => { filters.push(r => vs.map(String).includes(String(r[c]))); return api; };
    if (k === 'maybeSingle' || k === 'single') return () => { single = true; return api; };
    // сортировка и предел — только для таблиц, где от них зависит, что увидит сотрудник (история изменений справки)
    if (k === 'order') return (c, o) => { if (['settings_history', 'cafe_orders'].includes(table)) ord = { c, asc: !o || o.ascending !== false }; return api; };
    if (k === 'limit') return n => { if (['settings_history', 'cafe_orders'].includes(table)) lim = n; return api; };
    return () => api;
  } });
  return api;
}
// аудит 22.12: отметка «гость открывал консьерж», «доставлено» и число телефонов у заявки
DB.room_presence = [{ room: '204', seen_at: ago(20) }];
DB.feed.forEach(x => { x.reply_to = null; }); Object.assign(DB.feed.find(x => x.id === 6), { reply_to: 5 });
for (const [id, n] of [[101, 3], [104, 0]]) Object.assign(DB.tickets.find(t => t.id === id) || {}, { push_sent: n });
DB.guest_messages.forEach(m => { if (!m.from_guest && m.room === '204') { m.delivered_at = m.created_at; m.seen_at = m.created_at; } });
Object.assign(DB.room_state.find(r => r.room === '211') || {}, { hk: 'dirty', mb_check: true });
Object.assign(DB.room_state.find(r => r.room === '204') || {}, { hk: 'cleaning', by_name: 'Ширин Борошова', updated_at: ago(12) });
Object.assign(DB.room_state.find(r => r.room === '208') || {}, { flag: 'late_out', flag_note: 'до 15:00', flag_at: ago(40) });
DB.minibar_items = [['Кола', 120], ['Фанта', 120], ['Спрайт', 120], ['Боржоми', 150], ['Сникерс', 100], ['Чипсы Принглс', 350]].map(([name, price], i) => ({ id: 11 + i, kind: 'bar', name, price, active: true, sort: i + 1, par: [2, 2, 2, 1, 1, null][i] }))
  .concat([['Полотенце', 1000], ['Постельное бельё', 2500], ['Курение в номере', 8700], ['Посуда разбита', 300], ['Ключ от номера', 500]].map(([name, price], i) => ({ id: 31 + i, kind: 'fine', name, price, active: true, sort: i + 1 })));
// ?noprice=1 — суммы ещё не заданы, как на рабочей базе в первый день
if (new URLSearchParams(location.search).get('noprice')) DB.minibar_items.forEach(x => { x.price = 0; });
// счета гостей («Мини-бар и штрафы»): оплаченные, списанный, «всё в порядке»
DB.room_bills = (() => { const L = (...a) => a.map(([id, n]) => { const m = DB.minibar_items.find(x => x.id === id); return { id, kind: m.kind, name: m.name, n, price: m.price }; }), T = i => i.reduce((s, x) => s + x.n * x.price, 0);
  const mk = (id, room, status, items, min, how, reason) => ({ id, room, status, items, total: T(items), note: null, photos: [], guest_left: false, asked_at: ago(min + 6), asked_by: 'Нурлан Тестов', asked_login: 'nurlan', sent_at: ago(min), sent_by: 'Ширин Тестова', sent_login: 'shirin', closed_at: ['paid', 'waived'].includes(status) ? ago(min - 4) : null, closed_by: 'Нурлан Тестов', closed_login: 'nurlan', how, reason, created_at: ago(min + 6) });
  return [mk(4, '305', 'paid', L([11, 2], [15, 1]), 50, 'Карта'), mk(3, '212', 'ok', [], 95), mk(2, '301', 'waived', L([34, 1]), 60 * 26, null, 'Бокал был с трещиной'), mk(1, '207', 'paid', L([33, 1], [14, 2]), 60 * 28, 'Наличные')]; })();

// мини-бар живущего (02.01.2027): у 204 вчера записали 2 колы и сникерс, одну колу не доложили. Поведение базы — barShort (триггер room_bar_short)
DB.room_state.forEach(s => { s.mb_short = null; }); Object.assign(DB.room_state.find(r => r.room === '204') || {}, { mb_short: { 11: 1 } });
DB.room_bills.push({ id: 5, room: '204', status: 'sent', items: [{ id: 11, kind: 'bar', name: 'Кола', n: 2, price: 120 }, { id: 15, kind: 'bar', name: 'Сникерс', n: 1, price: 100 }], total: 340, note: null, photos: [], guest_left: false, asked_at: null, sent_at: ago(60 * 25), sent_by: 'Ширин Тестова', sent_login: 'shirin', created_at: ago(60 * 25) });
// ?oldbar=1 — база ещё без 2027-01-02-minibar-refill.sql
const oldBar = !!new URLSearchParams(location.search).get('oldbar');
if (oldBar) { DB.room_state.forEach(s => delete s.mb_short); DB.minibar_items.forEach(i => delete i.par); }
const barShort = (room, items, k) => { const s = DB.room_state.find(x => x.room === room); if (!s || oldBar) return; const m = { ...(s.mb_short || {}) }; items.filter(i => i.kind === 'bar').forEach(i => { m[i.id] = (m[i.id] || 0) + k * i.n; if (m[i.id] <= 0) delete m[i.id]; }); s.mb_short = Object.keys(m).length ? m : null; window.__emit('room_state', 'UPDATE', { ...s }); };

// шаг 3: заявка «ко времени» (побудка завтра утром, принята), такси через 12 минут (не принято), согласование позднего выезда
const inMin = m => new Date(now + m * 60000).toISOString();
Object.assign(DB.tickets.find(t => t.id === 104) || {}, { ask_decision: true });
DB.tickets.unshift(
  { id: 108, room: '203', lang: 'en', guest_text: 'Please wake me up at 7', guest_text_ru: 'Разбудите меня в 7', staff_role: 'front', task_ru: 'Номер 203 · побудка в 07:00', urgent: false, reason: null, status: 'accepted', accepted_by: 'Айгуль Тестова', accepted_at: ago(30), created_at: ago(35), demo: false, esc_level: 0, due_at: inMin(60 * 14), due_level: 0, push_sent: 2 },
  { id: 109, room: '210', lang: 'en', guest_text: 'Taxi to the airport at 05:30', guest_text_ru: 'Такси в аэропорт на 05:30', staff_role: 'front', task_ru: 'Номер 210 · такси в аэропорт', urgent: false, reason: null, status: 'new', created_at: ago(3), demo: false, esc_level: 0, due_at: inMin(12), due_level: 0, push_sent: 2 },
);

// ── шаг 4 аудита ──
// «Справка отеля»: справка без времени завтрака и без раздела «Что рядом», в карточке гостя нет пароля Wi-Fi и телефона —
// сверху должны быть все четыре предупреждения. upd — когда настройку меняли в базе
const upd = ago(600);
DB.settings.push(
  { key: 'hotel_info', value: 'K Hotel, Бишкек. Заезд с 14:00, выезд до 12:00.\nЗавтрак включён в стоимость, зал на первом этаже.\nТрансфер в аэропорт заказывается на ресепшне.', updated_at: upd },
  { key: 'rules', value: 'Не обещай поздний выезд без согласования с ресепшном.', updated_at: upd },
  { key: 'guest_card', value: JSON.stringify({ wifi_name: 'KHotel-Guest', wifi_pass: '', phone: '', address_ru: 'Бишкек, тестовый адрес, 1', address_ky: '', review_2gis: 'https://2gis.kg/bishkek/firm/70000001093690604/tab/reviews', review_google: 'https://search.google.com/local/writereview?placeid=ChIJtTdMRTjJnjgRamBdXOZIU44', extra_key: 'сохраняется как есть' }), updated_at: upd },
  { key: 'kb_learned', value: JSON.stringify([{ q: 'Есть ли фен в номере?', a: 'Да, фен лежит в шкафу в ванной.', by: 'Айгуль Тестова', at: ago(3000) }]), updated_at: upd },
  // ответы, предложенные сотрудниками без права править справку
  { key: 'kb_pending', value: JSON.stringify([{ q: 'Можно ли с собакой?', a: 'С небольшими животными можно, доплата 500 сом в сутки.', by: 'Гульнара Тестова', at: ago(90) }, { q: 'Где ближайший банкомат?', a: 'В соседнем здании, вход с улицы, работает круглосуточно.', by: 'Ширин Тестова', at: ago(30) }]), updated_at: upd },
  { key: 'cafe_menu', value: CAFE_MENU, updated_at: upd },
  { key: 'cafe_hours', value: JSON.stringify({ open: '08:00', close: '22:00' }), updated_at: upd },
  { key: 'services', value: JSON.stringify([{ id: 's1', ru: 'Трансфер в аэропорт', price: '1 500 сом', role: 'front', names: { en: 'Airport transfer', zh: '机场接送', tr: 'Havalimanı transferi', ky: 'Аэропортко трансфер' }, prices: { en: '1,500 KGS', zh: '1500 索姆', tr: '1500 som', ky: '1 500 сом' } }]), updated_at: upd },
);
// прежние версии справки и правил: кто заменил и когда
DB.settings_history = [
  { id: 1, key: 'hotel_info', value: 'K Hotel, Бишкек. Заезд с 14:00, выезд до 12:00. Завтрак с 07:00 до 10:30 на первом этаже. Рядом аптека и банкомат.', by_login: 'nurlan', by_name: 'Нурлан Тестов', at: ago(600) },
  { id: 2, key: 'hotel_info', value: 'K Hotel, Бишкек.', by_login: 'aigul', by_name: 'Айгуль Тестова', at: ago(5000) },
  { id: 3, key: 'rules', value: '', by_login: 'aigul', by_name: 'Айгуль Тестова', at: ago(600) },
  { id: 4, key: 'guest_card', value: JSON.stringify({ wifi_name: 'KHotel', wifi_pass: 'test-pass-1', phone: '+996 000 000000' }), by_login: 'nurlan', by_name: 'Нурлан Тестов', at: ago(600) },
];
// язык, который гость выбрал в приложении (room_presence.lang): по нему идёт перевод, пока гость сам ничего не написал.
// У номера без заявок, сообщений и отметки (211) язык неизвестен: в шапке чата «перевод на английский»
DB.room_presence.push({ room: '207', seen_at: ago(15), lang: 'tr' });
Object.assign(DB.room_presence.find(r => r.room === '204') || {}, { lang: 'en' });
DB.tickets.unshift(
  // «в работе» 70 минут у другого сотрудника: красная пометка на карточке и строка «Давно в работе» у тех, кто видит все заявки
  { id: 110, room: '301', lang: 'zh', guest_text: '请多给两个枕头', guest_text_ru: 'Принесите, пожалуйста, ещё две подушки', staff_role: 'maid', task_ru: 'Номер 301 · принести 2 подушки', urgent: false, reason: null, status: 'accepted', accepted_by: 'Ширин Тестова', created_at: ago(75), accepted_at: ago(70), demo: false, push_sent: 2 },
  // 35 минут в работе: жёлтая пометка
  { id: 111, room: '207', lang: 'tr', guest_text: 'Odaya su getirir misiniz', guest_text_ru: 'Принесите воду в номер', staff_role: 'bell', task_ru: 'Номер 207 · принести воду', urgent: false, reason: null, status: 'accepted', accepted_by: 'Таалайбек Тестов', created_at: ago(38), accepted_at: ago(35), demo: false, push_sent: 1 },
  // служба без сотрудников: база передала заявку ресепшну и запомнила исходную службу
  { id: 112, room: '305', lang: 'en', guest_text: 'I would like to book a city tour', guest_text_ru: 'Хочу заказать экскурсию по городу', staff_role: 'front', from_role: 'tours', task_ru: 'Номер 305 · заказать экскурсию по городу', urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(6), demo: false, push_sent: 1 },
  // поручение сотрудника без номера
  { id: 113, room: '—', lang: 'ru', guest_text: 'Проверить запас воды на этажах', guest_text_ru: 'Проверить запас воды на этажах', staff_role: 'maid', task_ru: 'Проверить запас воды на этажах (поручил(а) Нурлан Тестов)', urgent: false, reason: 'staff', status: 'new', accepted_by: null, created_at: ago(8), demo: false },
);
// ── шаг 5 аудита (волна А) ──
// заявка прежнего гостя 204 (создана до его выезда) всё ещё открыта: на карточке «гость выехал», «Написать гостю» сначала спрашивает
DB.tickets.push({ id: 99, room: '204', lang: 'de', guest_text: 'Der Föhn im Bad funktioniert nicht', guest_text_ru: 'В ванной не работает фен', staff_role: 'eng', task_ru: 'Номер 204 · не работает фен', urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(60 * 29), demo: false, push_sent: 1 });
// сообщение, которое ушло иностранному гостю по-русски (перевод не получился): в чате 210 под ним «Без перевода: гость видит русский текст»
DB.guest_messages.push({ id: 4.5, room: '210', ticket_id: null, staff_name: 'Нурлан Ночной', text_ru: 'Номер машины пришлю за 15 минут до выезда.', text_guest: 'Номер машины пришлю за 15 минут до выезда.', lang: 'en', from_guest: false, created_at: ago(90), delivered_at: ago(89), demo: false });
// срочная заявка чужой службы уже есть: #103 (инженер, протечка). У горничной (?as=maid) она должна стоять красной сверху «Новых».
// сводка без имён гостей: её получают те, у кого нет права на имена (горничная)
const todayLite = () => DB.room_today.map(r => ({ room: r.room, date: day(0), status: r.status, check_in: r.check_in, check_out: r.check_out, pax: r.guest ? 2 : 0, has_guest: !!r.guest, arr: false, arr_pax: 0 }));
const billEmit = (type, b) => setTimeout(() => (chans.room_bills || []).forEach(cb => cb({ eventType: type, new: { ...b } })), 60);
const RPC = {
  // проверка номера и счёт гостю: как функции базы room_check_ask, room_bill_send, room_bill_close, price_save
  room_check_ask: ({ p_room }) => { const w = DB.staff[0], txt = 'Гость уходит: проверьте мини-бар и номер', t = { id: Date.now(), room: p_room, lang: 'ru', guest_text: txt, guest_text_ru: txt, staff_role: 'maid', task_ru: `Номер ${p_room} · ${txt} (поручил(а) ${w.name})`, urgent: false, reason: 'staff', status: 'new', accepted_by: null, created_at: new Date().toISOString(), demo: false };
    window.__emit('tickets', 'INSERT', t);
    const b = { id: Date.now(), room: p_room, status: 'asked', items: [], total: 0, note: null, photos: [], ticket_id: t.id, guest_left: false, asked_at: new Date().toISOString(), asked_by: w.name, asked_login: w.login, created_at: new Date().toISOString() }; DB.room_bills.unshift(b); billEmit('INSERT', b); return { ...b }; },
  room_bill_send: ({ p_room, p_items, p_note, p_photos }) => { const w = window.__sendAs || DB.staff[0], s = DB.room_state.find(x => x.room === p_room);
    const items = p_items.map(i => { const m = DB.minibar_items.find(x => x.id === i.id); return { id: m.id, kind: m.kind, name: m.name, n: i.n, price: m.price }; });
    let b = DB.room_bills.find(x => x.room === p_room && x.status === 'asked'); if (!b) { b = { id: Date.now(), room: p_room, created_at: new Date().toISOString() }; DB.room_bills.unshift(b); }
    Object.assign(b, { status: items.length ? 'sent' : 'ok', items, total: items.reduce((a, i) => a + i.n * i.price, 0), note: p_note, photos: p_photos || [], guest_left: !(s && s.occupied), sent_at: new Date().toISOString(), sent_by: w.name, sent_login: w.login });
    barShort(p_room, items, 1); if (s) s.mb_check = false; const t = DB.tickets.find(x => x.id === b.ticket_id); if (t) { Object.assign(t, { status: 'done', done_at: new Date().toISOString(), accepted_by: t.accepted_by || w.name, done_by: w.name }); window.__emit('tickets', 'UPDATE', { ...t }); }
    DB.room_events.push({ id: Date.now(), room: p_room, kind: 'minibar', items, total: b.total, text: p_note, bill_id: b.id, by_name: w.name, by_login: w.login, created_at: new Date().toISOString() }); billEmit('UPDATE', b); return { ...b }; },
  minibar_par_save: ({ p_rows }) => { p_rows.forEach(r => { const m = DB.minibar_items.find(x => x.id === r.id); if (m) m.par = r.par || null; }); return null; },
  room_bill_close: ({ p_id, p_status, p_how, p_reason }) => { const b = DB.room_bills.find(x => x.id === p_id); if (p_status === 'cancelled') barShort(b.room, b.items, -1); Object.assign(b, { status: p_status, how: p_how, reason: p_reason, closed_at: new Date().toISOString(), closed_by: DB.staff[0].name, closed_login: DB.staff[0].login }); billEmit('UPDATE', b); return { ...b }; },
  price_save: ({ p_rows }) => { for (const r of p_rows) { const m = DB.minibar_items.find(x => x.id === r.id); if (m) Object.assign(m, r); else DB.minibar_items.push({ ...r, id: Date.now() + Math.floor(Math.random() * 1000) }); } return DB.minibar_items.map(x => ({ ...x })); },
  // «Переотправить сообщение»; через секунду «функция ring» пишет, до скольких телефонов дошло (window.__resent, по умолчанию 0)
  ticket_resend: ({ p_id }) => { const t = DB.tickets.find(x => x.id === p_id); Object.assign(t, { resent_at: new Date().toISOString(), resent_by: DB.staff[0].name, resent_n: (t.resent_n || 0) + 1, resent_sent: null }); setTimeout(() => { t.resent_sent = window.__resent ?? 0; window.__emit('tickets', 'UPDATE', { ...t }); }, 1000); return { resent_at: t.resent_at, resent_by: t.resent_by, resent_n: t.resent_n, resent_sent: null }; },
  // раздел «Поручения»: службы с людьми и числом телефонов
  // как функции базы eng_state и ticket_to_eng; автоответ гостю — как holdHook в concierge
  eng_state: () => window.__ENG || { on: true, next: null, any: true, bell: true },
  ticket_to_eng: ({ p_id, p_note }) => {
    const t = DB.tickets.find(x => x.id === p_id), on = window.__ENG.on, at = new Date().toISOString();
    if (t.from_role === 'security') { Object.assign(t, { staff_role: 'security', from_role: null, also_role: 'bell', status: 'new', accepted_by: null, accepted_at: null, held_by: DB.staff[0].name, held_note: p_note, held_at: at, push_sent: null }); return { hold_until: null, held_by: t.held_by }; }
    Object.assign(t, { staff_role: 'eng', from_role: null, also_role: 'bell', status: 'new', accepted_by: null, accepted_at: null, urgent: false, hold_until: on ? null : window.__ENG.next, held_by: DB.staff[0].name, held_note: p_note, held_at: at, push_sent: null });
    setTimeout(() => window.__emit('guest_messages', 'INSERT', { id: Date.now(), room: t.room, ticket_id: t.id, staff_name: 'Программа', text_ru: on ? 'Для этого нужен техник. Мы уже передали ему вашу просьбу, он скоро придёт.' : 'Для этого нужен техник. Он придёт завтра после 9:00.', text_guest: 'This needs our technician.', lang: 'en', from_guest: false, created_at: at, demo: false }), 300);
    return { hold_until: t.hold_until, held_by: t.held_by };
  },
  // ?phones=1 — уведомления уже включены на другом устройстве сотрудника
  // кто на смене: Бакыт нажал «Смена закончена», Айгуль К. сегодня не заходила
  shift_seen: () => null,
  // ?oldfn=1 — прежняя функция, без времени захода: так на живой базе до 2026-12-27-last-seen.sql
  feed_people: () => DB.staff.filter(x => x.active).map(x => ({ login: x.login, name: x.name, role: x.role, on_shift: ['aigul', 'gulnara', 'samat'].includes(x.login), ...(new URLSearchParams(location.search).get('oldfn') ? { on_shift: x.login === 'aigul' } : { seen_at: { gulnara: ago(14), samat: ago(95), aigul_k: ago(60 * 20), bakyt: ago(30) }[x.login] || null, rest_until: x.login === 'bakyt' ? new Date(now + 36e5 * 6).toISOString() : null }) })),
  task_people: () => DB.staff.filter(x => x.active).map(x => ({ login: x.login, name: x.name, role: x.role, on_shift: !['bakyt', 'aigul_k'].includes(x.login), phones: x.login === 'aigul_k' ? 0 : 1 })),
  // отметка «прочитал»: как функция базы, меняет запись и рассылает её всем
  feed_ack: ({ p_id }) => { const x = DB.feed.find(y => y.id === p_id), w = DB.staff[0]; if (x && !(x.acks || []).some(a => a.login === w.login)) { x.acks = [...(x.acks || []), { login: w.login, name: w.name, at: new Date().toISOString() }]; setTimeout(() => window.__emit('feed', 'UPDATE', { ...x }), 30); } return null; },
  my_phones: () => +new URLSearchParams(location.search).get('phones') || 0,
  task_services: () => [['maid', 7, 2], ['senior', 1, 1], ['front', 5, 2], ['bell', 3, 2], ['eng', 1, 0], ['security', 1, 0], ['kitchen', 2, 0], ['waiter', 2, 1], ['Кафе', 1, new URLSearchParams(location.search).get('cafepush') ? 1 : 0]].map(([role, people, phones]) => ({ role, people, phones })),
  // как функция базы: не даёт затереть чужую правку. window.__menuConflict = 1 — меню «только что изменил другой»
  cafe_hours_save: a => { const row = DB.settings.find(x => x.key === 'cafe_hours'); row.value = JSON.stringify(a.p_open ? { open: a.p_open, close: a.p_close } : {}); return JSON.parse(row.value); },
  cafe_menu_save: a => {
    const row = DB.settings.find(x => x.key === 'cafe_menu');
    if (window.__menuConflict) { window.__menuConflict--; row.updated_at = new Date(Date.now() + 1).toISOString(); }
    if (row.updated_at !== a.p_base) return { ok: false, conflict: true };
    row.value = JSON.stringify(a.p_menu); row.updated_at = new Date().toISOString();
    return { ok: true, updated_at: row.updated_at };
  },
  rooms_qr: () => DB.rooms.map(r => ({ ...r, token: 'test' })),
  rooms_today_lite: () => todayLite(),
  // предложить ответ в справку: ложится в settings.kb_pending
  // разобрать предложенный ответ одной операцией: убрать из kb_pending и, если p_add, дописать в kb_learned
  kb_resolve: a => {
    const pr = DB.settings.find(x => x.key === 'kb_pending'), pend = JSON.parse(pr.value || '[]');
    const i = pend.findIndex(p => p.q === a.p_q && p.a === a.p_a && (p.at || '') === (a.p_at || ''));
    if (i < 0) return { found: false, pending: pend };
    const hit = pend.splice(i, 1)[0];
    if (a.p_add) { const kr = DB.settings.find(x => x.key === 'kb_learned'), kb = JSON.parse(kr.value || '[]'); if (!kb.some(p => p.q === a.p_q && p.a === a.p_a)) kb.push({ q: hit.q, a: hit.a, by: hit.by, at: new Date().toISOString() }); kr.value = JSON.stringify(kb); }
    pr.value = JSON.stringify(pend);
    return { found: true, pending: pend };
  },
  kb_suggest: a => { const row = DB.settings.find(x => x.key === 'kb_pending'), list = JSON.parse(row.value || '[]'); list.push({ q: a.p_q, a: a.p_a, by: DB.staff[0].name, at: new Date().toISOString() }); row.value = JSON.stringify(list); return true; },
};
// ?old=1 — база и сервер до шага 4: нет новых функций, настроек и полей. Панель должна работать как раньше
const OLD = new URLSearchParams(location.search).get('old') === '1';
if (OLD) {
  RPC.rooms_today_lite = null; RPC.kb_suggest = null; RPC.kb_resolve = null;
  DB.settings = DB.settings.filter(x => !['kb_pending', 'cafe_hours'].includes(x.key));
  DB.room_presence.forEach(r => { r.lang = undefined; }); DB.tickets.forEach(t => { t.from_role = undefined; });
}

// «Аналитика»: ответ действия analytics. Поля шага 5: never_accepted — только заявки, которые ждут дольше 10 минут;
// tickets — без поручений сотрудников (их число в staff_tasks); errors — только сбои ИИ, остановленные ответы — guard,
// без ключа ИИ — no_key; messages — без заказов кнопками «Услуги» и «Кафе» (их число в tile_orders)
const STATS = {
  days: 7, tickets: 42, cancelled: 3, urgent: 2, accept_avg: 6.4, accept_median: 3.5, accept_fast_pct: 74, done_avg: 31.2, never_accepted: 2, staff_tasks: 5,
  waiting: [{ id: 102, room: '301', task: 'Номер 301 · не работает кондиционер', min: 12 }, { id: 99, room: '204', task: 'Номер 204 · не работает фен', min: 1740 }],
  rating_up: 9, rating_down: 1,
  by_role: [{ role: 'Горничная', n: 21, accept_avg: 5.1, done_avg: 24, slow: 3, down: 0 }, { role: 'Ресепшн', n: 14, accept_avg: 4.2, done_avg: 18.5, slow: 1, down: 1 }, { role: 'Инженер', n: 7, accept_avg: 14.8, done_avg: 73, slow: 4, down: 0 }],
  by_staff: [{ name: 'Айгуль Тестова', n: 16, accept_avg: 3.9, done_avg: 17, up: 5, down: 1 }, { name: 'Ширин Тестова', n: 12, accept_avg: 6.3, done_avg: 26, up: 3, down: 0 }],
  by_hour: [{ h: 8, n: 6, accept_avg: 4 }, { h: 9, n: 9, accept_avg: 5.5 }, { h: 14, n: 11, accept_avg: 3.2 }, { h: 21, n: 10, accept_avg: 7 }, { h: 23, n: 6, accept_avg: 19.4 }],
  slowest: [{ id: 87, room: '301', role: 'Инженер', task: 'Номер 301 · течёт кран', by: 'Таалайбек Тестов', min: 64 }, { id: 91, room: '207', role: 'Горничная', task: 'Номер 207 · убрать номер', by: 'Ширин Тестова', min: 22 }],
  disliked: [{ id: 90, task: 'Номер 305 · принести чайник', by: 'Айгуль Тестова' }],
  messages: 118, tile_orders: 14, clarify: 9, human: 11, declined: 4, errors: 1, guard: 3, no_key: 0, langs: { en: 52, zh: 31, tr: 19, ru: 16 },
  top_intents: [{ i: 'towels', n: 12 }], unknown_questions: ['Есть ли рядом ночная аптека?'], feedback_avg: 4.6, feedback_n: 5, feedback_comments: ['5★ Спасибо, всё быстро'], slow_min: 10,
};
// прежний сервер новых полей не отдаёт: панель должна показать аналитику и без них
const stats = () => { const x = { ...STATS }; if (OLD) for (const k of ['staff_tasks', 'tile_orders', 'guard', 'no_key']) delete x[k]; return x; };
// перевод сообщения гостю «не получается»: ?notr=1 в адресе или window.__noTr = true
const noTr = () => !OLD && (window.__noTr ?? new URLSearchParams(location.search).get('notr') === '1');

const chans = window.__CH = {};
export function createClient() {
  return {
    // window.__noSession = true — вход пропал (сотрудника отключили, вход устарел): панель должна сказать об этом, а не показать пустую доску.
    // window.__authErr = { name: 'AuthRetryableFetchError', status: 0 } вместе с __noSession — вход не продлился из-за связи: это не потеря входа.
    // Логин banned на экране входа — отключённый сотрудник: «Доступ отключён», а не «Неверный логин или пароль»
    auth: { getSession: async () => ({ data: { session: window.__noSession ? null : { access_token: 'x', user: { id: 'u-1', email: DB.staff[0].email } } }, error: (window.__noSession && window.__authErr) || null }), signOut: async () => { window.__noSession = true; return {}; },
      signInWithPassword: async c => /^banned@/.test(c.email) ? { error: { message: 'User is banned' } } : (window.__noSession = false, { error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    from: q,
    rpc: async (name, args) => { window.__LOG.push({ rpc: name, args }); const tb = tabelRpc(name, args, DB); if (tb) return tb; return RPC[name] ? { data: RPC[name](args || {}), error: null } : { data: null, error: { code: 'PGRST202', message: 'нет такой функции: ' + name } }; },
    // канал feed-on: кто сейчас в программе (Ширин, Нурсултан, Таалайбек и вошедший)
    channel(name) { let sync = null; const c = { on(_t, f, cb) { if (_t === 'presence') sync = cb; else (chans[f.table] ||= []).push(cb); return c; }, subscribe() { if (sync) setTimeout(sync, 50); return c; },
      presenceState: () => Object.fromEntries(DB.staff.filter((x, i) => !i || ['shirin', 'nursultan', 'taal'].includes(x.login)).map(x => [x.login, [{ login: x.login, name: x.name, role: x.role }]])) }; return c; },
    removeChannel() {}, storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }), createSignedUrls: async paths => ({ data: paths.map(() => ({ signedUrl: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200"><rect width="320" height="200" fill="#d9dde8"/><circle cx="190" cy="110" r="26" fill="#b5544f"/></svg>') })) }) }) },
  };
}
// имитация события realtime: window.__emit('guest_messages', 'INSERT', row)
window.__emit = (table, eventType, row) => { if (eventType === 'INSERT') (DB[table] ||= []).push(row); (chans[table] || []).forEach(cb => cb({ eventType, new: row })); };
// гость оценил закрытую заявку: window.__rate(106, -1) — «палец вниз» (панель должна дать звук и красную плашку «Гость недоволен»)
window.__rate = (id, v = -1) => { const t = DB.tickets.find(x => x.id === id); if (!t) return; t.guest_rating = v; window.__emit('tickets', 'UPDATE', { ...t }); };
// Уведомления телефона: ?push=off — можно включить, on — уже включены, denied — запрещены в телефоне.
// Баннеры самой страницы копятся в window.__NOTES; метка «без звука» для sw.js — настоящая (caches 'kh-set')
const pushMode = new URLSearchParams(location.search).get('push');
if (pushMode) {
  window.__NOTES = [];
  let sub = null; const mk = () => sub = { endpoint: 'https://push.test/1', toJSON: () => ({ endpoint: 'https://push.test/1', keys: { p256dh: 'x', auth: 'y' } }), unsubscribe: async () => { sub = null; return true; } };
  if (pushMode === 'on') mk();
  const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => mk() } };
  const N = function (title, o) { window.__NOTES.push({ title, ...o }); };
  N.permission = pushMode === 'on' ? 'granted' : pushMode === 'denied' ? 'denied' : 'default';
  N.requestPermission = async () => N.permission = pushMode === 'denied' ? 'denied' : 'granted';
  Object.defineProperty(window, 'Notification', { value: N, configurable: true });
  Object.defineProperty(window, 'PushManager', { value: function () {}, configurable: true });
  Object.defineProperty(navigator, 'serviceWorker', { value: { ready: Promise.resolve(reg), getRegistration: async () => reg, addEventListener() {} }, configurable: true });
}
const realFetch = window.fetch.bind(window);
window.fetch = async (url, opt) => {
  // речь сотрудника (раздел «Поручения»): window.__say — что «услышали»
  if (String(url).includes('/functions/v1/stt')) { window.__LOG.push({ fn: 'stt', size: opt.body.get('file').size }); return new Response(JSON.stringify(window.__say === null ? { error: 'stt_upstream' } : { text: window.__say || 'Уберите 204 номер к 23:30' }), { status: window.__say === null ? 502 : 200 }); }
  if (String(url).includes('/functions/v1/')) {
    const b = JSON.parse(opt?.body || '{}'); window.__LOG.push({ fn: b.action, body: b });
    // пароли для владельца (функция staffpass): выдуманные значения в памяти. ?nopass=1 — функция не отвечает
    if (String(url).includes('/staffpass')) {
      const reply = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });
      if (new URLSearchParams(location.search).get('nopass')) return reply({ error: 'server' }, 500);
      const kept = window.__PASS ||= { gulnara: 'Test-maid-2026', nurlan: 'Test <front> & "01"' };
      const temp = window.__TEMP ||= new Set(['gulnara', 'shirin']);
      if (b.action === 'set') { kept[b.login] = b.password; temp.add(b.login); return reply({ ok: true }); }
      // смена одноразового пароля; «12345678» — будто это и есть выданный
      if (b.action === 'change') { if (b.password === '12345678') return reply({ error: 'Придумайте другой пароль, не тот, что вам выдали' }, 400); DB.staff[0].must_change_pass = false; return reply({ ok: true }); }
      return reply({ passwords: { ...kept }, temp: [...temp] });
    }
    if (b.action === 'users_bulk') {
      const row = DB.settings.find(x => x.key === 'staff_import'), made = (b.users || []).map(u => u.login);
      row.value = JSON.stringify(JSON.parse(row.value || '[]').filter(x => !made.includes(x.login)));
      return new Response(JSON.stringify({ ok: true, created: made, failed: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    // как на сервере: сообщение с квадратными скобками («[во сколько]») гостю не уходит
    const gap = b.action === 'staff_reply' && /\[[^\]\n]{0,80}\]/.exec(b.text || '');
    if (gap) return new Response(JSON.stringify({ error: `Впишите ответ вместо ${gap[0]} и отправьте ещё раз` }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    // шаг 5: перевод не получился — сервер ничего не сохраняет и отвечает кодом no_translation; с raw: true гостю уходит русский текст
    if (b.action === 'staff_reply' && noTr() && b.raw !== true) return new Response(JSON.stringify({ error: 'Перевод не получился. Отправьте ещё раз или позвоните гостю.', code: 'no_translation' }), { status: 400, headers: { 'Content-Type': 'application/json' } });
    // «Сотрудники»: отключили — его заявки «В работе» вернулись в «Новые» (released); перевели в другую службу — за ним остались заявки (inwork)
    if (b.action === 'user_update' && !OLD) {
      // служба сотрудника до правки (как в users_list ниже): inwork сервер считает, только когда службу действительно сменили
      const was = { aigul: 'all', gulnara: 'maid', nurlan: 'front', shirin: 'maid' }[b.login];
      const u = b.release === true ? { ok: true, released: 3 } : b.active === false ? { ok: true, login: b.login, self: false, released: 2, inwork: 0 } : { ok: true, login: b.new_login || b.login, self: false, released: 0, inwork: b.role && b.role !== was ? 3 : 0 };
      return new Response(JSON.stringify(u), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    // перевод названий из редактора меню (функция кафе). ?notr=1 — перевод «не получается»
    if (b.action === 'translate') return new Response(JSON.stringify({ items: noTr() ? [] : (b.texts || []).map(ru => ({ ru, en: 'EN ' + ru, zh: 'ZH ' + ru, tr: 'TR ' + ru, ky: 'KY ' + ru })) }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    // шаг 5: перевод сервер берёт из прежней строки (по id), у новой услуги его «не получилось» — она в untranslated
    if (b.action === 'services_save') {
      const row = DB.settings.find(x => x.key === 'services'), prev = JSON.parse(row.value || '[]');
      const services = (b.services || []).map((x, i) => { const o = prev.find(p => p.id === x.id); return { ...x, id: x.id || 'n' + i, names: o && o.ru === x.ru ? o.names : undefined, prices: o && o.price === x.price ? o.prices : undefined }; });
      row.value = JSON.stringify(services);
      return new Response(JSON.stringify({ ok: true, services, untranslated: OLD ? undefined : services.filter(x => !x.names).map(x => x.ru) }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    // язык перевода: панель назвала — на него, не назвала — сервер решает сам (здесь английский)
    const out = b.action === 'staff_reply' ? { ok: true, id: 900 + window.__LOG.length, text_guest: noTr() ? b.text : `[${(b.lang || 'en').toUpperCase()}] ` + b.text, lang: b.lang || 'en' } : b.action === 'analytics' ? { stats: stats(), review: b.ai ? '## Разбор\n- Инженер принимает заявки дольше 10 минут.' : null } : b.action === 'users_list' ? { users: [{ login: 'aigul', name: 'Айгуль Тестова', role: 'all', owner: true, active: true, last_in: ago(60 * 5), push: { n: 2, ok: ago(42), err: false } }, { login: 'gulnara', name: 'Гульнара Тестова', role: 'maid', owner: false, active: true, last_in: null, push: null }, { login: 'nurlan', name: 'Нурлан Тестов', role: 'front', owner: false, active: true, last_in: ago(60 * 30), push: { n: 1, ok: null, err: true } }, { login: 'shirin', name: 'Ширин Тестова', role: 'maid', owner: false, active: true, last_in: ago(60 * 70), push: null }] } : b.action === 'push_key' ? { key: 'AAAA' } : b.action === 'push_subscribe' ? { ok: true, ...(b.silent ? {} : { sent: 1 }) }: b.action === 'push_test_to' ? { sent: 1 } : b.action === 'users_bulk' ? { ok: true, created: b.users.map(u => u.login), failed: [] } : b.action === 'rest_set' ? { ok: true, rest_until: b.hours ? new Date(Date.now() + b.hours * 3600e3).toISOString() : null } : b.action === 'staff_draft' ? { draft: 'Здравствуйте! Поздний выезд возможен до [время], стоимость [сумма].' } : {};
    return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(url, opt);
};
