// Живой голос консьержа: текст ответа → звук через ElevenLabs.
// Секрет ELEVENLABS_API_KEY задаётся в Supabase → Edge Functions → Secrets (в код и репозиторий не кладём).
// Голос выбирается в таблице settings, ключ tts_voice (voice_id ElevenLabs). Без ключа функция отвечает 503,
// и страница гостя говорит встроенным голосом телефона, как раньше.
// Одинаковые фразы озвучиваются один раз: звук хранится в закрытом хранилище tts-cache.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KEY = Deno.env.get("ELEVENLABS_API_KEY");
const MODEL = Deno.env.get("ELEVENLABS_MODEL") || "eleven_v4_turbo";
const DEFAULT_VOICE = "EXAVITQu4vr4xnSDxMaL"; // Sarah: спокойный женский голос из стандартной библиотеки
const MAX_CHARS = 700;
const PER_HOUR = 80; // озвучек на номер в час (защита ключа от злоупотреблений)
const LANGS = new Set(["en", "ru", "zh", "tr", "ky", "de", "fr", "kk", "uz", "ar", "ko", "ja", "es", "it"]);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const fail = (error: string, status: number) =>
  new Response(JSON.stringify({ error }), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const audio = (buf: ArrayBuffer | Uint8Array, cached: boolean) =>
  new Response(buf, { headers: { ...CORS, "Content-Type": "audio/mpeg", "Cache-Control": "private, max-age=86400", "X-TTS-Cache": cached ? "hit" : "miss" } });

const ROOM_RE = /^[0-9A-Za-zА-Яа-я-]{1,8}$/;
const hits = new Map<string, number[]>();
function limited(room: string) {
  const now = Date.now(), list = (hits.get(room) || []).filter(t => now - t < 3600e3);
  list.push(now); hits.set(room, list);
  return list.length > PER_HOUR;
}

async function sha(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join("");
}

async function synth(voice: string, text: string, lang: string | null) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_64`;
  const go = (withLang: boolean) => fetch(url, {
    method: "POST",
    headers: { "xi-api-key": KEY!, "Content-Type": "application/json", Accept: "audio/mpeg" },
    body: JSON.stringify({ text, model_id: MODEL, ...(withLang && lang ? { language_code: lang } : {}) }),
  });
  let r = await go(true);
  if (r.status === 400 && lang) r = await go(false); // модель не знает код языка — пусть определит сама
  return r;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return fail("method", 405);
  if (!KEY) return fail("tts_off", 503);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return fail("bad_json", 400); }

  const room = b.room, token = b.token;
  if (typeof room !== "string" || !ROOM_RE.test(room) || typeof token !== "string" || !token) return fail("room", 403);
  const { data: ok } = await db.from("rooms").select("number").eq("number", room).eq("token", token).eq("active", true).maybeSingle();
  if (!ok) return fail("room", 403);

  const text = typeof b.text === "string" ? b.text.replace(/\s+/g, " ").trim().slice(0, MAX_CHARS) : "";
  if (!text) return fail("empty", 400);
  const lang = typeof b.lang === "string" && LANGS.has(b.lang.slice(0, 2)) ? b.lang.slice(0, 2) : null;

  const { data: v } = await db.from("settings").select("value").eq("key", "tts_voice").maybeSingle();
  const voice = v && /^[A-Za-z0-9]{10,40}$/.test(v.value) ? v.value : DEFAULT_VOICE;

  const path = `${voice}/${await sha(MODEL + "|" + (lang || "") + "|" + text)}.mp3`;
  const { data: hit } = await db.storage.from("tts-cache").download(path);
  if (hit) return audio(await hit.arrayBuffer(), true);

  if (limited(room)) return fail("rate", 429);
  const r = await synth(voice, text, lang);
  if (!r.ok) {
    console.error("elevenlabs", r.status, (await r.text()).slice(0, 300));
    return fail("tts_upstream", 502);
  }
  const buf = new Uint8Array(await r.arrayBuffer());
  const save = db.storage.from("tts-cache").upload(path, buf, { contentType: "audio/mpeg", upsert: true }).catch(() => {});
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil?.(save);
  return audio(buf, false);
});
