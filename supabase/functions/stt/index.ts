// Распознавание речи гостя и сотрудника (раздел «Поручения», по входу в панель): запись с микрофона телефона → текст через ElevenLabs Scribe.
// Нужна потому, что встроенная диктовка браузера не работает в приложении «на экране Домой» на iPhone
// и не знает кыргызского. Ключ тот же — ELEVENLABS_API_KEY в Supabase → Edge Functions → Secrets
// (у ключа должен быть доступ Speech to Text). Язык определяется сам: гость может говорить на любом.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KEY = Deno.env.get("ELEVENLABS_API_KEY");
const MODEL = Deno.env.get("ELEVENLABS_STT_MODEL") || "scribe_v2";
const MAX_BYTES = 6 * 1024 * 1024; // ~ 2–3 минуты речи
const PER_HOUR = 60;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } });

const ROOM_RE = /^[0-9A-Za-zА-Яа-я-]{1,8}$/;
const hits = new Map<string, number[]>();
function limited(room: string) {
  const now = Date.now(), list = (hits.get(room) || []).filter(t => now - t < 3600e3);
  list.push(now); hits.set(room, list);
  return list.length > PER_HOUR;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!KEY) return json({ error: "stt_off" }, 503);
  let fd: FormData;
  try { fd = await req.formData(); } catch { return json({ error: "bad_form" }, 400); }
  const room = fd.get("room"), token = fd.get("token"), file = fd.get("file");
  // без номера — сотрудник панели: пускаем по его входу
  const jwt = room === null ? (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "") : "";
  if (jwt) {
    const { data: u } = await db.auth.getUser(jwt);
    const { data: st } = u?.user ? await db.from("staff").select("login").eq("user_id", u.user.id).eq("active", true).maybeSingle() : { data: null };
    if (!st) return json({ error: "staff" }, 403);
    if (limited("staff:" + st.login)) return json({ error: "rate" }, 429);
  } else if (typeof room !== "string" || !ROOM_RE.test(room) || typeof token !== "string" || !token) return json({ error: "room" }, 403);
  if (!(file instanceof File) || !file.size) return json({ error: "empty" }, 400);
  if (file.size > MAX_BYTES) return json({ error: "too_long" }, 413);
  if (!jwt) {
    const { data: ok } = await db.from("rooms").select("number").eq("number", room as string).eq("token", token as string).eq("active", true).maybeSingle();
    if (!ok) return json({ error: "room" }, 403);
    if (limited(room as string)) return json({ error: "rate" }, 429);
  }

  const t0 = Date.now();
  const out = new FormData();
  out.append("model_id", MODEL);
  out.append("file", file, file.name || "speech");
  out.append("tag_audio_events", "false");
  // Кыргызский без подсказки путается с турецким и казахским: если гость выбрал KG, подсказываем язык
  const ui = fd.get("lang");
  if (ui === "ky") out.append("language_code", "kir");
  const r = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": KEY }, body: out });
  if (!r.ok) {
    const err = (await r.text()).slice(0, 300);
    console.error("elevenlabs stt", r.status, err);
    // 401/403 — у ключа нет доступа Speech to Text
    return json({ error: r.status === 401 || r.status === 403 ? "stt_forbidden" : "stt_upstream" }, 502);
  }
  const d = await r.json();
  return json({ text: String(d.text || "").trim(), lang: d.language_code || null, ms: Date.now() - t0 });
});
