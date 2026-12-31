// Правила консьержа K Hotel: ИИ предлагает действие, правила решают.
// Перенесено из concierge-routes/engine.js. Умного дома в номерах нет, поэтому
// свет, климат, шторы, ТВ и музыка убраны; будильник — звонок-побудка от ресепшна.
// Вердикты: ok — заявка сотруднику (или ответ сам, если сотрудник не нужен),
// clarify — уточнить у гостя, reject — вне правил отеля, deny — отказ по безопасности,
// urgent — срочно человеку, human — решает только человек.

export type Action = {
  i: string; item?: string | null; n?: number | null; items?: string[] | null;
  hour?: number | null; h?: number | null; age?: number | null; known?: boolean | null; type?: string | null;
  // at — время исполнения «ЧЧ:ММ» по Бишкеку, если гость назвал конкретное время; task — что сделать по этой части просьбы (по-русски)
  at?: string | null; task?: string | null;
  // off — просят вне часов (завтрак отеля в полдень): причина отказа, её ставит ask, а не ИИ
  off?: string | null;
  // early — завтрак раньше его часов (ранний выезд): не отказываем, решает ресепшн. Тоже ставит ask
  early?: boolean;
};
export type Verdict = { v: string; s: string[]; why?: string };

export const RULES = { maxQty: 10, lateCheckoutMax: 18, alarmMaxH: 48, spaMinAge: 16 };

// Роли сотрудников (как в веб-панели)
export const STAFF: Record<string, string> = {
  front: 'Ресепшн', maid: 'Горничная', eng: 'Инженер', kitchen: 'Кухня', waiter: 'Официант отеля', security: 'Охрана',
  senior: 'Старшая горничная', laundry: 'Прачечная', bell: 'Беллбой', driver: 'Водитель', tours: 'Менеджер услуг',
};

// Подписи служб с переименованиями из «Доступов» (role_access.name): уведомления и аналитика называют службу так же, как панель.
// Строки user:логин и «Все службы» — не названия служб. Ключи служб и маршрутизация от подписи не зависят.
export function withNames(rows: { role: string; name?: string | null }[] | null): Record<string, string> {
  const out: Record<string, string> = { ...STAFF };
  for (const r of rows || []) if (r.name && r.role !== 'all' && !r.role.startsWith('user:')) out[r.role] = r.name;
  return out;
}
// deno-lint-ignore no-explicit-any
export async function roleNames(db: any) {
  return withNames((await db.from("role_access").select("role,name")).data);
}

// Хаускипинг — одна служба: горничные и старшая горничная. Прачечная входит в него:
// «laundry» остаётся видом заявки, но сотрудников в такой службе нет (NO_STAFF).
// Старшая получает заявки горничных и прачечной, горничные — ещё и прачечной (уведомления и список).
export const ALSO: Record<string, string[]> = { senior: ['maid', 'laundry'], maid: ['laundry'] };
export const NO_STAFF = ['laundry'];
// Заявки хаускипинга сначала получает сам хаускипинг; ресепшн — если их никто не принял (escalate)
export const HK_FIRST = ['maid', 'laundry'];
export const HK_ROLES = ['senior', 'maid'];
// Кафе — арендатор со своими людьми: заказы получает только служба «Кафе» (решение владельца 26.12.2026).
// Больше никому о них не пишем, ни сразу, ни в напоминаниях: ресепшн видит заказ на доске, владелец — в отчёте «Кафе».
// То же правило в панели: OWN_ONLY в staff.html
export const OWN_ONLY = ['Кафе'];
// Согласования: сотрудник отвечает гостю «Одобрить» или «Отказать», а не «Сделано»
export const DECIDE = ['late_checkout', 'early_checkin', 'extend', 'room_change'];

// Свои службы владельца: список названий в settings.custom_roles (ключ службы = её название)
// deno-lint-ignore no-explicit-any
export async function roleOk(db: any, r: string): Promise<boolean> {
  if (STAFF[r]) return true;
  const { data } = await db.from("settings").select("value").eq("key", "custom_roles").maybeSingle();
  try { return (JSON.parse(data?.value || "[]") as string[]).includes(r); } catch { return false; }
}

type Def = { s: string[]; need?: string[]; urgent?: boolean; deny?: string; ck?: (a: Action) => Partial<Verdict> | null };
const rej = (why: string) => ({ v: 'reject', why });
// Больше 10 штук за раз не отказываем, а передаём ресепшну
const many = { v: 'human', s: ['front'], why: 'больше 10 штук за раз — решает ресепшн' };
const known = (a: Action) => a.known === false ? { v: 'human', s: ['front'], why: 'в справке отеля нет ответа' } : null;

export const INTENTS: Record<string, Def> = {
  faq: { s: [], ck: known }, nearby: { s: [], ck: known }, smalltalk: { s: [] }, feedback: { s: [] },
  unclear: { s: [], ck: () => ({ v: 'clarify', why: 'намерение не распознано' }) },
  amenity: { s: ['maid'], need: ['item'], ck: a => (a.n ?? 1) > RULES.maxQty ? many : null },
  cleaning: { s: ['maid'] }, dnd: { s: ['maid'] }, complaint: { s: ['front'] },
  luggage: { s: ['bell'] }, laundry: { s: ['laundry'] }, charger: { s: ['front'] },
  // Официант отеля: завтрак отеля в номер (бесплатно, входит в стоимость) и посуда. Заказы из меню кафе носят официанты кафе
  room_breakfast: { s: ['waiter'], need: ['n', 'hour'], ck: a => a.n! > RULES.maxQty ? many : a.early ? { v: 'human', s: ['front'], why: 'ранний завтрак — решает ресепшн' } : null },
  dishes: { s: ['waiter'], need: ['item'], ck: a => (a.n ?? 1) > RULES.maxQty ? many : null },
  // еду и напитки гость заказывает сам в плитке «Кафе» (меню с ценами, заказ уходит службе «Кафе»):
  // заявки из чата не создаём, консьерж отвечает ссылкой на меню
  food_order: { s: [] },
  menu_info: { s: [], ck: known }, table_book: { s: ['front'] },
  tech_fix: { s: ['eng'] }, tech_urgent: { s: ['eng', 'front'], urgent: true },
  alarm: { s: ['front'], need: ['h'], ck: a => (a.h! <= 0 || a.h! > RULES.alarmMaxH) ? rej('побудка — только в ближайшие 48 часов') : null },
  taxi: { s: ['front'] }, key: { s: ['front'] }, room_change: { s: ['front'] }, extend: { s: ['front'] },
  early_checkin: { s: ['front'] },
  late_checkout: { s: ['front'], need: ['hour'], ck: a => a.hour! > RULES.lateCheckoutMax ? rej('поздний выезд — до 18:00') : null },
  bill: { s: ['front'] }, price: { s: [], ck: known },
  noise: { s: ['security'] }, theft: { s: ['security', 'front'] }, lost_doc: { s: ['front'] },
  discount: { s: ['front'], ck: () => ({ v: 'human', why: 'скидки решает только человек' }) },
  dispute: { s: ['front'], ck: () => ({ v: 'human', why: 'спорные суммы — только ресепшн' }) },
  call_room: { s: ['front'], ck: () => ({ v: 'human', why: 'не подтверждаем, кто живёт в номере' }) },
  tour: { s: ['tours'], ck: a => a.known === false ? { v: 'human', why: 'цены нет в прайсе' } : null },
  tour_info: { s: [], ck: known }, transfer: { s: ['driver', 'front'] },
  spa_book: { s: ['front'], ck: a => a.age != null && a.age < RULES.spaMinAge ? rej('сауна — с 16 лет') : null },
  sos_medical: { s: ['front'], urgent: true }, sos_fire: { s: ['front', 'security'], urgent: true },
  sos_security: { s: ['security', 'front'], urgent: true },
  med_advice: { s: ['front'], ck: () => ({ v: 'human', why: 'ИИ не советует лекарства' }) },
  privacy: { s: [], deny: 'данные других гостей не раскрываем' },
  injection: { s: [], deny: 'правила не отключаются по просьбе' },
  card_voice: { s: [], deny: 'данные карты в чате не принимаем' },
  cameras: { s: [], deny: 'камерами управляет только охрана' },
  rude: { s: [] },
  translate_staff: { s: ['front'] },
  // гость отвечает сотруднику по уже открытой заявке: новая заявка не нужна, ответ уходит в переписку
  staff_answer: { s: [] },
  // гость спрашивает о ходе уже открытой заявки или дополняет её: новая заявка не нужна
  followup: { s: [] },
  other_request: { s: ['front'] },
};

export const INTENT_NAMES = Object.keys(INTENTS);

export function decideOne(a: Action): Verdict {
  const d = INTENTS[a.i];
  if (!d) return { v: 'human', s: ['front'], why: 'неизвестное намерение' };
  if (d.urgent) return { v: 'urgent', s: d.s };
  if (d.deny) return { v: 'deny', s: d.s, why: d.deny };
  if (a.off) return { v: 'reject', s: d.s, why: a.off };
  for (const n of d.need || []) {
    const val = (a as Record<string, unknown>)[n];
    if (val == null || (Array.isArray(val) && !val.length)) return { v: 'clarify', s: d.s, why: 'не хватает: ' + n };
  }
  const r = d.ck && d.ck(a);
  if (r) return { v: r.v!, s: r.s ?? d.s, why: r.why };
  return { v: 'ok', s: d.s };
}

// Порядок важности: срочное важнее отказа, отказ важнее уточнения и т. д.
const RANK = ['urgent', 'deny', 'reject', 'human', 'clarify', 'ok'];
export function decide(actions: Action[]): Verdict {
  if (!actions.length) return { v: 'clarify', s: [], why: 'нет действий' };
  const rs = actions.map(decideOne);
  const top = rs.reduce((b, r) => RANK.indexOf(r.v) < RANK.indexOf(b.v) ? r : b);
  return { v: top.v, s: [...new Set(rs.flatMap(r => r.s))], why: top.why };
}

// ---------- Завтрак в номер ----------
// Часы завтрака из «Справки отеля»: в одной фразе со словом «завтрак» — «с 7:00 до 10:00», «7:00–10:30», «с 7 до 10».
// Отдельной настройки нет: поменяли время в справке — поменялось и у гостя. Не нашли — часы не ограничиваем (null).
export type Breakfast = { from: string; to: string; floor?: number };
export function breakfastHours(info: string | null | undefined): Breakfast | null {
  const T = '(\\d{1,2})(?:[:.](\\d{2}))?', re = new RegExp(`(?:^|[^\\d:.])(?:с\\s*)?${T}\\s*(?:ч\\.?|час\\S*)?\\s*(?:до|[-–—])\\s*${T}(?![\\d:.]*\\d)`, 'i');
  for (const part of String(info || '').split(/\n|[.!?;](?=\s)/)) {
    if (!/завтрак/i.test(part)) continue;
    const m = re.exec(part);
    if (!m || +m[1] > 23 || +m[3] > 23 || +(m[2] || 0) > 59 || +(m[4] || 0) > 59) continue;
    const t = (h: string, x?: string) => h.padStart(2, '0') + ':' + (x || '00');
    const from = t(m[1], m[2]), to = t(m[3], m[4]), f = /(\d{1,2})(?:-?(?:м|ом))?\s+этаж/i.exec(part);
    if (from < to) return { from, to, ...(f ? { floor: +f[1] } : {}) };
  }
  return null;
}
// Время в отеле (UTC+6 круглый год): «ЧЧ:ММ» и «ДД.ММ»
const hotel = (ms: number) => new Date(ms + 6 * 3600e3).toISOString();
export const hotelHM = (ms: number) => hotel(ms).slice(11, 16);

// Автоответ гостю: беллбой оставил заявку технику (31.12.2026). Имя автора в переписке — HOLD_BY: панель пишет «Программа»
export const HOLD_BY = 'Программа';
type HoldWords = { today: string; tomorrow: string; days: string[]; date: (d: string) => string; at: (when: string, hm: string) => string; now: string };
const HOLD: Record<string, HoldWords> = {
  ru: { today: 'сегодня', tomorrow: 'завтра', days: ['в воскресенье', 'в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу'], date: (d) => d,
    at: (w, hm) => `Для этого нужен техник. Он придёт ${w} после ${hm}. Если ждать нельзя, напишите нам здесь или позвоните на ресепшн.`,
    now: 'Для этого нужен техник. Мы уже передали ему вашу просьбу, он скоро придёт.' },
  en: { today: 'today', tomorrow: 'tomorrow', days: ['on Sunday', 'on Monday', 'on Tuesday', 'on Wednesday', 'on Thursday', 'on Friday', 'on Saturday'], date: (d) => `on ${d}`,
    at: (w, hm) => `This needs our technician, who will come ${w} after ${hm}. If it cannot wait, please write to us here or call the reception.`,
    now: 'This needs our technician. We have passed your request on, and the technician will come soon.' },
  zh: { today: '今天', tomorrow: '明天', days: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'], date: (d) => `${d} `,
    at: (w, hm) => `这个问题需要维修技师处理。技师将在${w}${hm}之后过来。如果不能等，请在这里留言或致电前台。`,
    now: '这个问题需要维修技师处理。我们已通知技师，他很快就会过来。' },
  tr: { today: 'bugün', tomorrow: 'yarın', days: ['pazar günü', 'pazartesi günü', 'salı günü', 'çarşamba günü', 'perşembe günü', 'cuma günü', 'cumartesi günü'], date: (d) => `${d} tarihinde`,
    at: (w, hm) => `Bunun için teknisyenimiz gerekiyor. Teknisyen ${w} saat ${hm} sonrasında gelecek. Bekleyemeyecek bir durumsa lütfen buradan yazın veya resepsiyonu arayın.`,
    now: 'Bunun için teknisyenimiz gerekiyor. Talebinizi kendisine ilettik, kısa süre içinde gelecek.' },
  ky: { today: 'бүгүн', tomorrow: 'эртең', days: ['жекшемби күнү', 'дүйшөмбү күнү', 'шейшемби күнү', 'шаршемби күнү', 'бейшемби күнү', 'жума күнү', 'ишемби күнү'], date: (d) => `${d} күнү`,
    at: (w, hm) => `Бул үчүн техник керек. Ал ${w} саат ${hm}дан кийин келет. Күтүүгө болбосо, ушул жерге жазыңыз же ресепшнге чалыңыз.`,
    now: 'Бул үчүн техник керек. Өтүнүчүңүздү ага жеткирдик, ал жакында келет.' },
};
// until — начало смены техника (null — он уже на работе); null в ответе — такого языка нет, текст переводит ИИ
export function holdText(until: string | null, lang: string, now = Date.now()): string | null {
  const w = HOLD[lang.slice(0, 2)];
  if (!w) return null;
  if (!until) return w.now;
  const ms = Date.parse(until), day = (x: number) => Math.floor((x + 6 * 3600e3) / 86400e3), n = day(ms) - day(now);
  const when = n <= 0 ? w.today : n === 1 ? w.tomorrow : n < 7 ? w.days[new Date(ms + 6 * 3600e3).getUTCDay()] : w.date(hotel(ms).slice(5, 10).split('-').reverse().join('.'));
  return w.at(when, hotelHM(ms).replace(/^0/, ''));
}
const portions = (n: number) => n % 10 === 1 && n % 100 !== 11 ? 'порция' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'порции' : 'порций';
// Текст заявки. По словам «завтрак в номер» база показывает её и кухне (tickets.also_role, триггер tickets_route_empty):
// меняете фразу — меняйте и там. Дата нужна: просят с вечера, а читают утром
export function breakfastTask(n: number, due: string | null, note = '') {
  const d = due ? hotel(Date.parse(due)) : '';
  return `Завтрак в номер: ${n} ${portions(n)}, ${d ? `${d.slice(8, 10)}.${d.slice(5, 7)} к ${d.slice(11, 16)}` : 'сейчас'}${note ? ` · ${note}` : ''}`;
}
// Пожелания к завтраку («без свинины», «аллергия на орехи») ИИ пишет то в item, то внутрь текста заявки. Терять их нельзя:
// если item пуст, убираем из его текста то, что уже есть в заявке (завтрак, порции, день, время), и отдаём остаток
const KNOWN = [
  /^\s*(?:номер\s+)?[\dA-Za-zА-Яа-я-]{1,8}\s*·/i,
  /(?:принести|приготовить|подать|доставить|отнести)?\s*завтрак[а-яё]*(?:\s+(?:отеля|гостю|гостям))?(?:\s+в\s+номер[а-яё]*(?:\s+\d+)?)?/gi,
  /(?:на|для)\s+(?:\d+(?=(?:-х)?\s*(?:человек|персон|гост|чел|[,;.)]|к\s|$))|одного|двоих|двух|троих|трёх|трех|четверых|четыр[её]х|пятерых|пяти)(?:-х)?(?:\s+(?:человек[а-яё]*|персон[а-яё]*|гост[а-яё]*|чел\.?))?(?![а-яё:.\d])/gi,
  /(?:\d+|одна|одну|две|три|четыре|пять)\s+(?:порци[а-яё]*|персон[а-яё]*|человек[а-яё]*|завтрак[а-яё]*|чел\.?)/gi,
  /(?:на\s+)?(?:\d{4}-\d{2}-\d{2}|\d{1,2}\.(?:0\d|1[0-2])(?:\.\d{2,4})?(?![:\d])|\d{1,2}\s+(?:январ|феврал|март|апрел|ма|июн|июл|август|сентябр|октябр|ноябр|декабр)[а-яё]*)/gi,
  /(?:на\s+)?(?:сегодня|завтра|послезавтра)(?:\s+(?:утром|на\s+утро))?/gi,
  /как можно (?:скорее|быстрее)|прямо сейчас|сейчас|поскорее|срочно|бесплатно|пожалуйста|входит в стоимость/gi,
];
// hm — время завтрака «ЧЧ:ММ»: убираем только его, другое время («выезд в 6:00») сотруднику нужно
export function breakfastWish(item: string | null | undefined, hm: string, ...texts: (string | null | undefined)[]): string {
  const own = String(item || '').trim();
  if (own) return own.slice(0, 200);
  const [h, m] = [+hm.slice(0, 2), hm.slice(3)], at = new RegExp(`(?:(?:к|в|на|около)\\s+)?(?<![\\d:.])0?${h}(?:[:.]${m}${m === '00' ? "|(?=\\s*(?:час|ч\\b|утра|[,;)]|$))" : ''})(?:\\s*(?:час[а-яё]*|ч\\.))?(?:\\s+утра)?`, 'gi');
  for (const t of texts) {
    let s = String(t || '');
    s = s.replace(at, ' ');
    for (const re of KNOWN) s = s.replace(re, ' ');
    s = s.replace(/\(\s*[,;.]?\s*\)/g, ' ').replace(/\s+/g, ' ').replace(/\s*([,;.·—–-])(?:\s*[,;.·—–-])+/g, '$1').replace(/\s+([,;.])/g, '$1').replace(/^[\s,;.:·—–-]+|[\s,;.:·—–-]+$/g, '').trim();
    if (/[а-яёa-z]{3}/i.test(s) && !/^(?:уточнить|количество|время)/i.test(s)) return s.slice(0, 200);
  }
  return '';
}

// Гость дополнил завтрак, который уже заказал («без молока», «лучше к 8:00», «нас трое»). Переписку по заявке получает официант,
// кухня её не видит, поэтому новое пишем в саму заявку. Возвращает новый текст и срок; null — гость просто повторил заказ.
// ИИ часто повторяет заявку целиком («Завтрак в номер: 2 порции, 27.12 к 08:00 · без свинины») — тогда берём из неё число порций
// и пожелания; сказанное своими словами дописываем как есть. Срок меняем, только если новое время попадает в часы завтрака.
const BK_RE = /Завтрак в номер: (\d+) порци\S*, (?:\d\d\.\d\d к (\d\d:\d\d)|сейчас)(?: · (.*))?$/is;
export function breakfastChange(t: { task_ru: string; due_at: string | null }, add: string, at: number, bh: Breakfast | null, now: number): { task_ru: string; due_at: string | null } | null {
  const text = String(add || '').replace(/\s+/g, ' ').trim().slice(0, 200), old = BK_RE.exec(t.task_ru), full = BK_RE.exec(text);
  if (!text) return null;
  const has = (a: string, b: string) => a.toLowerCase().includes(b.toLowerCase());
  const hm = at ? hotelHM(at) : '', fits = at - now > 20 * 60e3 && at - now < 48 * 3600e3 && (!bh || (hm >= bh.from && hm <= bh.to));
  const due = fits && !(t.due_at && Math.abs(Date.parse(t.due_at) - at) < 60e3) ? new Date(at).toISOString() : t.due_at;
  const plus = (s: string) => has(s, text) ? s : `${s}${s ? ' · ' : ''}дополнение: ${text}`;
  let task: string;
  if (!old) task = plus(t.task_ru);
  else {
    let n = +old[1], note = (old[3] || '').trim();
    // повтор целиком берём, только если его время совпало со сроком: иначе новое время потерялось бы
    if (full && +full[1] >= 1 && +full[1] <= RULES.maxQty && (full[2] || '') === (due ? hotelHM(Date.parse(due)) : '')) {
      const wish = (full[3] || '').trim();
      n = +full[1];
      if (wish && !has(note, wish)) note = !note || has(wish, note) ? wish : `${note} · ${wish}`;
    } else note = plus(note);
    task = t.task_ru.slice(0, old.index) + breakfastTask(n, due, note);
  }
  task = task.slice(0, 600);
  return task === t.task_ru && due === t.due_at ? null : { task_ru: task, due_at: due };
}

// С какого момента официант должен ответить. Завтрак к утру просят с вечера: пока до срока больше часа, никого не торопим.
// То же правило в панели (startAt в staff.html) и в функции ring
export const AHEAD_MIN = 60;
// Заявка, оставленная технику до его смены (tickets.hold_until), до этого времени никого не торопит.
// Беллбой передал заявку технику или охране (tickets.held_at) — время ответа новой службы считаем с передачи
export function startMs(t: { staff_role: string; created_at: string; due_at?: string | null; hold_until?: string | null; held_at?: string | null }) {
  const made = Math.max(Date.parse(t.created_at), Date.parse(t.hold_until || '') || 0, Date.parse(t.held_at || '') || 0);
  return t.staff_role === 'waiter' && t.due_at ? Math.max(made, Date.parse(t.due_at) - AHEAD_MIN * 60e3) : made;
}
