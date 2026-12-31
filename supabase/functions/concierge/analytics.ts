// Аналитика для владельца: как быстро персонал отвечает гостям, где слабые места, что понимает консьерж.
// Цифры считаются здесь из заявок и журнала; по кнопке ИИ разбирает их и предлагает улучшения.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { roleNames, startMs } from "./rules.ts";

const SLOW_MIN = 10; // заявка, принятая позже 10 минут, считается медленной

const mins = (a: string, b: string) => Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 60000);
const avg = (xs: number[]) => xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length * 10) / 10 : null;
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return Math.round((s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) * 10) / 10;
};
// Час по Бишкеку (UTC+6)
const hourBishkek = (t: string) => (new Date(t).getUTCHours() + 6) % 24;

// src: real — настоящие гости; test — плюс тестовый номер; demo — смоделированная демо-неделя
export async function stats(db: SupabaseClient, days: number, src = "real") {
  const skip = src === "real" ? "TEST" : "__none__", demo = src === "demo";
  // «Сутки» — последние 24 часа; 7, 30 и 90 дней — календарные дни по Бишкеку, как в журнале и отчёте кафе
  const day0 = Date.parse(new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10) + "T00:00:00+06:00");
  const since = new Date(days === 1 ? Date.now() - 86400e3 : day0 - (days - 1) * 86400e3).toISOString();
  const [{ data: tk }, { data: log }, { data: fb }, { data: wt }, { data: st }, names] = await Promise.all([
    db.from("tickets").select("id,room,staff_role,task_ru,urgent,status,accepted_by,created_at,accepted_at,done_at,guest_rating,reason,first_accepted_at,first_accepted_by,first_accepted_login,done_by,due_at,hold_until").gte("created_at", since).neq("room", skip).eq("demo", demo).order("id"),
    db.from("conversation_log").select("id,room,lang,guest_text,ai_json,verdict,error,created_at").gte("created_at", since).neq("room", skip).eq("demo", demo).order("id"),
    db.from("guest_feedback").select("room,stars,comment,created_at").gte("created_at", since).neq("room", skip).eq("demo", demo),
    // ждут принятия сейчас — без границы периода, как на доске «Заявки»
    db.from("tickets").select("id,room,task_ru,created_at,staff_role,due_at,hold_until").eq("status", "new").neq("room", skip).eq("demo", demo).order("created_at").limit(200),
    db.from("staff").select("login,name"),
    roleNames(db),
  ]);
  const now = new Date().toISOString();
  // первую реакцию фиксирует база (tickets.first_accepted_at): «Вернуть в работу» и возврат в «Новые» её не переписывают.
  // Где её нет — раннее из «принято» и «сделано»
  const react = (t: { first_accepted_at?: string | null; accepted_at?: string | null; done_at?: string | null }) => {
    if (t.first_accepted_at) return t.first_accepted_at;
    const a = Date.parse(t.accepted_at || "") || 0, d = Date.parse(t.done_at || "") || 0;
    const x = a && d ? Math.min(a, d) : a || d;
    return x ? new Date(x).toISOString() : null;
  };
  // поручения сотрудников и служебная «лимит сообщений» — не заявки гостей (утренняя сводка их тоже не считает)
  const guest = (tk || []).filter((t) => t.reason !== "staff" && t.reason !== "лимит сообщений");
  // from — с какого времени служба должна была ответить: завтрак к утру просят с вечера, и ночь в ожидание не входит.
  // Приняли раньше этого времени — считаем от просьбы, как обычно. begin — то же для «сделано»: ночь и здесь не в счёт
  const tickets = guest.filter((t) => t.status !== "cancelled").map((t) => {
    const first = react(t), at = startMs(t);
    return { ...t, first, begin: new Date(at).toISOString(), from: new Date(first && Date.parse(first) < at ? Date.parse(t.created_at) : at).toISOString() };
  });

  const acc = tickets.filter((t) => t.first).map((t) => mins(t.from, t.first!));
  const done = tickets.filter((t) => t.done_at).map((t) => mins(t.begin, t.done_at));
  // не принятые дольше 10 минут считаются медленными вместе с принятыми поздно
  const ignored = tickets.filter((t) => t.status === "new" && !t.first && mins(t.from, now) >= SLOW_MIN);
  const waiting = (wt || []).filter((t) => startMs(t) <= Date.now()).map((t) => ({ id: t.id, room: t.room, task: t.task_ru, min: Math.round((Date.now() - startMs(t)) / 60000) }));
  const up = tickets.filter((t) => t.guest_rating === 1).length, down = tickets.filter((t) => t.guest_rating === -1).length;

  // по службам
  const byRole: Record<string, { role: string; n: number; acc: number[]; done: number[]; slow: number; down: number }> = {};
  for (const t of tickets) {
    const r = byRole[t.staff_role] ||= { role: names[t.staff_role] || t.staff_role, n: 0, acc: [], done: [], slow: 0, down: 0 };
    r.n++;
    if (t.first) { const m = mins(t.from, t.first); r.acc.push(m); if (m >= SLOW_MIN) r.slow++; }
    else if (t.status === "new" && mins(t.from, now) >= SLOW_MIN) r.slow++;
    if (t.done_at) r.done.push(mins(t.begin, t.done_at));
    if (t.guest_rating === -1) r.down++;
  }
  // по сотрудникам — кто первым взял заявку: считаем по логину, имя — нынешнее из «Сотрудников», чтобы смена имени не делила строку
  const nameOf = new Map((st || []).map((s) => [s.login, s.name]));
  const whoName = (t: { first_accepted_login?: string | null; first_accepted_by?: string | null; accepted_by?: string | null }) =>
    nameOf.get(t.first_accepted_login) || t.first_accepted_by || t.accepted_by;
  const byStaff: Record<string, { name: string; n: number; acc: number[]; done: number[]; up: number; down: number }> = {};
  for (const t of tickets) {
    const key = t.first_accepted_login || t.first_accepted_by || t.accepted_by;
    if (!key) continue;
    const s = byStaff[key] ||= { name: whoName(t), n: 0, acc: [], done: [], up: 0, down: 0 };
    s.n++;
    if (t.first) s.acc.push(mins(t.from, t.first));
    if (t.done_at) s.done.push(mins(t.begin, t.done_at));
    if (t.guest_rating === 1) s.up++;
    if (t.guest_rating === -1) s.down++;
  }
  // по часам: сколько заявок и как быстро принимали
  const hours = Array.from({ length: 24 }, (_, h) => ({ h, n: 0, acc: [] as number[] }));
  for (const t of tickets) {
    const x = hours[hourBishkek(t.created_at)]; x.n++;
    if (t.first) x.acc.push(mins(t.from, t.first));
  }

  // что понимает консьерж
  const rows = log || [];
  const intents: Record<string, number> = {};
  const unknown: string[] = [];
  // errors — сбои ИИ; guard — остановлен ответ с цифрой не из справки; noKey — ИИ без ключа; tileOrders — заказы кнопками
  let clarify = 0, human = 0, declined = 0, errors = 0, guard = 0, noKey = 0, tileOrders = 0;
  const langs: Record<string, number> = {};
  for (const r of rows) {
    // заказ кнопками «Услуги», «Кафе» и «Завтрак» — не сообщение консьержу: в «Сообщений» и языки не входит
    if (/^\[(Услуги|Кафе|Завтрак)\]/.test(String(r.guest_text || ""))) { tileOrders++; continue; }
    langs[r.lang || "?"] = (langs[r.lang || "?"] || 0) + 1;
    if (r.error === "no_api_key") noKey++; else if (String(r.error || "").startsWith("нет в справке")) guard++; else if (r.error) errors++;
    const v = String(r.verdict || "").replace(/^confirm\//, "");
    if (v.startsWith("clarify")) clarify++;
    if (v.startsWith("human")) human++;
    if (v.startsWith("reject") || v.startsWith("deny")) declined++;
    for (const a of r.ai_json?.actions || []) {
      intents[a.i] = (intents[a.i] || 0) + 1;
      // блюдо, которого нет в меню кафе (food_order с known=false), — не пробел в справке
      if (a.known === false && a.i !== "food_order") unknown.push(r.ai_json?.guest_text_ru || r.guest_text);
    }
  }

  const fbs = fb || [];
  return {
    days,
    tickets: tickets.length,
    cancelled: guest.length - tickets.length,
    staff_tasks: (tk || []).filter((t) => t.reason === "staff" && t.status !== "cancelled").length,
    urgent: tickets.filter((t) => t.urgent).length,
    accept_avg: avg(acc), accept_median: median(acc),
    accept_fast_pct: acc.length + ignored.length ? Math.round(acc.filter((m) => m < SLOW_MIN).length / (acc.length + ignored.length) * 100) : null,
    done_avg: avg(done),
    never_accepted: ignored.length,
    waiting,
    rating_up: up, rating_down: down,
    by_role: Object.values(byRole).map((r) => ({ role: r.role, n: r.n, accept_avg: avg(r.acc), done_avg: avg(r.done), slow: r.slow, down: r.down })).sort((a, b) => b.n - a.n),
    by_staff: Object.values(byStaff).map((s) => ({ name: s.name, n: s.n, accept_avg: avg(s.acc), done_avg: avg(s.done), up: s.up, down: s.down })).sort((a, b) => b.n - a.n),
    by_hour: hours.filter((x) => x.n).map((x) => ({ h: x.h, n: x.n, accept_avg: avg(x.acc) })),
    slowest: tickets.filter((t) => t.first).map((t) => ({ id: t.id, room: t.room, role: names[t.staff_role] || t.staff_role, task: t.task_ru, by: whoName(t), min: Math.round(mins(t.from, t.first!)) }))
      .sort((a, b) => b.min - a.min).slice(0, 8),
    disliked: tickets.filter((t) => t.guest_rating === -1).map((t) => ({ id: t.id, task: t.task_ru, by: t.done_by || t.accepted_by })).slice(0, 10),
    messages: rows.length - tileOrders, clarify, human, declined, errors, guard, no_key: noKey, tile_orders: tileOrders, langs,
    top_intents: Object.entries(intents).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([i, n]) => ({ i, n })),
    unknown_questions: [...new Set(unknown)].slice(0, 15),
    feedback_avg: fbs.length ? avg(fbs.map((f) => f.stars)) : null,
    feedback_n: fbs.length,
    feedback_comments: fbs.filter((f) => f.comment).map((f) => `${f.stars}★ ${f.comment}`).slice(0, 15),
    slow_min: SLOW_MIN,
  };
}

// deno-lint-ignore no-explicit-any
export async function review(ai: any, model: string, s: Awaited<ReturnType<typeof stats>>) {
  const system = `Ты — аналитик сервиса небольшого отеля в Бишкеке. Гости просят что-то через ИИ-консьержа на своём телефоне, заявка уходит персоналу в веб-панель, сотрудник нажимает «Принять» и «Сделано», гость ставит 👍/👎 и оценку при выезде.
По цифрам за период найди слабые места и предложи конкретные шаги. Пиши по-русски, коротко и по делу, для владельца отеля, без воды и без общих слов.
Опирайся только на данные. Если данных мало (меньше ~20 заявок), прямо скажи это и дай выводы осторожно.
Формат ответа — три раздела с заголовками, в каждом 3–6 пунктов, каждый пункт начинается с «- »:
## Слабые места
## Что улучшить в сервисе
## Что улучшить в программе
В разделе о программе думай о справке отеля (вопросы без ответа), уточнениях консьержа, ошибках ИИ, уведомлениях и удобстве панели.`;
  // deno-lint-ignore no-explicit-any
  const msg: any = await (ai.beta.messages.create as any)({
    model, max_tokens: 3000,
    betas: ["server-side-fallback-2026-07-01"], fallbacks: "default",
    output_config: { effort: "medium" },
    system,
    messages: [{ role: "user", content: "Данные (JSON, время в минутах):\n" + JSON.stringify(s) }],
  });
  if (msg.stop_reason === "refusal") return "ИИ не смог подготовить разбор. Попробуйте позже.";
  return msg.content.filter((b: { type: string }) => b.type === "text").map((b: { text: string }) => b.text).join("").trim();
}
