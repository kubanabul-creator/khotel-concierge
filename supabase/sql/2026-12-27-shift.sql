-- «Кто на смене» для подсказки «@ Кому» в «Ленте смены» (docs/feed.js). Применяет владелец миграцией.
-- Смена началась: сотрудник открыл панель или нажал «Я на смене». Закончилась: «Смена закончена» (staff.rest_until)
-- или 12 часов без захода в панель — забытая кнопка никого не держит на смене.

alter table public.staff add column if not exists shift_at timestamptz;

-- панель зовёт при открытии и пока она на экране; отдыхающего на смену не возвращает
create or replace function public.shift_seen() returns void
language sql security definer set search_path = public as $$
  update staff s set shift_at = now()
   where lower(s.email) = lower(auth.jwt() ->> 'email') and s.active
     and (s.rest_until is null or s.rest_until <= now())
     and (s.shift_at is null or s.shift_at < now() - interval '5 minutes');
$$;

-- все действующие сотрудники: полный список нужен, чтобы различать тёзок; в подсказку идут только on_shift
create or replace function public.feed_people() returns table (login text, name text, role text, on_shift boolean)
language sql stable security definer set search_path = public as $$
  select s.login::text, s.name::text, s.role::text,
         coalesce(s.shift_at > now() - interval '12 hours', false) and (s.rest_until is null or s.rest_until <= now())
    from staff s
   where s.active and has_access('feed')
   order by s.name;
$$;

revoke all on function public.shift_seen(), public.feed_people() from public, anon;
grant execute on function public.shift_seen(), public.feed_people() to authenticated;
