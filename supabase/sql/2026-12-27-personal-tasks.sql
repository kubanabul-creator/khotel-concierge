-- Личные поручения: одно поручение нескольким выбранным людям — у каждого своя заявка (tickets.for_login),
-- вместе их держит group_id. Просьб гостей не касается: у них for_login пуст, всё по-прежнему.
-- Применять после 2026-12-27-shift.sql (нужна staff.shift_at) и ДО выкладки функций concierge и ring.

alter table public.tickets add column if not exists for_login text;
alter table public.tickets add column if not exists for_name  text;
alter table public.tickets add column if not exists group_id  uuid;
create index if not exists tickets_group_id on public.tickets (group_id) where group_id is not null;

-- кому можно дать поручение: все действующие сотрудники, кто на смене и на скольких устройствах включены уведомления
create or replace function public.task_people() returns table (login text, name text, role text, on_shift boolean, phones int)
language sql stable security definer set search_path = public as $$
  select s.login::text, s.name::text, s.role::text,
         coalesce(s.shift_at > now() - interval '12 hours', false) and (s.rest_until is null or s.rest_until <= now()),
         (select count(*)::int from push_subscriptions p where p.login = s.login)
    from staff s
   where s.active and has_access('assign')
   order by s.name;
$$;
revoke all on function public.task_people() from public, anon;
grant execute on function public.task_people() to authenticated;

-- Адресата ставит только тот, кому открыты «Поручения»; имя берём из staff, а не из запроса.
-- Принимает и закрывает личную заявку адресат, владелец или «Все службы»; отменить непринятую может тот, кому открыты «Поручения».
-- Дополняет tickets_act_guard, его не заменяет. Вызовы с сервера (без входа сотрудника) не ограничиваем.
create or replace function public.tickets_personal() returns trigger
language plpgsql security definer set search_path = public as $$
declare me staff%rowtype; mail text := lower(auth.jwt() ->> 'email');
begin
  if tg_op = 'INSERT' then
    if new.for_login is null then new.for_name := null; new.group_id := null; return new; end if;
    if mail is not null and not has_access('assign') then raise exception 'Нет права давать поручения'; end if;
    select s.name into new.for_name from staff s where s.login = new.for_login and s.active;
    if not found then raise exception 'Такого сотрудника нет'; end if;
    return new;
  end if;
  new.for_login := old.for_login; new.for_name := old.for_name; new.group_id := old.group_id;
  if old.for_login is null or mail is null or new.status is not distinct from old.status then return new; end if;
  select * into me from staff s where lower(s.email) = mail and s.active;
  if me.login = old.for_login or me.owner or me.role = 'all' then return new; end if;
  if old.status = 'new' and new.status = 'cancelled' and has_access('assign') then return new; end if;
  raise exception 'Это личное поручение: его выполняет %', old.for_name;
end $$;
drop trigger if exists tickets_personal on public.tickets;
create trigger tickets_personal before insert or update on public.tickets for each row execute function public.tickets_personal();
