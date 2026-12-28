-- «График» и «Табель» раздельно (28.12.2026). Применять после 2026-12-28-tabel-keepers.sql, до выкладки сайта.
-- Функции ring и tabel-out перевыкладывать не нужно. Повторно запускать 2026-12-27-tabel.sql и 2026-12-28-tabel-keepers.sql после этого файла нельзя: вернутся прежние функции.
--
-- График составляют на месяц вперёд: черновик → на утверждении → утверждён. Утверждённый сам переходит в табель, дальше в табеле отмечают,
-- как было на деле: приход, замены, опоздания. Хранится в той же строке shift_days: gp, gs, ge — график, plan, ps, pe — табель.
-- Поэтому неутверждённое нигде не действует: «На смене», напоминания, «Касса» смотрят только на plan.
-- Заполняет тот, кто назначен в настройках (shift_can), утверждает тот, кто проверяет табель (shift_checker): владелец и право tabel_all.

create table if not exists public.shift_plans (
  month date not null, role text not null,
  sent_by text, sent_name text, sent_at timestamptz, sent_push timestamptz,
  ok_by text, ok_name text, ok_at timestamptz, ok_push timestamptz,
  back_by text, back_name text, back_at timestamptz, back_note text, back_push timestamptz,
  primary key (month, role)
);
alter table public.shift_plans enable row level security;
revoke all on public.shift_plans from public, anon, authenticated;

-- перенос один раз: что уже стоит в табеле до конца этого месяца, считаем утверждённым; следующие месяцы становятся черновиками
do $$ declare e date := (date_trunc('month', now() at time zone 'Asia/Bishkek') + interval '1 month')::date; begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'shift_days' and column_name = 'gp') then return; end if;
  alter table public.shift_days add column gp text check (gp in ('work', 'off', 'vac', 'sick', 'train')), add column gs time, add column ge time;
  update public.shift_days set gp = plan, gs = ps, ge = pe where plan is not null;
  insert into public.shift_plans (month, role, ok_name, ok_at, ok_push)
    select distinct date_trunc('month', d.day)::date, s.role, 'перенесено', now(), now() from public.shift_days d join public.staff s on s.login = d.login where d.plan is not null and d.day < e on conflict do nothing;
  update public.shift_days set plan = null, ps = null, pe = null where day >= e and plan is not null;
end $$;

-- ── помощники ──
create or replace function public.shift_plan_is(p_role text, p_day date) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from shift_plans where month = date_trunc('month', p_day)::date and role = p_role and ok_at is not null) $$;
create or replace function public.shift_mon(p date) returns text language sql immutable as $$
  select (array['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'])[extract(month from p)::int] $$;
create or replace function public.shift_role_name(p text) returns text language sql stable security definer set search_path = public as $$
  select coalesce((select a.name from role_access a where a.role = p), jsonb_build_object('front', 'Ресепшн', 'senior', 'Старшая горничная', 'maid', 'Горничная', 'laundry', 'Прачечная', 'kitchen', 'Кухня',
    'waiter', 'Официант отеля', 'bell', 'Беллбой', 'eng', 'Инженер', 'security', 'Охрана', 'driver', 'Водитель', 'tours', 'Менеджер услуг') ->> p, p) $$;
create or replace function public.shift_plan_note(p_month date, p_role text, p_act text, p_note text default null) returns void language sql security definer set search_path = public as $$
  insert into shift_log (login, name, role, day, by_login, by_name, act, now, note)
  select m.login, m.name, p_role, p_month, m.login, m.name, p_act, p_role, nullif(left(trim(coalesce(p_note, '')), 300), '') from shift_me() m $$;
-- сколько графиков ждёт вошедшего: проверяющему — присланные, заполняющему — возвращённые
create or replace function public.shift_plan_wait() returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from shift_plans p where p.ok_at is null and p.month >= date_trunc('month', now() at time zone shift_tz())::date
     and case when shift_checker() then p.sent_at is not null else p.sent_at is null and p.back_at is not null and shift_can(p.role) end $$;

-- ── график ──
-- черновик: rows как у shift_plan. Дни, которые уже идут в табеле, не трогает
create or replace function public.shift_draft(p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare c jsonb := shift_cfg(); g record; n int; old text;
begin
  if jsonb_array_length(p_rows) > 3000 then raise exception 'Слишком много дней за один раз'; end if;
  for g in select r ->> 'login' login, count(*) n, min((r ->> 'day')::date) d0, max((r ->> 'day')::date) d1, count(*) filter (where r ->> 'plan' = 'work') w, min(r ->> 'plan') p
             from jsonb_array_elements(p_rows) r group by 1 loop
    perform shift_guard(g.login);
    if exists (select 1 from jsonb_array_elements(p_rows) r join staff s on s.login = g.login where r ->> 'login' = g.login and shift_plan_is(s.role, (r ->> 'day')::date)) then
      raise exception 'График уже утверждён. Изменения вносите в «Табеле»'; end if;
    select gp into old from shift_days where login = g.login and day = g.d0;
    perform shift_note(g.login, g.d0, 'gplan', case when g.n = 1 then coalesce(old, 'none') end, case when g.n = 1 then coalesce(g.p, 'none') else 'fill' end,
      case when g.n > 1 then to_char(g.d0, 'DD.MM') || '–' || to_char(g.d1, 'DD.MM') || ', смен: ' || g.w end);
  end loop;
  insert into shift_days as d (login, day, gp, gs, ge)
    select r ->> 'login', (r ->> 'day')::date, r ->> 'plan', case when r ->> 'plan' = 'work' then coalesce(nullif(r ->> 'ps', '')::time, (c ->> 'start')::time) end, case when r ->> 'plan' = 'work' then coalesce(nullif(r ->> 'pe', '')::time, (c ->> 'end')::time) end
      from jsonb_array_elements(p_rows) r
    on conflict (login, day) do update set gp = excluded.gp, gs = excluded.gs, ge = excluded.ge where d.plan is null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Этот день уже идёт в табеле, исправьте его там'; end if;
  return n;
end $$;

create or replace function public.shift_plan_send(p_month date, p_role text) returns void language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); m date := date_trunc('month', p_month)::date;
begin
  if me.login is null or not shift_can(p_role) then raise exception 'График этой службы ведёт другой сотрудник'; end if;
  if shift_plan_is(p_role, m) then raise exception 'График уже утверждён'; end if;
  if not exists (select 1 from shift_days d join staff s on s.login = d.login where s.role = p_role and d.gp is not null and d.day >= m and d.day < m + interval '1 month') then raise exception 'График ещё пустой'; end if;
  insert into shift_plans as p (month, role, sent_by, sent_name, sent_at) values (m, p_role, me.login, me.name, now())
    on conflict (month, role) do update set sent_by = excluded.sent_by, sent_name = excluded.sent_name, sent_at = now(), sent_push = null, back_at = null, back_note = null;
  perform shift_plan_note(m, p_role, 'gsend');
end $$;

-- утвердить: график становится табелем. Дни, которые в табеле уже есть, остаются как были
create or replace function public.shift_plan_ok(p_month date, p_role text) returns int language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); m date := date_trunc('month', p_month)::date; n int;
begin
  if not shift_checker() then raise exception 'Утверждает график владелец или тот, кому он это поручил'; end if;
  insert into shift_plans (month, role) values (m, p_role) on conflict do nothing;
  perform 1 from shift_plans where month = m and role = p_role for update;
  if shift_plan_is(p_role, m) then return 0; end if;
  update shift_days d set plan = d.gp, ps = d.gs, pe = d.ge from staff s
   where s.login = d.login and s.role = p_role and d.day >= m and d.day < m + interval '1 month' and d.plan is null and d.gp is not null;
  get diagnostics n = row_count;
  if n = 0 then raise exception 'График ещё пустой'; end if;
  update shift_plans set ok_by = me.login, ok_name = me.name, ok_at = now(), ok_push = null, back_at = null, back_note = null where month = m and role = p_role;
  perform shift_plan_note(m, p_role, 'gok');
  return n;
end $$;

-- вернуть на доработку. Утверждённый: будущие дни уходят из табеля обратно в черновик вместе с правками, прошедшие и сегодняшний остаются
create or replace function public.shift_plan_back(p_month date, p_role text, p_note text default null) returns void language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); m date := date_trunc('month', p_month)::date; today date := (now() at time zone shift_tz())::date; p shift_plans;
begin
  if not shift_checker() then raise exception 'Возвращает график владелец или тот, кому он это поручил'; end if;
  select * into p from shift_plans where month = m and role = p_role for update;
  if p.month is null or (p.ok_at is null and p.sent_at is null) then raise exception 'График и так в работе'; end if;
  if p.ok_at is not null then
    if (m + interval '1 month')::date <= today + 1 then raise exception 'Месяц уже прошёл. Исправляйте в «Табеле»'; end if;
    update shift_days d set gp = d.plan, gs = d.ps, ge = d.pe, plan = null, ps = null, pe = null, came = null, came_at = null, came_by = null, left_t = null, left_at = null, left_by = null, absent = false, push_at = null
      from staff s where s.login = d.login and s.role = p_role and d.day > today and d.day >= m and d.day < m + interval '1 month';
  end if;
  update shift_plans set ok_by = null, ok_name = null, ok_at = null, ok_push = null, sent_at = null, sent_push = null,
         back_by = me.login, back_name = me.name, back_at = now(), back_note = nullif(left(trim(coalesce(p_note, '')), 300), ''), back_push = null where month = m and role = p_role;
  perform shift_plan_note(m, p_role, 'gback', p_note);
end $$;

-- уведомления о графиках: только днём, службы одним сообщением (ждём 2 минуты, пока человек отправит остальные)
create or replace function public.shift_plan_tick() returns jsonb language plpgsql security definer set search_path = public as $$
declare r record; out jsonb := '[]'; too timestamptz := now() - interval '2 minutes';
begin
  if extract(hour from now() at time zone shift_tz()) not between 9 and 20 then return out; end if;
  for r in select month, string_agg(shift_role_name(role), ', ' order by role) t, array_agg(role) rs, min(sent_name) n from shift_plans where sent_at is not null and ok_at is null and sent_push is null group by month having max(sent_at) < too loop
    update shift_plans set sent_push = now() where month = r.month and role = any(r.rs);
    out := out || jsonb_build_object('title', 'График на ' || shift_mon(r.month) || ' ждёт утверждения', 'body', r.t, 'tag', 'plan-' || r.month,
      'to', (select coalesce(jsonb_agg(s.login), '[]') from staff s where s.active and (coalesce(s.owner, false)
         or coalesce((select to_jsonb(a.items) from role_access a where a.role = 'user:' || s.login), (select to_jsonb(a.items) from role_access a where a.role = s.role), '[]') ? 'tabel_all')));
  end loop;
  for r in select month, sent_by, string_agg(shift_role_name(role), ', ' order by role) t, array_agg(role) rs, max(back_note) note from shift_plans
            where back_at is not null and ok_at is null and sent_at is null and back_push is null group by month, sent_by having max(back_at) < too loop
    update shift_plans set back_push = now() where month = r.month and role = any(r.rs);
    if r.sent_by is not null then out := out || jsonb_build_object('title', 'График на ' || shift_mon(r.month) || ' вернули', 'body', r.t || coalesce(': ' || r.note, ''), 'tag', 'plan-' || r.month, 'to', jsonb_build_array(r.sent_by)); end if;
  end loop;
  -- сотрудникам — только когда табель включён: до этого раздела у них нет
  for r in select month, array_agg(role) rs, array_agg(sent_by) by_l from shift_plans where ok_at is not null and ok_push is null group by month having max(ok_at) < too loop
    update shift_plans set ok_push = now() where month = r.month and role = any(r.rs);
    out := out || jsonb_build_object('title', 'График на ' || shift_mon(r.month) || ' утверждён', 'body', 'Откройте «Табель»', 'tag', 'plan-' || r.month,
      'to', (select coalesce(jsonb_agg(s.login), '[]') from staff s where s.active and (s.login = any(r.by_l) or (coalesce((shift_cfg() ->> 'on')::boolean, false) and s.role = any(r.rs)
         and exists (select 1 from shift_days d where d.login = s.login and d.plan is not null and d.day >= r.month and d.day < r.month + interval '1 month')))));
  end loop;
  return out;
end $$;

create or replace function public.shift_rename_plans() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update shift_plans set sent_by = case when sent_by = old.login then new.login else sent_by end, ok_by = case when ok_by = old.login then new.login else ok_by end, back_by = case when back_by = old.login then new.login else back_by end where old.login in (sent_by, ok_by, back_by);
  return null;
end $$;
drop trigger if exists shift_rename_plans on public.staff;
create trigger shift_rename_plans after update of login on public.staff for each row when (old.login is distinct from new.login) execute function public.shift_rename_plans();

-- ── прежние функции с добавлениями ──
create or replace function public.shift_my() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff := shift_me();
begin
  if me.login is null then return null; end if;
  return jsonb_build_object('cfg', shift_cfg(), 'boss', exists (select 1 from staff s where s.active and not coalesce(s.owner, false) and shift_can(s.role)), 'now', now(), 'plan_wait', shift_plan_wait(), 'cur', shift_json(shift_cur(me.login)),
    'stay', (select to_jsonb(r) from shift_reqs r where r.login = me.login and r.kind = 'stay' and r.status = 'new' and r.till > now() order by id desc limit 1),
    'leave', (select to_jsonb(r) from shift_reqs r where r.login = me.login and r.kind = 'leave' and r.created_at > now() - interval '12 hours' order by id desc limit 1),
    'wait', (select count(*) from shift_reqs r join staff s on s.login = r.login where r.kind = 'leave' and r.status = 'new' and r.till > now() - interval '2 hours' and r.login <> me.login and shift_can(s.role)));
end $$;

create or replace function public.shift_month(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff := shift_me();
begin
  if me.login is null then return null; end if;
  if p_to - p_from > 62 then raise exception 'Слишком большой срок'; end if;
  return jsonb_build_object('cfg', shift_cfg(), 'now', now(), 'me', me.login,
    'check', shift_checker(), 'checks', (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(k.month, 'YYYY-MM'), 'role', k.role, 'login', k.login, 'name', k.name, 'at', k.at) order by k.at), '[]')
                 from shift_checks k where k.month between date_trunc('month', p_from)::date and p_to and shift_can(k.role)),
    -- графики: состояние каждой службы от открытого месяца до следующего. Сотруднику — только утверждён ли его собственный
    'plans', (select coalesce(jsonb_agg(case when shift_can(p.role) then to_jsonb(p) - 'sent_push' - 'ok_push' - 'back_push' else jsonb_build_object('month', p.month, 'role', p.role, 'ok_at', p.ok_at) end || jsonb_build_object('month', to_char(p.month, 'YYYY-MM'))), '[]')
                from shift_plans p where p.month between date_trunc('month', p_from)::date and greatest(p_to, (now() at time zone shift_tz() + interval '1 month')::date) and (p.role = me.role or shift_can(p.role))),
    'log', me.owner or has_access('tabel_all') or has_access('tabel'),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('login', s.login, 'name', s.name, 'role', s.role, 'active', s.active, 'edit', shift_can(s.role)) order by s.name), '[]')
                 from staff s where not coalesce(s.owner, false) and (s.login = me.login or shift_can(s.role))
                  and (s.active or exists (select 1 from shift_days d where d.login = s.login and d.day between p_from and p_to))),
    'days', (select coalesce(jsonb_agg(case when shift_can(s.role) then shift_json(d) else shift_json(d) - 'gp' - 'gs' - 'ge' end), '[]') from shift_days d join staff s on s.login = d.login
              where d.day between p_from and p_to and (shift_can(s.role) or (s.login = me.login and d.plan is not null))),
    'reqs', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('name', s.name) order by r.id), '[]') from shift_reqs r join staff s on s.login = r.login
              where r.status = 'new' and r.till > now() - interval '2 hours' and (s.login = me.login or shift_can(s.role))));
end $$;

-- правка табеля: прежняя функция, но только после утверждения графика
create or replace function public.shift_plan(p_rows jsonb, p_note text default null) returns int language plpgsql security definer set search_path = public as $$
declare c jsonb := shift_cfg(); x record; g record; n int := 0; old text;
begin
  if jsonb_array_length(p_rows) > 3000 then raise exception 'Слишком много дней за один раз'; end if;
  -- в табель попадает только утверждённый график; дни, которые уже идут в табеле, правим всегда
  if exists (select 1 from jsonb_array_elements(p_rows) r join staff s on s.login = r ->> 'login'
              where not shift_plan_is(s.role, (r ->> 'day')::date) and not exists (select 1 from shift_days d where d.login = s.login and d.day = (r ->> 'day')::date and d.plan is not null)) then
    raise exception 'График на этот месяц ещё не утверждён'; end if;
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

create or replace function public.shift_tick() returns jsonb language plpgsql security definer set search_path = public as $$
declare c jsonb := shift_cfg(); d shift_days; r record; out jsonb := '[]'; nxt timestamptz; fin timestamptz; buf interval;
begin
  out := shift_plan_tick();
  if not coalesce((c ->> 'on')::boolean, false) then return out; end if;
  buf := make_interval(mins => coalesce((c ->> 'buf')::int, 30));
  -- за 5 минут до начала, если приход ещё не отметился
  for d in select s.* from shift_days s join staff w on w.login = s.login and w.active
            where s.plan = 'work' and not s.absent and s.came is null and s.push_at is null and s.day between current_date - 1 and current_date + 1
              and now() between shift_from(s) - interval '5 minutes' and shift_from(s) + buf loop
    update shift_days set push_at = now() where login = d.login and day = d.day;
    out := out || jsonb_build_object('to', jsonb_build_array(d.login), 'title', 'Смена с ' || shift_hm(shift_from(d)), 'body', 'Откройте панель в отеле, приход отметится сам', 'tag', 'shift-' || d.day);
  end loop;
  -- просьбы: сотруднику — «задержитесь», тем, кто ведёт его табель, — «отпустите»; ответ — тому, кто просил
  for r in select q.*, s.name, s.role from shift_reqs q join staff s on s.login = q.login where q.status = 'new' and q.push_at is null and q.till > now() loop
    update shift_reqs set push_at = now() where id = r.id;
    out := out || jsonb_build_object('title', case when r.kind = 'stay' then 'Просят задержаться до ' || shift_hm(r.till) else r.name || ' просит отпустить в ' || shift_hm(r.till) end,
      'body', coalesce(r.note, 'Откройте панель и ответьте'), 'tag', 'shift-req-' || r.id,
      'to', case when r.kind = 'stay' then jsonb_build_array(r.login) else shift_boss(r.role, r.login) end, 'boss_of', r.role, 'except', r.login);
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

do $$ declare f text; begin
  foreach f in array array['shift_plan_is(text,date)', 'shift_mon(date)', 'shift_role_name(text)', 'shift_plan_note(date,text,text,text)', 'shift_plan_wait()', 'shift_draft(jsonb)', 'shift_plan_send(date,text)', 'shift_plan_ok(date,text)',
    'shift_plan_back(date,text,text)', 'shift_plan_tick()', 'shift_rename_plans()', 'shift_my()', 'shift_month(date,date)', 'shift_plan(jsonb,text)', 'shift_tick()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['shift_draft(jsonb)', 'shift_plan_send(date,text)', 'shift_plan_ok(date,text)', 'shift_plan_back(date,text,text)', 'shift_my()', 'shift_month(date,date)', 'shift_plan(jsonb,text)'] loop
    execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
  execute 'grant execute on function public.shift_tick() to service_role';
end $$;
