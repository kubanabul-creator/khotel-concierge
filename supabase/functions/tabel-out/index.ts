// Отдаёт табель месяца «Кассе» (отдельный сайт и отдельная база). Только чтение: записать сюда ничего нельзя.
// Запрос: GET ?month=2027-01, заголовок x-tabel-key — ключ TABEL_KEY из Secrets (такой же лежит у загрузчика «Кассы» на сервере).
// Выкладывать с verify_jwt = false: у «Кассы» нет входа в этот проект, пускает ключ. Ответ собирает функция базы shift_export.
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const KEY = Deno.env.get("TABEL_KEY") || "";
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

// сравниваем отпечатки: время ответа не подсказывает, сколько знаков угадано
async function same(a: string, b: string) {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((r, v, i) => r | (v ^ y[i]), 0) === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "GET") return json({ error: "method" }, 405);
  if (KEY.length < 24 || !(await same(req.headers.get("x-tabel-key") || "", KEY))) return json({ error: "forbidden" }, 403);
  const month = new URL(req.url).searchParams.get("month") || "";
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return json({ error: "month" }, 400);
  const { data, error } = await db.rpc("shift_export", { p_month: month + "-01" });
  if (error) { console.error("tabel-out", error); return json({ error: "db" }, 500); }
  return json(data);
});
