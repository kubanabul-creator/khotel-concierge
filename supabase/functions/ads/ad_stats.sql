-- Счётчик рекламы на экране гостя. Без номеров и гостей: только день (Бишкек), событие, язык и количество.
create table public.ad_stats (
  day date not null, ad text not null, ev text not null, lang text not null, n integer not null default 0,
  primary key (day, ad, ev, lang)
);
alter table public.ad_stats enable row level security;
revoke all on public.ad_stats from anon, authenticated;
create function public.ad_hit(p_ad text, p_ev text, p_lang text) returns void language sql set search_path = '' as $$
  insert into public.ad_stats (day, ad, ev, lang, n) values ((now() at time zone 'Asia/Bishkek')::date, p_ad, p_ev, p_lang, 1)
  on conflict (day, ad, ev, lang) do update set n = public.ad_stats.n + 1;
$$;
revoke execute on function public.ad_hit(text, text, text) from public, anon, authenticated;
grant execute on function public.ad_hit(text, text, text) to service_role;
