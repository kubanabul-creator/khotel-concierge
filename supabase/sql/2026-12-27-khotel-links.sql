-- Данные именно K Hotel (другим отелям не применять): ссылки для отзывов и место отеля для «Табеля».
-- Заполняет только пустое: если в панели уже вписали своё, не трогает. Применять после 2026-12-27-tabel.sql.
-- Проверено 27.12.2026: обе ссылки открывают K Hotel, ссылка Google — сразу окно отзыва.

update public.settings
   set value = (value::jsonb
         || case when coalesce(value::jsonb ->> 'review_2gis', '') = '' then '{"review_2gis":"https://2gis.kg/bishkek/firm/70000001093690604/tab/reviews"}'::jsonb else '{}'::jsonb end
         || case when coalesce(value::jsonb ->> 'review_google', '') = '' then '{"review_google":"https://search.google.com/local/writereview?placeid=ChIJtTdMRTjJnjgRamBdXOZIU44"}'::jsonb else '{}'::jsonb end)::text,
       updated_at = now()
 where key = 'guest_card'
   and (coalesce(value::jsonb ->> 'review_2gis', '') = '' or coalesce(value::jsonb ->> 'review_google', '') = '');

-- точка отеля на карте (2ГИС и Google совпадают); сам табель остаётся выключенным, пока владелец не включит его в «Настройках»
update public.settings
   set value = (value::jsonb || '{"lat":42.82982,"lng":74.57879}'::jsonb)::text, updated_at = now()
 where key = 'shift_cfg' and value::jsonb ->> 'lat' is null;
