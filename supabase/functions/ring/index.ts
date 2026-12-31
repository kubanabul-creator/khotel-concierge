// «Звонок» на телефон: повторные уведомления о непринятой заявке, пока её не примут.
// Обычная — ещё два раза в первую минуту, срочная — каждые 20 секунд до 30 минут. Дальше напоминает escalate в concierge.
// Вызывают база (триггер tickets_ring при новой заявке: { id }) и ежеминутная задача khotel-ring (срочные: без id).
// Повторы идут только службе заявки. Ещё два вызова: { id, resend } — ресепшн нажал «Переотправить» (ticket_resend),
// и ежеминутная проверка late(): служба молчит 5 минут — один раз сообщаем тем, кто видит все заявки, а о заказе кафе — самому кафе (tickets.late_at).
// { bill } — горничная прислала проверку номера: сумма ресепшну; { left } — гость выехал из уже проверенного номера.
// Время последнего звонка — tickets.ring_at: по нему два вызова подряд не шлют одно и то же.
// Кому слать, решает notifyTicket. push.ts и rules.ts — ссылки на файлы concierge (выкладываются вместе с этой функцией).
import { createClient } from "npm:@supabase/supabase-js@2";
import { loginsByName, loginsCan, loginsWhere, notifyLogins, notifyRoles, notifyTicket, roomTitle, watchers } from "./push.ts";
import { AHEAD_MIN, ALSO, OWN_ONLY, startMs, withNames } from "./rules.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STEP = 20_000, URGENT_MIN = 30;

const mins = (n: number) => new Date(Date.now() - n * 60e3).toISOString();
// все, кто не из службы заявки: им повторы не шлём
// вторая служба (from) — техник или охрана у срочной заявки: первым её получает беллбой, но звоним обоим
async function others(role: string, from = "") {
  const { data } = await db.from("staff").select("login,role").eq("active", true);
  return (data || []).filter((s) => s.role !== role && s.role !== from && !(ALSO[s.role] || []).includes(role)).map((s) => s.login as string);
}

// «Переотправить»: сразу и ещё два раза, только своей службе. В заявку пишем, до скольких телефонов дошло
async function resend(id: number) {
  for (const pause of [0, STEP, STEP]) {
    await wait(pause);
    const { data: t } = await db.from("tickets").select("id,room,staff_role,task_ru,urgent").eq("id", id).eq("status", "new").maybeSingle();
    if (!t) return;
    const sent = await notifyTicket(db, t, "Ресепшн напоминает", [], { except: await others(t.staff_role) });
    if (!pause) await db.from("tickets").update({ resent_sent: Math.min(sent, 999) }).eq("id", id);
  }
}

// служба не отвечает 5 минут: сообщаем наблюдающим (своей службе и так напоминают). За кафе не наблюдает никто: напоминаем ему самому.
// Завтрак к утру, который попросили с вечера, не ждёт ответа сейчас: о нём позже напомнит escalate
async function late() {
  const { data: list } = await db.from("tickets").update({ late_at: new Date().toISOString() }).eq("status", "new").eq("demo", false).eq("urgent", false)
    .or(`hold_until.is.null,hold_until.lte."${mins(0)}"`).or(`held_at.is.null,held_at.lte."${mins(5)}"`)
    .is("late_at", null).neq("staff_role", "front").lte("created_at", mins(5)).gte("created_at", mins(10))
    .or(`staff_role.neq.waiter,due_at.is.null,due_at.lte."${mins(-AHEAD_MIN)}"`).select("*");
  if (!list?.length) return;
  const names = withNames((await db.from("role_access").select("role,name")).data);
  for (const t of list) {
    if (OWN_ONLY.includes(t.staff_role)) {
      await notifyLogins(db, await loginsWhere(db, t.staff_role), {
        title: `⏰ Заказ ждёт 5 минут · ${roomTitle(t.room)}`,
        body: `${String(t.task_ru || "").replace(/^Номер\s+\S+\s+·\s*/, "")}. Откройте и нажмите «Принять»`.slice(0, 180), tag: `esc-${t.id}`, url: `./staff.html#t=${t.id}`,
      }, true);
      continue;
    }
    const out = new Set(await others(t.staff_role));
    await notifyLogins(db, (await watchers(db, t.staff_role)).filter((l) => out.has(l)), {
      title: `Не отвечают 5 минут · ${roomTitle(t.room)} · ${t.for_name || names[t.staff_role] || t.staff_role}`,
      body: `${String(t.task_ru || "").replace(/^Номер\s+\S+\s+·\s*/, "")}. Откройте и нажмите «Переотправить»`.slice(0, 180), tag: `esc-${t.id}`, url: `./staff.html#t=${t.id}`,
    });
  }
}

const som = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " сом";
// счёт гостя: ресепшну сразу и ещё раз через 20 секунд, если его не закрыли
async function bill(id: number) {
  for (const pause of [0, STEP]) {
    await wait(pause);
    const { data: b } = await db.from("room_bills").select("id,room,status,note,sent_by,sent_login,asked_at,guest_left").eq("id", id).maybeSingle();
    if (!b || !(b.status === "sent" || (b.status === "ok" && !pause))) return;
    // записано при обычной уборке, гость ещё живёт: одно спокойное уведомление, а «всё в порядке» не сообщаем вовсе
    const mid = !b.asked_at && !b.guest_left;
    if (mid && (pause || b.status === "ok")) return;
    // сумма — по всем неоплаченным счетам этого гостя, а не только по последнему
    const { data: all } = await db.from("room_bills").select("items,total").eq("room", b.room).eq("status", "sent").eq("guest_left", b.guest_left).order("id");
    const items = (all || []).flatMap((x) => x.items || []) as { name: string; n: number; price: number }[], free = items.filter((i) => !i.price).length;
    const total = (all || []).reduce((s, x) => s + (x.total || 0), 0);
    await notifyLogins(db, (await loginsCan(db, "bills")).filter((l) => l !== b.sent_login), {
      title: mid ? `Записано ${som(total)} · Номер ${b.room}` : total || free ? `К оплате ${som(total)} · Номер ${b.room}` : `✅ Номер ${b.room}: всё в порядке`,
      body: `${items.length ? items.map((i) => i.name + (i.n > 1 ? ` ×${i.n}` : "")).join(", ") + (free ? ` (без цены: ${free})` : "") : "Долгов нет"}${mid ? ". Гость ещё в номере, возьмите при выезде" : ""}${b.note ? `. ${b.note}` : ""} · ${b.sent_by || ""}`.slice(0, 180),
      tag: `bill-${b.room}`, url: `./staff.html#room=${encodeURIComponent(b.room)}`,
    }, !mid && items.length > 0);
  }
}
async function left(id: number) {
  const { data: e } = await db.from("room_events").select("room,by_login").eq("id", id).eq("kind", "checkout").maybeSingle();
  if (e) await notifyRoles(db, ["maid"], { title: `🚪 Номер ${e.room}: гость выехал`, body: "Номер уже проверен, можно убирать", tag: `hk-${e.room}-checkout`, url: `./staff.html#room=${encodeURIComponent(e.room)}` }, e.by_login || "");
}

// один звонок по всем подходящим заявкам; заявку «занимаем» отметкой ring_at, поэтому параллельный вызов её пропустит
async function pass(id: number | null) {
  let q = db.from("tickets").select("id").eq("status", "new").eq("demo", false);
  if (id) q = q.eq("id", id);
  else q = q.eq("urgent", true).gte("created_at", new Date(Date.now() - URGENT_MIN * 60e3).toISOString()).lte("created_at", new Date(Date.now() - 15e3).toISOString());
  const { data: list } = await q.limit(20);
  for (const { id: tid } of list || []) {
    const cut = new Date(Date.now() - STEP + 5000).toISOString();
    const { data: took } = await db.from("tickets").update({ ring_at: new Date().toISOString() }).eq("id", tid).eq("status", "new")
      .or(`ring_at.is.null,ring_at.lt."${cut}"`).select("id,room,staff_role,task_ru,urgent,reason,created_at,due_at,hold_until,held_at,from_role");
    const t = took?.[0];
    // завтрак к утру просят и ночью: первого уведомления достаточно, звонить не нужно
    if (!t || startMs(t) > Date.now()) continue;
    // автору поручения о его же поручении не звоним (имя — в хвосте текста, как в concierge)
    const by = t.reason === "staff" ? /\(поручил\(а\) ([^()]+)\)\s*$|· записал\(а\) ([^·]+?)\s*$/.exec(String(t.task_ru || "")) : null;
    const except = [...await loginsByName(db, (by?.[1] || by?.[2] || "").trim()), ...await others(t.staff_role, t.urgent && ["eng", "security"].includes(t.from_role) ? t.from_role : "")];
    await notifyTicket(db, t, t.urgent ? "🔴 СРОЧНО, примите" : "Ждёт ответа", [], { except });
  }
}

async function series(id: number | null) {
  // новая заявка: первое уведомление уже ушло, ждём 20 секунд; ежеминутная проверка звонит сразу
  for (const pause of id ? [STEP, STEP] : [0, STEP, STEP]) {
    await wait(pause);
    try { await pass(id); } catch (e) { console.error("ring", e); }
  }
}

// «Табель»: раз в минуту база сама решает, кому пора напомнить о смене и о чьих просьбах сказать (shift_tick), здесь только отправка.
// boss_of — просьба отпустить: тем, кто ведёт табель этой службы; таких нет — владельцам. Функции в базе ещё нет — молча пропускаем
async function shifts() {
  const { data, error } = await db.rpc("shift_tick");
  if (error || !Array.isArray(data) || !data.length) return;
  for (const m of data as { to?: string[] | null; boss_of?: string; except?: string; title: string; body: string; tag: string }[]) {
    let to = m.to || [];
    if (!m.to && m.boss_of) {
      const [all, own, { data: st }] = await Promise.all([loginsCan(db, "tabel_all"), loginsCan(db, "tabel"), db.from("staff").select("login,role").eq("active", true)]);
      const near = (st || []).filter((s) => s.role === m.boss_of || s.role === "all" || (s.role === "senior" && ["maid", "laundry"].includes(m.boss_of!))).map((s) => s.login as string);
      to = [...new Set([...own.filter((l) => near.includes(l)), ...all])].filter((l) => l !== m.except);
      if (!to.length) to = await loginsWhere(db, "owners");
    }
    // force: вчерашняя «Смена закончена» действует 16 часов и заглушила бы напоминание о начале смены
    await notifyLogins(db, to, { title: m.title, body: m.body, tag: m.tag }, false, !!m.to);
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const { data: sec } = await db.from("settings").select("value").eq("key", "hook_secret").maybeSingle();
  if (!sec || body.secret !== sec.value) return json({ error: "forbidden" }, 403);
  const id = Number(body.id) || null;
  const billId = Number(body.bill) || 0, leftId = Number(body.left) || 0;
  const run = billId ? bill(billId) : leftId ? left(leftId) : id && body.resend === true ? resend(id) : id ? series(id) : Promise.all([series(null), late().catch((e) => console.error("late", e)), shifts().catch((e) => console.error("shifts", e))]);
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime.waitUntil(run);
  return json({ ok: true });
});
