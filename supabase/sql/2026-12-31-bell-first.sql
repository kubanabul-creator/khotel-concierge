-- Беллбой первым (31.12.2026). Заявки инженеру (eng) и охране (security) сначала получает беллбой, в любое время суток:
-- from_role — служба, которой заявка предназначена. Не справится сам — «Передать технику» / «Передать охране» (ticket_to_eng).
-- Продолжение 2026-12-31-eng-hours.sql: функции eng_on, eng_next, eng_tick не меняются. Выкладывать после функций concierge и ring.

create or replace function public.tickets_route_empty() returns trigger
language plpgsql security definer set search_path to '' as $function$
begin
  -- завтрак в номер относит официант, а готовит кухня: ей заявка видна (текст собирает breakfastTask в rules.ts)
  if new.staff_role = 'waiter' and new.also_role is null and new.task_ru ~* 'завтрак в номер' then new.also_role := 'kitchen'; end if;
  if new.staff_role is null or new.staff_role = 'front' or coalesce(new.demo, false) then return new; end if;
  -- техник и охрана: первым идёт беллбой. Личное поручение остаётся тому, кого назвали.
  -- Все беллбои нажали «Смена закончена» — заявка идёт сразу в свою службу; вне часов техника — всё равно беллбою
  if new.staff_role in ('eng', 'security') and new.for_login is null
     and exists (select 1 from public.staff s where s.active and s.role = new.staff_role)
     and exists (select 1 from public.staff s where s.active and s.role = 'bell'
       and (s.rest_until is null or s.rest_until < now() or (new.staff_role = 'eng' and not public.eng_on(now())))) then
    new.from_role := new.staff_role;
    new.staff_role := 'bell';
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

-- Беллбой передаёт заявку службе, которой она предназначена (from_role). Технику вне его часов — «оставить»: ждёт начала смены.
-- Охране — всегда сразу, и срочная остаётся срочной. Нажимает беллбой, владелец или «Все службы»
create or replace function public.ticket_to_eng(p_id bigint, p_note text default null) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare t record; me record; nxt timestamptz; svc text;
begin
  select name, role, owner into me from public.staff where active and lower(email) = lower(auth.jwt() ->> 'email') limit 1;
  if me.name is null then raise exception 'Нет доступа'; end if;
  select * into t from public.tickets where id = p_id and not coalesce(demo, false) for update;
  if t.id is null then raise exception 'Нет такой заявки'; end if;
  if t.staff_role in ('eng', 'security') then raise exception 'Заявка уже передана'; end if;
  svc := t.from_role;
  if t.staff_role <> 'bell' or svc is null or svc not in ('eng', 'security') then raise exception 'Эту заявку беллбой ведёт сам'; end if;
  if not (coalesce(me.owner, false) or me.role in ('all', 'bell')) then raise exception 'Передать заявку может беллбой'; end if;
  if t.status not in ('new', 'accepted') then raise exception 'Заявка уже закрыта'; end if;
  if not exists (select 1 from public.staff where active and role = svc) then
    raise exception 'В службе «%» никого нет. Скажите ресепшну', case svc when 'eng' then 'Инженер' else 'Охрана' end;
  end if;
  if svc = 'eng' and not public.eng_on(now()) then
    nxt := public.eng_next(now());
    if nxt is null then raise exception 'В табеле у техника нет рабочих дней. Скажите ресепшну'; end if;
  end if;
  perform set_config('kh.act', '1', true);
  update public.tickets set staff_role = svc, from_role = null, also_role = 'bell', status = 'new', accepted_by = null, accepted_at = null,
    urgent = case when svc = 'security' then urgent else false end,
    hold_until = nxt, hold_sent_at = case when nxt is null then now() end, held_at = now(), held_by = me.name,
    held_note = nullif(left(btrim(coalesce(p_note, '')), 300), ''), esc_level = 0, nag_at = null, ring_at = null, push_sent = null
    where id = p_id;
  perform set_config('kh.act', '', true);
  perform public.hook_send(jsonb_build_object('action', 'hold_hook', 'id', p_id));
  return jsonb_build_object('hold_until', nxt, 'held_by', me.name);
end $function$;

-- пока заявка у беллбоя, принять её может и служба, которой она предназначена (срочную видят и получают обе)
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
     or (s.role in ('eng', 'security') and s.role = old.from_role)
     or (old.status <> 'new' and old.accepted_by = s.name)
     or (new.status = 'cancelled' and old.status = 'new' and old.reason = 'staff' and public.has_access('assign'))
  then return new; end if;
  raise exception 'Эту заявку принимает и закрывает та служба, которой она адресована';
end $function$;
