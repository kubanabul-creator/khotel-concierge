// Редактор меню кафе: лист в стиле iOS — название, цена или размеры, наличие, переводы, удаление.
// Открывают те, у кого право «Меняет меню и цены кафе». Записывает только функция базы cafe_menu_save: она проверяет
// право и само меню и не даёт затереть чужую правку. Блюда «нет в наличии» лежат в разделе отдельно (section.off):
// гостю и консьержу они не видны. Фото блюда — папка cafe-photos (открытая: её видят гости), в меню хранится только имя (dish.ph):
// <имя>.jpg — большое, <имя>-s.jpg — квадрат для списка. Старое фото при замене не удаляем: «Отменить» возвращает его.
export const PHOTOS = 'https://drbgghnbymqosxeijxhh.supabase.co/storage/v1/object/public/cafe-photos/';
export function initCafeEdit({ sb, esc, toast, ask, translate, onSaved }) {
  const LANGS = [['en', 'English'], ['zh', '中文'], ['tr', 'Türkçe'], ['ky', 'Кыргызча']];
  let dlg = null;

  // ---------- меню ----------
  const canon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
  function locate(menu, id) {
    for (const s of menu.sections) for (const list of ['items', 'off']) {
      const i = (s[list] || []).findIndex(d => d.id === id);
      if (i >= 0) return { s, list, i, d: s[list][i] };
    }
    return null;
  }
  // все блюда раздела в порядке меню, вместе со снятыми с наличия (section.order хранится, пока такие есть)
  function order(s) {
    const items = s.items.map(d => d.id), off = (s.off || []).map(d => d.id), known = new Set([...items, ...off]);
    const out = (Array.isArray(s.order) ? s.order : []).filter(id => known.has(id));
    items.forEach((id, i) => { if (!out.includes(id)) out.splice(i ? out.indexOf(items[i - 1]) + 1 : 0, 0, id); });
    off.forEach(id => { if (!out.includes(id)) out.push(id); });
    return out;
  }
  // состояние блюда: где стоит, в наличии ли и что в нём; null — блюда нет
  function snap(menu, id) {
    const l = locate(menu, id);
    return l ? { sec: l.s.id, off: l.list === 'off', at: order(l.s).indexOf(id), dish: { ...l.d } } : null;
  }
  const same = (a, b) => (!a && !b) || !!(a && b && a.off === b.off && canon(a.dish) === canon(b.dish));
  function put(menu, id, to) {
    const l = locate(menu, id);
    const s = l ? l.s : to && menu.sections.find(x => x.id === to.sec);
    if (!s) return;
    const ids = order(s);
    if (l) s[l.list].splice(l.i, 1);
    if (!to) { const i = ids.indexOf(id); if (i >= 0) ids.splice(i, 1); }
    else {
      if (!ids.includes(id)) ids.splice(to.at >= 0 ? to.at : ids.length, 0, id);
      if (to.off) (s.off ||= []).push({ ...to.dish });
      else s.items.splice(ids.slice(0, ids.indexOf(id)).filter(x => s.items.some(d => d.id === x)).length, 0, { ...to.dish });
    }
    if (s.off && s.off.length) s.order = ids; else { delete s.off; delete s.order; }
  }
  // правка «было → стало»: если блюдо тем временем поменял другой человек, ничего не трогаем
  const change = (id, before, after) => menu => {
    const cur = snap(menu, id);
    if (same(cur, after)) return '';
    if (!same(cur, before)) return 'это блюдо только что изменил другой сотрудник. Закройте и откройте ещё раз';
    put(menu, id, after);
    return '';
  };
  const lost = e => /fetch|network|load failed/i.test((e && e.message) || '') ? 'нет связи. Повторите' : (e && e.message) || 'ошибка базы';
  async function commit(apply) {
    for (let n = 0; n < 2; n++) {
      let menu, at;
      try {
        const r = await sb.from('settings').select('value,updated_at').eq('key', 'cafe_menu').maybeSingle();
        if (r.error) return { err: lost(r.error) };
        menu = JSON.parse(r.data.value); at = r.data.updated_at;
      } catch (e) { return { err: lost(e) }; }
      const err = apply(menu);
      if (err) return { err, menu }; // меню не тронуто и свежее: список за листом обновим
      try {
        const r = await sb.rpc('cafe_menu_save', { p_menu: menu, p_base: at });
        if (r.error) return { err: lost(r.error) };
        if (r.data && r.data.ok) return { menu };
      } catch (e) { return { err: lost(e) }; }
    }
    return { err: 'меню одновременно меняет кто-то ещё. Повторите' };
  }
  function done(id, before, after, title, extra = '') {
    toast(title, `${extra || 'Гости уже видят изменения.'} Нажмите, чтобы отменить.`, {
      go: async () => {
        const r = await commit(change(id, after, before));
        if (r.err) { if (r.menu) onSaved(r.menu); return toast('Не отменилось', r.err); }
        onSaved(r.menu); toast('Отменено', 'Меню вернулось, как было.');
      },
    });
  }

  // ---------- оформление ----------
  const css = document.createElement('style');
  css.textContent = `
  dialog.cfe{border:0;padding:0;margin:auto auto 0;width:min(560px,100%);max-width:100%;height:calc(100dvh - 40px);max-height:calc(100dvh - 40px);border-radius:14px 14px 0 0;background:#f2f2f7;color:#000;overflow:hidden;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Helvetica Neue",Helvetica,Arial,sans-serif}
  dialog.cfe[open]{display:flex;flex-direction:column}
  dialog.cfe::backdrop{background:rgba(0,0,0,.35)}
  @media(min-width:700px){dialog.cfe{margin:auto;height:auto;max-height:86vh;border-radius:14px}}
  .cfe-nav{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:center;padding:6px 6px;background:#f9f9fb;border-bottom:.5px solid rgba(60,60,67,.29);flex:none}
  .cfe-nav b{font-size:17px;font-weight:600;white-space:nowrap}
  .cfe-nav button{justify-self:start;border:0;background:none;color:#007aff;font:inherit;font-size:17px;min-height:44px;padding:0 10px;cursor:pointer}
  .cfe-nav button.ok{justify-self:end;font-weight:600}
  .cfe-nav button:disabled{color:#aeaeb2;cursor:default}
  .cfe-body{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:2px 16px calc(28px + env(safe-area-inset-bottom))}
  .cfe-cap{font-size:13px;color:#6d6d72;text-transform:uppercase;letter-spacing:.02em;margin:18px 16px 6px}
  .cfe-foot{font-size:13px;color:#6d6d72;line-height:1.35;margin:6px 16px 0}
  .cfe-foot.err{color:#d70015;font-weight:600;font-size:14.5px;margin-top:14px}
  .cfe-grp{background:#fff;border-radius:10px;overflow:hidden}
  .cfe-row{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 16px;border-top:.5px solid rgba(60,60,67,.29)}
  .cfe-row:first-child{border-top:0}
  .cfe-row>span{flex:none;font-size:17px}
  .cfe-row>span.lg{width:88px;font-size:15px;color:#3a3a3c}
  dialog.cfe .cfe-row input[type=text],dialog.cfe .cfe-row textarea{flex:1;width:auto;min-width:0;border:0;border-radius:0;background:transparent;box-shadow:none;font:inherit;font-size:17px;color:#000;padding:11px 0;margin:0;outline:0;resize:none}
  dialog.cfe .cfe-row input.num{flex:0 0 96px;text-align:right}
  dialog.cfe .cfe-row input::placeholder,dialog.cfe .cfe-row textarea::placeholder{color:#aeaeb2}
  .cfe-row .sw{margin-left:auto}
  .cfe-x{flex:none;width:30px;height:30px;border-radius:50%;border:0;background:#ff3b30;color:#fff;font-size:18px;line-height:1;cursor:pointer}
  .cfe-link{display:flex;width:100%;align-items:center;min-height:44px;padding:0 16px;border:0;border-top:.5px solid rgba(60,60,67,.29);background:#fff;color:#007aff;font:inherit;font-size:17px;cursor:pointer}
  .cfe-link:first-child{border-top:0}
  .cfe-link.del{justify-content:center;color:#ff3b30}
  .cfe-pic{display:block;width:100%;aspect-ratio:3/2;object-fit:cover;background:#e5e5ea}
  .cfe-shot{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;width:100%;min-height:132px;border:0;background:#fff;color:#007aff;font:inherit;font-size:17px;cursor:pointer}
  .cfe-shot svg{width:34px;height:34px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
  .cfe-two{display:flex;border-top:.5px solid rgba(60,60,67,.29)}
  .cfe-two button{flex:1;min-height:46px;border:0;background:#fff;color:#007aff;font:inherit;font-size:17px;cursor:pointer}
  .cfe-two button+button{border-left:.5px solid rgba(60,60,67,.29);color:#ff3b30}
  dialog.cfe .cfe-row select{flex:1;min-width:0;border:0;background:transparent;color:#007aff;font:inherit;font-size:17px;text-align:right;text-align-last:right;padding:11px 0;margin:0;outline:0;cursor:pointer}`;
  document.head.appendChild(css);

  // ---------- лист блюда ----------
  const num = v => { const t = String(v).replace(/\s/g, ''); return /^\d{1,6}$/.test(t) && +t >= 1 && +t <= 100000 ? +t : null; };
  const rid = p => p + Math.random().toString(36).slice(2, 10);
  const clean = t => String(t || '').replace(/\s+/g, ' ').trim();
  // то же название, если отличаются только регистр, «ё» и знаки: переводы тогда остаются
  const norm = t => clean(t).toLowerCase().replace(/ё/g, 'е').replace(/[.,!?«»"'()-]/g, '');
  const gap = n => LANGS.some(([l]) => !(n && n[l]));

  // Фото сжимаем в телефоне: большое до 1400 точек по длинной стороне и квадрат 360 для списка
  async function shrink(file) {
    let bmp;
    try { bmp = await createImageBitmap(file); }
    catch (e) {
      const url = URL.createObjectURL(file), img = new Image(); img.src = url;
      try { await img.decode(); } catch (er) { throw new Error('этот файл не открылся как фото. Выберите снимок JPG или PNG'); } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
      bmp = img;
    }
    const W = bmp.width || bmp.naturalWidth, H = bmp.height || bmp.naturalHeight;
    const draw = (w, h, sx, sy, sw, sh) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high';
      x.drawImage(bmp, sx, sy, sw, sh, 0, 0, w, h);
      return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('фото не удалось подготовить')), 'image/jpeg', .84));
    };
    const k = Math.min(1, 1400 / Math.max(W, H)), q = Math.min(W, H), t = Math.min(360, q);
    return { big: await draw(Math.max(1, Math.round(W * k)), Math.max(1, Math.round(H * k)), 0, 0, W, H), small: await draw(t, t, (W - q) / 2, (H - q) / 2, q, q) };
  }
  async function upload(pic) {
    // имя только из букв: цифр из адреса фото не должно быть среди цифр меню, по которым консьерж проверяет свои ответы
    const name = Array.from(crypto.getRandomValues(new Uint8Array(20)), n => String.fromCharCode(97 + n % 26)).join('');
    const put = (path, blob) => sb.storage.from('cafe-photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    for (const r of await Promise.all([put(name + '.jpg', pic.big), put(name + '-s.jpg', pic.small)])) if (r.error) throw r.error;
    return name;
  }

  function open(menu, secId, id) {
    if (dlg) return;
    const before = id ? snap(menu, id) : null;
    if (id && !before) return;
    const dish = before ? before.dish : null;
    // раздел нового блюда можно выбрать на самом листе
    let sec = menu.sections.find(s => s.id === (before ? before.sec : secId));
    if (!sec) return;
    let ph = (dish && dish.ph) || '', pic = null; // pic — выбранное и ещё не загруженное фото
    const newId = id || rid('d');
    const gaps = !!dish && (gap(dish.n) || !!(dish.d && dish.d.ru && gap(dish.d)) || (dish.v || []).some(v => gap(v.n)));
    let sizes = dish && dish.v ? dish.v.map(v => ({ id: v.id, n: v.n, ru: v.n.ru, p: String(v.p) })) : null;

    dlg = document.createElement('dialog'); dlg.className = 'cfe';
    const row = (label, field) => `<label class="cfe-row">${label ? `<span class="lg">${label}</span>` : ''}${field}</label>`;
    dlg.innerHTML = `<div class="cfe-nav"><button type="button" data-a="cancel">Отмена</button><b>${dish ? 'Блюдо' : 'Новое блюдо'}</b><button type="button" class="ok" data-a="save">Сохранить</button></div>
      <div class="cfe-body">
        <div class="cfe-cap">Фото</div>
        <div class="cfe-grp" id="cfePhoto"></div>
        <input type="file" id="cfeFile" accept="image/*" hidden>
        <div class="cfe-cap">${dish ? esc(sec.n.ru) : 'Блюдо'}</div>
        <div class="cfe-grp">
          ${dish ? '' : row('', `<span>Раздел</span><select id="cfeSec" aria-label="Раздел меню">${menu.sections.map(s => `<option value="${esc(s.id)}"${s === sec ? ' selected' : ''}>${esc(s.n.ru)}</option>`).join('')}</select>`)}
          ${row('', `<input type="text" id="cfeName" maxlength="120" placeholder="Название" autocomplete="off" value="${esc(dish ? dish.n.ru : '')}">`)}
          ${row('', `<textarea id="cfeDesc" rows="2" maxlength="300" placeholder="Описание (необязательно)">${esc((dish && dish.d && dish.d.ru) || '')}</textarea>`)}
        </div>
        <div class="cfe-cap">Цена, сом</div>
        <div class="cfe-grp" id="cfePrices"></div>
        <div class="cfe-cap">Наличие</div>
        <div class="cfe-grp"><div class="cfe-row"><span>В наличии</span><label class="sw"><input type="checkbox" id="cfeOn"${before && before.off ? '' : ' checked'} aria-label="В наличии"><i></i></label></div></div>
        <p class="cfe-foot">Выключите, если сегодня не готовят: гости блюдо не увидят и не смогут заказать.</p>
        ${dish && dish.o ? `<p class="cfe-foot">${esc(dish.o.n.ru)} на выбор: ${esc(dish.o.c.map(c => c.n.ru).join(', '))}. Этот список здесь не меняется.</p>` : ''}
        <div class="cfe-cap">Название для гостей</div>
        <div class="cfe-grp">${LANGS.map(([l, n]) => row(n, `<input type="text" data-l="${l}" maxlength="120" autocomplete="off" placeholder="переведётся само" value="${esc((dish && dish.n[l]) || '')}">`)).join('')}</div>
        <p class="cfe-foot">${gaps ? 'Переведено не всё: нажмите «Сохранить», чтобы перевести недостающее.' : 'Новое блюдо переведётся само. Если изменить название, спросим, переводить ли заново.'}</p>
        ${dish ? '<div class="cfe-cap"></div><div class="cfe-grp"><button type="button" class="cfe-link del" data-a="delete">Удалить блюдо</button></div>' : ''}
        <p class="cfe-foot err" id="cfeErr" role="alert" hidden></p>
      </div>`;
    const $ = s => dlg.querySelector(s);
    const err = t => { const e = $('#cfeErr'); e.textContent = t; e.hidden = !t; if (t) e.scrollIntoView({ block: 'nearest' }); };

    function drawPrices(focus) {
      $('#cfePrices').innerHTML = sizes
        ? sizes.map((z, i) => `<div class="cfe-row"><button type="button" class="cfe-x" data-a="unsize" data-i="${i}" aria-label="Убрать размер">−</button><input type="text" data-s="${i}" data-k="ru" maxlength="60" placeholder="Размер" value="${esc(z.ru)}"><input type="text" class="num" inputmode="numeric" data-s="${i}" data-k="p" placeholder="0" value="${esc(z.p)}" aria-label="Цена"></div>`).join('') +
          (sizes.length < 6 ? '<button type="button" class="cfe-link" data-a="size">Добавить размер</button>' : '')
        : `<label class="cfe-row"><span>Цена</span><input type="text" class="num" id="cfePrice" inputmode="numeric" placeholder="0" style="margin-left:auto" value="${esc(single)}"></label><button type="button" class="cfe-link" data-a="size">Несколько размеров</button>`;
      if (focus != null) { const f = dlg.querySelector(`[data-s="${focus}"][data-k="ru"]`); if (f) f.focus(); }
    }
    let single = dish ? String(dish.p) : '';
    drawPrices();
    function drawPhoto() {
      const src = pic ? pic.url : ph ? PHOTOS + ph + '.jpg' : '';
      $('#cfePhoto').innerHTML = src
        ? `<img class="cfe-pic" src="${esc(src)}" alt="Фото блюда"><div class="cfe-two"><button type="button" data-a="photo">Заменить</button><button type="button" data-a="nophoto">Убрать</button></div>`
        : '<button type="button" class="cfe-shot" data-a="photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13" r="4"/></svg>Добавить фото</button>';
    }
    drawPhoto();

    const form = () => JSON.stringify([ph, pic && pic.url, $('#cfeName').value.trim(), $('#cfeDesc').value.trim(), sizes ? sizes.map(z => [z.id, z.ru.trim(), z.p.trim()]) : single.trim(), $('#cfeOn').checked, LANGS.map(([l]) => dlg.querySelector(`[data-l="${l}"]`).value.trim())]);
    const start = form();
    const dirty = () => form() !== start;
    const sync = () => { $('[data-a="save"]').disabled = !!dish && !dirty() && !gaps; };
    const own = dlg;
    const forget = () => { if (pic) URL.revokeObjectURL(pic.url); pic = null; };
    const close = () => { if (own.open) own.close(); own.remove(); forget(); if (dlg === own) dlg = null; };
    own.addEventListener('close', close); // браузер закрыл лист сам (Esc дважды)
    let saving = false;

    dlg.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.s != null) sizes[+t.dataset.s][t.dataset.k] = t.value;
      if (t.id === 'cfePrice') single = t.value;
      err(''); sync();
    });
    dlg.addEventListener('change', async e => {
      if (e.target.id === 'cfeSec') sec = menu.sections.find(s => s.id === e.target.value) || sec;
      if (e.target.id === 'cfeFile') {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        err('');
        try { const made = await shrink(f); if (dlg !== own) return; forget(); pic = { ...made, url: URL.createObjectURL(made.big) }; drawPhoto(); }
        catch (x) { return err('Фото не добавилось: ' + x.message + '.'); }
      }
      sync();
    });
    async function cancel() {
      if (saving) return;
      if (dirty() && !(await ask('Не сохранять изменения?', '', 'Не сохранять', 'Вернуться'))) return;
      close();
    }
    dlg.addEventListener('cancel', e => { e.preventDefault(); cancel(); }); // Esc и системное «Назад»
    dlg.addEventListener('click', e => {
      const b = e.target.closest('button[data-a]'); if (!b || saving) return;
      const a = b.dataset.a;
      if (a === 'cancel') return cancel();
      if (a === 'save') return save();
      if (a === 'delete') return remove();
      if (a === 'photo') return $('#cfeFile').click();
      if (a === 'nophoto') { forget(); ph = ''; drawPhoto(); }
      if (a === 'size') {
        if (!sizes) sizes = [{ id: rid('s'), ru: '', p: single }, { id: rid('s'), ru: '', p: '' }];
        else sizes.push({ id: rid('s'), ru: '', p: '' });
        drawPrices(sizes.findIndex(z => !z.ru));
      }
      if (a === 'unsize') {
        const [gone] = sizes.splice(+b.dataset.i, 1);
        if (!sizes.length) { single = gone.p; sizes = null; }
        drawPrices();
      }
      sync();
    });

    const busy = on => { saving = on; const b = $('[data-a="save"]'); b.textContent = on ? 'Сохраняем…' : 'Сохранить'; b.disabled = on; };

    async function save() {
      const name = clean($('#cfeName').value), desc = clean($('#cfeDesc').value), on = $('#cfeOn').checked;
      if (!name) return err('Впишите название блюда.');
      let prices;
      if (sizes) {
        if (sizes.some(z => !z.ru.trim())) return err('Назовите каждый размер, например «Чайник» и «Кружка».');
        prices = sizes.map(z => num(z.p));
      } else prices = [num(single)];
      if (prices.some(p => p == null)) return err('Цена — целое число сомов от 1 до 100 000.');
      // опечатка в цене стоит денег: при изменении больше чем вдвое переспрашиваем
      if (dish) {
        const olds = dish.v ? dish.v.map(v => v.p) : [dish.p], lo = Math.min(...olds), hi = Math.max(...olds);
        const byId = dish.v ? Object.fromEntries(dish.v.map(v => [v.id, v.p])) : { '': dish.p };
        const jump = (sizes ? sizes.map((z, i) => [byId[z.id], prices[i], clean(z.ru)]) : [[byId[''], prices[0], '']]).map(([was, p, size]) => {
          const [min, max] = was ? [was, was] : [lo, hi]; // нет прежней цены этого размера — сравниваем со всеми прежними
          return p > max * 2 || p * 2 < min ? { p, size, was: min === max ? String(min) : `${min}–${max}` } : null;
        }).find(Boolean);
        if (jump && !(await ask(`Цена ${jump.p} сом — верно?`, `${name}${jump.size ? ', ' + jump.size.toLowerCase() : ''}: было ${jump.was} сом.`, 'Сохранить', 'Исправить'))) return;
      }
      const typed = Object.fromEntries(LANGS.map(([l]) => [l, clean(dlg.querySelector(`[data-l="${l}"]`).value)]));
      const touched = l => typed[l] !== ((dish && dish.n[l]) || '');
      // название изменили по существу: прежние переводы могли быть поправлены вручную, поэтому спрашиваем
      let again = false;
      if (dish && norm(name) !== norm(dish.n.ru) && LANGS.some(([l]) => !touched(l) && dish.n[l])) {
        const a = await ask('Перевести название заново?', `Было «${dish.n.ru}», стало «${name}». Если это та же еда, прежние переводы можно оставить.`, 'Перевести', 'Оставить');
        if (a === null) return;
        again = !!a;
      }
      busy(true);
      const oldDesc = (dish && dish.d) || {};
      const needName = again || LANGS.some(([l]) => !typed[l]);
      const needDesc = !!desc && (desc !== oldDesc.ru || gap(oldDesc));
      const oldSize = z => ((dish && dish.v) || []).find(v => v.id === z.id);
      const needSize = z => { const o = oldSize(z); return !o || o.n.ru !== clean(z.ru) || gap(o.n); };
      const texts = [...new Set([needName && name, needDesc && desc, ...(sizes || []).filter(needSize).map(z => clean(z.ru))].filter(Boolean))];
      let tl = {};
      if (texts.length) { try { tl = Object.fromEntries((await translate(texts)).map(x => [x.ru, x])); } catch (e) { tl = {}; } }
      const tr = t => Object.fromEntries(LANGS.map(([l]) => [l, clean((tl[t] || {})[l])]).filter(([, v]) => v));
      // просили перевести заново, а не вышло: прежние переводы не теряем
      if (again && LANGS.some(([l]) => !touched(l) && !tr(name)[l])) { busy(false); return err('Название не перевелось. Нажмите «Сохранить» ещё раз или выберите «Оставить».'); }
      // тот же русский текст — дописываем только недостающие переводы, другой — переводим целиком
      const merge = (old, ru) => old && old.ru && norm(old.ru) === norm(ru) ? { ...tr(ru), ...old, ru } : { ru, ...tr(ru) };
      const n = { ru: name };
      for (const [l] of LANGS) {
        const v = !touched(l) && (!dish || again) ? tr(name)[l] : typed[l] || tr(name)[l];
        if (v) n[l] = v;
      }
      if (pic) {
        try { ph = await upload(pic); forget(); drawPhoto(); }
        catch (e) { busy(false); return err('Фото не загрузилось: ' + (/row-level|policy|unauthor|403/i.test(e.message || '') ? 'нет права менять меню' : lost(e)) + '.'); }
      }
      const next = { ...(dish || {}), id: newId, n, p: prices[0] };
      if (ph) next.ph = ph; else delete next.ph;
      if (sizes) next.v = sizes.map((z, i) => ({ id: z.id, n: needSize(z) ? merge(oldSize(z) && oldSize(z).n, clean(z.ru)) : oldSize(z).n, p: prices[i] }));
      else delete next.v;
      if (!desc) delete next.d; else if (needDesc) next.d = merge(oldDesc, desc);
      const after = { sec: sec.id, off: !on, at: before ? before.at : undefined, dish: next };
      const r = await commit(change(newId, before, after));
      if (r.err) { busy(false); if (r.menu) onSaved(r.menu); return err('Не сохранилось: ' + r.err + '.'); }
      close(); onSaved(r.menu, sec.id);
      const untranslated = texts.some(t => LANGS.some(([l]) => !(tl[t] || {})[l]));
      done(newId, before, after, dish ? 'Сохранено' : 'Блюдо добавлено', untranslated ? 'Перевелось не всё: проверьте названия для гостей.' : '');
    }

    async function remove() {
      if (!(await ask(`Удалить «${dish.n.ru}»?`, 'Если блюда нет только сегодня, лучше выключить «В наличии».', 'Удалить', 'Отмена'))) return;
      busy(true);
      const r = await commit(change(newId, before, null));
      if (r.err) { busy(false); if (r.menu) onSaved(r.menu); return err('Не удалилось: ' + r.err + '.'); }
      close(); onSaved(r.menu);
      done(newId, before, null, 'Блюдо удалено');
    }

    document.body.append(dlg); dlg.showModal(); sync();
  }

  return { open, busy: () => !!dlg };
}
