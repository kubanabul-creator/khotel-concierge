-- Начало настоящей работы: смена 28.12.2026, 08:00 по Бишкеку. Всё, что было раньше, — тест, оно уходит с экранов.
-- Дополняет 2026-12-28-chat-reset.sql: тот оставлял открытые заявки, «Ленту смены» и кафе.
-- НИЧЕГО НЕ УДАЛЯЕТ. Записям ставится demo = true, лента закрывается правилом чтения. Как вернуть — внизу.
-- Код и функции перевыкладывать не нужно, открытые панели обновятся сами примерно за минуту («Лента смены» — после обновления страницы).
--
-- Уходит всё, что создано до границы: заявки и поручения (открытые тоже), переписки, журнал диалогов, оценки,
-- заказы кафе, «Лента смены». «Аналитика» и выручка кафе начинаются с нуля.
-- Остаётся: открытая просьба гостя, который не выехал и ждёт ответа, с её перепиской; непрочитанное и недоставленное таких гостей.
-- Не трогает: «Номера» и журнал заездов и выездов (по нему сервер отличает нынешнего гостя от прежнего), счета, табель, гостей, сводку.

begin;

-- список скрытого из прошлого файла; здесь он на случай, если тот не применяли
create table if not exists public.chat_reset (tbl text not null, id text not null, at timestamptz not null default now(), primary key (tbl, id));
alter table public.chat_reset enable row level security;
revoke all on public.chat_reset from anon, authenticated;

-- ограничение ниже действует только вместе с обычными правилами чтения: без них лучше остановиться, чем промолчать
do $$ begin
  if not (select relrowsecurity from pg_class where oid = 'public.feed'::regclass) then raise exception 'У таблицы feed выключены правила доступа (RLS): файл не применён'; end if;
end $$;

-- триггеры на время правки молчат: уведомления никому не уходят
set local session_replication_role = replica;

create temp table clean_from on commit drop as select timestamptz '2026-12-28 08:00:00+06' as t;
-- просьбы гостей, которые живут в номере до сих пор: выезда после просьбы не было
create temp table clean_keep on commit drop as
select k.id, k.room from public.tickets k, clean_from f
 where k.created_at < f.t and not coalesce(k.demo, false) and k.status in ('new', 'accepted')
   and k.room not in ('—', 'TEST') and k.reason is distinct from 'staff' and k.staff_role is distinct from 'Кафе'
   and not exists (select 1 from public.room_events e where e.room = k.room and e.kind = 'checkout' and e.created_at > k.created_at);

insert into public.chat_reset (tbl, id)
select 'tickets', k.id::text from public.tickets k, clean_from f
 where k.created_at < f.t and not coalesce(k.demo, false) and k.id not in (select id from clean_keep)
on conflict do nothing;

insert into public.chat_reset (tbl, id)
select 'guest_messages', m.id::text from public.guest_messages m, clean_from f
 where m.created_at < f.t and not coalesce(m.demo, false)
   and not exists (select 1 from clean_keep k where k.id = m.ticket_id)
   and not (m.room <> 'TEST' and m.created_at >= f.t - interval '24 hours'
            and ((m.from_guest and m.seen_at is null) or (not m.from_guest and m.delivered_at is null and m.seen_at is null))
            and not exists (select 1 from public.room_events e where e.room = m.room and e.kind = 'checkout' and e.created_at > m.created_at))
on conflict do nothing;

insert into public.chat_reset (tbl, id)
select 'conversation_log', l.id::text from public.conversation_log l, clean_from f where l.created_at < f.t and not coalesce(l.demo, false)
on conflict do nothing;

insert into public.chat_reset (tbl, id)
select 'guest_feedback', b.id::text from public.guest_feedback b, clean_from f where b.created_at < f.t and not coalesce(b.demo, false)
on conflict do nothing;

insert into public.chat_reset (tbl, id)
select 'cafe_orders', o.id::text from public.cafe_orders o, clean_from f where o.created_at < f.t and not coalesce(o.demo, false)
on conflict do nothing;

update public.tickets          x set demo = true from public.chat_reset r where r.tbl = 'tickets'          and r.id = x.id::text and not coalesce(x.demo, false);
update public.guest_messages   x set demo = true from public.chat_reset r where r.tbl = 'guest_messages'   and r.id = x.id::text and not coalesce(x.demo, false);
update public.conversation_log x set demo = true from public.chat_reset r where r.tbl = 'conversation_log' and r.id = x.id::text and not coalesce(x.demo, false);
update public.guest_feedback   x set demo = true from public.chat_reset r where r.tbl = 'guest_feedback'   and r.id = x.id::text and not coalesce(x.demo, false);
update public.cafe_orders      x set demo = true from public.chat_reset r where r.tbl = 'cafe_orders'      and r.id = x.id::text and not coalesce(x.demo, false);

-- «Лента смены»: метки demo у неё нет, поэтому сотрудникам просто не отдаются записи раньше границы
drop policy if exists feed_clean_start on public.feed;
create policy feed_clean_start on public.feed as restrictive for select to authenticated using (created_at >= timestamptz '2026-12-28 08:00:00+06');

commit;

-- сколько скрыто всего (вместе с прошлым файлом) и какие просьбы живущих гостей остались на доске
select tbl, count(*) from public.chat_reset group by tbl order by tbl;
select id, room, status, created_at from public.tickets where not coalesce(demo, false) and status in ('new', 'accepted') and created_at < '2026-12-28 08:00:00+06' order by id;

-- ВЕРНУТЬ КАК БЫЛО (выполнить целиком, если понадобится; возвращает и скрытое прошлым файлом):
-- begin;
-- set local session_replication_role = replica;
-- update public.tickets          x set demo = false from public.chat_reset r where r.tbl = 'tickets'          and r.id = x.id::text;
-- update public.guest_messages   x set demo = false from public.chat_reset r where r.tbl = 'guest_messages'   and r.id = x.id::text;
-- update public.conversation_log x set demo = false from public.chat_reset r where r.tbl = 'conversation_log' and r.id = x.id::text;
-- update public.guest_feedback   x set demo = false from public.chat_reset r where r.tbl = 'guest_feedback'   and r.id = x.id::text;
-- update public.cafe_orders      x set demo = false from public.chat_reset r where r.tbl = 'cafe_orders'      and r.id = x.id::text;
-- delete from public.chat_reset;
-- drop policy if exists feed_clean_start on public.feed;
-- commit;
