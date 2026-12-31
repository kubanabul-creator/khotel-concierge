// Сводка номеров из «Кассы» → доска «Номера» консьержа.
// Источник: Google-таблица «Сводка» ресепшна → загрузчик «Кассы» (раз в час) → rooms_daily в проекте «Кассы».
// Консьерж читает только сегодняшние строки через функцию concierge_rooms_today(секрет) в проекте «Кассы».
// Секрет — settings.kassa_link_secret. Вызов — pg_cron каждые 10 минут с settings.hook_secret в теле.
// Правила раздела «Номера» (согласованы с ним):
//  - Занят / Выезд (гость ещё в номере в день выезда) → если occupied = false: occupied=true, событие 'checkin';
//  - Свободен → если occupied = true: occupied=false, hk='dirty', событие 'checkout' (пуш горничным), отписка гостевых пушей;
//    номер, убранный в день выезда, не становится снова «Грязным»: hk='inspected' («Готов к заселению»), идущая уборка не прерывается;
//  - Ремонт → hk='ooo', событие 'status'; «Ремонт» убран из сводки → назад в продажу только то, что сняла сама сводка;
//    «Вернуть в продажу» вручную действует, пока строка сводки по номеру не изменится;
// Сводка не читается дольше 30 минут — днём один раз пишем в «Ленту смены» (settings.rooms_sync_fail).
//  - номер, которого нет в rooms, пропускаем; TEST не трогаем.
// Ручная отметка ресепшна или старшей горничной («заселился», «выехал») важнее сводки, пока сама сводка по этому номеру
// не изменилась после отметки: у каждой строки храним «подпись» (занят/свободен + гость + дата заезда) и время её
// последней смены (room_today.sig, sig_at). Смена дня листа и пересчёт «Занят → Выезд» подпись не меняют.
// «Гость продлил» (room_state.ext_on, ext_to) держит номер занятым до названной даты, даже если в сводке он уже свободен.
// Строки room_today переписываем, только когда в них что-то изменилось: открытые карточки номеров не дёргаются каждые 10 минут.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KASSA_URL = "https://uahuayvbykjiwllmvqsk.supabase.co";
const KASSA_KEY = "sb_publishable_OC9n5sstiYExQzjjaKs86g_rYrlmu0D"; // публичный ключ «Кассы», сам по себе доступа не даёт
const BY = "Сводка";
// отметки о генеральной тоже пишутся событием «статус»: это не уборка и не снятие с продажи
const DEEP = ["нужна генеральная уборка", "генеральная уборка снята"];
// время по Бишкеку (UTC+6, часы там не переводят): «ГГГГ-ММ-ДДTЧЧ:ММ…»
const bishkek = (t: number) => new Date(t + 6 * 3600e3).toISOString();
const hhmm = (t: number) => bishkek(t).slice(11, 16);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

type Row = {
  date: string; room: string; status: string | null; guest: string | null; check_in: string | null; check_out: string | null;
  pax: number | null; breakfast: boolean | null; note: string | null; arr_guest: string | null; arr_in: string | null;
  arr_out: string | null; arr_pax: number | null; loaded_at: string | null;
};

async function sync(secret: string) {
  const r = await fetch(`${KASSA_URL}/rest/v1/rpc/concierge_rooms_today`, {
    method: "POST",
    headers: { apikey: KASSA_KEY, Authorization: `Bearer ${KASSA_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ p_secret: secret }),
  });
  const rows: Row[] = await r.json().catch(() => []);
  if (!r.ok || !Array.isArray(rows)) throw new Error(`Касса ${r.status}: ${JSON.stringify(rows).slice(0, 200)}`);
  if (!rows.length) return { rows: 0, log: ["Касса вернула пусто: неверный секрет или нет листа на сегодня"] };

  const log: string[] = [];
  const known = new Set(((await db.from("rooms").select("number")).data || []).map((x) => x.number));
  const { data: states } = await db.from("room_state").select("room,occupied,hk,ext_on,ext_to");
  const st = Object.fromEntries((states || []).map((s) => [s.room, s]));
  const mine = rows.filter((x) => known.has(x.room) && x.room !== "TEST");
  for (const x of rows) if (!known.has(x.room)) log.push(`номер ${x.room} не найден в rooms`);

  // В сводке иногда пишут только число («15»), и таблица превращает его в 15.01.1900.
  // Такое число считаем днём месяца листа; если вышло раньше заезда — днём следующего месяца.
  const fixDate = (v: string | null, sheet: string, after: string | null) => {
    if (!v || Number(v.slice(0, 4)) >= 2000) return v;
    // 1900-01-15 — это «15»: берём день из даты-заглушки, только если она в январе 1900
    if (!v.startsWith("1900-01-")) return null;
    const serial = Number(v.slice(8, 10));
    const [y, m] = sheet.split("-").map(Number);
    let d = new Date(Date.UTC(y, m - 1, serial));
    if (after && d.toISOString().slice(0, 10) < after) d = new Date(Date.UTC(y, m, serial));
    return d.toISOString().slice(0, 10);
  };
  for (const x of mine) {
    x.check_in = fixDate(x.check_in, x.date, null);
    x.check_out = fixDate(x.check_out, x.date, x.check_in);
    x.arr_in = fixDate(x.arr_in, x.date, null);
    x.arr_out = fixDate(x.arr_out, x.date, x.arr_in);
    // «Касса» ставит «Выезд», если дата выезда не позже дня листа; после исправления даты пересчитываем
    if (x.status === "Выезд" && x.check_out && x.check_out > x.date && !/[сc]\s*\/\s*[оo]/i.test(x.note || "")) x.status = "Занят";
  }
  const now = new Date().toISOString();
  // Подпись строки: что сводка говорит о занятости номера. «Занят» и «Выезд» — одно и то же (гость ещё в номере),
  // дата листа и дата выезда в подпись не входят: иначе полночь или продление выглядели бы как новая запись ресепшна.
  const norm = (v: string | null) => (v || "").trim().toLowerCase();
  const sigOf = (x: Row) => { const s = norm(x.status); return `${s === "занят" || s === "выезд" ? "occ" : s}|${norm(x.guest)}|${x.check_in || ""}`; };
  const { data: prev } = await db.from("room_today").select("*");
  const old = Object.fromEntries((prev || []).map((p) => [p.room, p]));
  const sigAt: Record<string, string> = {};
  const changed: Record<string, unknown>[] = [];
  for (const x of mine) {
    const o = old[x.room], sig = sigOf(x);
    // подписи ещё не было (первый запуск после обновления) — считаем её давней: ручные отметки остаются в силе
    const at = o && o.sig === sig && o.sig_at ? o.sig_at : o && !o.sig ? "2000-01-01T00:00:00+00:00" : now;
    sigAt[x.room] = at;
    const row = { ...x, sig, sig_at: at } as Record<string, unknown>;
    // время сравниваем как момент, а не как строку: «Касса» и база пишут его в разном виде
    const eq = (k: string) => k === "sig_at" || k === "loaded_at"
      ? new Date(String(row[k] ?? 0)).getTime() === new Date(String(o[k] ?? 0)).getTime() : String(row[k] ?? "") === String(o[k] ?? "");
    const same = o && Object.keys(row).every(eq);
    if (!same) changed.push({ ...row, synced_at: now });
  }
  if (changed.length) {
    const { error } = await db.from("room_today").upsert(changed, { onConflict: "room" });
    if (error) throw new Error("room_today: " + error.message);
  }

  // Последняя ручная отметка «заселился / выехал» по каждому номеру (за 14 дней)
  const { data: manual } = await db.from("room_events").select("room,created_at").in("kind", ["checkin", "checkout"])
    .not("by_login", "in", "(svodka,exely)").gte("created_at", new Date(Date.now() - 14 * 86400e3).toISOString())
    .order("created_at", { ascending: false }).limit(2000);
  const manualAt: Record<string, number> = {};
  for (const e of manual || []) if (e.room && !manualAt[e.room]) manualAt[e.room] = new Date(e.created_at).getTime();
  const today = bishkek(Date.now()).slice(0, 10);

  // Кто последним снимал номер с продажи или возвращал. Спрашиваем только там, где сводка и доска спорят о ремонте
  const dispute = mine.filter((x) => st[x.room] && (norm(x.status) === "ремонт") !== (st[x.room].hk === "ooo")).map((x) => x.room);
  const sale: Record<string, { back: boolean; by: string; at: number }> = {};
  let saleFail = false;
  if (dispute.length) {
    const { data, error } = await db.from("room_events").select("room,hk,text,by_login,created_at").eq("kind", "status").in("room", dispute)
      .order("created_at", { ascending: false }).limit(500);
    saleFail = !!error;
    for (const e of data || []) {
      if (sale[e.room]) continue;
      const back = e.hk === "dirty" && String(e.text || "").startsWith("вернули в продажу");
      // старые записи сводки о ремонте писались без статуса
      const off = e.hk === "ooo" ? !DEEP.includes(e.text) : !e.hk && e.by_login === "svodka";
      if (back || off) sale[e.room] = { back, by: e.by_login, at: new Date(e.created_at).getTime() };
    }
  }
  // Последнее «Убрано» по номерам, которые сводка сейчас освободит
  const leaving = mine.filter((x) => st[x.room]?.occupied && norm(x.status) === "свободен").map((x) => x.room);
  const cleanedAt: Record<string, number> = {};
  if (leaving.length) {
    const { data } = await db.from("room_events").select("room,kind,hk,text,created_at").in("kind", ["status", "note"]).in("room", leaving)
      .gte("created_at", new Date(Date.now() - 48 * 3600e3).toISOString()).order("created_at", { ascending: false }).limit(500);
    // «Убрано», которое нажали по ошибке и отменили, уборкой не считается
    for (const e of (data || []).reverse()) {
      if (e.kind === "note") { if (String(e.text || "").startsWith("Отмена: «Убрано»")) delete cleanedAt[e.room]; }
      else if (e.hk === "cleaned" && !DEEP.includes(e.text)) cleanedAt[e.room] = new Date(e.created_at).getTime();
    }
  }

  for (const x of mine) {
    const s = st[x.room];
    if (!s) { log.push(`нет номера ${x.room} в room_state`); continue; }
    const status = norm(x.status);
    const v = sale[x.room];
    // «Ремонт» из сводки убрали: возвращаем в продажу только то, что сама сводка и сняла
    if (status !== "ремонт" && s.hk === "ooo" && v && !v.back && v.by === "svodka") {
      const { data } = await db.from("room_state").update({ hk: "dirty", by_name: BY, updated_at: now }).eq("room", x.room).eq("hk", "ooo").select("room");
      if (data?.length) {
        await db.from("room_events").insert({ room: x.room, kind: "status", hk: "dirty", text: "вернули в продажу, нужна уборка (в сводке ресепшна ремонт снят)", by_name: BY, by_login: "svodka" });
        s.hk = "dirty";
        log.push(`${x.room}: ремонт снят`);
      }
    }
    // ручная отметка новее последней смены подписи: сводка с тех пор не менялась, значит, она отстаёт, а не знает больше
    if (status !== "ремонт" && manualAt[x.room] && manualAt[x.room] >= new Date(sigAt[x.room]).getTime()) continue;
    // «гость продлил» действует до названной даты, а без даты — в день отметки. В сам день выезда «Свободен» пропускаем,
    // только если сводка говорит так не с сегодняшнего дня (она просто не знает о продлении): запись «Свободен»,
    // появившаяся сегодня, — это настоящий выезд, его оформляем сразу.
    const freeToday = new Date(sigAt[x.room]).getTime() >= Date.parse(`${today}T00:00:00+06:00`);
    if (status === "свободен" && s.occupied && s.ext_on && (s.ext_to ? today < s.ext_to || (today === s.ext_to && !freeToday) : today <= s.ext_on)) { log.push(`${x.room}: в сводке свободен, но гость продлил`); continue; }
    // событие (а с ним уведомление и граница чата) — только когда статус действительно изменился: кнопку могли нажать только что
    if ((status === "занят" || status === "выезд") && !s.occupied) {
      const { data } = await db.from("room_state").update({ occupied: true, by_name: BY, updated_at: now }).eq("room", x.room).eq("occupied", false).select("room");
      if (!data?.length) continue;
      await db.from("room_events").insert({ room: x.room, kind: "checkin", by_name: BY, by_login: "svodka" });
      log.push(`${x.room}: занят`);
    } else if (status === "свободен" && s.occupied) {
      // день выезда берём из прежней строки сводки; убранный в этот день номер не делаем снова «Грязным», он готов к заселению
      const o = old[x.room];
      const left = o?.check_out && o.check_out >= "2000" && o.check_out <= today ? o.check_out : today; // досрочный выезд — сегодня
      const c = cleanedAt[x.room];
      const done = (s.hk === "cleaned" || s.hk === "inspected") && !!c && c >= Date.parse(`${left}T00:00:00+06:00`);
      const hk = s.hk === "cleaning" ? {} : { hk: done ? "inspected" : "dirty" };
      // отметки прежнего гостя очищаем, как при ручном выезде
      const { data } = await db.from("room_state").update({ occupied: false, ...hk, wish: null, flag: null, flag_note: null, flag_at: null, ext_on: null, ext_to: null, by_name: BY, updated_at: now })
        .eq("room", x.room).eq("occupied", true).select("room");
      if (!data?.length) continue;
      await db.from("room_events").insert({ room: x.room, kind: "checkout", text: done ? `по сводке; номер уже убран в ${hhmm(c)}` : null, by_name: BY, by_login: "svodka" });
      await db.from("guest_push_subscriptions").delete().eq("room", x.room);
      log.push(`${x.room}: выехал`);
    } else if (status === "ремонт" && s.hk !== "ooo") {
      if (saleFail) continue; // не знаем, не вернули ли номер вручную: решим в следующую сверку
      // вернули в продажу вручную после того, как сводка написала «Ремонт»: не перебиваем, пока строка не изменится
      if (v?.back && v.by !== "svodka" && v.at >= new Date(sigAt[x.room]).getTime()) { log.push(`${x.room}: в сводке ремонт, но номер вернули в продажу`); continue; }
      const { data } = await db.from("room_state").update({ hk: "ooo", by_name: BY, updated_at: now }).eq("room", x.room).neq("hk", "ooo").select("room");
      if (!data?.length) continue;
      await db.from("room_events").insert({ room: x.room, kind: "status", hk: "ooo", text: "по сводке ресепшна: ремонт", by_name: BY, by_login: "svodka" });
      log.push(`${x.room}: ремонт`);
    }
  }
  return { rows: mine.length, changed: changed.length, date: rows[0].date, loaded_at: rows[0].loaded_at, log };
}

// Сводка не читается: через 30 минут один раз пишем об этом в «Ленту смены» (уведомление уйдёт триггером ленты).
// Ночью молчим: лист нового дня появляется только в 04–08.
async function health(saved: string | undefined, good: boolean) {
  if (good) {
    if (saved) await db.from("settings").delete().eq("key", "rooms_sync_fail");
    return;
  }
  let f: { since?: string; told?: string } = {};
  try { f = JSON.parse(saved || "{}"); } catch { /* испорченное значение начинаем заново */ }
  const now = Date.now(), iso = new Date(now).toISOString();
  const save = (v: typeof f) => db.from("settings").upsert({ key: "rooms_sync_fail", value: JSON.stringify(v), updated_at: iso });
  if (!f.since) { await save({ since: iso }); return; }
  const hour = Number(hhmm(now).slice(0, 2));
  if (f.told || now - Date.parse(f.since) < 30 * 60e3 || hour < 9 || hour >= 23) return;
  const { error } = await db.from("feed").insert({
    kind: "msg", by_name: BY, by_login: "svodka",
    text: `Сводка ресепшна не обновляется с ${hhmm(Date.parse(f.since))}: заезды и выезды на доске «Номера» могут быть неверны. Ресепшн, проверьте лист «Сводка» на сегодня.`,
  });
  if (error) console.error("feed", error.message);
  else await save({ ...f, told: iso });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch { /* пусто */ }
  const { data } = await db.from("settings").select("key,value").in("key", ["hook_secret", "kassa_link_secret", "rooms_sync_fail"]);
  const s = Object.fromEntries((data || []).map((x) => [x.key, x.value]));
  if (!s.hook_secret || body.secret !== s.hook_secret) return json({ error: "forbidden" }, 403);
  if (!s.kassa_link_secret) return json({ error: "нет settings.kassa_link_secret" }, 500);
  try {
    const res = await sync(s.kassa_link_secret);
    await health(s.rooms_sync_fail, res.rows > 0); // пусто — тоже сбой: листа на сегодня нет или секрет неверен
    return json({ ok: true, ...res });
  } catch (e) {
    console.error(e);
    await health(s.rooms_sync_fail, false);
    return json({ error: String((e as Error).message || e).slice(0, 400) }, 500);
  }
});
