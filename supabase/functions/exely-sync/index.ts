// Синхронизация с Exely PMS: кто живёт в каком номере, фактический заезд и выезд.
// Секреты EXELY_CLIENT_ID и EXELY_CLIENT_SECRET задаёт владелец в Supabase → Edge Functions → Secrets.
// Номер объекта — settings.exely_property_id. Вызов — опросом из pg_cron (каждые 5 минут) или вручную,
// с секретом settings.hook_secret в теле запроса.
// Правила для раздела «Номера» (согласованы с ним):
//  - выезд: только если room_state.occupied = true → occupied=false, hk='dirty', событие 'checkout' (триггер шлёт пуш горничным);
//  - заезд: только если occupied = false → occupied=true, событие 'checkin', hk не трогаем;
//  - номер, которого нет в rooms, пропускаем; номер TEST не трогаем.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CID = Deno.env.get("EXELY_CLIENT_ID") || "";
const CSECRET = Deno.env.get("EXELY_CLIENT_SECRET") || "";
const BASE = "https://connect.hopenapi.com";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

let token = "", tokenExp = 0;
async function getToken() {
  if (token && Date.now() < tokenExp - 60e3) return token;
  const r = await fetch(`${BASE}/auth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: CID, client_secret: CSECRET }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error(`auth ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  token = j.access_token;
  tokenExp = Date.now() + (Number(j.expires_in) || 900) * 1000;
  return token;
}

async function api(path: string, params: Record<string, string> = {}) {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${await getToken()}`, Accept: "application/json" } });
    if (r.status === 429) { await new Promise((res) => setTimeout(res, 1200 * (attempt + 1))); continue; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${path} ${r.status}: ${JSON.stringify(j).slice(0, 300)}`);
    return j;
  }
  throw new Error(`${path}: 429 после повторов`);
}

// Время отеля (Бишкек, UTC+6) в формате Exely yyyy-MM-ddTHH:mm
const local = (ms: number) => new Date(ms + 6 * 3600e3).toISOString().slice(0, 16);
// Локальное время Exely → timestamptz
const toTs = (s?: string | null) => (s ? new Date(s + (s.length === 16 ? ":00" : "") + "+06:00").toISOString() : null);

async function roomMap(pid: string) {
  const map: Record<string, string> = {};
  let pageToken = "";
  do {
    const j = await api(`/api/pms/v2/properties/${pid}/rooms`, { maxPageSize: "100", pageToken });
    for (const r of j.rooms || []) map[String(r.id)] = String(r.displayName || "").trim();
    pageToken = j.hasNextPage ? j.nextPageToken : "";
  } while (pageToken);
  return map;
}

async function searchNumbers(pid: string, params: Record<string, string>) {
  const out: string[] = [];
  let pageToken = "";
  do {
    const j = await api(`/api/pms/v2/properties/${pid}/reservations/search`, pageToken ? { pageToken } : { ...params, maxPageSize: "100" });
    for (const r of j.reservations || []) out.push(String(r.number));
    pageToken = j.hasNextPage ? j.nextPageToken : "";
  } while (pageToken);
  return out;
}

async function settingsMap() {
  const { data } = await db.from("settings").select("key,value").in("key", ["hook_secret", "exely_property_id", "exely_last_sync"]);
  return Object.fromEntries((data || []).map((r) => [r.key, r.value]));
}

// deno-lint-ignore no-explicit-any
function stayRows(res: any, rooms: Record<string, string>) {
  const c = res.customer || {};
  const name = [c.personName?.firstName, c.personName?.lastName].filter(Boolean).join(" ") || null;
  // deno-lint-ignore no-explicit-any
  return (res.roomStays || []).map((s: any) => ({
    pms_room_stay_id: String(s.pmsRoomStayId),
    reservation_number: String(res.number),
    room: s.roomId ? rooms[String(s.roomId)] || null : null,
    pms_room_id: s.roomId ? String(s.roomId) : null,
    status: s.status || null,
    reservation_status: res.reservationStatus || null,
    check_in: toTs(s.checkInDateTime),
    check_out: toTs(s.checkOutDateTime),
    actual_check_in: toTs(s.actualCheckInDateTime),
    actual_check_out: toTs(s.actualCheckOutDateTime),
    guest_name: name,
    lang: res.customerLanguageCode || null,
    citizenship: c.citizenship || null,
    adults: s.guestCount?.adults ?? null,
    children: s.guestCount?.children ?? null,
    comment: res.customerComment || null,
    modified_at: res.modifyDateTime || null,
    synced_at: new Date().toISOString(),
  }));
}

// Заезд / выезд → статусы раздела «Номера»
async function applyRoom(room: string, kind: "checkin" | "checkout", log: string[]) {
  if (!room || room === "TEST") return;
  const { data: st } = await db.from("room_state").select("occupied").eq("room", room).maybeSingle();
  if (!st) { log.push(`нет номера ${room} в room_state`); return; }
  const now = new Date().toISOString();
  if (kind === "checkout" && st.occupied) {
    await db.from("room_state").update({ occupied: false, hk: "dirty", wish: null, by_name: "Exely", updated_at: now }).eq("room", room).eq("occupied", true);
    await db.from("room_events").insert({ room, kind: "checkout", by_name: "Exely", by_login: "exely" });
    await db.from("guest_push_subscriptions").delete().eq("room", room);
    log.push(`${room}: выезд`);
  }
  if (kind === "checkin" && !st.occupied) {
    await db.from("room_state").update({ occupied: true, by_name: "Exely", updated_at: now }).eq("room", room).eq("occupied", false);
    await db.from("room_events").insert({ room, kind: "checkin", by_name: "Exely", by_login: "exely" });
    log.push(`${room}: заезд`);
  }
}

async function sync(pid: string, full: boolean) {
  const log: string[] = [];
  const rooms = await roomMap(pid);
  const known = new Set(((await db.from("rooms").select("number")).data || []).map((r) => r.number));
  const s = await settingsMap();
  const now = Date.now();
  const since = !full && s.exely_last_sync ? Math.min(Number(s.exely_last_sync) - 15 * 60e3, now - 15 * 60e3) : 0;
  const params: Record<string, string> = since
    ? { startModifyDateTime: local(since), endModifyDateTime: local(now + 60e3) }
    : { startAffectPeriodDateTime: local(now - 3 * 86400e3), endAffectPeriodDateTime: local(now + 30 * 86400e3) };
  const numbers = [
    ...new Set([...(await searchNumbers(pid, { ...params, state: "Active" })), ...(await searchNumbers(pid, { ...params, state: "Cancelled" }))]),
  ];
  // deno-lint-ignore no-explicit-any
  const stays: any[] = [];
  for (const n of numbers) {
    const j = await api(`/api/pms/v2/properties/${pid}/reservations/${encodeURIComponent(n)}`);
    if (j.reservation) stays.push(...stayRows(j.reservation, rooms));
    await new Promise((res) => setTimeout(res, 120)); // ≤ 10 запросов в секунду
  }
  for (const st of stays) if (st.room && !known.has(st.room)) { log.push(`номер ${st.room} из Exely не найден в rooms`); st.room = null; }
  if (stays.length) {
    const { error } = await db.from("pms_stays").upsert(stays, { onConflict: "pms_room_stay_id" });
    if (error) throw new Error("pms_stays: " + error.message);
  }
  // сначала выезды, потом заезды: в один номер могли выехать и заехать в одном цикле
  const cancelled = (x: { status: string | null; reservation_status: string | null }) => /cancel/i.test(`${x.status} ${x.reservation_status}`);
  for (const st of stays) if (st.room && st.actual_check_out && !cancelled(st)) await applyRoom(st.room, "checkout", log);
  for (const st of stays) if (st.room && st.actual_check_in && !st.actual_check_out && !cancelled(st)) await applyRoom(st.room, "checkin", log);
  await db.from("settings").upsert({ key: "exely_last_sync", value: String(now) });
  return { reservations: numbers.length, stays: stays.length, mode: since ? "changes" : "full", log };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  // deno-lint-ignore no-explicit-any
  let body: any = {};
  try { body = await req.json(); } catch { /* пусто */ }
  const s = await settingsMap();
  if (!s.hook_secret || body.secret !== s.hook_secret) return json({ error: "forbidden" }, 403);
  if (!CID || !CSECRET) return json({ error: "нет секретов EXELY_CLIENT_ID / EXELY_CLIENT_SECRET" }, 500);
  const pid = String(s.exely_property_id || "");
  if (!pid) return json({ error: "нет settings.exely_property_id" }, 500);
  try {
    if (body.action === "diag") {
      // Какие API выданы ключу и что отвечает каждый метод (без персональных данных)
      const t = await getToken();
      const payload = JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      const now = Date.now();
      const tries: Record<string, string> = {};
      const probe = async (name: string, path: string, params: Record<string, string> = {}) => {
        try {
          const j = await api(path, params);
          tries[name] = "ok: " + Object.keys(j).join(",") + " " + JSON.stringify(j).length + "b";
        } catch (e) { tries[name] = String((e as Error).message).slice(0, 200); }
      };
      await probe("pms_rooms", `/api/pms/v2/properties/${pid}/rooms`);
      await probe("pms_search", `/api/pms/v2/properties/${pid}/reservations/search`, { state: "Active", startAffectPeriodDateTime: local(now - 86400e3), endAffectPeriodDateTime: local(now + 86400e3) });
      await probe("read_bookings", `/api/read-reservation/v1/properties/${pid}/bookings`, { modifiedFrom: local(now - 86400e3), modifiedTo: local(now) });
      await probe("analytics", `/api/pms-analytics/v1/properties/${pid}/daily-occupancy`, { startDate: local(now - 86400e3).slice(0, 10), endDate: local(now).slice(0, 10) });
      return json({ api_accesses: payload.api_accesses, azp_set: !!payload.azp, tries });
    }
    if (body.action === "probe") {
      // Проверка доступа без персональных данных: номера, статусы, количество броней
      await getToken();
      const rooms = await roomMap(pid);
      const now = Date.now();
      const nums = await searchNumbers(pid, { state: "Active", startAffectPeriodDateTime: local(now - 86400e3), endAffectPeriodDateTime: local(now + 86400e3) });
      const statuses: Record<string, number> = {};
      let roomsMatched = 0, withActualIn = 0, withActualOut = 0;
      for (const n of nums.slice(0, 15)) {
        const j = await api(`/api/pms/v2/properties/${pid}/reservations/${encodeURIComponent(n)}`);
        for (const st of j.reservation?.roomStays || []) {
          statuses[`${j.reservation.reservationStatus}/${st.status}`] = (statuses[`${j.reservation.reservationStatus}/${st.status}`] || 0) + 1;
          if (st.roomId && rooms[String(st.roomId)]) roomsMatched++;
          if (st.actualCheckInDateTime) withActualIn++;
          if (st.actualCheckOutDateTime) withActualOut++;
        }
        await new Promise((res) => setTimeout(res, 120));
      }
      return json({ ok: true, rooms: Object.values(rooms).sort(), reservationsNow: nums.length, sampled: Math.min(15, nums.length), statuses, roomsMatched, withActualIn, withActualOut });
    }
    return json({ ok: true, ...(await sync(pid, body.action === "full")) });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message || e).slice(0, 500) }, 500);
  }
});
