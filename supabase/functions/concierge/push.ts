// Пуш-уведомления сотрудникам на телефон (Web Push) через стандартную библиотеку web-push.
// Ключи VAPID хранятся в settings.vapid_jwk (созданы раньше; сотрудникам не видны).
import webpush from "npm:web-push@3.6.7";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { STAFF } from "./rules.ts";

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

// deno-lint-ignore no-explicit-any
async function sendOne(db: SupabaseClient, row: { endpoint: string; sub: any }, payload: string, urgent: boolean) {
  try {
    const r = await webpush.sendNotification(row.sub, payload, { TTL: 3600, urgency: urgent ? "high" : "normal" });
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

// Новая заявка: уведомляем службу заявки, администраторов (ресепшн координирует всё) и тех, кто видит всё.
// Срочное — всем.
export async function notifyTicket(db: SupabaseClient, t: { id: number; room: string; staff_role: string; task_ru: string; urgent: boolean }) {
  try {
    await init(db);
    const { data: staff } = await db.from("staff").select("login,role").eq("active", true);
    const logins = (staff || [])
      .filter((s) => t.urgent || s.role === "all" || s.role === "front" || s.role === t.staff_role)
      .map((s) => s.login);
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
