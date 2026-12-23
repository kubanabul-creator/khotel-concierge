# K Hotel · Консьерж

Гость сканирует QR-код в номере → открывается чат на его языке → ИИ понимает просьбу → правила отеля решают → заявка появляется в панели персонала → сотрудник отвечает по-русски, гость получает ответ на своём языке.

| Что | Где |
|---|---|
| Страница гостя (по QR) | `docs/index.html` |
| Панель персонала | `docs/staff.html` |
| Сервер (Supabase Edge Function) | `supabase/functions/concierge/` (`index.ts` — ИИ и заявки, `rules.ts` — правила) |
| База | Supabase, проект `khotel-concierge`: таблицы `rooms`, `tickets`, `guest_messages`, `conversation_log`, `staff`, `staff_pass`, `settings` |

Ключей в репозитории нет. Ключ ИИ хранится только в Supabase → Edge Functions → Secrets (`ANTHROPIC_API_KEY`).
Модель меняется секретом `CONCIERGE_MODEL` (сейчас по умолчанию `claude-opus-5-5`, позже `claude-haiku-5-5`).
