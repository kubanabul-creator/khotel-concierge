-- Чистый лист для полноценного теста с 28.12.2026: прежние чаты, журнал диалогов и оценки уходят с экранов.
-- НИЧЕГО НЕ УДАЛЯЕТ. Старым записям ставится demo = true: их не показывают панель и гостевая и не читает ИИ.
-- Код и функции перевыкладывать не нужно, открытые панели обновятся сами примерно за минуту.
--
-- Убирает всё, что раньше границы (00:00 28.12.2026 по Бишкеку; граница записана ниже, в chat_reset_from).
-- Остаётся на месте: открытые заявки и переписка по ним; за последние сутки до границы — сообщения гостей без прочтения
-- и сообщения сотрудников, которые телефон гостя ещё не получил; «Лента смены», «Номера», заказы и архив кафе,
-- счета мини-бара, поручения без номера, табель, гости и сводка.
-- Заодно с нуля начнётся «Аналитика», а «Архив за неделю» и список поручений по номерам — без закрытого до границы.
-- Старое видно в «Журнале диалогов» и в «Аналитике» по переключателю «Демо-неделя» (вместе с демо-данными).

begin;

-- список скрытого: по нему всё возвращается (команда внизу)
create table if not exists public.chat_reset (tbl text not null, id text not null, at timestamptz not null default now(), primary key (tbl, id));
alter table public.chat_reset enable row level security; -- правил нет: из панели и с гостевой не читается
revoke all on public.chat_reset from anon, authenticated;

-- триггеры на время правки молчат: уведомления никому не уходят, «кто принял / кто закрыл» не меняется
set local session_replication_role = replica;

create temp table chat_reset_from on commit drop as select timestamptz '2026-12-28 00:00:00+06' as t;

insert into public.chat_reset (tbl, id)
select 'tickets', k.id::text from public.tickets k, chat_reset_from f
 where k.created_at < f.t and not coalesce(k.demo, false) and k.status in ('done', 'cancelled') and k.room <> '—'
on conflict do nothing;

insert into public.chat_reset (tbl, id)
select 'guest_messages', m.id::text from public.guest_messages m, chat_reset_from f
 where m.created_at < f.t and not coalesce(m.demo, false)
   and not exists (select 1 from public.tickets k where k.id = m.ticket_id and k.status in ('new', 'accepted'))
   and not (m.created_at >= f.t - interval '24 hours'
            and ((m.from_guest and m.seen_at is null) or (not m.from_guest and m.delivered_at is null and m.seen_at is null)))
on conflict do nothing;

insert into public.chat_reset (tbl, id)
select 'conversation_log', l.id::text from public.conversation_log l, chat_reset_from f
 where l.created_at < f.t and not coalesce(l.demo, false)
on conflict do nothing;

insert into public.chat_reset (tbl, id)
select 'guest_feedback', b.id::text from public.guest_feedback b, chat_reset_from f
 where b.created_at < f.t and not coalesce(b.demo, false)
on conflict do nothing;

update public.tickets          x set demo = true from public.chat_reset r where r.tbl = 'tickets'          and r.id = x.id::text and not coalesce(x.demo, false);
update public.guest_messages   x set demo = true from public.chat_reset r where r.tbl = 'guest_messages'   and r.id = x.id::text and not coalesce(x.demo, false);
update public.conversation_log x set demo = true from public.chat_reset r where r.tbl = 'conversation_log' and r.id = x.id::text and not coalesce(x.demo, false);
update public.guest_feedback   x set demo = true from public.chat_reset r where r.tbl = 'guest_feedback'   and r.id = x.id::text and not coalesce(x.demo, false);

commit;

-- сколько убрано
select tbl, count(*) from public.chat_reset group by tbl order by tbl;

-- ВЕРНУТЬ КАК БЫЛО (выполнить целиком, если понадобится):
-- begin;
-- set local session_replication_role = replica;
-- update public.tickets          x set demo = false from public.chat_reset r where r.tbl = 'tickets'          and r.id = x.id::text;
-- update public.guest_messages   x set demo = false from public.chat_reset r where r.tbl = 'guest_messages'   and r.id = x.id::text;
-- update public.conversation_log x set demo = false from public.chat_reset r where r.tbl = 'conversation_log' and r.id = x.id::text;
-- update public.guest_feedback   x set demo = false from public.chat_reset r where r.tbl = 'guest_feedback'   and r.id = x.id::text;
-- delete from public.chat_reset;
-- commit;
