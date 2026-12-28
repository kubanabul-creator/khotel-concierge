// «Табель» в тестовой копии: функции базы не переписаны на JS, а взяты из supabase/sql/2026-12-27-tabel.sql и выполняются настоящим
// Postgres прямо в странице (PGlite). Загружается при первом обращении к разделу, всё в памяти, до перезагрузки.
// ?tabel=off — выключен в настройках, none — функций в базе ещё нет.
// ?t=start | mid | end | over — моя смена: начнётся через 10 минут, идёт 3 часа, закончится через 10 минут, закончилась 6 минут назад. Без него — 08:00–20:00.
// ?geo=in | near | out | denied — где телефон: в отеле, рядом с большой погрешностью, далеко, доступ запрещён.
const Q = new URLSearchParams(location.search), MODE = Q.get('tabel') || 'on', HOTEL = [42.8746, 74.5698];
export const TABEL = MODE !== 'none';
window.__GEO = 0; // сколько раз спросили место
if (Q.get('geo')) Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition(ok, no) {
  window.__GEO++; const g = Q.get('geo'), p = { in: [0.0003, 20], near: [0.0027, 140], out: [0.09, 20] }[g];
  setTimeout(() => p ? ok({ coords: { latitude: HOTEL[0] + p[0], longitude: HOTEL[1], accuracy: p[1] } }) : no({ code: 1 }), 50); } } });

let db = null;
async function open(DB) {
  const { PGlite } = await import('https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.3.14/dist/index.js');
  const pg = new PGlite(), me = DB.staff[0];
  await pg.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create function auth.jwt() returns jsonb language sql stable as $$ select nullif(current_setting('app.jwt', true), '')::jsonb $$;
    create table settings(key text primary key, value text, updated_at timestamptz default now());
    create table staff(login text primary key, email text, name text, role text, owner boolean, active boolean default true, rest_until timestamptz, shift_at timestamptz);
    create table role_access(role text primary key, items text[], name text); create table push_subscriptions(login text);
    create function has_access(i text) returns boolean language sql stable security definer as $$ select coalesce((select s.owner or i = any(coalesce((select items from role_access where role = 'user:' || s.login), (select items from role_access where role = s.role), '{}')) from staff s where lower(email) = auth.jwt() ->> 'email'), false) $$;`);
  for (const f of ['tabel.sql', 'tabel-keepers.sql', 'khotel-keepers.sql', 'tabel-plan.sql', 'tabel-skip.sql', 'tabel-rest.sql']) await pg.exec(await (await fetch('./' + f)).text());
  for (const s of DB.staff) await pg.query('insert into staff(login,email,name,role,owner,active) values ($1,$2,$3,$4,$5,$6) on conflict do nothing', [s.login, s.email || s.login + '@staff.khotel.internal', s.name, s.role, !!s.owner, s.active !== false]);
  for (const a of DB.role_access) await pg.query('insert into role_access values ($1,$2) on conflict do nothing', [a.role, a.items]);
  await pg.query(`update settings set value = (value::jsonb || $1::jsonb)::text where key = 'shift_cfg'`, [JSON.stringify({ on: MODE === 'on', lat: HOTEL[0], lng: HOTEL[1] })]);
  // месяц: у каждого свой график, прошлое — с приходом вовремя, местами опоздание, задержка, ранний уход и «не замечен»
  await pg.exec(`insert into shift_days (login, day, plan, ps, pe)
      select s.login, d::date, case when (extract(day from d)::int + s.n) % 4 < 2 then 'work' else 'off' end, '08:00', '20:00'
        from (select login, row_number() over (order by login)::int n from staff where not coalesce(owner, false) and role <> 'eng') s,
             generate_series(date_trunc('month', now() at time zone 'Asia/Bishkek') - interval '1 month', date_trunc('month', now() at time zone 'Asia/Bishkek') + interval '1 month - 1 day', interval '1 day') d;
    update shift_days set ps = null, pe = null where plan = 'off';
    update shift_days d set came = shift_from(d) + case when extract(day from day)::int % 9 = 0 then interval '40 minutes' else interval '0' end, came_at = shift_from(d), came_by = 'geo', seen_at = shift_from(d),
           left_t = case extract(day from day)::int % 11 when 3 then shift_to(d) + interval '2 hours' when 7 then shift_to(d) - interval '3 hours' end
     where plan = 'work' and shift_to(d) < now() and (extract(day from day)::int + length(login)) % 7 <> 0;`);
  // прошлый и этот месяц утверждены; следующий: у горничных прислан на утверждение, у ресепшна черновик, у остальных пусто
  await pg.exec(`update shift_days set gp = plan, gs = ps, ge = pe;
    insert into shift_plans (month, role, ok_by, ok_name, ok_at, ok_push) select distinct date_trunc('month', d.day)::date, s.role, 'test', 'Владелец', now() - interval '20 days', now() from shift_days d join staff s using (login);
    insert into shift_days (login, day, gp, gs, ge) select login, d::date, x.p, case when x.p = 'work' then time '08:00' end, case when x.p = 'work' then time '20:00' end
      from (select login, role, row_number() over (order by login)::int n from staff where role in ('maid', 'front') and not coalesce(owner, false)) s, generate_series(date_trunc('month', now() at time zone 'Asia/Bishkek') + interval '1 month', date_trunc('month', now() at time zone 'Asia/Bishkek') + interval '2 month - 1 day', interval '1 day') d,
           lateral (select case when (extract(day from d)::int + s.n) % 4 < 2 then 'work' else 'off' end p) x where role = 'maid' or extract(day from d) < 25;
    insert into shift_plans (month, role, sent_by, sent_name, sent_at) select (date_trunc('month', now() at time zone 'Asia/Bishkek') + interval '1 month')::date, 'maid', login, name, now() from staff where role = 'senior' and active limit 1;
    update shift_days set plan = 'off', ps = null, pe = null where login = (select min(login) from staff where role = 'maid') and day = (now() at time zone 'Asia/Bishkek')::date + 1 and gp = 'work';
    update shift_days set plan = 'work', ps = '08:00', pe = '20:00' where login = (select max(login) from staff where role = 'maid') and day = (now() at time zone 'Asia/Bishkek')::date + 1 and gp = 'off';`);
  const T = { start: [10, 730], mid: [-180, 540], end: [-710, 10], over: [-726, -6] }[Q.get('t')];
  if (T) await pg.query(`insert into shift_days (login, day, plan, ps, pe) select $1, (a at time zone 'Asia/Bishkek')::date, 'work', date_trunc('minute', a at time zone 'Asia/Bishkek')::time, date_trunc('minute', b at time zone 'Asia/Bishkek')::time
      from (select now() + make_interval(mins => $2::int) a, now() + make_interval(mins => $3::int) b) x
    on conflict (login, day) do update set plan = 'work', ps = excluded.ps, pe = excluded.pe, came = null, came_at = null, came_by = null, seen_at = null, left_t = null, left_at = null`, [me.login, T[0], T[1]]);
  return pg;
}
// window.__sql('select …') — заглянуть в эту базу из консоли
window.__sql = async (q, p) => (await (await db).query(q, p)).rows;
let line = Promise.resolve();
export function tabelRpc(name, args, DB) {
  if (!TABEL || !/^shift_(my|here|say|ask|answer|month|plan|plan_send|plan_ok|plan_back|draft|fix|logs|cfg_save|check)$/.test(name)) return null;
  db ||= open(DB);
  return line = line.catch(() => {}).then(async () => {
    const pg = await db, k = Object.keys(args || {}), v = k.map(x => args[x] && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]), sig = k.map((x, i) => `${x} => $${i + 1}`).join(', ');
    await pg.exec(`set app.jwt = '${JSON.stringify({ email: window.__asEmail || DB.staff[0].email })}'; set role authenticated`);
    try { return { data: (await pg.query(name === 'shift_logs' ? `select coalesce(jsonb_agg(to_jsonb(x)), '[]') r from ${name}(${sig}) x` : `select to_jsonb(${name}(${sig})) r`, v)).rows[0].r, error: null }; }
    catch (e) { return { data: null, error: { code: e.code, message: e.message } }; }
    finally { await pg.exec('reset role'); }
  });
}
