-- «Табель» (docs/tabel.js): план смен на месяц, приход и уход, просьбы и журнал. Применяет владелец миграцией,
-- после 2026-12-27-last-seen.sql и 2026-12-27-personal-tasks.sql, ДО выкладки функции ring. Пока settings.shift_cfg.on = false, для сотрудников ничего не меняется.
--
-- Правила (27.12.2026): план — основа, время нажатия не равно времени прихода, опоздание ставит только человек (сам или старший),
-- прогул программа не ставит никогда. Координаты сотрудников не хранятся: панель присылает только «в отеле» или «не в отеле».
-- Все часы — в settings.shift_cfg, в коде их нет: программу ставят и в другие отели.

insert into public.settings (key, value)
select 'shift_cfg', '{"on":false,"start":"08:00","end":"20:00","buf":30,"lat":null,"lng":null,"r":200,"tz":"Asia/Bishkek"}'
 where not exists (select 1 from public.settings where key = 'shift_cfg');

-- часы заезда и выезда отеля: меняет владелец в «Справке отеля»
insert into public.settings (key, value) select 'stay_hours', '{"out":"12:00","in":"14:00","late":"18:00"}'
 where not exists (select 1 from public.settings where key = 'stay_hours');

-- Один человек, один день. ps и pe — плановые часы: пишем их сразу, чтобы новые часы отеля не меняли прошлые смены
create table if not exists public.shift_days (
  login   text not null,
  day     date not null,
  plan    text check (plan in ('work', 'off', 'vac', 'sick')),
  ps      time,
  pe      time,
  came    timestamptz,                 -- время прихода, которое идёт в табель (пусто — по плану)
  came_at timestamptz,                 -- когда это отметили
  came_by text,                        -- geo — панель сама, self — человек, boss — старший
  left_t  timestamptz,                 -- время ухода (пусто — по плану)
  left_at timestamptz,
  left_by text,
  seen_at timestamptz,                 -- первый раз замечен в отеле
  absent  boolean not null default false,
  note    text,
  push_at timestamptz,                 -- напоминание о начале смены ушло
  shut_at timestamptz,                 -- смена закрыта, обычные уведомления остановлены
  primary key (login, day)
);
create index if not exists shift_days_day on public.shift_days (day);

-- Просьбы: leave — сотрудник отпрашивается, stay — старший просит задержаться. Отвечает другая сторона
create table if not exists public.shift_reqs (
  id bigint generated always as identity primary key,
  login text not null, day date not null, kind text not null check (kind in ('leave', 'stay')),
  till timestamptz not null, note text,
  status text not null default 'new' check (status in ('new', 'yes', 'no')),
  by_login text not null, by_name text, created_at timestamptz not null default now(),
  done_by text, done_name text, done_at timestamptz, push_at timestamptz, push2_at timestamptz
);
create index if not exists shift_reqs_new on public.shift_reqs (login, day) where status = 'new';

-- Журнал: только добавляется, изменить или удалить запись не может никто
create table if not exists public.shift_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(),
  login text not null, name text, role text, day date, by_login text, by_name text,
  act text not null, was text, now text, note text
);
create index if not exists shift_log_at on public.shift_log (at desc);

alter table public.shift_days enable row level security;
alter table public.shift_reqs enable row level security;
alter table public.shift_log  enable row level security;
revoke all on public.shift_days, public.shift_reqs, public.shift_log from public, anon, authenticated;

create or replace function public.shift_log_lock() returns trigger language plpgsql set search_path = public as $$
begin
  -- единственное исключение: сотруднику сменили логин (shift_rename ниже), остальное в записи прежнее
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 and to_jsonb(new) - 'login' - 'by_login' = to_jsonb(old) - 'login' - 'by_login' then return new; end if;
  raise exception 'Записи журнала не меняются';
end $$;
drop trigger if exists shift_log_lock on public.shift_log;
create trigger shift_log_lock before update or delete on public.shift_log for each row execute function public.shift_log_lock();

-- владелец сменил сотруднику логин: табель и журнал переходят за человеком
create or replace function public.shift_rename() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update shift_days set login = new.login where login = old.login;
  update shift_reqs set login = case when login = old.login then new.login else login end, by_login = case when by_login = old.login then new.login else by_login end where old.login in (login, by_login);
  update shift_log set login = case when login = old.login then new.login else login end, by_login = case when by_login = old.login then new.login else by_login end where old.login in (login, by_login);
  return null;
end $$;
drop trigger if exists shift_rename on public.staff;
create trigger shift_rename after update of login on public.staff for each row when (old.login is distinct from new.login) execute function public.shift_rename();

-- ── внутренние помощники (снаружи не вызываются) ──
create or replace function public.shift_cfg() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce((select value::jsonb from settings where key = 'shift_cfg'), '{}'::jsonb) $$;
create or replace function public.shift_tz() returns text language sql stable security definer set search_path = public as $$
  select coalesce(shift_cfg() ->> 'tz', 'Asia/Bishkek') $$;
create or replace function public.shift_from(d public.shift_days) returns timestamptz language sql stable security definer set search_path = public as $$
  select (d.day + d.ps) at time zone shift_tz() $$;
-- смена через полночь заканчивается на следующий день
create or replace function public.shift_to(d public.shift_days) returns timestamptz language sql stable security definer set search_path = public as $$
  select (d.day + d.pe + case when d.pe <= d.ps then interval '1 day' else interval '0' end) at time zone shift_tz() $$;
create or replace function public.shift_hm(t timestamptz) returns text language sql stable security definer set search_path = public as $$
  select to_char(t at time zone shift_tz(), 'HH24:MI') $$;
create or replace function public.shift_me() returns public.staff language sql stable security definer set search_path = public as $$
  select * from staff where lower(email) = lower(auth.jwt() ->> 'email') and active limit 1 $$;
-- кому вошедший ведёт табель: владелец и «все службы» — всем, остальные — своей службе (старшая горничная — и горничным)
create or replace function public.shift_can(p_role text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare me staff := shift_me();
begin
  if me.login is null then return false; end if;
  if me.owner or has_access('tabel_all') then return true; end if;
  return has_access('tabel') and (me.role = 'all' or me.role = p_role or (me.role = 'senior' and p_role in ('maid', 'laundry')));
end $$;
create or replace function public.shift_note(p_login text, p_day date, p_act text, p_was text, p_now text, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); w staff;
begin
  select * into w from staff where login = p_login;
  insert into shift_log (login, name, role, day, by_login, by_name, act, was, now, note)
  values (p_login, w.name, w.role, p_day, me.login, coalesce(me.name, 'Программа'), p_act, p_was, p_now, nullif(left(trim(coalesce(p_note, '')), 300), ''));
end $$;
-- кому можно править этого человека; заодно проверяет, что он есть
create or replace function public.shift_guard(p_login text) returns void language plpgsql stable security definer set search_path = public as $$
declare w staff;
begin
  select * into w from staff where login = p_login;
  if w.login is null then raise exception 'Такого сотрудника нет'; end if;
  if not shift_can(w.role) then raise exception 'Табель этой службы ведёт другой сотрудник'; end if;
end $$;
-- текущая смена человека: от начала минус запас до конца плюс 4 часа
create or replace function public.shift_cur(p_login text) returns public.shift_days language sql stable security definer set search_path = public as $$
  select d.* from shift_days d
   where d.login = p_login and d.plan = 'work' and not d.absent
     and d.day between (now() at time zone shift_tz())::date - 1 and (now() at time zone shift_tz())::date + 1
     and now() >= shift_from(d) - make_interval(mins => coalesce((shift_cfg() ->> 'buf')::int, 30))
     and now() <= greatest(shift_to(d), coalesce(d.left_t, shift_to(d))) + interval '4 hours'
   order by d.day desc limit 1 $$;
create or replace function public.shift_json(d public.shift_days) returns jsonb language sql stable security definer set search_path = public as $$
  select case when d.login is null then null else to_jsonb(d) || jsonb_build_object('t0', shift_from(d), 't1', shift_to(d)) end $$;

-- «На смене» в ленте и поручениях: по табелю, даже если человек сегодня ещё не открывал панель. Табель выключен — как раньше, по заходам
create or replace function public.shift_on(p_login text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((shift_cfg() ->> 'on')::boolean, false) and exists (select 1 from shift_days d where d.login = p_login and d.plan = 'work' and not d.absent
     and d.day between (now() at time zone shift_tz())::date - 1 and (now() at time zone shift_tz())::date
     and now() between coalesce(d.came, shift_from(d)) and coalesce(d.left_t, shift_to(d))) $$;
create or replace function public.feed_people() returns table (login text, name text, role text, on_shift boolean, seen_at timestamptz, rest_until timestamptz)
language sql stable security definer set search_path = public as $$
  select s.login::text, s.name::text, s.role::text,
         (coalesce(s.shift_at > now() - interval '12 hours', false) or shift_on(s.login)) and (s.rest_until is null or s.rest_until <= now()),
         s.shift_at, s.rest_until
    from staff s where s.active and has_access('feed') order by s.name $$;
create or replace function public.task_people() returns table (login text, name text, role text, on_shift boolean, phones int)
language sql stable security definer set search_path = public as $$
  select s.login::text, s.name::text, s.role::text,
         (coalesce(s.shift_at > now() - interval '12 hours', false) or shift_on(s.login)) and (s.rest_until is null or s.rest_until <= now()),
         (select count(*)::int from push_subscriptions p where p.login = s.login)
    from staff s where s.active and has_access('assign') order by s.name $$;

-- ── сотрудник ──
-- мой день: настройки, текущая смена, просьбы ко мне и ждущие моего решения
create or replace function public.shift_my() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff := shift_me();
begin
  if me.login is null then return null; end if;
  return jsonb_build_object('cfg', shift_cfg(), 'now', now(), 'cur', shift_json(shift_cur(me.login)),
    'stay', (select to_jsonb(r) from shift_reqs r where r.login = me.login and r.kind = 'stay' and r.status = 'new' and r.till > now() order by id desc limit 1),
    'leave', (select to_jsonb(r) from shift_reqs r where r.login = me.login and r.kind = 'leave' and r.created_at > now() - interval '12 hours' order by id desc limit 1),
    'wait', (select count(*) from shift_reqs r join staff s on s.login = r.login where r.kind = 'leave' and r.status = 'new' and r.till > now() - interval '2 hours' and r.login <> me.login and shift_can(s.role)));
end $$;

-- панель открыта около начала или конца смены: телефон в отеле. В эти же минуты смена и начинается.
-- p_work — человек уже принимал заявки в эту смену: приход по плану без вопросов
create or replace function public.shift_here(p_work boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); d shift_days; buf interval := make_interval(mins => coalesce((shift_cfg() ->> 'buf')::int, 30));
begin
  if me.login is null or not coalesce((shift_cfg() ->> 'on')::boolean, false) then return null; end if;
  d := shift_cur(me.login);
  if d.login is null then return null; end if;
  if not p_work and not (now() between shift_from(d) - buf and shift_from(d) + buf
     or now() between coalesce(d.left_t, shift_to(d)) - buf and coalesce(d.left_t, shift_to(d)) + buf) then return shift_json(d); end if;
  if d.came is null then
    -- открыл панель впервые только к концу смены: приход не выдумываем, остаётся план
    if p_work or now() <= shift_from(d) + buf then
      update shift_days set came = shift_from(d), came_at = now(), came_by = case when p_work then 'work' else 'geo' end,
             seen_at = coalesce(seen_at, now()) where login = d.login and day = d.day returning * into d;
      perform shift_note(d.login, d.day, 'came', null, shift_hm(d.came), case when p_work then 'по работе в панели' else 'в отеле, отметилось само в ' || shift_hm(now()) end);
      -- вчерашняя «Смена закончена» действует 16 часов: с приходом на работу уведомления возвращаются
      update staff set rest_until = null, shift_at = now() where login = d.login;
    end if;
  end if;
  if d.seen_at is null then update shift_days set seen_at = now() where login = d.login and day = d.day returning * into d; end if;
  return shift_json(d);
end $$;

-- человек сам называет время: came — пришёл или опаздывает, left — ушёл или ещё работает. Сегодня и вчера
create or replace function public.shift_say(p_day date, p_what text, p_at timestamptz, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); d shift_days; today date := (now() at time zone shift_tz())::date; was text;
begin
  if me.login is null then raise exception 'Войдите заново'; end if;
  if p_day not in (today, today - 1) then raise exception 'Отметить можно только сегодня и вчера'; end if;
  select * into d from shift_days where login = me.login and day = p_day for update;
  if d.login is null or d.plan is distinct from 'work' then raise exception 'В этот день у вас нет смены'; end if;
  if p_what = 'came' then
    if p_at < shift_from(d) - interval '3 hours' or p_at >= coalesce(d.left_t, shift_to(d)) then raise exception 'Проверьте время прихода'; end if;
    was := shift_hm(d.came);
    update shift_days set came = p_at, came_at = now(), came_by = 'self' where login = d.login and day = d.day returning * into d;
    if p_at <= now() then update staff set rest_until = null where login = me.login; end if;
  elsif p_what = 'left' then
    if p_at <= coalesce(d.came, shift_from(d)) or p_at > shift_to(d) + interval '12 hours' then raise exception 'Проверьте время ухода'; end if;
    -- уйти раньше конца смены можно только с разрешения: для этого есть «Отпроситься»
    if p_at < shift_to(d) - interval '15 minutes' and p_at < coalesce(d.left_t, shift_to(d)) then raise exception 'Чтобы уйти раньше, нажмите «Отпроситься»'; end if;
    was := shift_hm(d.left_t);
    update shift_days set left_t = p_at, left_at = now(), left_by = 'self', shut_at = null where login = d.login and day = d.day returning * into d;
  else raise exception 'Неизвестная отметка'; end if;
  perform shift_note(d.login, d.day, p_what, was, shift_hm(p_at), p_note);
  return shift_json(d);
end $$;

-- просьба: сотрудник отпрашивается, старший просит задержаться
create or replace function public.shift_ask(p_login text, p_day date, p_kind text, p_till timestamptz, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); d shift_days; r shift_reqs;
begin
  if me.login is null then raise exception 'Войдите заново'; end if;
  if p_kind = 'leave' and p_login <> me.login then raise exception 'Отпроситься можно только самому'; end if;
  if p_kind = 'stay' then perform shift_guard(p_login); end if;
  select * into d from shift_days where login = p_login and day = p_day;
  if d.login is null or d.plan is distinct from 'work' then raise exception 'В этот день смены нет'; end if;
  if p_kind = 'leave' and (p_till <= shift_from(d) or p_till >= coalesce(d.left_t, shift_to(d))) then raise exception 'Укажите время до конца смены'; end if;
  if p_kind = 'stay' and (p_till <= coalesce(d.left_t, shift_to(d)) or p_till > shift_to(d) + interval '12 hours') then raise exception 'Укажите время после конца смены'; end if;
  -- новая просьба заменяет прежнюю без ответа
  update shift_reqs set status = 'no', done_name = 'заменена новой', done_at = now() where login = p_login and day = p_day and kind = p_kind and status = 'new';
  insert into shift_reqs (login, day, kind, till, note, by_login, by_name)
  values (p_login, p_day, p_kind, p_till, nullif(left(trim(coalesce(p_note, '')), 300), ''), me.login, me.name) returning * into r;
  perform shift_note(p_login, p_day, 'ask_' || p_kind, null, shift_hm(p_till), p_note);
  return to_jsonb(r);
end $$;

create or replace function public.shift_answer(p_id bigint, p_yes boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); r shift_reqs; w staff; d shift_days;
begin
  select * into r from shift_reqs where id = p_id for update;
  if r.id is null or me.login is null then raise exception 'Просьба не найдена'; end if;
  if r.status <> 'new' then raise exception 'На эту просьбу уже ответили'; end if;
  select * into w from staff where login = r.login;
  if r.kind = 'stay' and me.login <> r.login then raise exception 'Отвечает сам сотрудник'; end if;
  if r.kind = 'leave' and ((me.login = r.login and not me.owner) or not shift_can(w.role)) then raise exception 'Отвечает старший службы'; end if;
  update shift_reqs set status = case when p_yes then 'yes' else 'no' end, done_by = me.login, done_name = me.name, done_at = now() where id = r.id returning * into r;
  if p_yes then
    update shift_days set left_t = r.till, left_at = now(), left_by = case when r.kind = 'leave' then 'boss' else 'self' end, shut_at = null
     where login = r.login and day = r.day returning * into d;
  end if;
  perform shift_note(r.login, r.day, r.kind || case when p_yes then '_yes' else '_no' end, null, shift_hm(r.till), r.note);
  return to_jsonb(r);
end $$;

-- ── старший и управляющий ──
create or replace function public.shift_month(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff := shift_me();
begin
  if me.login is null then return null; end if;
  if p_to - p_from > 62 then raise exception 'Слишком большой срок'; end if;
  return jsonb_build_object('cfg', shift_cfg(), 'now', now(), 'me', me.login,
    'log', me.owner or has_access('tabel_all') or has_access('tabel'),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('login', s.login, 'name', s.name, 'role', s.role, 'active', s.active, 'edit', shift_can(s.role)) order by s.name), '[]')
                 from staff s where not coalesce(s.owner, false) and (s.login = me.login or shift_can(s.role))
                  and (s.active or exists (select 1 from shift_days d where d.login = s.login and d.day between p_from and p_to))),
    'days', (select coalesce(jsonb_agg(shift_json(d)), '[]') from shift_days d join staff s on s.login = d.login
              where d.day between p_from and p_to and (s.login = me.login or shift_can(s.role))),
    'reqs', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('name', s.name) order by r.id), '[]') from shift_reqs r join staff s on s.login = r.login
              where r.status = 'new' and r.till > now() - interval '2 hours' and (s.login = me.login or shift_can(s.role))));
end $$;

-- план: много клеток сразу. rows: [{login, day, plan, ps, pe}], plan = null — очистить. В журнал — одна строка на человека
create or replace function public.shift_plan(p_rows jsonb, p_note text default null) returns int language plpgsql security definer set search_path = public as $$
declare c jsonb := shift_cfg(); x record; g record; n int := 0; old text;
begin
  if jsonb_array_length(p_rows) > 3000 then raise exception 'Слишком много дней за один раз'; end if;
  for g in select r ->> 'login' login, count(*) n, min((r ->> 'day')::date) d0, max((r ->> 'day')::date) d1,
                  count(*) filter (where r ->> 'plan' = 'work') w, min(r ->> 'plan') p from jsonb_array_elements(p_rows) r group by 1 loop
    perform shift_guard(g.login);
    select plan into old from shift_days where login = g.login and day = g.d0;
    perform shift_note(g.login, g.d0, 'plan', case when g.n = 1 then coalesce(old, 'none') end,
      case when g.n = 1 then coalesce(g.p, 'none') else 'fill' end,
      case when g.n = 1 then p_note else to_char(g.d0, 'DD.MM') || '–' || to_char(g.d1, 'DD.MM') || ', смен: ' || g.w end);
  end loop;
  for x in select r ->> 'login' login, (r ->> 'day')::date d, r ->> 'plan' plan, nullif(r ->> 'ps', '')::time ps, nullif(r ->> 'pe', '')::time pe from jsonb_array_elements(p_rows) r loop
    insert into shift_days (login, day, plan, ps, pe)
    values (x.login, x.d, x.plan, case when x.plan = 'work' then coalesce(x.ps, (c ->> 'start')::time) end, case when x.plan = 'work' then coalesce(x.pe, (c ->> 'end')::time) end)
    on conflict (login, day) do update set plan = excluded.plan, ps = excluded.ps, pe = excluded.pe,
      -- сменили план: прежние отметки к новому дню не относятся (в журнале они остались)
      came = case when excluded.plan = 'work' then shift_days.came end, left_t = case when excluded.plan = 'work' then shift_days.left_t end,
      absent = excluded.plan = 'work' and shift_days.absent;
    n := n + 1;
  end loop;
  return n;
end $$;

-- факт за человека: пришёл, ушёл, не вышел. Пустое время — по плану
create or replace function public.shift_fix(p_login text, p_day date, p_came timestamptz, p_left timestamptz, p_absent boolean, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d shift_days; f text; t text;
begin
  perform shift_guard(p_login);
  select * into d from shift_days where login = p_login and day = p_day for update;
  if d.login is null or d.plan is distinct from 'work' then raise exception 'В этот день смены нет'; end if;
  if p_absent and coalesce(trim(p_note), '') = '' then raise exception 'Напишите причину: почему не вышел'; end if;
  if coalesce(p_left, shift_to(d)) <= coalesce(p_came, shift_from(d)) then raise exception 'Уход раньше прихода'; end if;
  if p_left > shift_to(d) + interval '12 hours' or p_came < shift_from(d) - interval '12 hours' then raise exception 'Проверьте время'; end if;
  f := case when d.absent then 'absent' else coalesce(shift_hm(d.came), 'plan') || '–' || coalesce(shift_hm(d.left_t), 'plan') end;
  update shift_days set came = case when p_absent then null else p_came end, left_t = case when p_absent then null else p_left end, absent = p_absent,
         came_at = case when p_came is distinct from d.came then now() else came_at end, came_by = case when p_came is distinct from d.came then 'boss' else came_by end,
         left_at = case when p_left is distinct from d.left_t then now() else left_at end, left_by = case when p_left is distinct from d.left_t then 'boss' else left_by end,
         note = nullif(left(trim(coalesce(p_note, '')), 300), ''), shut_at = case when p_left is distinct from d.left_t then null else shut_at end
   where login = p_login and day = p_day returning * into d;
  t := case when d.absent then 'absent' else coalesce(shift_hm(d.came), 'plan') || '–' || coalesce(shift_hm(d.left_t), 'plan') end;
  if f <> t or coalesce(p_note, '') <> '' then perform shift_note(p_login, p_day, 'fix', f, t, p_note); end if;
  return shift_json(d);
end $$;

-- журнал: управляющий видит всё, старший — свою службу, сотрудник — записи о себе
create or replace function public.shift_logs(p_from date, p_to date, p_login text default null) returns setof public.shift_log
language sql stable security definer set search_path = public as $$
  select l.* from shift_log l where (l.at at time zone shift_tz())::date between p_from and p_to and (p_login is null or l.login = p_login)
     and (l.login = (shift_me()).login or shift_can(l.role)) order by l.id desc limit 1000 $$;

create or replace function public.shift_cfg_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); c jsonb; old jsonb := shift_cfg();
begin
  if not coalesce(me.owner, false) then raise exception 'Настройки табеля меняет владелец'; end if;
  c := old || jsonb_build_object('on', coalesce((p ->> 'on')::boolean, false), 'start', to_char((p ->> 'start')::time, 'HH24:MI'), 'end', to_char((p ->> 'end')::time, 'HH24:MI'),
    'buf', least(120, greatest(5, (p ->> 'buf')::int)), 'r', least(2000, greatest(50, (p ->> 'r')::int)),
    'lat', (p ->> 'lat')::double precision, 'lng', (p ->> 'lng')::double precision);
  if c ->> 'start' = c ->> 'end' then raise exception 'Начало и конец смены совпадают'; end if;
  update settings set value = c::text, updated_at = now() where key = 'shift_cfg';
  perform shift_note(me.login, null, 'cfg', (old ->> 'start') || '–' || (old ->> 'end'), (c ->> 'start') || '–' || (c ->> 'end'), case when (c ->> 'on')::boolean then 'табель включён' else 'табель выключен' end);
  return c;
end $$;

-- ── раз в минуту из функции ring: кому что прислать; здесь же закрываются закончившиеся смены ──
create or replace function public.shift_tick() returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := shift_cfg(); d shift_days; r record; out jsonb := '[]'; nxt timestamptz; fin timestamptz; buf interval;
begin
  if not coalesce((c ->> 'on')::boolean, false) then return out; end if;
  buf := make_interval(mins => coalesce((c ->> 'buf')::int, 30));
  -- за 5 минут до начала, если приход ещё не отметился
  for d in select s.* from shift_days s join staff w on w.login = s.login and w.active
            where s.plan = 'work' and not s.absent and s.came is null and s.push_at is null and s.day between current_date - 1 and current_date + 1
              and now() between shift_from(s) - interval '5 minutes' and shift_from(s) + buf loop
    update shift_days set push_at = now() where login = d.login and day = d.day;
    out := out || jsonb_build_object('to', jsonb_build_array(d.login), 'title', 'Смена с ' || shift_hm(shift_from(d)), 'body', 'Откройте панель в отеле, приход отметится сам', 'tag', 'shift-' || d.day);
  end loop;
  -- просьбы: сотруднику — «задержитесь», старшим его службы — «отпустите»; ответ — тому, кто просил
  for r in select q.*, s.name, s.role from shift_reqs q join staff s on s.login = q.login where q.status = 'new' and q.push_at is null and q.till > now() loop
    update shift_reqs set push_at = now() where id = r.id;
    out := out || jsonb_build_object('title', case when r.kind = 'stay' then 'Просят задержаться до ' || shift_hm(r.till) else r.name || ' просит отпустить в ' || shift_hm(r.till) end,
      'body', coalesce(r.note, 'Откройте панель и ответьте'), 'tag', 'shift-req-' || r.id,
      'to', case when r.kind = 'stay' then jsonb_build_array(r.login) else null end, 'boss_of', r.role, 'except', r.login);
  end loop;
  for r in select q.* from shift_reqs q where q.status <> 'new' and q.push_at is not null and q.push2_at is null and q.done_by is not null loop
    update shift_reqs set push2_at = now() where id = r.id;
    out := out || jsonb_build_object('to', jsonb_build_array(r.by_login), 'title', case when r.kind = 'leave' then case when r.status = 'yes' then 'Вас отпустили в ' || shift_hm(r.till) else 'Отпустить не могут' end
      else case when r.status = 'yes' then 'Останется до ' || shift_hm(r.till) else 'Не может задержаться' end end, 'body', coalesce(r.done_name, ''), 'tag', 'shift-req-' || r.id);
  end loop;
  -- смена закончилась и человек в панели больше не работает: обычные уведомления — со следующей смены
  for d in select s.* from shift_days s join staff w on w.login = s.login
            where s.plan = 'work' and not s.absent and s.shut_at is null and s.day between current_date - 2 and current_date + 1
              and now() > coalesce(s.left_t, shift_to(s)) + buf
              and (coalesce(w.shift_at, '-infinity') < now() - interval '10 minutes' or now() > coalesce(s.left_t, shift_to(s)) + interval '4 hours') loop
    fin := coalesce(d.left_t, shift_to(d));
    select min(shift_from(x)) into nxt from shift_days x where x.login = d.login and x.plan = 'work' and x.day > d.day and x.day <= d.day + 10;
    update shift_days set shut_at = now() where login = d.login and day = d.day;
    update staff set rest_until = greatest(coalesce(rest_until, '-infinity'), coalesce(nxt - buf, fin + interval '16 hours')) where login = d.login and coalesce(nxt - buf, fin + interval '16 hours') > now();
    perform shift_note(d.login, d.day, 'shut', null, shift_hm(fin), null);
  end loop;
  return out;
end $$;

-- снаружи доступны только эти функции; shift_tick — только серверу
do $$ declare f text; begin
  foreach f in array array['shift_cfg()', 'shift_tz()', 'shift_from(public.shift_days)', 'shift_to(public.shift_days)', 'shift_hm(timestamptz)', 'shift_me()', 'shift_can(text)', 'shift_log_lock()', 'shift_rename()', 'shift_on(text)',
    'shift_note(text,date,text,text,text,text)', 'shift_guard(text)', 'shift_cur(text)', 'shift_json(public.shift_days)', 'shift_tick()', 'shift_my()', 'shift_here(boolean)', 'shift_say(date,text,timestamptz,text)',
    'shift_ask(text,date,text,timestamptz,text)', 'shift_answer(bigint,boolean)', 'shift_month(date,date)', 'shift_plan(jsonb,text)', 'shift_fix(text,date,timestamptz,timestamptz,boolean,text)',
    'shift_logs(date,date,text)', 'shift_cfg_save(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['shift_my()', 'shift_here(boolean)', 'shift_say(date,text,timestamptz,text)', 'shift_ask(text,date,text,timestamptz,text)', 'shift_answer(bigint,boolean)', 'shift_month(date,date)',
    'shift_plan(jsonb,text)', 'shift_fix(text,date,timestamptz,timestamptz,boolean,text)', 'shift_logs(date,date,text)', 'shift_cfg_save(jsonb)'] loop
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  execute 'grant execute on function public.shift_tick() to service_role';
end $$;
