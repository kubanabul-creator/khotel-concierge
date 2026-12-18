#!/bin/sh
# Тестовая копия панели персонала без входа: подставные данные вместо Supabase (mock-supabase.js).
# Запуск: sh tools/stafftest/build.sh, затем открыть out/staff.html через локальный сервер
# (в ~/Claude/.claude/launch.json это конфигурация khotel-stafftest, порт 8792).
cd "$(dirname "$0")" || exit 1
rm -rf out && mkdir out && cp -R ../../docs/* out/ && cp mock-supabase.js out/
python3 - <<'PY'
p='out/staff.html'; s=open(p).read()
a="import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';"
assert a in s
s=s.replace(a,"import { createClient } from './mock-supabase.js';")
s=s.replace("if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});","")
open(p,'w').write(s)
PY
echo built
