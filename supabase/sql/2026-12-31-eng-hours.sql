-- Часы техника (решение владельца 31.12.2026). Техник (служба eng) работает пн–сб 09:00–18:00, беллбои — круглосуточно.
-- Вне его часов техническая заявка сразу идёт беллбою (from_role = 'eng'). Не может сделать без техника — «Оставить технику»:
-- заявка возвращается технику и молчит до начала его смены (hold_until). В 18:00 непринятые заявки техника переходят беллбою.
-- Отпуск, болезнь, другой день или часы — строка техника в «Табеле» (shift_days, утверждённая): она важнее общего правила.
-- Часть 1 — столбцы: выкладывать до функций concierge и ring, поведение они не меняют.
alter table public.tickets
  add column if not exists hold_until timestamptz,
  add column if not exists hold_sent_at timestamptz,
  add column if not exists held_at timestamptz,
  add column if not exists held_by text,
  add column if not exists held_note text;
comment on column public.tickets.hold_until is 'Заявка ждёт начала смены техника: до этого времени о ней не напоминаем';
comment on column public.tickets.held_by is 'Кто оставил заявку технику (беллбой)';

-- Часть 2 — поведение: выкладывать после функций.
insert into public.settings(key, value) values ('eng_hours', '{"days":[1,2,3,4,5,6],"from":"09:00","to":"18:00"}')
  on conflict (key) do nothing;

-- рабочее время техников в этот день (по одному отрезку на человека)
create or replace function public.eng_span(p_day date) returns table(a timestamptz, b timestamptz)
language sql stable security definer set search_path to 'public' as $$
  with c as (select value::jsonb v from settings where key = 'eng_hours'),
  h as (select coalesce(d.ps, (c.v ->> 'from')::time) f, coalesce(d.pe, (c.v ->> 'to')::time) t
          from c cross join staff s left join shift_days d on d.login = s.login and d.day = p_day and d.plan is not null
         where s.active and s.role = 'eng'
           and case when d.login is null then c.v -> 'days' @> to_jsonb(extract(isodow from p_day)::int) else d.plan = 'work' and not d.absent end)
  select (p_day + f) at time zone shift_tz(), (p_day + t + case when t <= f then interval '1 day' else interval '0' end) at time zone shift_tz() from h $$;

create or replace function public.eng_on(p_at timestamptz default now()) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from generate_series(0, 1) i, lateral eng_span((p_at at time zone shift_tz())::date - i) x where p_at >= x.a and p_at < x.b) $$;

create or replace function public.eng_next(p_at timestamptz default now()) returns timestamptz
language sql stable security definer set search_path to 'public' as $$
  select min(x.a) from generate_series(0, 60) i, lateral eng_span((p_at at time zone shift_tz())::date + i) x where x.a > p_at $$;

-- для панели: работает ли техник сейчас и когда начнёт
create or replace function public.eng_state() returns jsonb
language sql stable security definer set search_path to 'public' as $$
  select case when is_staff() then jsonb_build_object('on', eng_on(now()), 'next', eng_next(now()),
    'any', exists (select 1 from staff where active and role = 'eng'), 'bell', exists (select 1 from staff where active and role = 'bell')) end $$;

create or replace function public.tickets_route_empty() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  -- завтрак в номер относит официант, а готовит кухня: ей заявка видна (текст собирает breakfastTask в rules.ts)
  if new.staff_role = 'waiter' and new.also_role is null and new.task_ru ~* 'завтрак в номер' then new.also_role := 'kitchen'; end if;
  if new.staff_role is null or new.staff_role = 'front' or coalesce(new.demo, false) then return new; end if;
  -- техник не на смене: заявку берёт беллбой. Личное поручение технику остаётся ему.
  -- Гость просит ко времени, когда техник работает («завтра в 10»), — заявка ждёт техника, беллбоя не зовём
  if new.staff_role = 'eng' and new.for_login is null and not public.eng_on(now())
     and exists (select 1 from public.staff s where s.active and s.role = 'eng') then
    if new.due_at is not null and not coalesce(new.urgent, false) and public.eng_on(new.due_at) then
      new.hold_until := public.eng_next(now());
    elsif exists (select 1 from public.staff s where s.active and s.role = 'bell') then
      new.from_role := 'eng';
      new.staff_role := 'bell';
    end if;
    return new;
  end if;
  if exists (select 1 from public.staff s where s.active and (
       s.role = new.staff_role
       or (new.staff_role = 'laundry' and s.role in ('maid','senior'))
       or (new.staff_role = 'maid' and s.role = 'senior'))
       -- официантов один-два: все нажали «Смена закончена» — просьбу «сейчас» ведёт ресепшн, а завтрак к утру ждёт официанта
       and (new.staff_role <> 'waiter' or new.due_at > now() + interval '1 hour' or s.rest_until is null or s.rest_until < now())
     ) then return new; end if;
  if exists (select 1 from public.staff s where s.active and s.role = 'front') then
    new.from_role := new.staff_role;
    new.staff_role := 'front';
  end if;
  return new;
exception when others then return new;
end $function$;

-- «Оставить технику» (вне его часов) или «Передать технику» (в рабочее время): нажимает беллбой, владелец или «Все службы»
create or replace function public.ticket_to_eng(p_id bigint, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare t record; me record; nxt timestamptz;
begin
  select name, role, owner into me from public.staff where active and lower(email) = lower(auth.jwt() ->> 'email') limit 1;
  if me.name is null then raise exception 'Нет доступа'; end if;
  select * into t from public.tickets where id = p_id and not coalesce(demo, false) for update;
  if t.id is null then raise exception 'Нет такой заявки'; end if;
  if t.staff_role = 'eng' then raise exception 'Заявка уже у техника'; end if;
  if t.staff_role <> 'bell' or t.from_role is distinct from 'eng' then raise exception 'Это не техническая заявка'; end if;
  if not (coalesce(me.owner, false) or me.role in ('all', 'bell')) then raise exception 'Оставить технику может беллбой'; end if;
  if t.status not in ('new', 'accepted') then raise exception 'Заявка уже закрыта'; end if;
  if not exists (select 1 from public.staff where active and role = 'eng') then raise exception 'В службе «Инженер» никого нет'; end if;
  if not public.eng_on(now()) then
    nxt := public.eng_next(now());
    if nxt is null then raise exception 'В табеле у техника нет рабочих дней. Скажите ресепшну'; end if;
  end if;
  perform set_config('kh.act', '1', true);
  update public.tickets set staff_role = 'eng', from_role = null, also_role = 'bell', status = 'new', accepted_by = null, accepted_at = null, urgent = false,
    hold_until = nxt, hold_sent_at = case when nxt is null then now() end, held_at = now(), held_by = me.name,
    held_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''), esc_level = 0, nag_at = null, ring_at = null, push_sent = null
    where id = p_id;
  perform set_config('kh.act', '', true);
  perform public.hook_send(jsonb_build_object('action', 'hold_hook', 'id', p_id));
  return jsonb_build_object('hold_until', nxt, 'held_by', me.name);
end $function$;

-- Раз в минуту (escalate в concierge). Техник ушёл — непринятые заявки беллбою; техник пришёл — ждавшие заявки ему.
-- Возвращает, о чём уведомить: [{id, to}]
create or replace function public.eng_tick() returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare r jsonb := '[]'; nxt timestamptz;
begin
  if not exists (select 1 from public.staff where active and role = 'eng') then return r; end if;
  if public.eng_on(now()) then
    with u as (update public.tickets set hold_sent_at = now() where staff_role = 'eng' and status = 'new' and not coalesce(demo, false)
        and hold_until <= now() and hold_sent_at is null returning id)
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'to', 'eng')), '[]') into r from u;
    return r;
  end if;
  nxt := public.eng_next(now());
  if nxt is null then return r; end if;
  -- оставленные беллбоем (он уже сказал, что без техника никак) и просьбы ко времени техника — до следующей смены
  update public.tickets t set hold_until = nxt, hold_sent_at = null, esc_level = 0, nag_at = null
    where staff_role = 'eng' and status = 'new' and not coalesce(demo, false) and for_login is null
      and (hold_until is null or hold_until <= now()) and (held_by is not null or (due_at is not null and public.eng_on(due_at)));
  if exists (select 1 from public.staff where active and role = 'bell') then
    with u as (update public.tickets set staff_role = 'bell', from_role = 'eng', also_role = null, hold_until = null where staff_role = 'eng' and status = 'new'
        and not coalesce(demo, false) and for_login is null and held_by is null and (hold_until is null or hold_until <= now())
        and created_at > now() - interval '7 days' returning id)
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'to', 'bell')), '[]') into r from u;
  end if;
  return r;
end $function$;

-- аварию (срочную заявку вне часов техника) может принять и сам техник, если приехал
create or replace function public.tickets_act_guard() returns trigger
language plpgsql security definer set search_path to '' as $function$
declare m text := lower(auth.jwt() ->> 'email'); s record;
begin
  if coalesce(m, '') = '' or coalesce(current_setting('kh.act', true), '') = '1' then return new; end if;
  if new.status is not distinct from old.status and new.accepted_by is not distinct from old.accepted_by
     and new.decision is not distinct from old.decision then return new; end if;
  select name, role, owner into s from public.staff where active and lower(email) = m limit 1;
  if s.name is null then raise exception 'Нет доступа'; end if;
  if s.owner or s.role = 'all' or s.role = old.staff_role
     or (s.role = 'senior' and old.staff_role in ('maid', 'laundry'))
     or (s.role = 'maid' and old.staff_role = 'laundry')
     or (s.role = 'eng' and old.from_role = 'eng')
     or (old.status <> 'new' and old.accepted_by = s.name)
     or (new.status = 'cancelled' and old.status = 'new' and old.reason = 'staff' and public.has_access('assign'))
  then return new; end if;
  raise exception 'Эту заявку принимает и закрывает та служба, которой она адресована';
end $function$;

revoke all on function public.eng_span(date), public.eng_on(timestamptz), public.eng_next(timestamptz), public.eng_tick(), public.eng_state(), public.ticket_to_eng(bigint, text) from public, anon, authenticated;
grant execute on function public.eng_state(), public.ticket_to_eng(bigint, text) to authenticated;
grant execute on function public.eng_tick() to service_role;
