-- «На смене» показывает, когда человек был в сети: feed_people() отдаёт ещё время последнего захода и «отдыхает до».
-- Применять после 2026-12-27-shift.sql. Набор колонок изменился, поэтому функция пересоздаётся.

drop function if exists public.feed_people();
create function public.feed_people() returns table (login text, name text, role text, on_shift boolean, seen_at timestamptz, rest_until timestamptz)
language sql stable security definer set search_path = public as $$
  select s.login::text, s.name::text, s.role::text,
         coalesce(s.shift_at > now() - interval '12 hours', false) and (s.rest_until is null or s.rest_until <= now()),
         s.shift_at, s.rest_until
    from staff s
   where s.active and has_access('feed')
   order by s.name;
$$;
revoke all on function public.feed_people() from public, anon;
grant execute on function public.feed_people() to authenticated;

-- отметка точнее: не чаще раза в минуту (было раз в 5 минут)
create or replace function public.shift_seen() returns void
language sql security definer set search_path = public as $$
  update staff s set shift_at = now()
   where lower(s.email) = lower(auth.jwt() ->> 'email') and s.active
     and (s.rest_until is null or s.rest_until <= now())
     and (s.shift_at is null or s.shift_at < now() - interval '1 minute');
$$;
