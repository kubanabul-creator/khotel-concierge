-- «Табель»: кто заполняет каждую службу, проверка месяца и отдача табеля в «Кассу». Применять после 2026-12-27-tabel.sql,
-- до выкладки сайта. Функцию ring перевыкладывать не нужно. Старая страница с этой базой работает как раньше.
--
-- Решение владельца 28.12.2026: табель заполняют только здесь, «Касса» его читает и у себя не заводит.
-- Заполняет тот, кто назначен в «Табель» → «Настройки» (settings.shift_cfg.keep), проверяют владелец и те, у кого право tabel_all.
-- keep: {"служба": "@служба" | "логин"} — вся служба или один человек. Службы нет в списке — прежнее правило: право tabel на свою службу.

-- стажировка: в «Кассе» такая отметка есть, без неё она потерялась бы
alter table public.shift_days drop constraint if exists shift_days_plan_check;
alter table public.shift_days add constraint shift_days_plan_check check (plan in ('work', 'off', 'vac', 'sick', 'train'));

-- отметки «Проверено»: месяц и служба, у каждого проверяющего своя. С первой отметки заполняющие этот месяц больше не меняют
create table if not exists public.shift_checks (
  month date not null, role text not null, login text not null, name text, at timestamptz not null default now(),
  primary key (month, role, login)
);
alter table public.shift_checks enable row level security;
revoke all on public.shift_checks from public, anon, authenticated;

create or replace function public.shift_checker() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((shift_me()).owner, false) or ((shift_me()).login is not null and has_access('tabel_all')) $$;

-- кому вошедший ведёт табель: проверяющие — всем, назначенный — своим службам
create or replace function public.shift_can(p_role text) returns boolean language plpgsql stable security definer set search_path = public as $$
declare me staff := shift_me(); k text := shift_cfg() -> 'keep' ->> p_role;
begin
  if me.login is null then return false; end if;
  if me.owner or has_access('tabel_all') then return true; end if;
  if k is not null then return k = me.login or k = '@' || me.role; end if;
  return has_access('tabel') and (me.role = 'all' or me.role = p_role or (me.role = 'senior' and p_role in ('maid', 'laundry')));
end $$;

-- кому прислать просьбу «отпустите»: заполняющим, кто не отдыхает; нет таких — проверяющим, нет и их — владельцам.
-- null — служба никому не назначена, получателей по-старому выберет функция ring
create or replace function public.shift_boss(p_role text, p_except text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k text := shift_cfg() -> 'keep' ->> p_role; r jsonb;
begin
  if k is null then return null; end if;
  select jsonb_agg(s.login) into r from staff s where s.active and s.login <> p_except and (k = s.login or k = '@' || s.role) and coalesce(s.rest_until, '-infinity') < now();
  if r is null then
    select jsonb_agg(s.login) into r from staff s where s.active and s.login <> p_except and not coalesce(s.owner, false)
       and coalesce((select to_jsonb(a.items) from role_access a where a.role = 'user:' || s.login), (select to_jsonb(a.items) from role_access a where a.role = s.role), '[]') ? 'tabel_all';
  end if;
  if r is null then select jsonb_agg(s.login) into r from staff s where s.active and s.owner; end if;
  return coalesce(r, '[]');
end $$;

-- проверенный месяц закрыт для всех, кроме проверяющих. Одно место на все пути записи; сервер (вошедшего нет) закрывает смены как раньше
create or replace function public.shift_days_lock() returns trigger language plpgsql security definer set search_path = public as $$
declare n shift_days := case when tg_op = 'DELETE' then old else new end;
begin
  if tg_op = 'UPDATE' and (new.plan, new.ps, new.pe, new.came, new.left_t, new.absent) is not distinct from (old.plan, old.ps, old.pe, old.came, old.left_t, old.absent) then return new; end if;
  if (shift_me()).login is not null and not shift_checker() and exists (select 1 from shift_checks k join staff s on s.role = k.role
       where s.login = n.login and k.month = date_trunc('month', n.day)::date) then
    raise exception 'Этот месяц уже проверен. Исправить может тот, кто проверяет табель'; end if;
  return n;
end $$;
drop trigger if exists shift_days_lock on public.shift_days;
create trigger shift_days_lock before insert or update or delete on public.shift_days for each row execute function public.shift_days_lock();

-- «Проверено» и «Вернуть»: вернуть снимает отметки всех, иначе заполняющий остался бы закрыт
create or replace function public.shift_check(p_month date, p_role text, p_yes boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); m date := date_trunc('month', p_month)::date;
begin
  if not shift_checker() then raise exception 'Проверяет табель владелец или тот, кому он это поручил'; end if;
  if p_yes and (now() at time zone shift_tz())::date < (m + interval '1 month')::date then raise exception 'Месяц ещё не закончился'; end if;
  if p_yes then
    insert into shift_checks (month, role, login, name) values (m, p_role, me.login, me.name) on conflict do nothing;
  else delete from shift_checks where month = m and role = p_role; end if;
  if found then insert into shift_log (login, name, role, day, by_login, by_name, act, now) values (me.login, me.name, p_role, m, me.login, me.name, case when p_yes then 'check' else 'uncheck' end, p_role); end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('month', to_char(k.month, 'YYYY-MM'), 'role', k.role, 'login', k.login, 'name', k.name, 'at', k.at) order by k.at), '[]') from shift_checks k where k.month = m);
end $$;

-- Табель месяца для «Кассы», клетки в её виде: «12» — часы, «12+3» — задержался, off, отп, б/л, стж, н — не вышел.
-- shift_cfg.pay: plan (по умолчанию) — часы по графику, опоздания и задержки только в diff; fact — часы, отработанные на деле.
-- Без телефонов, логинов владельцев и координат. Зовёт только функция tabel-out.
create or replace function public.shift_export(p_month date) returns jsonb language sql stable security definer set search_path = public as $$
  with m as (select date_trunc('month', p_month)::date a, (date_trunc('month', p_month) + interval '1 month')::date b, coalesce(shift_cfg() ->> 'pay', 'plan') pay),
  h as (select d.login, extract(day from d.day)::int n, d.plan, d.absent, d.note, m.pay,
          extract(epoch from shift_to(d) - shift_from(d)) / 3600 base,
          round(extract(epoch from coalesce(d.left_t, shift_to(d)) - shift_to(d)) / 1800) / 2 x,
          greatest(0, floor(extract(epoch from coalesce(d.came, shift_from(d)) - shift_from(d)) / 60))::int late
        from shift_days d, m where d.day >= m.a and d.day < m.b and d.plan is not null),
  c as (select h.*, case when plan <> 'work' then (jsonb_build_object('off', 'off', 'vac', 'отп', 'sick', 'б/л', 'train', 'стж') ->> plan)
          when absent then 'н' when pay = 'plan' then trim_scale(round(base::numeric, 1))::text
          when x > 0 then trim_scale((round((base - late / 60.0) * 2) / 2)::numeric)::text || '+' || trim_scale(x::numeric)::text
          else trim_scale((round((base + x - late / 60.0) * 2) / 2)::numeric)::text end cell from h),
  -- norm: обычная длина плановой смены человека (чаще всего встречается за месяц, при равенстве — длинная). «Касса» делит на неё часы
  p as (select c.login, jsonb_object_agg(n::text, cell) days, trim_scale(round((mode() within group (order by base desc) filter (where plan = 'work'))::numeric, 1)) norm,
          coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('day', n, 'late', nullif(late, 0), 'hours', nullif(x, 0), 'absent', nullif(absent, false), 'note', note)) order by n)
            filter (where plan = 'work' and (absent or x <> 0 or late > 0)), '[]') diff from c group by c.login)
  select jsonb_build_object('month', to_char(m.a, 'YYYY-MM'), 'ndays', m.b - m.a, 'pay', m.pay, 'at', now(), 'norm', g.norm,
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', s.login, 'name', s.name, 'role', s.role, 'active', s.active, 'days', p.days, 'diff', p.diff, 'norm', coalesce(p.norm, g.norm),
        'position', coalesce((select a.name from role_access a where a.role = s.role), jsonb_build_object('front', 'Ресепшн', 'senior', 'Старшая горничная', 'maid', 'Горничная', 'laundry', 'Прачечная', 'kitchen', 'Повар',
          'waiter', 'Официант', 'bell', 'Беллбой', 'eng', 'Инженер', 'security', 'Охрана', 'driver', 'Водитель', 'tours', 'Менеджер услуг') ->> s.role, s.role),
        'checked', (select coalesce(jsonb_agg(k.name order by k.at), '[]') from shift_checks k where k.month = m.a and k.role = s.role)) order by s.role, s.name), '[]')
      from p join staff s on s.login = p.login))
  from m, (select round((extract(epoch from (e - s)) / 3600 + case when e <= s then 24 else 0 end)::numeric, 1) norm
    from (select (shift_cfg() ->> 'start')::time s, (shift_cfg() ->> 'end')::time e) t) g $$;

-- ── прежние функции с добавлениями ──
create or replace function public.shift_my() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me staff := shift_me();
begin
  if me.login is null then return null; end if;
  return jsonb_build_object('cfg', shift_cfg(), 'boss', exists (select 1 from staff s where s.active and not coalesce(s.owner, false) and shift_can(s.role)), 'now', now(), 'cur', shift_json(shift_cur(me.login)),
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
    'log', me.owner or has_access('tabel_all') or has_access('tabel'),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('login', s.login, 'name', s.name, 'role', s.role, 'active', s.active, 'edit', shift_can(s.role)) order by s.name), '[]')
                 from staff s where not coalesce(s.owner, false) and (s.login = me.login or shift_can(s.role))
                  and (s.active or exists (select 1 from shift_days d where d.login = s.login and d.day between p_from and p_to))),
    'days', (select coalesce(jsonb_agg(shift_json(d)), '[]') from shift_days d join staff s on s.login = d.login
              where d.day between p_from and p_to and (s.login = me.login or shift_can(s.role))),
    'reqs', (select coalesce(jsonb_agg(to_jsonb(r) || jsonb_build_object('name', s.name) order by r.id), '[]') from shift_reqs r join staff s on s.login = r.login
              where r.status = 'new' and r.till > now() - interval '2 hours' and (s.login = me.login or shift_can(s.role))));
end $$;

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

create or replace function public.shift_cfg_save(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me staff := shift_me(); c jsonb; old jsonb := shift_cfg();
begin
  if not coalesce(me.owner, false) then raise exception 'Настройки табеля меняет владелец'; end if;
  c := old || jsonb_build_object('on', coalesce((p ->> 'on')::boolean, false), 'start', to_char((p ->> 'start')::time, 'HH24:MI'), 'end', to_char((p ->> 'end')::time, 'HH24:MI'),
    'buf', least(120, greatest(5, (p ->> 'buf')::int)), 'r', least(2000, greatest(50, (p ->> 'r')::int)),
    'lat', (p ->> 'lat')::double precision, 'lng', (p ->> 'lng')::double precision);
  -- старая страница этих полей не присылает: остаются прежние
  if jsonb_typeof(p -> 'keep') = 'object' then
    c := c || jsonb_build_object('keep', (select coalesce(jsonb_object_agg(k, v), '{}') from jsonb_each_text(p -> 'keep') x(k, v) where coalesce(v, '') <> '')); end if;
  if p ->> 'pay' in ('plan', 'fact') then c := c || jsonb_build_object('pay', p ->> 'pay'); end if;
  if c ->> 'start' = c ->> 'end' then raise exception 'Начало и конец смены совпадают'; end if;
  update settings set value = c::text, updated_at = now() where key = 'shift_cfg';
  perform shift_note(me.login, null, 'cfg', (old ->> 'start') || '–' || (old ->> 'end'), (c ->> 'start') || '–' || (c ->> 'end'), case when (c ->> 'on')::boolean then 'табель включён' else 'табель выключен' end
    || case when coalesce(c -> 'keep', '{}') <> coalesce(old -> 'keep', '{}') then ', изменено, кто заполняет' else '' end || case when coalesce(c ->> 'pay', 'plan') <> coalesce(old ->> 'pay', 'plan') then ', изменены часы для «Кассы»' else '' end);
  return c;
end $$;

-- владелец сменил логин: назначение и отметка о проверке переходят за человеком
create or replace function public.shift_rename_keep() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update shift_checks set login = new.login where login = old.login;
  update settings set value = (value::jsonb || jsonb_build_object('keep', (select jsonb_object_agg(k, case when v = old.login then new.login else v end) from jsonb_each_text(value::jsonb -> 'keep') x(k, v))))::text
   where key = 'shift_cfg' and exists (select 1 from jsonb_each_text(coalesce(value::jsonb -> 'keep', '{}')) x(k, v) where v = old.login);
  return null;
end $$;
drop trigger if exists shift_rename_keep on public.staff;
create trigger shift_rename_keep after update of login on public.staff for each row when (old.login is distinct from new.login) execute function public.shift_rename_keep();

do $$ declare f text; begin
  foreach f in array array['shift_checker()', 'shift_can(text)', 'shift_boss(text,text)', 'shift_days_lock()', 'shift_rename_keep()', 'shift_check(date,text,boolean)', 'shift_export(date)', 'shift_my()', 'shift_month(date,date)', 'shift_tick()', 'shift_cfg_save(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['shift_check(date,text,boolean)', 'shift_my()', 'shift_month(date,date)', 'shift_cfg_save(jsonb)'] loop
    execute 'grant execute on function public.' || f || ' to authenticated'; end loop;
  execute 'grant execute on function public.shift_tick() to service_role';
  execute 'grant execute on function public.shift_export(date) to service_role';
end $$;
