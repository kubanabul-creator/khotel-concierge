-- «Ответить» в «Ленте смены»: на какое сообщение отвечают. Пока колонки нет, панель кнопку не показывает.
alter table public.feed add column if not exists reply_to bigint references public.feed (id) on delete set null;
