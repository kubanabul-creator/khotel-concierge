// Счётчик рекламы на экране гостя: показ (view), открытие карточки (open), переход на сайт (go).
// Пускаем только по личному QR номера, но сам номер никуда не пишем: в таблице ad_stats лишь день, язык и количество.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const ADS = new Set(["dingo"]), EVS = new Set(["view", "open", "go"]), LANGS = new Set(["en", "zh", "tr", "ru", "ky"]);
const PER_HOUR = 60;
const hits = new Map<string, number[]>();

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return json({ error: "bad" }, 400); }
  const { room, token, ad, ev, lang } = b || {};
  if (typeof room !== "string" || !/^[0-9A-Za-zА-Яа-я-]{1,8}$/.test(room) || typeof token !== "string" || !token || token.length > 100) return json({ error: "room" }, 403);
  if (!ADS.has(ad as string) || !EVS.has(ev as string)) return json({ error: "bad" }, 400);
  const { data, error } = await db.from("rooms").select("number").eq("number", room).eq("token", token).eq("active", true).maybeSingle();
  if (error) return json({ error: "server" }, 500);
  if (!data) return json({ error: "room" }, 403);
  if (room === "TEST") return json({ ok: true, test: true });
  const now = Date.now(), list = (hits.get(room) || []).filter((t) => now - t < 3600e3);
  if (list.length >= PER_HOUR) return json({ ok: true });
  list.push(now); hits.set(room, list);
  const { error: e2 } = await db.rpc("ad_hit", { p_ad: ad, p_ev: ev, p_lang: LANGS.has(lang as string) ? lang : "en" });
  if (e2) { console.error(e2); return json({ error: "server" }, 500); }
  return json({ ok: true });
});
