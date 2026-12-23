// Учётные записи сотрудников: логин и пароль выдаёт владелец, почта не нужна.
// В Supabase Auth логин хранится как служебный адрес login@staff.khotel.internal (писем туда не бывает).
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { NO_STAFF, roleOk } from "./rules.ts";
import { notifyTicket, pushInfo } from "./push.ts";
const MERGED = "Прачечная входит в хаускипинг: выберите «Горничная» или «Старшая горничная»";

export const STAFF_DOMAIN = "staff.khotel.internal";
const LOGIN_RE = /^[a-z0-9._-]{3,32}$/;
const emailOf = (login: string) => `${login}@${STAFF_DOMAIN}`;

type J = (body: unknown, status?: number) => Response;

// «_» и «%» в ilike означают любые символы: экранируем, чтобы находился ровно этот адрес
export const likeExact = (s: string) => s.replace(/[\\%_]/g, "\\$&");

async function caller(db: SupabaseClient, req: Request) {
  const jwt = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await db.auth.getUser(jwt);
  const email = data?.user?.email?.toLowerCase();
  if (!email) return null;
  const { data: st } = await db.from("staff").select("name,login,owner,active").ilike("email", likeExact(email)).maybeSingle();
  return st && st.active ? st : null;
}

function checkNew(login: string, password: string, name: string, role: string) {
  if (!LOGIN_RE.test(login)) return "Логин: 3–32 символа, латинские буквы, цифры, точка, дефис, подчёркивание";
  if (password.length < 8) return "Пароль: не короче 8 символов";
  if (!name) return "Укажите имя";
  return null;
}

// Первый вход: владелец создаёт свою учётную запись по одноразовому коду
async function setupOwner(db: SupabaseClient, body: Record<string, unknown>, json: J) {
  const { data: code } = await db.from("settings").select("value").eq("key", "setup_code").maybeSingle();
  if (!code || String(body.code || "").trim().toUpperCase() !== code.value) return json({ error: "Неверный код" }, 403);
  const login = String(body.login || "").trim().toLowerCase(), password = String(body.password || ""), name = String(body.name || "").trim();
  const bad = checkNew(login, password, name, "all");
  if (bad) return json({ error: bad }, 400);
  // Логин уже есть: код владельца восстанавливает доступ (новый пароль), но только к учётной записи владельца
  const { data: ex } = await db.from("staff").select("login,user_id,owner").eq("login", login).maybeSingle();
  if (ex) {
    if (!ex.owner || !ex.user_id) return json({ error: "Этот логин уже занят сотрудником. Выберите другой." }, 400);
    const { error: e1 } = await db.auth.admin.updateUserById(ex.user_id, { password, ban_duration: "none" });
    if (e1) return json({ error: e1.message }, 400);
    await db.from("staff").update({ active: true }).eq("login", login);
    await db.from("settings").delete().eq("key", "setup_code");
    return json({ ok: true, email: emailOf(login), reset: true });
  }
  const { data: u, error } = await db.auth.admin.createUser({ email: emailOf(login), password, email_confirm: true });
  if (error) return json({ error: /already been registered/i.test(error.message) ? "Этот логин уже занят. Выберите другой." : error.message }, 400);
  await db.from("staff").insert({ email: emailOf(login), login, name, role: "all", owner: true, user_id: u.user.id });
  await db.from("settings").delete().eq("key", "setup_code");
  return json({ ok: true, email: emailOf(login) });
}

export async function admin(db: SupabaseClient, req: Request, body: Record<string, unknown>, json: J) {
  if (body.action === "setup_owner") return setupOwner(db, body, json);
  const me = await caller(db, req);
  if (!me?.owner) return json({ error: "Только владелец" }, 403);

  if (body.action === "users_list") {
    const { data } = await db.from("staff").select("login,name,role,owner,active,created_at,user_id,rest_until").order("created_at");
    // когда сотрудник последний раз входил и включены ли у него уведомления: без этого владелец не видит,
    // до кого заявки на самом деле доходят
    const signin: Record<string, string | null> = {};
    try {
      const { data: au } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
      for (const u of au?.users || []) signin[u.id] = u.last_sign_in_at || null;
    } catch (e) { console.error("listUsers", e); }
    const push = await pushInfo(db);
    return json({ users: (data || []).map(({ user_id, ...u }) => ({ ...u, last_in: (user_id && signin[user_id]) || null, push: push[u.login] || null })) });
  }

  if (body.action === "user_create") {
    // пробел в конце пароля с телефона не виден, а войти потом не даёт: обрезаем
    const login = String(body.login || "").trim().toLowerCase(), password = String(body.password || "").trim();
    const name = String(body.name || "").trim(), role = String(body.role || "all");
    const bad = checkNew(login, password, name, role);
    if (bad) return json({ error: bad }, 400);
    if (NO_STAFF.includes(role)) return json({ error: MERGED }, 400);
    if (role !== "all" && !(await roleOk(db, role))) return json({ error: "Неизвестная служба" }, 400);
    const { data: exists } = await db.from("staff").select("login").eq("login", login).maybeSingle();
    if (exists) return json({ error: "Такой логин уже есть" }, 400);
    // чужая личная настройка, оставшаяся на этом логине, новому сотруднику не достаётся
    await db.from("role_access").delete().eq("role", `user:${login}`);
    const { data: u, error } = await db.auth.admin.createUser({ email: emailOf(login), password, email_confirm: true });
    if (error) return json({ error: error.message }, 400);
    const { error: e2 } = await db.from("staff").insert({ email: emailOf(login), login, name, role, owner: !!body.owner, user_id: u.user.id });
    if (e2) return json({ error: e2.message }, 400);
    return json({ ok: true });
  }

  // Владелец создаёт сразу несколько сотрудников из подготовленного списка: пароль один на всех, его вводит сам владелец.
  // Уже существующие логины пропускаются; созданные убираются из подготовленного списка (settings.staff_import).
  if (body.action === "users_bulk") {
    const password = String(body.password || "").trim();
    if (password.length < 8) return json({ error: "Пароль: не короче 8 символов" }, 400);
    const list = (Array.isArray(body.users) ? body.users : []).slice(0, 60) as Record<string, unknown>[];
    const created: string[] = [], failed: { login: string; error: string }[] = [];
    for (const x of list) {
      const login = String(x?.login || "").trim().toLowerCase(), name = String(x?.name || "").trim(), role = String(x?.role || "");
      const bad = checkNew(login, password, name, role);
      if (bad) { failed.push({ login: login || name, error: bad }); continue; }
      if (NO_STAFF.includes(role)) { failed.push({ login, error: MERGED }); continue; }
      if (role !== "all" && !(await roleOk(db, role))) { failed.push({ login, error: "Неизвестная служба" }); continue; }
      const { data: exists } = await db.from("staff").select("login").eq("login", login).maybeSingle();
      if (exists) { failed.push({ login, error: "Такой логин уже есть" }); continue; }
      await db.from("role_access").delete().eq("role", `user:${login}`);
      const { data: u, error } = await db.auth.admin.createUser({ email: emailOf(login), password, email_confirm: true });
      if (error || !u?.user) { failed.push({ login, error: error?.message || "не создан" }); continue; }
      const { error: e2 } = await db.from("staff").insert({ email: emailOf(login), login, name, role, owner: false, user_id: u.user.id });
      if (e2) { failed.push({ login, error: e2.message }); continue; }
      created.push(login);
    }
    if (created.length) {
      const { data: imp } = await db.from("settings").select("value").eq("key", "staff_import").maybeSingle();
      try {
        const rest = (JSON.parse(imp?.value || "[]") as { login?: string }[]).filter((r) => !created.includes(String(r.login || "").toLowerCase()));
        await db.from("settings").update({ value: JSON.stringify(rest), updated_at: new Date().toISOString() }).eq("key", "staff_import");
      } catch { /* список не разобрался — оставляем как есть */ }
    }
    return json({ ok: true, created, failed });
  }

  if (body.action === "user_update") {
    const login = String(body.login || "").trim().toLowerCase();
    const { data: st } = await db.from("staff").select("login,user_id,owner,name,role").eq("login", login).maybeSingle();
    if (!st?.user_id) return json({ error: "Нет такого сотрудника" }, 404);
    // Заявки, которые сотрудник принял и не закрыл: при отключении возвращаем их в «Новые» сами (иначе они висят «в работе»
    // на человеке, которого нет, и никому не напоминаются); при переводе в другую службу — по решению владельца (release: true).
    const inWork = () => db.from("tickets").select("id,room,staff_role,task_ru,urgent").eq("status", "accepted").eq("accepted_by", st.name).eq("demo", false);
    const release = async () => {
      const { data } = await db.from("tickets").update({ status: "new", accepted_by: null, accepted_at: null, work_level: 0, nag_at: null })
        .eq("status", "accepted").eq("accepted_by", st.name).eq("demo", false).select("id,room,staff_role,task_ru,urgent");
      for (const t of data || []) await notifyTicket(db, t, "Снова ждёт");
      return (data || []).length;
    };
    if (body.release === true) return json({ ok: true, released: await release() });
    const patch: Record<string, unknown> = {};
    if (typeof body.name === "string") { if (!body.name.trim()) return json({ error: "Укажите имя" }, 400); patch.name = body.name.trim(); }
    if (typeof body.owner === "boolean" && body.owner !== st.owner) {
      if (!body.owner && login === me.login) return json({ error: "Нельзя снять права владельца с самого себя" }, 400);
      patch.owner = body.owner;
    }
    if (typeof body.role === "string") { if (NO_STAFF.includes(body.role)) return json({ error: MERGED }, 400); if (body.role !== "all" && !(await roleOk(db, body.role))) return json({ error: "Неизвестная служба" }, 400); patch.role = body.role; }
    let newLogin = login;
    if (typeof body.new_login === "string" && body.new_login.trim().toLowerCase() !== login) {
      newLogin = body.new_login.trim().toLowerCase();
      if (!LOGIN_RE.test(newLogin)) return json({ error: "Логин: 3–32 символа, латинские буквы, цифры, точка, дефис, подчёркивание" }, 400);
      const { data: taken } = await db.from("staff").select("login").eq("login", newLogin).maybeSingle();
      if (taken) return json({ error: "Такой логин уже есть" }, 400);
    }
    const password = typeof body.password === "string" ? body.password.trim() : "";
    if (body.password && password.length < 8) return json({ error: "Пароль: не короче 8 символов" }, 400);
    if (newLogin !== login) {
      const { error } = await db.auth.admin.updateUserById(st.user_id, { email: emailOf(newLogin), email_confirm: true });
      if (error) return json({ error: /already been registered/i.test(error.message) ? "Такой логин уже есть" : error.message }, 400);
      patch.login = newLogin; patch.email = emailOf(newLogin);
    }
    if (typeof body.active === "boolean") {
      if (!body.active && login === me.login) return json({ error: "Нельзя отключить самого себя" }, 400);
      patch.active = body.active;
      await db.auth.admin.updateUserById(st.user_id, { ban_duration: body.active ? "none" : "876000h" });
    }
    if (password) {
      const { error } = await db.auth.admin.updateUserById(st.user_id, { password });
      if (error) return json({ error: error.message }, 400);
    }
    if (Object.keys(patch).length) {
      const { error } = await db.from("staff").update(patch).eq("login", login);
      if (error) return json({ error: error.message }, 400);
    }
    if (newLogin !== login) {
      // со сменой логина за сотрудником остаются своя настройка доступов, устройства с уведомлениями и заявки в «Аналитике»
      await db.from("role_access").delete().eq("role", `user:${newLogin}`);
      await db.from("role_access").update({ role: `user:${newLogin}` }).eq("role", `user:${login}`);
      await db.from("push_subscriptions").update({ login: newLogin }).eq("login", login);
      await db.from("tickets").update({ first_accepted_login: newLogin }).eq("first_accepted_login", login);
    }
    let released = 0, inwork = 0;
    if (body.active === false) released = await release();
    else if (patch.role && patch.role !== st.role) inwork = ((await inWork()).data || []).length;
    return json({ ok: true, login: newLogin, self: login === me.login, released, inwork });
  }
  return json({ error: "action" }, 400);
}
