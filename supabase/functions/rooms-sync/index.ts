// Сводка номеров из «Кассы» → доска «Номера» консьержа.
// Источник: Google-таблица «Сводка» ресепшна → загрузчик «Кассы» (раз в час) → rooms_daily в проекте «Кассы».
// Консьерж читает только сегодняшние строки через функцию concierge_rooms_today(секрет) в проекте «Кассы».
// Секрет — settings.kassa_link_secret. Вызов — pg_cron каждые 10 минут с settings.hook_secret в теле.
// Правила раздела «Номера» (согласованы с ним):
//  - Занят / Выезд (гость ещё в номере в день выезда) → если occupied = false: occupied=true, событие 'checkin';
//  - Свободен → если occupied = true: occupied=false, hk='dirty', событие 'checkout' (пуш горничным), отписка гостевых пушей;
//  - Ремонт → hk='ooo', событие 'status';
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
  const today = new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10);
  for (const x of mine) {
    const s = st[x.room];
    if (!s) { log.push(`нет номера ${x.room} в room_state`); continue; }
    const status = (x.status || "").toLowerCase();
    // ручная отметка новее последней смены подписи: сводка с тех пор не менялась, значит, она отстаёт, а не знает больше
    if (status !== "ремонт" && manualAt[x.room] && manualAt[x.room] >= new Date(sigAt[x.room]).getTime()) continue;
    // «гость продлил» действует до названной даты, а без даты — в день отметки. В сам день выезда «Свободен» пропускаем,
    // только если сводка говорит так не с сегодняшнего дня (она просто не знает о продлении): запись «Свободен»,
    // появившаяся сегодня, — это настоящий выезд, его оформляем сразу.
    const freeToday = new Date(sigAt[x.room]).getTime() >= Date.parse(`${today}T00:00:00+06:00`);
    if (status === "свободен" && s.occupied && s.ext_on && (s.ext_to ? today < s.ext_to || (today === s.ext_to && !freeToday) : today <= s.ext_on)) { log.push(`${x.room}: в сводке свободен, но гость продлил`); continue; }
    if ((status === "занят" || status === "выезд") && !s.occupied) {
      await db.from("room_state").update({ occupied: true, by_name: BY, updated_at: now }).eq("room", x.room).eq("occupied", false);
      await db.from("room_events").insert({ room: x.room, kind: "checkin", by_name: BY, by_login: "svodka" });
      log.push(`${x.room}: занят`);
    } else if (status === "свободен" && s.occupied) {
      await db.from("room_state").update({ occupied: false, hk: "dirty", wish: null, by_name: BY, updated_at: now }).eq("room", x.room).eq("occupied", true);
      await db.from("room_events").insert({ room: x.room, kind: "checkout", by_name: BY, by_login: "svodka" });
      await db.from("guest_push_subscriptions").delete().eq("room", x.room);
      log.push(`${x.room}: выехал`);
    } else if (status === "ремонт" && s.hk !== "ooo") {
      await db.from("room_state").update({ hk: "ooo", by_name: BY, updated_at: now }).eq("room", x.room);
      await db.from("room_events").insert({ room: x.room, kind: "status", by_name: BY, by_login: "svodka" });
      log.push(`${x.room}: ремонт`);
    }
  }
  return { rows: mine.length, changed: changed.length, date: rows[0].date, loaded_at: rows[0].loaded_at, log };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch { /* пусто */ }
  const { data } = await db.from("settings").select("key,value").in("key", ["hook_secret", "kassa_link_secret"]);
  const s = Object.fromEntries((data || []).map((x) => [x.key, x.value]));
  if (!s.hook_secret || body.secret !== s.hook_secret) return json({ error: "forbidden" }, 403);
  if (!s.kassa_link_secret) return json({ error: "нет settings.kassa_link_secret" }, 500);
  try {
    return json({ ok: true, ...(await sync(s.kassa_link_secret)) });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message || e).slice(0, 400) }, 500);
  }
});
