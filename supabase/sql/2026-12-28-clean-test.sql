-- Убрать с экранов тест 28.12.2026: записи с 11:50 до 19:30 по Бишкеку (тест шёл после 12:00, первая тестовая заявка — в 11:57). Применять после 2026-12-28-clean-start.sql, один раз.
-- НИЧЕГО НЕ УДАЛЯЕТ: записям ставится demo = true, «Ленте смены» — правило чтения. Как вернуть — внизу.
-- Код и функции перевыкладывать не нужно. Открытые панели обновятся сами, «Лента смены» — после обновления страницы.
--
-- Уходит созданное в этом промежутке: закрытые заявки и поручения, переписки, журнал диалогов, оценки, заказы кафе, сообщения «Ленты смены».
-- Остаётся: всё до 11:50 и после 19:30; незакрытые заявки с их перепиской и заказом; непрочитанное от гостей, если оно не к закрытой заявке; события номеров в ленте.
-- Не трогает: «Номера», заезды и выезды, счета, график и табель, сотрудников, настройки, сводку.

begin;

create table if not exists public.chat_reset (tbl text not null, id text not null, at timestamptz not null default now(), primary key (tbl, id));
alter table public.chat_reset enable row level security;
revoke all on public.chat_reset from anon, authenticated;

do $$ begin
  if not (select relrowsecurity from pg_class where oid = 'public.feed'::regclass) then raise exception 'У таблицы feed выключены правила доступа (RLS): файл не применён'; end if;
end $$;

-- триггеры на время правки молчат: уведомления никому не уходят
set local session_replication_role = replica;

create temp table clean_win on commit drop as select timestamptz '2026-12-28 11:50:00+06' as a, timestamptz '2026-12-28 19:30:00+06' as b;

insert into public.chat_reset (tbl, id)
select 'tickets', k.id::text from public.tickets k, clean_win w
 where k.created_at >= w.a and k.created_at < w.b and not coalesce(k.demo, false) and k.status not in ('new', 'accepted')
union all
select 'guest_messages', m.id::text from public.guest_messages m, clean_win w
 where m.created_at >= w.a and m.created_at < w.b and not coalesce(m.demo, false) and not (m.from_guest and m.seen_at is null and not exists (select 1 from public.tickets k where k.id = m.ticket_id))
   and not exists (select 1 from public.tickets k where k.id = m.ticket_id and k.status in ('new', 'accepted'))
union all
select 'conversation_log', l.id::text from public.conversation_log l, clean_win w where l.created_at >= w.a and l.created_at < w.b and not coalesce(l.demo, false)
union all
select 'guest_feedback', f.id::text from public.guest_feedback f, clean_win w where f.created_at >= w.a and f.created_at < w.b and not coalesce(f.demo, false)
union all
select 'cafe_orders', o.id::text from public.cafe_orders o, clean_win w
 where o.created_at >= w.a and o.created_at < w.b and not coalesce(o.demo, false)
   and not exists (select 1 from public.tickets k where k.id = o.ticket_id and k.status in ('new', 'accepted'))
on conflict do nothing;

update public.tickets          x set demo = true from public.chat_reset r, clean_win w where r.tbl = 'tickets'          and r.id = x.id::text and x.created_at >= w.a and x.created_at < w.b;
update public.guest_messages   x set demo = true from public.chat_reset r, clean_win w where r.tbl = 'guest_messages'   and r.id = x.id::text and x.created_at >= w.a and x.created_at < w.b;
update public.conversation_log x set demo = true from public.chat_reset r, clean_win w where r.tbl = 'conversation_log' and r.id = x.id::text and x.created_at >= w.a and x.created_at < w.b;
update public.guest_feedback   x set demo = true from public.chat_reset r, clean_win w where r.tbl = 'guest_feedback'   and r.id = x.id::text and x.created_at >= w.a and x.created_at < w.b;
update public.cafe_orders      x set demo = true from public.chat_reset r, clean_win w where r.tbl = 'cafe_orders'      and r.id = x.id::text and x.created_at >= w.a and x.created_at < w.b;

-- «Лента смены»: метки demo нет, сообщения этого промежутка просто не отдаются
drop policy if exists feed_clean_test on public.feed;
create policy feed_clean_test on public.feed as restrictive for select to authenticated
  using (kind = 'event' or created_at < timestamptz '2026-12-28 11:50:00+06' or created_at >= timestamptz '2026-12-28 19:30:00+06');

commit;

-- что скрыто из этого промежутка
select 'заявки' что, count(*) from public.tickets where demo and created_at >= '2026-12-28 11:50+06' and created_at < '2026-12-28 19:30+06'
union all select 'лента', count(*) from public.feed where kind <> 'event' and created_at >= '2026-12-28 11:50+06' and created_at < '2026-12-28 19:30+06';

-- ВЕРНУТЬ (только этот промежуток; выполнить целиком):
-- begin;
-- set local session_replication_role = replica;
-- create temp table w on commit drop as select timestamptz '2026-12-28 11:50:00+06' a, timestamptz '2026-12-28 19:30:00+06' b;
-- with x as (update public.tickets t set demo = false from public.chat_reset r, w where r.tbl = 'tickets' and r.id = t.id::text and t.created_at >= w.a and t.created_at < w.b returning t.id) delete from public.chat_reset r using x where r.tbl = 'tickets' and r.id = x.id::text;
-- with x as (update public.guest_messages t set demo = false from public.chat_reset r, w where r.tbl = 'guest_messages' and r.id = t.id::text and t.created_at >= w.a and t.created_at < w.b returning t.id) delete from public.chat_reset r using x where r.tbl = 'guest_messages' and r.id = x.id::text;
-- with x as (update public.conversation_log t set demo = false from public.chat_reset r, w where r.tbl = 'conversation_log' and r.id = t.id::text and t.created_at >= w.a and t.created_at < w.b returning t.id) delete from public.chat_reset r using x where r.tbl = 'conversation_log' and r.id = x.id::text;
-- with x as (update public.guest_feedback t set demo = false from public.chat_reset r, w where r.tbl = 'guest_feedback' and r.id = t.id::text and t.created_at >= w.a and t.created_at < w.b returning t.id) delete from public.chat_reset r using x where r.tbl = 'guest_feedback' and r.id = x.id::text;
-- with x as (update public.cafe_orders t set demo = false from public.chat_reset r, w where r.tbl = 'cafe_orders' and r.id = t.id::text and t.created_at >= w.a and t.created_at < w.b returning t.id) delete from public.chat_reset r using x where r.tbl = 'cafe_orders' and r.id = x.id::text;
-- drop policy if exists feed_clean_test on public.feed;
-- commit;
