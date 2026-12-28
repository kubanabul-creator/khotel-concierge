#!/bin/sh
# Тестовая копия панели персонала без входа: подставные данные вместо Supabase (mock-supabase.js).
# Запуск: sh tools/stafftest/build.sh, затем открыть out/staff.html (или out/guest.html — гостевая страница) через локальный сервер
# (в ~/Claude/.claude/launch.json это конфигурация khotel-stafftest, порт 8792).
cd "$(dirname "$0")" || exit 1
rm -rf out && mkdir out && cp -R ../../docs/* out/ && cp mock-supabase.js mock-tabel.js out/ && cp ../../supabase/sql/2026-12-27-tabel.sql out/tabel.sql && cp ../../supabase/sql/2026-12-28-tabel-keepers.sql out/tabel-keepers.sql && cp ../../supabase/sql/2026-12-28-khotel-keepers.sql out/khotel-keepers.sql && cp ../../supabase/sql/2026-12-28-tabel-plan.sql out/tabel-plan.sql && cp ../../supabase/sql/2026-12-28-tabel-rest.sql out/tabel-rest.sql && cp ../../supabase/sql/2026-12-28-tabel-skip.sql out/tabel-skip.sql
python3 - <<'PY'
p='out/staff.html'; s=open(p).read()
a="import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';"
assert a in s
s=s.replace(a,"import { createClient } from './mock-supabase.js';")
s=s.replace("if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});","")
open(p,'w').write(s)
# гостевая страница с подставными данными (guest-mock.js): out/guest.html
s=open('out/index.html').read()
s=s.replace('<head>','<head><script src="guest-mock.js"></script>',1)
s=s.replace("if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});","")
open('out/guest.html','w').write(s)
PY
cp guest-mock.js out/
cp ../../supabase/data/cafe_menu.json out/
echo built
