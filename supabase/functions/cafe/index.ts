// Кафе при отеле (арендатор): меню для гостя и заказ из корзины.
// Меню хранится в settings.cafe_menu (источник: supabase/data/build_cafe_menu.py).
// Заказ уходит заявкой службе «Кафе» (сотрудники кафе с этой службой получают пуш), копия — в таблицу cafe_orders
// для отчёта владельца. Цены считает сервер по меню, а не телефон гостя.
// Курсы валют — официальные, Нацбанк КР (nbkr.kg), обновляются раз в 6 часов и хранятся в settings.fx_rates.
// push.ts и rules.ts — ссылки на файлы функции concierge (при выкладке отправляются вместе с этой функцией).
import { createClient } from "npm:@supabase/supabase-js@2";
import { notifyTicket } from "./push.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const ROLE = "Кафе";
const CUR = ["KGS", "USD", "RUB", "CNY"];
const PER_HOUR = 10;
const MAX_QTY = 20;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

type Names = Record<string, string>;
type Item = { id: string; n: Names; p: number; v?: { id: string; n: Names; p: number }[]; o?: { n: Names; c: { id: string; n: Names }[] } };
type Menu = { name: Names; note?: Names; sections: { id: string; n: Names; items: Item[] }[] };

const ROOM_RE = /^[0-9A-Za-zА-Яа-я-]{1,8}$/;
async function roomOk(b: Record<string, unknown>) {
  if (typeof b.room !== "string" || !ROOM_RE.test(b.room) || typeof b.token !== "string" || !b.token) return false;
  const { data } = await db.from("rooms").select("number").eq("number", b.room).eq("token", b.token).eq("active", true).maybeSingle();
  return !!data;
}

async function menu(): Promise<Menu | null> {
  const { data } = await db.from("settings").select("value").eq("key", "cafe_menu").maybeSingle();
  try { const m = JSON.parse(data?.value || "{}"); return m.sections ? m : null; } catch { return null; }
}

// Часы работы кафе — settings.cafe_hours: {"open":"08:00","close":"22:00"} по времени Бишкека. Нет настройки — принимаем всегда.
// Закрытие после полуночи («10:00–02:00») тоже понимаем. Вне часов меню видно, заказ не принимается.
async function hours() {
  const { data } = await db.from("settings").select("value").eq("key", "cafe_hours").maybeSingle();
  let h: { open?: string; close?: string } = {};
  try { h = JSON.parse(data?.value || "{}") || {}; } catch { /* нет настройки */ }
  const re = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!re.test(h.open || "") || !re.test(h.close || "") || h.open === h.close) return { open: true as const };
  const now = new Date(Date.now() + 6 * 3600e3).toISOString().slice(11, 16);
  const on = h.open! < h.close! ? now >= h.open! && now < h.close! : now >= h.open! || now < h.close!;
  return { open: on, from: h.open!, till: h.close! };
}

// Курсы: сколько сомов за 1 единицу валюты
async function rates() {
  const { data } = await db.from("settings").select("value").eq("key", "fx_rates").maybeSingle();
  let fx: { USD?: number; RUB?: number; CNY?: number; date?: string; at?: number } = {};
  try { fx = JSON.parse(data?.value || "{}"); } catch { /* пусто */ }
  if (fx.USD && fx.at && Date.now() - fx.at < 6 * 3600e3) return fx;
  try {
    const r = await fetch("https://www.nbkr.kg/XML/daily.xml", { signal: AbortSignal.timeout(5000) });
    const xml = await r.text();
    const get = (c: string) => {
      const m = xml.match(new RegExp(`ISOCode="${c}">\\s*<Nominal>(\\d+)</Nominal>\\s*<Value>([\\d,.]+)</Value>`));
      return m ? Number(m[2].replace(",", ".")) / Number(m[1]) : undefined;
    };
    const next = { USD: get("USD"), RUB: get("RUB"), CNY: get("CNY"), date: (xml.match(/Date="([\d.]+)"/) || [])[1], at: Date.now() };
    if (next.USD && next.RUB && next.CNY) {
      await db.from("settings").update({ value: JSON.stringify(next), updated_at: new Date().toISOString() }).eq("key", "fx_rates");
      return next;
    }
  } catch (e) { console.error("fx", e); }
  return fx; // не получилось обновить — старые курсы (или пусто: тогда только сомы)
}

const fmt = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const nm = (n: Names, lang: string) => n[lang] || n.en || n.ru;

async function order(b: Record<string, unknown>) {
  const room = b.room as string, lang = String(b.lang || "en").slice(0, 2);
  const hh = await hours();
  if (!hh.open) return json({ error: "closed", hours: hh }, 409);
  const m = await menu();
  if (!m) return json({ error: "menu" }, 503);
  const all = new Map<string, Item>();
  for (const s of m.sections) for (const it of s.items) all.set(it.id, it);

  const lines: { id: string; ru: string; guest: string; variant_ru?: string; option_ru?: string; qty: number; price: number; sum: number }[] = [];
  for (const x of (Array.isArray(b.items) ? b.items : []).slice(0, 40) as Record<string, unknown>[]) {
    const it = all.get(String(x?.id || "")); if (!it) continue;
    const qty = Math.max(1, Math.min(MAX_QTY, Math.round(Number(x.q) || 1)));
    let price = it.p, vRu: string | undefined, vG = "", oRu: string | undefined, oG = "";
    if (it.v?.length) {
      const v = it.v.find((y) => y.id === x.v) || it.v[0];
      price = v.p; vRu = v.n.ru; vG = nm(v.n, lang);
    }
    if (it.o?.c?.length) {
      const o = it.o.c.find((y) => y.id === x.o) || it.o.c[0];
      oRu = o.n.ru; oG = nm(o.n, lang);
    }
    const extraRu = [vRu?.toLowerCase(), oRu ? `${it.o!.n.ru.toLowerCase()}: ${oRu.toLowerCase()}` : ""].filter(Boolean).join(", ");
    const extraG = [vG, oG].filter(Boolean).join(", ");
    lines.push({ id: it.id, ru: it.n.ru + (extraRu ? ` (${extraRu})` : ""), guest: nm(it.n, lang) + (extraG ? ` (${extraG})` : ""), variant_ru: vRu, option_ru: oRu, qty, price, sum: price * qty });
  }
  if (!lines.length) return json({ error: "empty" }, 400);

  const since = new Date(Date.now() - 3600e3).toISOString();
  const { count } = await db.from("cafe_orders").select("id", { count: "exact", head: true }).eq("room", room).gte("created_at", since);
  if ((count || 0) >= PER_HOUR) return json({ error: "busy" }, 429);

  const total = lines.reduce((s, l) => s + l.sum, 0);
  const fx = await rates();
  const currency = CUR.includes(String(b.currency)) ? String(b.currency) : "KGS";
  const rate = currency === "KGS" ? 1 : (fx as Record<string, number | undefined>)[currency];
  const totalCur = rate ? Math.round(total / rate * 100) / 100 : null;
  const note = String(b.note || "").trim().slice(0, 200);
  const curTxt = currency !== "KGS" && totalCur != null ? ` (гость видел ≈ ${totalCur} ${currency})` : "";

  const task = `Номер ${room} · Кафе: ${lines.map((l) => `${l.ru} ×${l.qty}`).join("; ")}. Итого ${fmt(total)} сом${curTxt}${note ? ` · ${note}` : ""}`;
  const { data: t, error } = await db.from("tickets").insert({
    room, lang, staff_role: ROLE, urgent: false, reason: null,
    guest_text: `🍽 ${lines.map((l) => `${l.guest} ×${l.qty}`).join(", ")}${note ? ` (${note})` : ""}`,
    guest_text_ru: `Заказ в кафе: ${lines.map((l) => `${l.ru} ×${l.qty}`).join(", ")}`,
    task_ru: task,
  }).select("id,staff_role").single();
  if (error || !t) { console.error(error); return json({ error: "ticket" }, 500); }

  await db.from("cafe_orders").insert({
    room, lang, items: lines.map(({ guest: _g, ...l }) => l), total_kgs: total, currency, rate: rate ?? null, total_cur: totalCur, note: note || null, ticket_id: t.id,
  });
  await db.from("conversation_log").insert({ room, lang, guest_text: `[Кафе] ${lines.map((l) => `${l.ru} ×${l.qty}`).join(", ")}`, verdict: "ok: заказ в кафе", reply: "", ticket_id: t.id, model: null, ms: 0 });
  const p = notifyTicket(db, { id: t.id, room, staff_role: t.staff_role || ROLE, task_ru: task, urgent: false });
  // deno-lint-ignore no-explicit-any
  const rt = (globalThis as any).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p); else await p;
  return json({ ok: true, ticket: t.id, total_kgs: total, currency, total_cur: totalCur, lines: lines.map((l) => ({ name: l.guest, qty: l.qty, sum: l.sum })) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  try {
    if (!(await roomOk(b))) return json({ error: "room" }, 403);
    if (b.action === "menu") {
      const [m, fx, hh] = await Promise.all([menu(), rates(), hours()]);
      // hours: { open: true } — принимаем заказы; { open: false, from, till } — закрыто, откроется в from
      return json({ menu: m, fx: fx.USD ? { USD: fx.USD, RUB: fx.RUB, CNY: fx.CNY, date: fx.date } : null, hours: hh });
    }
    if (b.action === "order") return await order(b);
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
