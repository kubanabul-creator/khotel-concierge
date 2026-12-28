-- «Табель»: общие входы (компьютер на ресепшне) не люди, строки в графике и табеле им не нужны. Применять после 2026-12-28-tabel-plan.sql, до выкладки сайта.
-- Список — settings.shift_cfg.skip: ["логин", …], меняет владелец в «Табель» → «Настройки». На права не влияет: такой вход может вести табель других.
-- Из таблиц их убирает страница; если у входа уже есть смены за месяц, строка остаётся. Старая страница поля не присылает: список сохраняется.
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
  if jsonb_typeof(p -> 'skip') = 'array' then
    c := c || jsonb_build_object('skip', (select coalesce(jsonb_agg(s.login order by s.login), '[]') from staff s where p -> 'skip' ? s.login)); end if;
  if p ->> 'pay' in ('plan', 'fact') then c := c || jsonb_build_object('pay', p ->> 'pay'); end if;
  if c ->> 'start' = c ->> 'end' then raise exception 'Начало и конец смены совпадают'; end if;
  update settings set value = c::text, updated_at = now() where key = 'shift_cfg';
  perform shift_note(me.login, null, 'cfg', (old ->> 'start') || '–' || (old ->> 'end'), (c ->> 'start') || '–' || (c ->> 'end'), case when (c ->> 'on')::boolean then 'табель включён' else 'табель выключен' end
    || case when coalesce(c -> 'keep', '{}') <> coalesce(old -> 'keep', '{}') then ', изменено, кто заполняет' else '' end || case when coalesce(c -> 'skip', '[]') <> coalesce(old -> 'skip', '[]') then ', изменено, кого нет в табеле' else '' end || case when coalesce(c ->> 'pay', 'plan') <> coalesce(old ->> 'pay', 'plan') then ', изменены часы для «Кассы»' else '' end);
  return c;
end $$;

-- владелец сменил логин: отметка переходит за ним
create or replace function public.shift_rename_skip() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update settings set value = (value::jsonb || jsonb_build_object('skip', (value::jsonb -> 'skip') - old.login || to_jsonb(new.login)))::text
   where key = 'shift_cfg' and coalesce(value::jsonb -> 'skip', '[]') ? old.login;
  return null;
end $$;
drop trigger if exists shift_rename_skip on public.staff;
create trigger shift_rename_skip after update of login on public.staff for each row when (old.login is distinct from new.login) execute function public.shift_rename_skip();

revoke all on function public.shift_cfg_save(jsonb), public.shift_rename_skip() from public, anon, authenticated;
grant execute on function public.shift_cfg_save(jsonb) to authenticated;
