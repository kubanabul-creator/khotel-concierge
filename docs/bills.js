// Раздел «Мини-бар и штрафы» (решение владельца 26.12.2026): счета гостям по номерам и прайс.
// Счёт (таблица room_bills): ресепшн просит проверить номер → горничная отмечает взятое и порчу в карточке номера (hk.js) →
// ресепшн видит общую сумму и отмечает «Оплачено» или «Списать». Пишут только функции базы: room_check_ask, room_bill_send,
// room_bill_close; цены (minibar_items, kind: bar | fine) сохраняет price_save — только владелец.
const NB = '\u00a0';
export const num = n => String(Math.round(+n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, NB);
export const som = n => num(n) + NB + 'сом';
export const sumKind = (items, kind) => (items || []).reduce((s, i) => s + (i.kind === kind ? i.n * i.price : 0), 0);
export const noPrice = items => (items || []).filter(i => !i.price);
const wait = ms => new Promise(r => setTimeout(r, ms));
const run = async p => { try { return await p; } catch (e) { return { data: null, error: e || { message: 'fetch' } }; } };
export const errText = e => e && e.code === 'P0001' ? e.message
  : !e || !e.code || /fetch|load failed|network|timeout/i.test(e.message || '') ? 'Нет связи. Повторите.' : 'Не сохранилось: ' + (e.message || e.code);

// строки счёта: «Кола ×2 … 240 сом»
export const linesHtml = (items, esc) => (items || []).map(i => `<div class="bl-l"><span>${esc(i.name)}${i.n > 1 ? ` <i>×${i.n}</i>` : ''}</span><b>${i.price ? som(i.n * i.price) : '<em>цена не задана</em>'}</b></div>`).join('');
// «сегодня в 11:20», «31 декабря в 11:20»
export const whenText = v => { const o = { timeZone: 'Asia/Bishkek' }, k = x => new Date(x).toLocaleDateString('sv-SE', o); return (k(v) === k(Date.now()) ? 'сегодня' : k(v) === k(Date.now() - 864e5) ? 'вчера' : new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', ...o })) + ' в ' + new Date(v).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', ...o }); };
// несколько записей одного гостя — по дням: что взято, когда и кто записал
export const daysHtml = (list, esc) => list.length < 2 ? linesHtml(list.flatMap(b => b.items), esc)
  : list.filter(b => (b.items || []).length).map(b => `<div class="bl-when"><span>${whenText(b.sent_at).replace(/^./, c => c.toUpperCase())}${b.sent_by ? ' · ' + esc(b.sent_by) : ''}</span><b>${som(b.total)}</b></div>${linesHtml(b.items, esc)}`).join('');
export const listText = items => (items || []).map(i => i.name + (i.n > 1 ? ' ×' + i.n : '')).join(', ');

// «Оплачено», «Списать», «Отменить». list — один или несколько счетов одного гостя. ask — окно вопроса страницы.
// Возвращает закрытые строки, null — передумали, { error } — не вышло
export async function closeBills(kind, list, { sb, ask, esc }) {
  const total = list.reduce((s, b) => s + b.total, 0), room = list[0].room, free = list.flatMap(b => noPrice(b.items));
  let how = null, reason = null;
  if (kind === 'paid') {
    const d = await ask(`Гость оплатил ${som(total)}?`, `Номер ${room}${free.length ? `\nБез цены: ${listText(free)}. Эту сумму в счёте не видно.` : ''}`, 'Оплачено', 'Отмена',
      `<div class="bl-how" role="radiogroup" aria-label="Как оплатил">${['Наличные', 'Карта', 'Перевод'].map((v, i) => `<label><input type="radio" name="blHow" value="${v}"${i ? '' : ' checked'}><span>${v}</span></label>`).join('')}</div>`);
    if (!d) return null;
    how = (d.querySelector('[name=blHow]:checked') || {}).value || null;
  } else {
    const w = kind === 'waived';
    let need = '';
    do {
      const d = await ask(w ? `Списать ${som(total)}?` : 'Отменить эту запись?', w ? `Номер ${room}. Гость не заплатит. Причину увидит владелец.${need}` : `Номер ${room}, ${som(total)}. Запись останется в истории как отменённая.`, w ? 'Списать' : 'Отменить запись', w ? 'Отмена' : 'Оставить',
        `<label for="blWhy">${w ? 'Причина' : 'Причина (необязательно)'}</label><textarea id="blWhy" rows="2" maxlength="300" placeholder="${w ? 'Например: гость не согласен, решил владелец' : 'Например: отметили не тот номер'}"></textarea>`);
      if (!d) return null;
      reason = d.querySelector('#blWhy').value.trim(); need = '\n\nНапишите причину: без неё списать нельзя.';
    } while (w && !reason);
  }
  const done = [];
  for (const b of list) {
    const { data, error } = await run(sb.rpc('room_bill_close', { p_id: b.id, p_status: kind, p_how: how, p_reason: reason }));
    if (error) return { error: errText(error), done };
    done.push(data);
  }
  return done;
}

export function initBills({ sb, me, esc, root, ask, toast, can, onRoom, onCount, onDirty, onNew }) {
  let bills = [], base = [], rows = [], seg = 'bills', days = 1, loaded = false, fail = '', msg = '', key = 0, chan = null, busyNow = false, hasPar = false; // hasPar — в базе есть норма мини-бара (minibar_items.par)
  const signed = {}, owner = () => !!me.owner, on = () => can('bills');
  const q = s => root.querySelector(s);
  const first = n => String(n || '').trim().split(/\s+/)[0] || '';
  const day = v => new Date(v).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bishkek' });
  const hm = v => new Date(v).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
  const dayName = v => { const n = day(v); return n === day(Date.now()) ? 'Сегодня' : n === day(Date.now() - 864e5) ? 'Вчера' : new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Bishkek' }); };
  const from = () => +new Date(day(Date.now() - (days - 1) * 864e5) + 'T00:00:00+06:00');
  const ago = v => { const m = Math.max(0, Math.round((Date.now() - new Date(v)) / 60000)); return m < 1 ? 'только что' : m < 60 ? m + ' мин назад' : dayName(v) + ' в ' + hm(v); };

  root.innerHTML = `<div class="bl">
    <div class="seg bl-seg" id="blSeg"><button type="button" data-seg="bills" class="on">Счета гостей</button><button type="button" data-seg="prices">Цены и штрафы</button></div>
    <div id="blBody"></div></div>`;

  // ── Счета ──
  function sumsHtml() {
    const L = bills.filter(b => ['sent', 'paid', 'waived'].includes(b.status) && +new Date(b.sent_at) >= from());
    const S = f => L.filter(f).reduce((s, b) => s + b.total, 0), all = S(() => true), due = S(b => b.status === 'sent');
    const bar = L.reduce((s, b) => s + sumKind(b.items, 'bar'), 0), fine = L.reduce((s, b) => s + sumKind(b.items, 'fine'), 0);
    const r = (n, v, c = '') => `<div class="bl-r ${c}"><span>${n}</span><b>${som(v)}</b></div>`;
    return `<div class="seg bl-days">${[[1, 'Сегодня'], [7, '7 дней'], [30, '30 дней']].map(([n, t]) => `<button type="button" data-days="${n}" class="${n === days ? 'on' : ''}">${t}</button>`).join('')}</div>
      <div class="bl-card bl-sum">${r('Мини-бар', bar)}${r('Штрафы', fine)}${r('Всего', all, 'big')}</div>
      <div class="bl-card bl-sum">${r('Оплачено', S(b => b.status === 'paid'), 'ok')}${r('Списано', S(b => b.status === 'waived'))}${r('Ждёт оплаты', due, due ? 'due' : '')}</div>`;
  }
  const pics = b => (b.photos || []).length ? `<div class="bl-pics">${b.photos.map(p => `<img data-pic="${esc(p)}" alt="Фото из номера">`).join('')}</div>` : '';
  // счета одного гостя складываем: утренняя запись и проверка перед выездом — одна сумма. Долг выехавшего с новым гостем не смешиваем
  const groups = () => { const m = new Map(); bills.filter(b => b.status === 'sent').sort((a, b) => a.id - b.id).forEach(b => { const k = b.room + '|' + !!b.guest_left; m.set(k, [...(m.get(k) || []), b]); }); return [...m.values()].reverse(); };
  const groupOf = b => bills.filter(x => x.status === 'sent' && x.room === b.room && !!x.guest_left === !!b.guest_left).sort((x, y) => x.id - y.id);
  function billCard(L) {
    const b = L[L.length - 1], total = L.reduce((s, x) => s + x.total, 0), asked = bills.some(x => x.room === b.room && x.status === 'asked') && !b.guest_left;
    const part = !b.guest_left && (asked || !L.some(x => x.asked_at)), notes = L.map(x => x.note).filter(Boolean);
    return `<div class="bl-card bl-b" data-id="${b.id}">
      <div class="bl-h"><div><h3>Номер ${esc(b.room)}</h3>${b.guest_left ? '<span class="bl-pill bad">гость уже выехал</span>' : part ? '<span class="bl-pill">гость ещё в номере</span>' : ''}</div><div class="bl-tot"><small>${part ? 'Записано' : 'К оплате'}</small><b>${som(total)}</b></div></div>
      ${daysHtml(L, esc)}${notes.map(n => `<p class="bl-note">${esc(n)}</p>`).join('')}${pics({ photos: L.flatMap(x => x.photos || []) })}
      ${part ? `<p class="bl-part">${asked ? 'Это ещё не вся сумма: горничная проверяет номер.' : 'Это может быть не вся сумма: перед выездом номер ещё не проверяли.'}</p>` : ''}
      ${L.length > 1 ? '' : `<p class="bl-m">Проверил(а) ${esc(b.sent_by || '')} · ${ago(b.sent_at)}</p>`}
      ${asked ? '' : `<div class="bl-act"><button type="button" class="btn${part ? ' ghost' : ''}" data-do="paid">Оплачено</button><button type="button" class="btn ghost" data-do="waived">Списать…</button></div>`}
      ${L.length > 1 || part ? `<button type="button" class="bl-lnk" data-room="${esc(b.room)}">Открыть номер</button>` : '<button type="button" class="bl-lnk" data-do="cancelled">Ошибка в записи: отменить</button>'}</div>`;
  }
  const ST = { ok: ['Всё в порядке', 'ok'], paid: ['Оплачено', 'ok'], waived: ['Списано', 'grey'], cancelled: ['Отменено', 'grey'] };
  function histHtml() {
    const L = bills.filter(b => ST[b.status] && +new Date(b.closed_at || b.sent_at || b.created_at) >= from());
    if (!L.length) return '';
    let prev = '', h = '<h3 class="bl-t">История</h3><div class="bl-card bl-hist">';
    for (const b of L.sort((x, y) => new Date(y.closed_at || y.sent_at || y.created_at) - new Date(x.closed_at || x.sent_at || x.created_at)).slice(0, 200)) {
      const at = b.closed_at || b.sent_at || b.created_at, dn = dayName(at);
      if (days > 1 && dn !== prev) { h += `<div class="bl-day">${dn}</div>`; prev = dn; }
      const [t, c] = ST[b.status], who = b.status === 'ok' ? b.sent_by : b.closed_by;
      h += `<div class="bl-hi"><div><b>Номер ${esc(b.room)}</b><span class="bl-s ${c}">${t}${b.how ? ' · ' + esc(b.how) : ''}</span>${b.items.length ? `<small>${esc(listText(b.items))}</small>` : ''}${b.reason ? `<small>Причина: ${esc(b.reason)}</small>` : ''}<small>${hm(at)}${who ? ' · ' + esc(who) : ''}</small></div>${b.items.length ? `<b class="bl-v">${som(b.total)}</b>` : ''}</div>`;
    }
    return h + '</div>';
  }
  function billsHtml() {
    const asked = bills.filter(b => b.status === 'asked'), due = groups();
    const free = rows.filter(r => r.active && !+r.price).length;
    return (fail ? `<p class="bl-warn">${esc(fail)}</p>` : '')
      + (free ? `<div class="bl-warn"><span>Без суммы: ${free} из ${rows.filter(r => r.active).length} позиций. Горничная сможет их отметить, но денег в счёт они не добавят.</span>${owner() ? '<button type="button" class="btn" data-seg="prices">Указать суммы</button>' : ''}</div>` : '')
      + (due.length ? `<h3 class="bl-t">Ждут оплаты</h3>${due.map(billCard).join('')}` : '')
      + (asked.length ? `<h3 class="bl-t">Проверяют сейчас</h3><div class="bl-card bl-hist">${asked.map(b => `<div class="bl-hi" data-id="${b.id}"><div><b>Номер ${esc(b.room)}</b><small>Попросил(а) ${esc(b.asked_by || '')} · ${ago(b.asked_at)}</small></div><button type="button" class="bl-lnk" data-room="${esc(b.room)}">Открыть</button></div>`).join('')}</div>` : '')
      + (!due.length && !asked.length ? '<div class="bl-card bl-none"><b>Неоплаченных счетов нет</b><p>Когда гость уходит, откройте его номер в «Номерах» и нажмите «Гость уходит: проверить номер». Сумма появится здесь.</p></div>' : '')
      + `<h3 class="bl-t">Итоги</h3>${sumsHtml()}${histHtml()}`;
  }

  // ── Цены ──
  const same = (a, b) => a.name.trim() === b.name && +a.price === +b.price && a.active === b.active && (a.par || 0) === (b.par || 0);
  const changed = () => rows.filter(r => { const b = base.find(x => x.id === r.id); return r.id ? !b || !same(r, b) : r.active && (r.name.trim() || +r.price); });
  const dirty = () => owner() && changed().length > 0;
  function priceHtml() {
    const ed = owner();
    const par = r => hasPar && r.kind === 'bar' ? ed ? `<label class="v par"><input data-f="par" inputmode="numeric" autocomplete="off" value="${r.par || ''}" placeholder="–" aria-label="Сколько стоит в номере, штук"><i>шт</i></label>` : r.par ? `<span class="bl-m">${r.par} шт</span>` : '' : '';
    const row = r => `<div class="bl-p${hasPar && r.kind === 'bar' ? ' bar' : ''}" data-k="${r.k}">${ed ? `<button type="button" class="bl-del" data-off="${r.k}" aria-label="Убрать из списка: ${esc(r.name || 'новая позиция')}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg></button><input class="n" data-f="name" maxlength="80" value="${esc(r.name)}" placeholder="Название" aria-label="Название">` : `<span class="n">${esc(r.name)}</span>`}
      ${par(r)}${ed ? `<label class="v"><input data-f="price" inputmode="numeric" autocomplete="off" value="${+r.price ? num(r.price) : ''}" placeholder="0" aria-label="Сумма, сом"><i>сом</i></label>` : `<b>${+r.price ? som(r.price) : 'не задана'}</b>`}</div>`;
    const grp = (kind, title, add, foot) => { const L = rows.filter(r => r.kind === kind && r.active); return `<h3 class="bl-t">${title}</h3><div class="bl-card bl-pl">${L.map(row).join('') || '<p class="bl-no">Пока пусто</p>'}${ed ? `<button type="button" class="bl-add" data-add="${kind}"><i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg></i>${add}</button>` : ''}</div><p class="bl-foot">${foot}</p>`; };
    const off = rows.filter(r => !r.active && r.id);
    return `${ed ? '' : '<p class="bl-foot">Суммы меняет владелец.</p>'}
      ${grp('bar', 'Мини-бар: цена за штуку', 'Добавить в мини-бар', 'Горничная видит этот список в карточке номера и отмечает, сколько взяли.' + (hasPar ? ' «шт» — сколько стоит в номере, когда мини-бар полный.' : ''))}
      ${grp('fine', 'Штрафы и порча', 'Добавить штраф', 'Сумма за одну штуку или один случай.')}
      ${ed ? `<div class="bl-save"><button type="button" class="btn" id="blSave"${dirty() ? '' : ' disabled'}>Сохранить</button><p class="bl-m" id="blMsg" role="status">${esc(msg)}</p></div>
      <p class="bl-foot">Менять можно в любое время. Новая сумма действует для следующих счетов, уже выставленные не меняются.</p>
      ${off.length ? `<details class="bl-off"><summary>Убраны из списка: ${off.length}</summary><div class="bl-card bl-pl">${off.map(r => `<div class="bl-p"><span class="n">${esc(r.name)}</span><button type="button" class="bl-lnk" data-on="${r.k}">Вернуть</button></div>`).join('')}</div></details>` : ''}` : ''}`;
  }

  function draw() {
    root.querySelectorAll('#blSeg button').forEach(b => b.classList.toggle('on', b.dataset.seg === seg));
    const open = !!(q('.bl-off') && q('.bl-off').open);
    q('#blBody').innerHTML = !loaded ? `<p class="bl-foot">${fail ? esc(fail) : 'Загрузка…'}</p>` : seg === 'bills' ? billsHtml() : priceHtml();
    if (open && q('.bl-off')) q('.bl-off').open = true;
    photos();
  }
  async function photos() {
    const need = [], show = (im, u) => { im.src = u; im.onclick = () => window.open(u, '_blank'); };
    for (const im of root.querySelectorAll('img[data-pic]')) { const c = signed[im.dataset.pic]; if (c && c.till > Date.now()) show(im, c.url); else need.push(im); }
    if (!need.length) return;
    const { data } = await run(sb.storage.from('room-photos').createSignedUrls(need.map(i => i.dataset.pic), 3600));
    (data || []).forEach((x, i) => { if (x && x.signedUrl && need[i]) { signed[need[i].dataset.pic] = { url: x.signedUrl, till: Date.now() + 50 * 60e3 }; show(need[i], x.signedUrl); } });
  }
  const count = () => onCount(on() ? groups().length : 0);
  const setRows = list => { base = list.map(x => ({ id: x.id, kind: x.kind || 'bar', name: x.name, price: x.price, active: x.active !== false, sort: x.sort, par: x.par || null })); rows = base.map(x => ({ ...x, k: ++key })); };
  const put = b => { const i = bills.findIndex(x => x.id === b.id); if (i < 0) bills.unshift(b); else bills[i] = b; };

  async function load() {
    if (!on()) return;
    const since = new Date(+new Date(day(Date.now() - 29 * 864e5) + 'T00:00:00+06:00')).toISOString();
    const [a, b] = await Promise.all([
      run(sb.from('room_bills').select('*').or(`status.in.(asked,sent),created_at.gte."${since}"`).order('id', { ascending: false }).limit(1000)),
      run(sb.from('minibar_items').select('*').order('sort').order('id')),
    ]);
    if (a.error || b.error) { fail = 'Не обновилось: ' + errText(a.error || b.error); if (seg === 'bills' || !loaded) draw(); return; }
    fail = ''; bills = a.data || []; hasPar = (b.data || []).some(x => 'par' in x); if (!dirty()) setRows(b.data || []); loaded = true;
    count(); if (seg === 'bills' || !dirty()) draw();
    if (!chan) chan = sb.channel('bills').on('postgres_changes', { event: '*', schema: 'public', table: 'room_bills' }, p => {
      const n = p.new; if (!n || !n.id || !on()) return;
      const was = bills.find(x => x.id === n.id), fresh = ['sent', 'ok'].includes(n.status) && (!was || was.status === 'asked');
      put(n); count(); if (seg === 'bills' && !busyNow) draw();
      // «всё в порядке» при обычной уборке — не новость; сумму говорим всю, вместе с записанным раньше
      const midStay = !n.asked_at && !n.guest_left;
      if (fresh && n.sent_login !== me.login && !(midStay && n.status === 'ok')) onNew(n, groupOf(n), midStay);
    }).subscribe();
  }

  async function save() {
    if (!dirty()) return true;
    const L = changed(), bad = L.find(r => !r.name.trim());
    if (bad) { msg = 'Впишите название позиции'; say(); return false; }
    const b = q('#blSave'); if (b) b.disabled = true; msg = 'Сохраняю…'; say();
    const sort = {}; ['bar', 'fine'].forEach(k => rows.filter(r => r.kind === k).forEach((r, i) => { sort[r.k] = i + 1; }));
    const { data, error } = await run(sb.rpc('price_save', { p_rows: L.map(r => ({ id: r.id || null, kind: r.kind, name: r.name.trim(), price: +r.price || 0, active: r.active, sort: r.id ? r.sort : sort[r.k] })) }));
    if (error) { msg = errText(error); if (b) b.disabled = false; say(true); return false; }
    // норма пишется своей функцией: новые позиции находим по названию, id им только что дала база
    let list = (data || []).map(x => ({ ...x, par: (base.find(y => y.id === x.id) || {}).par || null }));
    if (hasPar) {
      const P = L.filter(r => r.kind === 'bar').map(r => ({ x: list.find(x => r.id ? x.id === r.id : x.kind === 'bar' && x.active !== false && x.name === r.name.trim()), par: r.par || null })).filter(p => p.x && (p.x.par || null) !== p.par);
      if (P.length) {
        const e2 = (await run(sb.rpc('minibar_par_save', { p_rows: P.map(p => ({ id: p.x.id, par: p.par })) }))).error;
        if (e2) { const keep = new Map(P.map(p => [p.x.id, p.par])); setRows(list); rows.forEach(r => { if (keep.has(r.id)) r.par = keep.get(r.id); }); msg = 'Суммы сохранены, количество нет: ' + errText(e2); draw(); onDirty(); say(true); return false; }
        P.forEach(p => { p.x.par = p.par; });
      }
    }
    setRows(list); msg = `Сохранено в ${hm(Date.now())}`; draw(); onDirty(); toast('Мини-бар и штрафы', 'Суммы сохранены');
    return true;
  }
  const say = bad => { const m = q('#blMsg'); if (m) { m.textContent = msg; m.classList.toggle('bad', !!bad); } };

  root.addEventListener('input', e => {
    const p = e.target.closest('.bl-p'), r = p && rows.find(x => x.k === +p.dataset.k); if (!r) return;
    if (e.target.dataset.f === 'name') r.name = e.target.value;
    if (e.target.dataset.f === 'par') { const v = e.target.value.replace(/\D/g, '').slice(0, 2); r.par = +v || null; if (e.target.value !== v) e.target.value = v; }
    if (e.target.dataset.f === 'price') { const v = e.target.value.replace(/\D/g, '').slice(0, 8); r.price = +v || 0; const end = e.target.selectionStart === e.target.value.length; const t = v ? num(+v) : ''; if (e.target.value !== t && end) e.target.value = t; }
    msg = ''; say(); const b = q('#blSave'); if (b) b.disabled = !dirty(); onDirty();
  });
  root.addEventListener('focusout', e => { if (e.target.dataset && e.target.dataset.f === 'price') { const r = rows.find(x => x.k === +e.target.closest('.bl-p').dataset.k); if (r) e.target.value = +r.price ? num(r.price) : ''; } });
  root.addEventListener('focusin', e => { if (e.target.dataset && e.target.dataset.f === 'price') setTimeout(() => { try { e.target.select(); } catch (x) {} }, 0); });
  root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.f) { e.preventDefault(); const all = [...root.querySelectorAll('.bl-p input')], n = all.slice(all.indexOf(e.target) + 1).find(x => x.dataset.f === e.target.dataset.f); if (n) n.focus(); else e.target.blur(); } });
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.seg) { seg = b.dataset.seg; draw(); return void scrollTo({ top: 0 }); }
    if (b.dataset.days) { days = +b.dataset.days; return draw(); }
    if (b.dataset.room) return onRoom(b.dataset.room);
    if (b.dataset.add) { rows.push({ id: null, kind: b.dataset.add, name: '', price: 0, par: null, active: true, sort: 0, k: ++key }); draw(); const i = q(`.bl-p[data-k="${key}"] input`); if (i) i.focus(); return; }
    if (b.dataset.off) { const i = rows.findIndex(r => r.k === +b.dataset.off); if (i >= 0) { if (rows[i].id) rows[i].active = false; else rows.splice(i, 1); } msg = ''; draw(); return onDirty(); }
    if (b.dataset.on) { const r = rows.find(x => x.k === +b.dataset.on); if (r) r.active = true; msg = ''; draw(); return onDirty(); }
    if (b.id === 'blSave') return save();
    if (b.dataset.do) {
      const bill = bills.find(x => x.id === +b.closest('[data-id]').dataset.id); if (!bill) return;
      busyNow = true;
      try {
        const L = b.dataset.do === 'cancelled' ? [bill] : groupOf(bill), sum = L.reduce((s, x) => s + x.total, 0);
        const r = await closeBills(b.dataset.do, L, { sb, ask, esc });
        if (!r) return;
        (r.done || r).forEach(put);
        if (r.error) { toast('Не получилось', r.error); await load(); }
        else toast('Номер ' + bill.room, b.dataset.do === 'paid' ? 'Оплачено ' + som(sum) : b.dataset.do === 'waived' ? 'Списано ' + som(sum) : 'Запись отменена');
      } finally { busyNow = false; count(); draw(); }
    }
  });
  setInterval(() => { if (loaded && seg === 'bills' && !busyNow && root.offsetParent && !document.hidden && !root.querySelector(':focus')) draw(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && loaded) load(); });

  return { load, dirty, save, busy: () => dirty() || busyNow, prices: () => { seg = 'prices'; draw(); } };
}
