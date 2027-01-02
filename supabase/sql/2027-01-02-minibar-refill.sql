-- Мини-бар у живущего гостя (решение 02.01.2027): сколько не хватает до полного набора, столько горничная записывает гостю
-- и столько же докладывает. Тогда каждая запись покрывает только время с прошлого пополнения, а при выезде они складываются.
--   minibar_items.par   — сколько штук должно стоять в номере (норма), задаёт владелец; пусто — норма не задана
--   room_state.mb_short — чего сейчас не хватает в мини-баре и что уже записано в счёт: {"id позиции": штук}; null — полный
-- Записанное прибавляет триггер на room_bills (room_bill_send не меняется), отмена записи вычитает. Пополнение («Убрано»,
-- «Мини-бар пополнен») пишет панель вместе со статусом номера. Повторный запуск безопасен.

alter table public.minibar_items add column if not exists par int;
alter table public.room_state add column if not exists mb_short jsonb;
grant update (mb_short) on public.room_state to authenticated; -- строки по-прежнему ограничивает политика room_state

-- сколько чего взято из мини-бара по счёту; просьба проверить (asked) и отменённый счёт не считаются, порча тоже
create or replace function public.bar_taken(p_status text, p_items jsonb) returns table (id text, n int)
language sql immutable set search_path to '' as $$
  select i ->> 'id', sum((i ->> 'n')::int)::int
  from jsonb_array_elements(case when p_status in ('ok', 'sent', 'paid', 'waived') and jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end) i
  where coalesce(i ->> 'kind', 'bar') = 'bar' and i ->> 'id' is not null group by 1 $$;

create or replace function public.room_bar_short() returns trigger language plpgsql security definer set search_path to '' as $function$
declare was jsonb; res jsonb;
begin
  if tg_op = 'UPDATE' then
    if new.room is distinct from old.room then return new; end if; -- счёт переехал за гостем: в холодильниках ничего не изменилось
    if new.status is not distinct from old.status and new.items is not distinct from old.items then return new; end if;
    -- старую запись отменяют задним числом: мини-бар с тех пор уже пополнили
    if new.status = 'cancelled' and old.sent_at < now() - interval '24 hours' then return new; end if;
  end if;
  select coalesce(mb_short, '{}'::jsonb) into was from public.room_state where room = new.room for update;
  if not found then return new; end if;
  select jsonb_object_agg(x.id, x.n) into res from (
    select d.id, sum(d.n)::int as n from (
      select key as id, value::int as n from jsonb_each_text(was)
      union all select b.id, b.n from public.bar_taken(new.status, new.items) b
      union all select b.id, -b.n from public.bar_taken(case when tg_op = 'UPDATE' then old.status end, case when tg_op = 'UPDATE' then old.items end) b
    ) d group by d.id having sum(d.n) > 0) x;
  if coalesce(res, '{}'::jsonb) <> was then update public.room_state set mb_short = res where room = new.room; end if;
  return new;
exception when others then return new; -- счёт гостю важнее подсказки о пополнении
end $function$;
drop trigger if exists room_bar_short on public.room_bills;
create trigger room_bar_short after insert or update on public.room_bills for each row execute function public.room_bar_short();

-- норма на номер: как и цены, меняет только владелец
create or replace function public.minibar_par_save(p_rows jsonb) returns void
language plpgsql security definer set search_path to '' as $function$
begin
  if not exists (select 1 from public.staff where active and owner and lower(email) = lower(auth.jwt() ->> 'email')) then
    raise exception 'Норму мини-бара меняет владелец';
  end if;
  update public.minibar_items m set par = case when r.par between 1 and 99 then r.par end
  from jsonb_to_recordset(p_rows) as r(id bigint, par int) where m.id = r.id and m.kind = 'bar';
end $function$;

revoke all on function public.bar_taken(text, jsonb), public.room_bar_short(), public.minibar_par_save(jsonb) from public, anon;
grant execute on function public.minibar_par_save(jsonb) to authenticated;
