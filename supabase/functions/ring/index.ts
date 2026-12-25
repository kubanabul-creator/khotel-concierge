// «Звонок» на телефон: повторные уведомления о непринятой заявке, пока её не примут.
// Обычная — ещё два раза в первую минуту, срочная — каждые 20 секунд до 30 минут. Дальше напоминает escalate в concierge.
// Вызывают база (триггер tickets_ring при новой заявке: { id }) и ежеминутная задача khotel-ring (срочные: без id).
// Время последнего звонка — tickets.ring_at: по нему два вызова подряд не шлют одно и то же.
// Кому слать, решает notifyTicket. push.ts и rules.ts — ссылки на файлы concierge (выкладываются вместе с этой функцией).
import { createClient } from "npm:@supabase/supabase-js@2";
import { loginsByName, notifyTicket } from "./push.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STEP = 20_000, URGENT_MIN = 30;

// один звонок по всем подходящим заявкам; заявку «занимаем» отметкой ring_at, поэтому параллельный вызов её пропустит
async function pass(id: number | null) {
  let q = db.from("tickets").select("id").eq("status", "new").eq("demo", false);
  if (id) q = q.eq("id", id);
  else q = q.eq("urgent", true).gte("created_at", new Date(Date.now() - URGENT_MIN * 60e3).toISOString()).lte("created_at", new Date(Date.now() - 15e3).toISOString());
  const { data: list } = await q.limit(20);
  for (const { id: tid } of list || []) {
    const cut = new Date(Date.now() - STEP + 5000).toISOString();
    const { data: took } = await db.from("tickets").update({ ring_at: new Date().toISOString() }).eq("id", tid).eq("status", "new")
      .or(`ring_at.is.null,ring_at.lt."${cut}"`).select("id,room,staff_role,task_ru,urgent,reason");
    const t = took?.[0];
    if (!t) continue;
    // автору поручения о его же поручении не звоним (имя — в хвосте текста, как в concierge)
    const by = t.reason === "staff" ? /\(поручил\(а\) ([^()]+)\)\s*$|· записал\(а\) ([^·]+?)\s*$/.exec(String(t.task_ru || "")) : null;
    const except = await loginsByName(db, (by?.[1] || by?.[2] || "").trim());
    await notifyTicket(db, t, t.urgent ? "🔴 СРОЧНО, примите" : "Ждёт ответа", [], { except });
  }
}

async function series(id: number | null) {
  // новая заявка: первое уведомление уже ушло, ждём 20 секунд; ежеминутная проверка звонит сразу
  for (const pause of id ? [STEP, STEP] : [0, STEP, STEP]) {
    await wait(pause);
    try { await pass(id); } catch (e) { console.error("ring", e); }
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const { data: sec } = await db.from("settings").select("value").eq("key", "hook_secret").maybeSingle();
  if (!sec || body.secret !== sec.value) return json({ error: "forbidden" }, 403);
  const id = Number(body.id) || null;
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime.waitUntil(series(id));
  return json({ ok: true });
});
