-- «Убрано» сразу делает номер готовым к заселению (решение владельца 31.12.2026): приёмки старшей горничной больше нет.
-- Статуса «Ждёт проверки» (hk = 'cleaned') в room_state не бывает: что бы ни прислала старая открытая страница или сводка,
-- база сохраняет 'inspected' («Готов к заселению»). В истории room_events запись «Убрано» остаётся с hk = 'cleaned': по ней
-- считаются «убран в 15:12» и кто сколько убрал.
create or replace function public.room_state_ready() returns trigger language plpgsql set search_path to '' as $function$
begin
  if new.hk = 'cleaned' then new.hk := 'inspected'; end if;
  return new;
end $function$;
drop trigger if exists room_state_ready on public.room_state;
create trigger room_state_ready before insert or update on public.room_state for each row execute function public.room_state_ready();

-- номера, которые сейчас ждут проверки, уже убраны: они готовы
update public.room_state set hk = 'inspected' where hk = 'cleaned';

create or replace function public.feed_from_room_event() returns trigger language plpgsql security definer set search_path to '' as $function$
declare e text; t text; r text;
begin
  if new.kind = 'checkin' then e := 'checkin'; t := 'Заезд' || coalesce(' · ' || nullif(new.text, ''), '');
  elsif new.kind = 'checkout' then e := 'checkout'; t := 'Выезд — ' || coalesce(nullif(new.text, ''), 'номер в уборку')
    || case when public.room_checked(new.room) then ' · номер уже проверен' else ' · проверьте мини-бар' end;
  elsif new.kind = 'extend' then e := 'extend'; t := 'Гость продлил' || coalesce(' ' || new.text, '');
  elsif new.kind = 'status' and new.text in ('нужна генеральная уборка', 'генеральная уборка снята') then
    e := 'note'; t := case when new.text like 'нужна%' then 'Нужна генеральная уборка' else 'Генеральная уборка снята' end;
  elsif new.kind = 'status' and new.hk = 'cleaning' then e := 'cleaning'; t := 'Уборка начата' || coalesce(' (' || new.text || ')', '');
  elsif new.kind = 'status' and new.hk = 'cleaned' then e := 'cleaned';
    t := 'Убрано' || coalesce(' (' || nullif(new.text, '') || ')', '')
      || case when exists (select 1 from public.room_state s where s.room = new.room and s.occupied) then '' else ', номер готов к заселению' end;
  elsif new.kind = 'status' and new.hk = 'ooo' then e := 'ooo'; t := 'Снят с продажи' || coalesce(': ' || nullif(new.text, ''), '');
  elsif new.kind = 'status' and new.hk = 'dirty' then e := 'sale'; t := coalesce(nullif(new.text, ''), 'Нужна уборка');
  elsif new.kind = 'inspect' and new.ok then e := 'ready'; t := 'Готов к заселению';
  elsif new.kind = 'inspect' then e := 'back'; t := 'Вернули на уборку' || coalesce(': ' || nullif(new.text, ''), '');
  elsif new.kind = 'minibar' then e := 'minibar';
    select case when bool_or(i ->> 'kind' = 'fine') then case when bool_and(i ->> 'kind' = 'fine') then 'Штрафы: ' else 'Мини-бар и штрафы: ' end else 'Мини-бар: ' end
        || string_agg((i ->> 'name') || ' ×' || (i ->> 'n'), ', ') || case when coalesce(new.total, 0) > 0 then ' = ' || new.total || ' сом' else '' end
      into t from jsonb_array_elements(coalesce(new.items, '[]'::jsonb)) i;
    t := coalesce(t, case when new.bill_id is not null then 'Номер проверен: всё в порядке' else 'Мини-бар: норма' end) || case when new.bill_id is not null then coalesce('. ' || nullif(new.text, ''), '') else '' end;
  elsif new.kind = 'note' then e := 'note'; t := coalesce(nullif(new.text, ''), 'Фото');
  elsif new.kind = 'handover' then e := 'handover'; t := 'Следующей смене: ' || coalesce(new.text, '');
  else return new; end if;
  select role into r from public.staff where login = new.by_login;
  insert into public.feed (kind, ev, room, text, photo, media_bucket, by_name, by_login, by_role, event_id)
  values ('event', e, new.room, coalesce(t, e), new.photo, 'room-photos', new.by_name, new.by_login, r, new.id);
  return new;
exception when others then return new;
end $function$;
