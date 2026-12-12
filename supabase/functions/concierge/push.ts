// Пуш-уведомления сотрудникам на телефон (Web Push).
// Ключи VAPID создаются здесь при первом запуске и хранятся в settings.vapid_jwk (сотрудникам не видны).
import * as webpush from "jsr:@negrel/webpush@0.5";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { STAFF } from "./rules.ts";

const CONTACT = "https://kubanabul-creator.github.io/khotel-concierge/";
// deno-lint-ignore no-explicit-any
let server: any = null, publicKey = "";

async function init(db: SupabaseClient) {
  if (server) return;
  const { data } = await db.from("settings").select("value").eq("key", "vapid_jwk").maybeSingle();
  let exported;
  if (data) exported = JSON.parse(data.value);
  else {
    const keys = await webpush.generateVapidKeys({ extractable: true });
    exported = await webpush.exportVapidKeys(keys);
    const { error } = await db.from("settings").insert({ key: "vapid_jwk", value: JSON.stringify(exported) });
    if (error) { // кто-то успел раньше — берём сохранённые
      const { data: again } = await db.from("settings").select("value").eq("key", "vapid_jwk").single();
      exported = JSON.parse(again!.value);
    }
  }
  const vapidKeys = await webpush.importVapidKeys(exported, { extractable: false });
  publicKey = await webpush.exportApplicationServerKey(vapidKeys);
  server = await webpush.ApplicationServer.new({ contactInformation: CONTACT, vapidKeys });
}

export async function pushKey(db: SupabaseClient) {
  await init(db);
  return publicKey;
}

// deno-lint-ignore no-explicit-any
async function sendOne(db: SupabaseClient, row: { endpoint: string; sub: any }, payload: string, urgent: boolean) {
  try {
    await server.subscribe(row.sub).pushTextMessage(payload, { ttl: 3600, urgency: urgent ? "high" : "normal" });
    await db.from("push_subscriptions").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("endpoint", row.endpoint);
    return true;
  } catch (e) {
    // deno-lint-ignore no-explicit-any
    const err = e as any;
    const status = err?.response?.status;
    if (status === 404 || status === 410 || err?.isGone?.()) await db.from("push_subscriptions").delete().eq("endpoint", row.endpoint);
    else await db.from("push_subscriptions").update({ last_error: String(err?.message || err).slice(0, 300) }).eq("endpoint", row.endpoint);
    console.error("push", status, err?.message);
    return false;
  }
}

// Новая заявка: уведомляем сотрудников этой службы и тех, кто видит всё. Срочное — всем.
export async function notifyTicket(db: SupabaseClient, t: { id: number; room: string; staff_role: string; task_ru: string; urgent: boolean }) {
  try {
    await init(db);
    const { data: staff } = await db.from("staff").select("login,role").eq("active", true);
    const logins = (staff || []).filter((s) => t.urgent || s.role === "all" || s.role === t.staff_role).map((s) => s.login);
    if (!logins.length) return 0;
    const { data: subs } = await db.from("push_subscriptions").select("endpoint,sub").in("login", logins);
    if (!subs?.length) return 0;
    const payload = JSON.stringify({
      title: (t.urgent ? "🔴 СРОЧНО · " : "") + `Номер ${t.room} · ${STAFF[t.staff_role] || t.staff_role}`,
      body: t.task_ru.replace(/^Номер\s+\S+\s+·\s*/, ""),
      tag: "ticket-" + t.id, urgent: t.urgent, url: "./staff.html",
    });
    const res = await Promise.allSettled(subs.map((s) => sendOne(db, s, payload, t.urgent)));
    return res.filter((r) => r.status === "fulfilled" && r.value).length;
  } catch (e) {
    console.error("notifyTicket", e);
    return 0;
  }
}

// Подписка телефона сотрудника и пробное уведомление
export async function subscribe(db: SupabaseClient, login: string, sub: unknown, ua: string) {
  // deno-lint-ignore no-explicit-any
  const s = sub as any;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) return false;
  const { error } = await db.from("push_subscriptions").upsert({ endpoint: s.endpoint, login, sub: s, user_agent: ua.slice(0, 200) });
  return !error;
}

export async function test(db: SupabaseClient, login: string) {
  await init(db);
  const { data: subs } = await db.from("push_subscriptions").select("endpoint,sub").eq("login", login);
  if (!subs?.length) return 0;
  const payload = JSON.stringify({ title: "K Hotel · уведомления включены", body: "Так будут приходить новые заявки гостей.", tag: "test", url: "./staff.html" });
  const res = await Promise.allSettled(subs.map((s) => sendOne(db, s, payload, false)));
  return res.filter((r) => r.status === "fulfilled" && r.value).length;
}
