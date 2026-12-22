#!/usr/bin/env python3
"""Сборка функции Supabase для выкладки: те же файлы без строк-комментариев.

Зачем: выкладка идёт одним вызовом, куда исходники попадают целиком; с комментариями пять файлов concierge
в него уже не помещаются. Строка, которая целиком комментарий (// …), на работу функции не влияет.
Всё остальное остаётся байт в байт. Запуск: python3 tools/fn-build.py concierge  (или cafe, rooms-sync, …)
Результат: tools/fn-build/<функция>/<файл> и контрольные суммы; выкладывать и сверять нужно именно эти файлы.
"""
import hashlib, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'supabase' / 'functions'
OUT = ROOT / 'tools' / 'fn-build'


def strip(text, name):
    out, inside, dropped = [], False, 0
    for n, line in enumerate(text.split('\n'), 1):
        is_comment = line.lstrip().startswith('//')
        if is_comment and inside:
            # строка внутри многострочной строки в обратных кавычках — это текст (например, подсказка ИИ), а не комментарий
            sys.exit(f'{name}:{n}: строка начинается с // внутри текста в обратных кавычках; сборка остановлена, разберитесь вручную')
        if is_comment:
            dropped += 1
            continue
        # нечётное число обратных кавычек в строке открывает или закрывает многострочный текст
        if line.count('`') % 2:
            inside = not inside
        out.append(line)
    if inside:
        sys.exit(f'{name}: непарная обратная кавычка; сборка остановлена')
    return '\n'.join(out), dropped


def main():
    if len(sys.argv) != 2:
        sys.exit('Запуск: python3 tools/fn-build.py <функция>')
    fn = sys.argv[1]
    src = SRC / fn
    files = sorted(p for p in src.iterdir() if p.suffix == '.ts')
    if not files:
        sys.exit(f'Нет файлов .ts в {src}')
    dst = OUT / fn
    dst.mkdir(parents=True, exist_ok=True)
    for old in dst.iterdir():
        old.unlink()
    total = 0
    for p in files:
        text = p.read_text(encoding='utf-8')  # ссылки (cafe/push.ts → concierge/push.ts) читаются как обычные файлы
        built, dropped = strip(text, f'{fn}/{p.name}')
        data = built.encode('utf-8')
        (dst / p.name).write_bytes(data)
        total += len(data)
        print(f'{hashlib.sha256(data).hexdigest()}  {fn}/{p.name}  {len(data)} байт, убрано строк-комментариев: {dropped}')
    print(f'Всего {total} байт в {dst}')


if __name__ == '__main__':
    main()
