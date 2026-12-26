// «Сухая» проверка консьержа: чтение базы и ИИ настоящие, но в базу ничего не пишется и уведомления никому не уходят.
// Выложить функцией concierge-check (verify_jwt = false) из двух файлов: этот patch.ts и index.ts из двух строк:
//   import "./patch.ts";
//   import "https://raw.githubusercontent.com/kubanabul-creator/khotel-concierge/<коммит>/supabase/functions/concierge/index.ts";
// Коммит должен быть отправлен на GitHub. В ответ добавлено поле ai — что именно понял ИИ.
import { AsyncLocalStorage } from "node:async_hooks";
const als = new AsyncLocalStorage<{ ai: unknown }>();
const real = globalThis.fetch.bind(globalThis);
// deno-lint-ignore no-explicit-any
globalThis.fetch = (async (input: any, init?: any) => {
  const req = input instanceof Request ? input : null;
  const url = req ? req.url : String(input), method = String(init?.method || req?.method || "GET").toUpperCase();
  const m = /\/rest\/v1\/([a-z_]+)/.exec(url);
  if (m) {
    const one = (new Headers(init?.headers || req?.headers || {}).get("accept") || "").includes("pgrst.object");
    const out = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json", "Content-Range": "*/0" } });
    if (/push_subscriptions/.test(m[1])) return out([]);
    if (method !== "GET" && method !== "HEAD") {
      if (m[1] === "conversation_log") { try { const st = als.getStore(); if (st) st.ai = JSON.parse(String(init?.body || "{}")).ai_json; } catch { /* не важно */ } }
      const row = { id: m[1] === "ticket_drafts" ? "00000000-0000-4000-8000-000000000000" : 900000001, staff_role: null };
      return out(one ? row : [row], method === "POST" ? 201 : 200);
    }
  }
  return real(input, init);
}) as typeof fetch;
const serve = Deno.serve.bind(Deno);
// deno-lint-ignore no-explicit-any
(Deno as any).serve = (h: any) => serve((req: Request) => als.run({ ai: null }, async () => {
  const r = await h(req); const st = als.getStore();
  if (!st?.ai) return r;
  const j = await r.json(); return new Response(JSON.stringify({ ...j, ai: st.ai }), { status: r.status, headers: r.headers });
}));
