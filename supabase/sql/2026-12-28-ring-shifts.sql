-- Задача khotel-ring зовёт функцию ring раз в минуту, но только когда есть непринятые заявки.
-- «Табель» (shift_tick внутри ring) работает по тому же вызову, поэтому без заявок напоминания о смене,
-- просьбы «отпустить / задержаться» и закрытие смен опаздывали. Теперь, пока табель включён, ring зовётся каждую минуту.
-- Табель выключен — всё как раньше. Применено 28.12.2026 (просьба владельца после запроса Курманбека №5).
select cron.schedule('khotel-ring', '* * * * *', $$
  select public.ring_send('{}'::jsonb) where exists (
    select 1 from public.tickets where status = 'new' and not coalesce(demo, false) and (
      (urgent and created_at > now() - interval '30 minutes' and created_at < now() - interval '15 seconds')
      or (not urgent and late_at is null and staff_role <> 'front' and created_at between now() - interval '10 minutes' and now() - interval '5 minutes')))
  or coalesce((public.shift_cfg() ->> 'on')::boolean, false)
$$);
