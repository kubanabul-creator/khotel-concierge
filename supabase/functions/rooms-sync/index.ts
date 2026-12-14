// Сводка номеров из «Кассы» → доска «Номера» консьержа.
// Источник: Google-таблица «Сводка» ресепшна → загрузчик «Кассы» (раз в час) → rooms_daily в проекте «Кассы».
// Консьерж читает только сегодняшние строки через функцию concierge_rooms_today(секрет) в проекте «Кассы».
// Секрет — settings.kassa_link_secret. Вызов — pg_cron каждые 10 минут с settings.hook_secret в теле.
// Правила раздела «Номера» (согласованы с ним):
//  - Занят / Выезд (гость ещё в номере в день выезда) → если occupied = false: occupied=true, событие 'checkin';
//  - Свободен → если occupied = true: occupied=false, hk='dirty', событие 'checkout' (пуш горничным), отписка гостевых пушей;
//  - Ремонт → hk='ooo', событие 'status';
//  - номер, которого нет в rooms, пропускаем; TEST не трогаем.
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
  const { data: states } = await db.from("room_state").select("room,occupied,hk");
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
  const { error } = await db.from("room_today").upsert(mine.map((x) => ({ ...x, synced_at: new Date().toISOString() })), { onConflict: "room" });
  if (error) throw new Error("room_today: " + error.message);

  const now = new Date().toISOString();
  // Ручная отметка ресепшна за сегодня важнее сводки: таблица обновляется раз в час и может отставать
  const dayStart = new Date(Date.parse(new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10) + "T00:00:00+06:00")).toISOString();
  const { data: manual } = await db.from("room_events").select("room").in("kind", ["checkin", "checkout"])
    .not("by_login", "in", "(svodka,exely)").gte("created_at", dayStart);
  const manualRooms = new Set((manual || []).map((e) => e.room));
  for (const x of mine) {
    const s = st[x.room];
    if (!s) { log.push(`нет номера ${x.room} в room_state`); continue; }
    if (manualRooms.has(x.room) && x.status?.toLowerCase() !== "ремонт") continue;
    const status = (x.status || "").toLowerCase();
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
  return { rows: mine.length, date: rows[0].date, loaded_at: rows[0].loaded_at, log };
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
