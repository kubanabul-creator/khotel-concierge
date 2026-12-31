// Пуш-уведомления сотрудникам на телефон (Web Push) через стандартную библиотеку web-push.
// Ключи VAPID хранятся в settings.vapid_jwk (созданы раньше; сотрудникам не видны).
import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ALSO, HK_FIRST, HK_ROLES, OWN_ONLY, withNames } from "./rules.ts";

const SUBJECT = "https://kubanabul-creator.github.io/khotel-concierge/";
let ready = false, publicKey = "";

const b64u = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - s.length % 4) % 4)), (c) => c.charCodeAt(0));

async function init(db: SupabaseClient) {
  if (ready) return;
  const { data } = await db.from("settings").select("value").eq("key", "vapid_jwk").maybeSingle();
  let jwk;
  if (data) jwk = JSON.parse(data.value);
  else {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    jwk = { publicKey: await crypto.subtle.exportKey("jwk", kp.publicKey), privateKey: await crypto.subtle.exportKey("jwk", kp.privateKey) };
    const { error } = await db.from("settings").insert({ key: "vapid_jwk", value: JSON.stringify(jwk) });
    if (error) jwk = JSON.parse((await db.from("settings").select("value").eq("key", "vapid_jwk").single()).data!.value);
  }
  const x = unb64u(jwk.publicKey.x), y = unb64u(jwk.publicKey.y);
  const raw = new Uint8Array(65); raw[0] = 4; raw.set(x, 1); raw.set(y, 33);
  publicKey = b64u(raw);
  webpush.setVapidDetails(SUBJECT, publicKey, jwk.privateKey.d);
  ready = true;
}

export async function pushKey(db: SupabaseClient) {
  await init(db);
  return publicKey;
}

// Приоритет доставки всегда высокий, как у гостя: с обычным телефон в режиме сна откладывает заявку на минуты
// deno-lint-ignore no-explicit-any
async function sendOne(db: SupabaseClient, row: { endpoint: string; sub: any }, payload: string) {
  try {
    const r = await webpush.sendNotification(row.sub, payload, { TTL: 3600, urgency: "high" });
    await db.from("push_subscriptions").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("endpoint", row.endpoint);
    console.log("push ok", r?.statusCode, row.endpoint.slice(0, 40));
    return true;
  } catch (e) {
    // deno-lint-ignore no-explicit-any
    const err = e as any;
    const status = err?.statusCode;
    if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("endpoint", row.endpoint);
    else await db.from("push_subscriptions").update({ last_error: `${status || ""} ${err?.body || err?.message || err}`.slice(0, 300) }).eq("endpoint", row.endpoint);
    console.error("push fail", status, err?.body || err?.message);
    return false;
  }
}

// «Смена закончена»: сотрудник отдыхает до staff.rest_until, обычные уведомления ему не шлём.
// Отметка снимается сама (ставится на 16 часов), поэтому забытая кнопка никого не оставит без заявок навсегда.
const resting = (s: { rest_until?: string | null }) => !!s.rest_until && new Date(s.rest_until).getTime() > Date.now();
async function awake(db: SupabaseClient, logins: string[]) {
  if (!logins.length) return logins;
  const { data } = await db.from("staff").select("login,rest_until").in("login", logins);
  const off = new Set((data || []).filter(resting).map((s) => s.login as string));
  return logins.filter((l) => !off.has(l));
}

// Кому что открыто в «Доступах» (role_access): своя настройка сотрудника (user:логин) важнее настройки его службы,
// владельцу открыто всё. Получателей уведомлений определяем по этим правам, а не по названию службы:
// своя служба владельца с правом «Видит заявки всех служб» получает то же, что встроенный ресепшн.
type Person = { login: string; role: string; owner?: boolean; rest_until?: string | null };
const BASE = ["tickets", "hk", "info"];
async function people(db: SupabaseClient) {
  const [{ data: st }, { data: acc }] = await Promise.all([
    db.from("staff").select("login,role,owner,rest_until").eq("active", true),
    db.from("role_access").select("role,items,name"),
  ]);
  const items = new Map((acc || []).map((a) => [a.role as string, (a.items || []) as string[]]));
  const can = (p: Person, item: string) => !!p.owner || (items.get(`user:${p.login}`) ?? items.get(p.role) ?? BASE).includes(item);
  return { staff: (st || []) as Person[], can, names: withNames(acc) };
}

// Логины сотрудников, которым в «Доступах» открыт пункт item. Владельцев по умолчанию не берём:
// в цепочке «никто не принял» владелец — второй шаг, после ресепшна.
// Поручение без номера (общее дело на этаже) хранится с номером «—»: в заголовке пишем «Без номера»
export const roomTitle = (room: unknown) => String(room) === "—" ? "Без номера" : `Номер ${room}`;

export async function loginsCan(db: SupabaseClient, item: string, owners = false) {
  const { staff, can } = await people(db);
  return staff.filter((s) => (owners || !s.owner) && can(s, item)).map((s) => s.login);
}

// Кто наблюдает за заявками чужой службы и узнаёт, что её не приняли: «Видит заявки всех служб», кроме владельцев.
// За заказами кафе (OWN_ONLY) не наблюдает никто: ресепшн видит их на доске, но уведомлений о них не получает. Срочное — как у всех
export async function watchers(db: SupabaseClient, role: string, urgent = false) {
  if (OWN_ONLY.includes(role) && !urgent) return [];
  const { staff, can } = await people(db);
  return staff.filter((s) => !s.owner && can(s, "tickets_all")).map((s) => s.login);
}

// Новая заявка: уведомляем службу заявки, тех, кто видит заявки всех служб (ресепшн координирует всё), и «Все службы».
// also — вторая служба из правил (кража: охрана и ресепшн): уведомление получает и она.
// Срочное — всем. Число телефонов, до которых дошло первое уведомление, пишем в заявку (tickets.push_sent):
// панель показывает его на карточке, чтобы «никому не дошло» было видно сразу.
// opt.except — логины, которым не слать (автор поручения: своё уведомление ему не нужно).
// Заказ кафе (OWN_ONLY) — только своей службе, даже если у неё нет ни одного телефона: это видно на карточке (push_sent = 0).
export async function notifyTicket(db: SupabaseClient, t: { id: number; room: string; staff_role: string; task_ru: string; urgent: boolean }, note = "", also: string[] = [], opt: { except?: string[] } = {}) {
  let sent = 0;
  try {
    await init(db);
    const { staff: all, can, names } = await people(db);
    // вторая служба, которой база показывает эту заявку (завтрак в номер — кухне, tickets.also_role): уведомление получает и она
    const { data: row } = await db.from("tickets").select("*").eq("id", t.id).maybeSingle();
    // also_role = 'bell' — беллбой, который передал заявку технику или охране, только видит её: уведомлений о ней ему не шлём
    if (row?.also_role && row.also_role !== "bell") also = [...also, row.also_role as string];
    // срочное получают все; обычное — только те, кто не нажал «Смена закончена»
    const staff = all.filter((s) => t.urgent || !resting(s));
    // заявка ждёт начала смены техника (tickets.hold_until): самому технику до этого времени не пишем
    const held = !t.urgent && !!row?.hold_until && Date.parse(row.hold_until as string) > Date.now();
    const own = (s: { role: string }) => held ? also.includes(s.role) : s.role === t.staff_role || (ALSO[s.role] || []).includes(t.staff_role) || also.includes(s.role);
    // Заявки хаускипинга (горничные, прачечная) сначала идут только хаускипингу, ресепшн узнаёт, если их не приняли.
    // Но только когда уведомления включены у ВСЕХ горничных и старших, которые сейчас не отдыхают: иначе дежурная без подписки
    // заявку не получит, а ресепшн узнает о ней лишь через 10 минут — поэтому до тех пор шлём и ресепшну сразу.
    // Если отдыхают все — хаускипинга на смене нет, заявка тоже сразу идёт ресепшну.
    let hkFirst = !t.urgent && HK_FIRST.includes(t.staff_role);
    if (hkFirst) {
      const hk = (staff || []).filter((s) => HK_ROLES.includes(s.role)).map((s) => s.login);
      const { data: hs } = hk.length ? await db.from("push_subscriptions").select("login").in("login", hk) : { data: [] };
      const have = new Set((hs || []).map((s) => s.login));
      hkFirst = hk.length > 0 && hk.every((l) => have.has(l));
    }
    const solo = !t.urgent && OWN_ONLY.includes(t.staff_role);
    // личное поручение (tickets.for_login) — только самому человеку: ни службе, ни ресепшну
    const logins = row?.for_login ? staff.filter((s) => s.login === row.for_login && !(opt.except || []).includes(s.login)).map((s) => s.login) : (staff || []).filter((s) => own(s) || (!solo && (t.urgent || s.role === "all" || (!hkFirst && can(s, "tickets_all"))))).map((s) => s.login)
      .filter((l) => !(opt.except || []).includes(l));
    const { data: subs } = logins.length ? await db.from("push_subscriptions").select("endpoint,sub,login").in("login", logins) : { data: [] };
    // заявку проверочного номера сотрудник не должен принять за гостевую
    const test = t.room === "TEST" ? "ТЕСТ · " : "", svc = row?.for_login ? "лично вам" : names[t.staff_role] || t.staff_role;
    const body = t.task_ru.replace(/^Номер\s+\S+\s+·\s*/, ""), tag = "ticket-" + t.id, url = "./staff.html#t=" + t.id;
    if (subs?.length) {
      const payload = JSON.stringify({
        title: test + (note ? note + " · " : t.urgent ? "🔴 СРОЧНО · " : "") + `${roomTitle(t.room)} · ${svc}`,
        body, tag, urgent: t.urgent && !note, url,
      });
      const res = await Promise.allSettled(subs.map((s) => sendOne(db, s, payload)));
      sent = res.filter((r) => r.status === "fulfilled" && r.value).length;
    }
  } catch (e) {
    console.error("notifyTicket", e);
  }
  if (!note) { try { await db.from("tickets").update({ push_sent: Math.min(sent, 999) }).eq("id", t.id); } catch (e) { console.error("push_sent", e); } }
  return sent;
}

// Уведомление по разделу «Номера»: roles — службы, кому слать; items — права из «Доступов», владельцы которых
// тоже получают («Принимает уборку» → «убран, проверьте»; «Отмечает заселение и выезд» → «готов», «продлил», мини-бар).
// «Все службы» получают всегда. except — логин автора события, ему самому не шлём.
export async function notifyRoles(db: SupabaseClient, roles: string[], msg: { title: string; body: string; tag: string; url?: string }, except = "", items: string[] = []) {
  try {
    await init(db);
    const { staff, can } = await people(db);
    const logins = staff.filter((s) => !resting(s) && s.login !== except
      && (s.role === "all" || roles.includes(s.role) || (ALSO[s.role] || []).some((r) => roles.includes(r)) || items.some((i) => can(s, i)))).map((s) => s.login);
    if (!logins.length) return 0;
    const { data: subs } = await db.from("push_subscriptions").select("endpoint,sub").in("login", logins);
    if (!subs?.length) return 0;
    const payload = JSON.stringify({ url: "./staff.html", ...msg });
    const res = await Promise.allSettled(subs.map((s) => sendOne(db, s, payload)));
    return res.filter((r) => r.status === "fulfilled" && r.value).length;
  } catch (e) {
    console.error("notifyRoles", e);
    return 0;
  }
}

// Уведомление конкретным сотрудникам (по логинам): эскалация, плохие оценки, утренняя сводка.
// force — слать и тем, кто отдыхает («Смена закончена»): происшествие, объявление всем.
export async function notifyLogins(db: SupabaseClient, logins: string[], msg: { title: string; body: string; tag: string; url?: string }, urgent = false, force = false) {
  try {
    if (!force) logins = await awake(db, logins);
    if (!logins.length) return 0;
    await init(db);
    const { data: subs } = await db.from("push_subscriptions").select("endpoint,sub").in("login", logins);
    if (!subs?.length) return 0;
    const payload = JSON.stringify({ url: "./staff.html", ...msg, urgent });
    const res = await Promise.allSettled(subs.map((s) => sendOne(db, s, payload)));
    return res.filter((r) => r.status === "fulfilled" && r.value).length;
  } catch (e) {
    console.error("notifyLogins", e);
    return 0;
  }
}

// Логины сотрудников по имени (кто писал гостю по заявке)
export async function loginsByName(db: SupabaseClient, name: string) {
  if (!name) return [];
  const { data } = await db.from("staff").select("login").eq("active", true).eq("name", name);
  return (data || []).map((s) => s.login as string);
}

// Кто выполняет заявку: названный человек (личное поручение) или вся служба
export async function doers(db: SupabaseClient, t: { staff_role: string; for_login?: string | null }) {
  return t.for_login ? [t.for_login] : await loginsWhere(db, t.staff_role);
}

// Логины по признаку: владельцы или сотрудники службы
export async function loginsWhere(db: SupabaseClient, who: "owners" | string) {
  const { data } = await db.from("staff").select("login,role,owner").eq("active", true);
  // служба — вместе с теми, кто получает её заявки (старшая горничная и горничные для прачечной)
  return (data || []).filter((s) => who === "owners" ? s.owner : s.role === who || (ALSO[s.role] || []).includes(who)).map((s) => s.login as string);
}

// Подписка телефона сотрудника и пробное уведомление.
// Устройство принадлежит тому, кто в нём вошёл последним: строка с тем же адресом переходит к новому логину.
export async function subscribe(db: SupabaseClient, login: string, sub: unknown, ua: string) {
  // deno-lint-ignore no-explicit-any
  const s = sub as any;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return false;
  const { error } = await db.from("push_subscriptions").upsert({ endpoint: s.endpoint, login, sub: s, user_agent: ua.slice(0, 200) });
  // на этом же устройстве могли открывать гостевую страницу: телефон сотрудника не должен получать уведомления гостя
  if (!error) await db.from("guest_push_subscriptions").delete().eq("endpoint", s.endpoint);
  return !error;
}

// «Выйти» или «выключить уведомления»: устройство больше не получает уведомления этого сотрудника
export async function unsubscribe(db: SupabaseClient, login: string, endpoint: string) {
  if (!endpoint) return;
  await db.from("push_subscriptions").delete().eq("endpoint", endpoint).eq("login", login);
}

// Для вкладки «Сотрудники»: у кого уведомления включены и когда последнее дошло
export async function pushInfo(db: SupabaseClient) {
  const { data } = await db.from("push_subscriptions").select("login,last_ok_at,last_error,created_at");
  const out: Record<string, { n: number; ok: string | null; err: boolean }> = {};
  for (const r of data || []) {
    const o = out[r.login] ||= { n: 0, ok: null, err: false };
    o.n++;
    if (r.last_ok_at && (!o.ok || r.last_ok_at > o.ok)) o.ok = r.last_ok_at;
    if (r.last_error) o.err = true;
  }
  return out;
}

// endpoint — пробное только на это устройство (на нём включили уведомления); без него — на все устройства логина
export async function test(db: SupabaseClient, login: string, endpoint = "") {
  await init(db);
  let q = db.from("push_subscriptions").select("endpoint,sub").eq("login", login);
  if (endpoint) q = q.eq("endpoint", endpoint);
  const { data: subs } = await q;
  if (!subs?.length) return 0;
  const payload = JSON.stringify({ title: "K Hotel · уведомления включены", body: "Так будут приходить новые заявки гостей.", tag: "test", url: "./staff.html" });
  const res = await Promise.allSettled(subs.map((s) => sendOne(db, s, payload)));
  return res.filter((r) => r.status === "fulfilled" && r.value).length;
}

// ---------- Уведомления гостю ----------
// Подписка привязана к номеру и действует, пока гость открывает приложение (48 часов с последнего захода).
// При выезде гостевая страница отписывается сама.
const GT: Record<string, Record<string, string>> = {
  accepted: { en: "👌 Staff is on it", zh: "👌 工作人员正在处理", tr: "👌 Personel ilgileniyor", ru: "👌 Сотрудник взял в работу", ky: "👌 Кызматкер аткарып жатат" },
  done: { en: "✅ Done", zh: "✅ 已完成", tr: "✅ Tamamlandı", ru: "✅ Сделано", ky: "✅ Аткарылды" },
  yes: { en: "✅ Approved", zh: "✅ 已批准", tr: "✅ Onaylandı", ru: "✅ Одобрено", ky: "✅ Макулдашылды" },
  no: { en: "K Hotel reception replied", zh: "K Hotel 前台已回复", tr: "K Hotel resepsiyon yanıtladı", ru: "Ресепшн K Hotel ответил", ky: "K Hotel ресепшн жооп берди" },
  msg: { en: "💬 K Hotel reception", zh: "💬 K Hotel 前台", tr: "💬 K Hotel resepsiyon", ru: "💬 Ресепшн K Hotel", ky: "💬 K Hotel ресепшн" },
};
const gt = (k: string, lang: string) => GT[k][lang] || GT[k].en;

// deno-lint-ignore no-explicit-any
async function sendGuest(db: SupabaseClient, row: { endpoint: string; sub: any }, payload: string) {
  try {
    await webpush.sendNotification(row.sub, payload, { TTL: 3600, urgency: "high" });
    await db.from("guest_push_subscriptions").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("endpoint", row.endpoint);
    return true;
  } catch (e) {
    // deno-lint-ignore no-explicit-any
    const err = e as any;
    const status = err?.statusCode;
    if (status === 404 || status === 410) await db.from("guest_push_subscriptions").delete().eq("endpoint", row.endpoint);
    else await db.from("guest_push_subscriptions").update({ last_error: `${status || ""} ${err?.body || err?.message || err}`.slice(0, 300) }).eq("endpoint", row.endpoint);
    console.error("guest push fail", status, err?.body || err?.message);
    return false;
  }
}

// kind: accepted | done | yes | no (решение по согласованию) | msg; text — уже на языке гостя
export async function notifyGuest(db: SupabaseClient, room: string, kind: "accepted" | "done" | "yes" | "no" | "msg", text: string, tag: string, msgId = 0) {
  try {
    await init(db);
    const since = new Date(Date.now() - 48 * 3600e3).toISOString();
    const { data: subs } = await db.from("guest_push_subscriptions").select("endpoint,sub,lang").eq("room", room).gte("last_seen_at", since);
    if (!subs?.length) return 0;
    const res = await Promise.allSettled(subs.map((s) => sendGuest(db, s, JSON.stringify({
      title: gt(kind, s.lang || "en"), body: text.slice(0, 180), tag, url: "./", icon: "icons/guest-192.png",
    }))));
    const n = res.filter((r) => r.status === "fulfilled" && r.value).length;
    // сообщение сотрудника дошло до телефона гостя уведомлением — в панели вторая серая галочка
    if (n && msgId) await db.from("guest_messages").update({ delivered_at: new Date().toISOString() }).eq("id", msgId).is("delivered_at", null);
    return n;
  } catch (e) {
    console.error("notifyGuest", e);
    return 0;
  }
}

export async function guestSubscribe(db: SupabaseClient, room: string, sub: unknown, lang: string) {
  // deno-lint-ignore no-explicit-any
  const s = sub as any;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return false;
  // устройство сотрудника (та же подписка браузера, что и у панели) гостевым не делаем
  const { data: st } = await db.from("push_subscriptions").select("endpoint").eq("endpoint", s.endpoint).maybeSingle();
  if (st) return false;
  const { error } = await db.from("guest_push_subscriptions").upsert({
    endpoint: s.endpoint, room, sub: s, lang: lang.slice(0, 5), last_seen_at: new Date().toISOString(),
  });
  return !error;
}

export async function guestUnsubscribe(db: SupabaseClient, room: string, endpoint: string) {
  await db.from("guest_push_subscriptions").delete().eq("endpoint", endpoint).eq("room", room);
}
