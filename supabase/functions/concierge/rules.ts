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
};
export type Verdict = { v: string; s: string[]; why?: string };

export const RULES = { maxQty: 10, lateCheckoutMax: 18, alarmMaxH: 48, spaMinAge: 16 };

// Роли сотрудников (как в веб-панели)
export const STAFF: Record<string, string> = {
  front: 'Администратор', maid: 'Горничная', eng: 'Инженер', kitchen: 'Кухня', security: 'Охрана',
  duty: 'Дежурный менеджер', senior: 'Старшая горничная', laundry: 'Прачечная', bell: 'Беллбой', driver: 'Водитель', tours: 'Менеджер услуг',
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
// Больше 10 штук за раз не отказываем, а передаём дежурному менеджеру
const many = { v: 'human', s: ['duty'], why: 'больше 10 штук за раз — решает менеджер' };
const known = (a: Action) => a.known === false ? { v: 'human', s: ['front'], why: 'в справке отеля нет ответа' } : null;

export const INTENTS: Record<string, Def> = {
  faq: { s: [], ck: known }, nearby: { s: [], ck: known }, smalltalk: { s: [] }, feedback: { s: [] },
  unclear: { s: [], ck: () => ({ v: 'clarify', why: 'намерение не распознано' }) },
  amenity: { s: ['maid'], need: ['item'], ck: a => (a.n ?? 1) > RULES.maxQty ? many : null },
  cleaning: { s: ['maid'] }, dnd: { s: ['maid'] }, complaint: { s: ['duty', 'front'] },
  luggage: { s: ['bell'] }, laundry: { s: ['laundry'] }, charger: { s: ['front'] },
  // еду и напитки гость заказывает сам в плитке «Кафе» (меню с ценами, заказ уходит службе «Кафе»):
  // заявки из чата не создаём, консьерж отвечает ссылкой на меню
  food_order: { s: [] },
  menu_info: { s: [], ck: known }, table_book: { s: ['front'] },
  tech_fix: { s: ['eng'] }, tech_urgent: { s: ['eng', 'duty'], urgent: true },
  alarm: { s: ['front'], need: ['h'], ck: a => (a.h! <= 0 || a.h! > RULES.alarmMaxH) ? rej('побудка — только в ближайшие 48 часов') : null },
  taxi: { s: ['front'] }, key: { s: ['front'] }, room_change: { s: ['front'] }, extend: { s: ['front'] },
  early_checkin: { s: ['front'] },
  late_checkout: { s: ['front'], need: ['hour'], ck: a => a.hour! > RULES.lateCheckoutMax ? rej('поздний выезд — до 18:00') : null },
  bill: { s: ['front'] }, price: { s: [], ck: known },
  noise: { s: ['security'] }, theft: { s: ['security', 'duty'] }, lost_doc: { s: ['front', 'duty'] },
  discount: { s: ['front'], ck: () => ({ v: 'human', why: 'скидки решает только человек' }) },
  dispute: { s: ['front'], ck: () => ({ v: 'human', why: 'спорные суммы — только администратор' }) },
  call_room: { s: ['front'], ck: () => ({ v: 'human', why: 'не подтверждаем, кто живёт в номере' }) },
  tour: { s: ['tours'], ck: a => a.known === false ? { v: 'human', why: 'цены нет в прайсе' } : null },
  tour_info: { s: [], ck: known }, transfer: { s: ['driver', 'front'] },
  spa_book: { s: ['front'], ck: a => a.age != null && a.age < RULES.spaMinAge ? rej('сауна — с 16 лет') : null },
  sos_medical: { s: ['duty', 'front'], urgent: true }, sos_fire: { s: ['duty', 'security'], urgent: true },
  sos_security: { s: ['security', 'duty'], urgent: true },
  med_advice: { s: ['duty'], ck: () => ({ v: 'human', why: 'ИИ не советует лекарства' }) },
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
