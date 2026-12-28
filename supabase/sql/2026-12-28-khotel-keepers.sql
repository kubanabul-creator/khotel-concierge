-- Данные именно K Hotel (другим отелям не применять): кто заполняет табель. После 2026-12-28-tabel-keepers.sql.
-- Хаускипинг — старшая горничная, охрана, беллбои, инженер, кухня и сам ресепшн — ресепшн. Проверяют владелец и бухгалтер (право tabel_all).
-- Если старших несколько, а заполняет одна, владелец выбирает её по имени в «Табель» → «Настройки» → «Кто заполняет».
-- Уже сделанный в настройках выбор не трогает.
update public.settings
   set value = (value::jsonb || jsonb_build_object('keep', '{"senior":"@senior","maid":"@senior","laundry":"@senior","front":"@front","bell":"@front","eng":"@front","security":"@front","kitchen":"@front"}'::jsonb || coalesce(value::jsonb -> 'keep', '{}')))::text,
       updated_at = now()
 where key = 'shift_cfg';
