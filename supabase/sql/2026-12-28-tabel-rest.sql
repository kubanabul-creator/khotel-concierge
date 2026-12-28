-- «Табель»: к началу смены по графику уведомления возвращаются сами (28.12.2026). Применять после 2026-12-28-tabel-plan.sql.
-- Кнопка «Смена закончена» ставит staff.rest_until на 16 часов и график не знает. Кто нажал её в 20:00, а завтра снова с 08:00,
-- до полудня не получал бы обычных заявок, если приход не отметился. Меняется одна строка в первом цикле, остальное — как было.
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
    -- «Смена закончена» вчера вечером действует 16 часов: без этой строки уведомления вернулись бы только к полудню
    update staff set rest_until = null where login = d.login and rest_until > now();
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
revoke all on function public.shift_tick() from public, anon, authenticated;
grant execute on function public.shift_tick() to service_role;
