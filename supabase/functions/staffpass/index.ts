// Пароли сотрудников для владельца (колонка «Пароль» во вкладке «Сотрудники») и смена одноразового пароля:
// пока у сотрудника стоит staff.must_change_pass, панель требует придумать свой (действие change).
// Supabase Auth хранит только хеш, прочитать из него пароль нельзя, поэтому копию держим в таблице staff_pass
// зашифрованной. Ключ шифрования выводится из служебного ключа проекта и в базе не лежит. Таблица закрыта
// от всех, кроме этой функции; пароли владельцев не сохраняются. Если пароль сменили другим путём,
// триггер базы staff_pass_forget стирает копию, чтобы панель не показывала старый.
import { createClient } from "npm:@supabase/supabase-js@2";

const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const URL_ = Deno.env.get("SUPABASE_URL")!;
const db = createClient(URL_, SERVICE_KEY);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const bytes = (s: string) => new TextEncoder().encode(s);
const keyReady = crypto.subtle.digest("SHA-256", bytes("khotel-staff-pass:" + SERVICE_KEY))
  .then((raw) => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]));

// user_id подмешивается в шифр: строку одного сотрудника нельзя подставить другому
async function seal(userId: string, password: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bytes(userId) }, await keyReady, bytes(password)));
  return btoa(String.fromCharCode(...iv, ...ct));
}
async function unseal(userId: string, sealed: string) {
  try {
    const raw = Uint8Array.from(atob(sealed), (c) => c.charCodeAt(0));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12), additionalData: bytes(userId) }, await keyReady, raw.slice(12));
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

// Вошедший действующий сотрудник
async function caller(req: Request) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await db.auth.getUser(jwt);
  if (!data?.user) return null;
  const { data: st } = await db.from("staff").select("user_id,owner,active,must_change_pass").eq("user_id", data.user.id).maybeSingle();
  return st && st.active ? { ...st, email: data.user.email || "" } : null;
}

async function remember(userId: string, password: string) {
  const { error } = await db.from("staff_pass")
    .upsert({ user_id: userId, sealed: await seal(userId, password), updated_at: new Date().toISOString() });
  if (error) throw error;
}

// Сотрудник меняет свой одноразовый пароль. Больше этим действием ничего сменить нельзя.
async function change(me: NonNullable<Awaited<ReturnType<typeof caller>>>, password: string) {
  if (me.owner || !me.must_change_pass) return json({ error: "Пароль уже задан. Войдите заново.", code: "done" }, 409);
  if (password.length < 8) return json({ error: "Пароль: не короче 8 символов" }, 400);
  // Свой пароль не должен совпадать с выданным: пробуем войти с ним отдельным клиентом, чтобы не трогать служебный
  const probe = createClient(URL_, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: same } = await probe.auth.signInWithPassword({ email: me.email, password });
  if (same?.session) {
    await probe.auth.signOut({ scope: "local" });
    return json({ error: "Придумайте другой пароль, не тот, что вам выдали" }, 400);
  }
  const { error } = await db.auth.admin.updateUserById(me.user_id, { password });
  if (error) { console.error(error.message); return json({ error: "Такой пароль не принят, придумайте другой" }, 400); }
  // пароль уже сменён: если копия для владельца не сохранится, в панели будет «не сохранён», но сотрудника это не держит
  await remember(me.user_id, password).catch((e) => console.error(e));
  const { error: e2 } = await db.from("staff").update({ must_change_pass: false }).eq("user_id", me.user_id);
  if (e2) throw e2;
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  try {
    const me = await caller(req);
    if (!me) return json({ error: "Только владелец" }, 403);
    const body = await req.json().catch(() => ({}));
    if (body.action === "change") return await change(me, String(body.password || "").trim());
    if (!me.owner) return json({ error: "Только владелец" }, 403);

    if (body.action === "list") {
      const [staff, kept] = await Promise.all([
        db.from("staff").select("login,user_id,must_change_pass").eq("owner", false),
        db.from("staff_pass").select("user_id,sealed"),
      ]);
      if (staff.error || kept.error) throw staff.error || kept.error;
      const sealedBy = new Map((kept.data || []).map((r) => [r.user_id, r.sealed]));
      const passwords: Record<string, string> = {};
      for (const s of staff.data || []) {
        const sealed = sealedBy.get(s.user_id);
        const password = sealed ? await unseal(s.user_id, sealed) : null;
        if (password) passwords[s.login] = password;
      }
      // temp — кто ещё не задал свой пароль
      return json({ passwords, temp: (staff.data || []).filter((s) => s.must_change_pass).map((s) => s.login) });
    }

    // Задать пароль сотруднику и запомнить его: одно действие, поэтому сохранённое всегда совпадает с настоящим
    if (body.action === "set") {
      const login = String(body.login || "").trim().toLowerCase(), password = String(body.password || "").trim();
      if (password.length < 8) return json({ error: "Пароль: не короче 8 символов" }, 400);
      const { data: st } = await db.from("staff").select("user_id,owner").eq("login", login).maybeSingle();
      if (!st?.user_id) return json({ error: "Нет такого сотрудника" }, 404);
      if (st.owner) return json({ error: "Пароли владельцев не сохраняются" }, 400);
      const { error } = await db.auth.admin.updateUserById(st.user_id, { password });
      if (error) return json({ error: error.message }, 400);
      await remember(st.user_id, password);
      return json({ ok: true });
    }
    return json({ error: "action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: "server" }, 500);
  }
});
