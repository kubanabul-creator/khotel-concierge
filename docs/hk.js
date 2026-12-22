// Раздел «Номера»: статусы уборки, проверка старшей горничной, мини-бар, заметки и фото, поручения, сводка смены.
// Данные в Supabase: room_state, room_events, minibar_items, фото в бакете room-photos. Права через RLS (is_staff).

const HK = {
  dirty: ['Грязный', 'red'], cleaning: ['Убирается', 'orange'], cleaned: ['Ждёт проверки', 'violet'],
  inspected: ['Готов', 'green'], ooo: ['Не продаётся', 'grey'],
};
const TYPES = { std: 'Стандарт', sup: 'Улучшенный', lux: 'Люкс', fam: 'Семейный' };
const NOTE_CAT = { damage: 'Поломка', harm: 'Порча имущества', lost: 'Забытые вещи', other: 'Другое' };
const NOTE_IC = { damage: 'wrench', harm: 'alert', lost: 'luggage', other: 'note' };
const TASKS = [
  ['Утюг', 'maid'], ['Гладильная доска', 'maid'], ['Забрать вещи в прачечную', 'laundry'],
  ['Полотенца', 'maid'], ['Уборка по просьбе гостя', 'maid'],
];
// Отметки номера (room_state.flag): поздний выезд, «выехал, вещи в номере», «не беспокоить» (сутки с момента отметки)
const FLAG = { late_out: ['Поздний выезд', 'out'], luggage: ['Вещи в номере · не убирать', 'late'], dnd: ['Не беспокоить', 'dnd'] };
const FILTERS = [['all', 'Все'], ['dirty', 'Грязные'], ['cleaning', 'Убираются'], ['cleaned', 'Проверить'], ['ready', 'Готовы'], ['occ', 'Заняты'], ['ooo', 'Не продаются']];

export function initHK({ sb, me, esc, root, can, chat, canChat }) {
  let rooms = [], state = {}, today = {}, items = [], filter = 'all', openRoom = null, login = '', chan = null, minibar = {};
  const canInspect = () => can ? can('hk_inspect') : me.owner || ['all', 'senior', 'duty'].includes(me.role);
  const canFront = () => can ? can('hk_front') : me.owner || ['all', 'front', 'duty'].includes(me.role);
  // уточнить статус гостя (выехал / продлил) может и старшая горничная; снять с продажи и назначить генеральную — не рядовая горничная
  const canStay = () => canFront() || (can ? can('hk_stay') : me.role === 'senior');
  const canManage = () => can ? can('hk_manage') : true;
  const bishkek = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Bishkek' });
  // гость продлил: отметка действует до названной даты, а без даты — только в день отметки
  const extOn = s => { const day = bishkek(); return !!s.occupied && !!s.ext_on && (s.ext_to ? day < s.ext_to : day <= s.ext_on); };
  const q = s => root.querySelector(s);
  const t = d => new Date(d).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const d = v => v && v >= '2000' ? v.slice(8, 10) + '.' + v.slice(5, 7) : '—';
  const short = n => { const w = String(n || '').trim().split(/\s+/); return w.length > 1 ? w[0] + ' ' + w[1][0] + '.' : w[0]; };
  const floor = n => /^\d{3}$/.test(n) ? n[0] : '—';
  const flagOf = s => s.flag && FLAG[s.flag] && (s.flag !== 'dnd' || Date.now() - new Date(s.flag_at || 0) < 864e5) ? s.flag : null;
  const flagText = s => FLAG[s.flag][0].split(' · ')[0] + (s.flag_note ? ' ' + s.flag_note : '') + (s.flag === 'luggage' ? ' · не убирать' : '');
  const money = n => n ? n + ' сом' : 'цена не задана';
  const nextDay = v => { const x = new Date(v + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

  root.innerHTML = `
    <div class="hk-top">
      <div class="seg hk-filter" id="hkFilter">${FILTERS.map(([v, l]) => `<button data-v="${v}" class="${v === 'all' ? 'on' : ''}">${l}<span data-c="${v}"></span></button>`).join('')}</div>
      <button class="btn ghost" id="hkShiftBtn">${ic('clipboard')} Сводка смены</button>
      ${me.owner ? `<button class="btn ghost" id="hkMbBtn">${ic('candy')} Мини-бар: позиции и цены</button>` : ''}
    </div>
    <div id="hkBoard" class="hk-board"></div>
    <div class="hk-sheet hide" id="hkSheet"><div class="hk-card" role="dialog" aria-modal="true"></div></div>`;

  async function load() {
    const [{ data: r }, { data: s }, { data: mi }, sess, { data: td }] = await Promise.all([
      sb.from('rooms').select('number,type,active').eq('active', true).neq('number', 'TEST').order('number'),
      sb.from('room_state').select('*'),
      sb.from('minibar_items').select('*').eq('active', true).order('sort'),
      sb.auth.getSession(),
      sb.from('room_today').select('*'),
    ]);
    today = {}; (td || []).forEach(x => today[x.room] = x);
    rooms = r || []; items = mi || []; state = {};
    (s || []).forEach(x => state[x.room] = x);
    const email = sess.data.session?.user?.email || '';
    if (!login) { const { data: st } = await sb.from('staff').select('login').ilike('email', email).maybeSingle(); login = st?.login || email; }
    // номер, которого ещё нет в room_state (добавили позже), создаём со статусом «Готов»
    for (const rm of rooms) if (!state[rm.number]) { const { data } = await sb.from('room_state').insert({ room: rm.number }).select().maybeSingle(); if (data) state[rm.number] = data; }
    render();
    if (openRoom) drawRoom(openRoom);
    if (!chan) chan = sb.channel('hk').on('postgres_changes', { event: '*', schema: 'public', table: 'room_state' }, p => {
      if (p.new && p.new.room) { state[p.new.room] = p.new; render(); if (openRoom === p.new.room) drawRoom(openRoom); }
    }).on('postgres_changes', { event: '*', schema: 'public', table: 'room_today' }, p => {
      if (p.new && p.new.room) { today[p.new.room] = p.new; render(); if (openRoom === p.new.room) drawRoom(openRoom); }
    }).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_events' }, p => {
      if (openRoom && p.new.room === openRoom) drawRoom(openRoom);
    }).subscribe();
  }

  const label = s => s.occupied ? (s.hk === 'inspected' ? ['Занят', 'blue'] : s.hk === 'cleaning' ? ['Занят · уборка', 'orange'] : ['Занят · ' + HK[s.hk][0].toLowerCase(), HK[s.hk][1]]) : HK[s.hk];
  const is = (v, s) => v === 'all' || (v === 'ready' ? s.hk === 'inspected' && !s.occupied : v === 'occ' ? s.occupied : s.hk === v);
  const match = s => is(filter, s);

  function render() {
    const counts = {};
    for (const [v] of FILTERS) counts[v] = rooms.filter(r => state[r.number] && is(v, state[r.number])).length;
    root.querySelectorAll('#hkFilter [data-c]').forEach(e => e.textContent = counts[e.dataset.c] ? ' ' + counts[e.dataset.c] : '');
    const floors = {};
    for (const rm of rooms) { const s = state[rm.number]; if (!s || !match(s)) continue; (floors[floor(rm.number)] ||= []).push(rm); }
    const keys = Object.keys(floors).sort();
    q('#hkBoard').innerHTML = keys.length ? keys.map(f => `<section><h3>${f === '—' ? 'Другие' : f + ' этаж'}</h3><div class="hk-grid">${floors[f].map(rm => {
      const s = state[rm.number], [l, c] = label(s), td = today[rm.number] || {};
      const late = td.status === 'Выезд' && td.check_out && td.check_out >= '2000' && td.date && td.check_out < td.date;
      const tags = (td.status === 'Выезд' ? extOn(s) ? `<span class="td ext">${ic('checkc')} продлил${s.ext_to ? ' до ' + d(s.ext_to) : ''}</span>` : (late ? `<span class="td late">${ic('alert')} выезд просрочен (${d(td.check_out)})</span>` : '<span class="td out">' + ic('luggage') + ' выезд сегодня</span>') : '') + (td.arr_guest ? `<span class="td in">${ic('arrowr')} ${esc(short(td.arr_guest))}${td.arr_pax ? ' · ' + td.arr_pax : ''}</span>` : '')
        + (flagOf(s) ? `<span class="td ${FLAG[s.flag][1]}">${ic(s.flag === 'luggage' ? 'luggage' : s.flag === 'dnd' ? 'moon' : 'clock')} ${esc(flagText(s))}</span>` : '')
        + (s.mb_check ? `<span class="td mb">${ic('candy')} проверить мини-бар</span>` : '');
      return `<button class="hk-tile ${c}" data-room="${esc(rm.number)}"><span class="n">${esc(rm.number)}</span><span class="ty">${TYPES[rm.type] || ''}</span><span class="st">${l}</span>${tags}<span class="ic">${s.deep ? ic('sparkles') : ''}${s.wish ? ic('chat') : ''}${td.breakfast && td.guest ? ic('coffee') : ''}</span></button>`;
    }).join('')}</div></section>`).join('') : '<p class="orig">Нет номеров с таким статусом</p>';
  }

  // возвращает ошибку записи (или null): отметки вроде «мини-бар проверен» снимаем только после удачной записи
  async function log(room, ev) { const { error } = await sb.from('room_events').insert({ room, by_name: me.name, by_login: login, ...ev }); return error || null; }
  async function setState(room, patch, ev) {
    const { data, error } = await sb.from('room_state').update({ ...patch, by_name: me.name, updated_at: new Date().toISOString() }).eq('room', room).select().maybeSingle();
    if (error) { alert('Не удалось сохранить: ' + error.message); return; }
    if (data) state[room] = data;
    if (ev) await log(room, ev);
    render(); drawRoom(room);
  }

  // Фото: уменьшаем до 1600 px, JPEG
  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    } catch (e) { return file; }
  }

  function evText(e) {
    const who = e.by_name ? `<b>${esc(e.by_name)}</b> · ` : '';
    let x = '';
    if (e.kind === 'status') x = `→ ${HK[e.hk] ? HK[e.hk][0] : e.hk}${e.text ? ': ' + esc(e.text) : ''}`;
    else if (e.kind === 'inspect') x = e.ok ? ic('checkc') + ' Проверка: принято' : `${ic('undo')} Вернула на уборку${e.text ? ': ' + esc(e.text) : ''}`;
    else if (e.kind === 'minibar') x = (e.items || []).length ? `${ic('candy')} Мини-бар: ${(e.items || []).map(i => `${esc(i.name)} ×${i.n}`).join(', ')}${e.total ? ' = ' + e.total + ' сом' : ''}` : `${ic('candy')} Мини-бар: норма`;
    else if (e.kind === 'note') { const k = Object.keys(NOTE_CAT).find(k => (e.text || '').startsWith(NOTE_CAT[k])); x = (k ? ic(NOTE_IC[k]) + ' ' : '') + esc(e.text || ''); }
    else if (e.kind === 'checkin') x = ic('user') + ' Гость заселился' + (e.text ? ' · ' + esc(e.text) : '');
    else if (e.kind === 'checkout') x = ic('door') + ' Гость выехал' + (e.text ? ' · ' + esc(e.text) : ', номер в уборку');
    else if (e.kind === 'extend') x = `${ic('checkc')} Гость продлил${e.text ? ' ' + esc(e.text) : ''}`;
    else if (e.kind === 'wish') x = `${ic('chat')} Пожелание: ${esc(e.text || '—')}`;
    else if (e.kind === 'handover') x = `${ic('clipboard')} ${esc(e.text || '')}`;
    return `<div class="hk-ev"><span class="tm">${t(e.created_at)}</span><div>${who}${x}${e.photo ? `<img data-photo="${esc(e.photo)}" alt="фото">` : ''}</div></div>`;
  }
  async function photos(box) {
    const imgs = [...box.querySelectorAll('img[data-photo]')]; if (!imgs.length) return;
    const { data } = await sb.storage.from('room-photos').createSignedUrls(imgs.map(i => i.dataset.photo), 3600);
    (data || []).forEach((d, i) => { if (d.signedUrl) { imgs[i].src = d.signedUrl; imgs[i].onclick = () => window.open(d.signedUrl, '_blank'); } });
  }

  // Данные сводки ресепшна (таблица room_today, обновляется сама)
  function guestBlock(room) {
    const td = today[room]; if (!td) return '';
    const rows = [];
    if (td.guest) rows.push(`<div class="hk-kv"><span>Гость</span><b>${esc(td.guest)}${td.pax ? ` · ${td.pax} чел.` : ''}</b></div>`, `<div class="hk-kv"><span>Даты</span><b>${d(td.check_in)} → ${d(td.check_out)}</b></div>`, `<div class="hk-kv"><span>Завтрак</span><b>${td.breakfast ? ic('coffee') + ' да' : 'нет'}</b></div>`);
    if (td.note) rows.push(`<div class="hk-kv"><span>Заметка</span><b>${esc(td.note)}</b></div>`);
    if (td.arr_guest) rows.push(`<div class="hk-kv"><span>Заезд следом</span><b>${esc(td.arr_guest)}${td.arr_pax ? ` · ${td.arr_pax} чел.` : ''} · ${d(td.arr_in)} → ${d(td.arr_out)}</b></div>`);
    if (!rows.length) rows.push('<p class="orig">Гостя нет</p>');
    return `<div class="hk-grp"><h4>Сводка ресепшна · ${esc(td.status || '')}</h4>${rows.join('')}${td.loaded_at ? `<p class="orig">Обновлено ${t(td.loaded_at)}</p>` : ''}</div>`;
  }

  async function drawRoom(room) {
    openRoom = room;
    const rm = rooms.find(r => r.number === room) || { number: room, type: 'std' }, s = state[room]; if (!s) return;
    const [l, c] = label(s);
    const { data: evs } = await sb.from('room_events').select('*').eq('room', room).order('created_at', { ascending: false }).limit(40);
    if (openRoom !== room) return; // пока шёл запрос, открыли другой номер
    const acts = [];
    if (s.hk === 'dirty' || s.hk === 'inspected' && s.occupied) acts.push(['clean_start', ic('broom') + ' Начать уборку']);
    if (s.hk === 'cleaning') acts.push(['clean_done', ic('sparkles') + ' Убрано']);
    if (s.hk === 'cleaned' && canInspect()) acts.push(['ok', ic('checkc') + ' Принять уборку'], ['back', ic('undo') + ' Вернуть на уборку']);
    if (s.hk === 'cleaned' && !canInspect()) acts.push(['', '⏳ Ждёт проверки старшей горничной']);
    // выезд по сводке ещё стоит, а номер уже отмечен выехавшим (последнее событие проживания — выезд): кнопки статуса гостя не нужны
    const lastStay = (evs || []).find(e => ['checkin', 'checkout', 'extend'].includes(e.kind));
    const td = today[room] || {}, leaving = td.status === 'Выезд' && !(!s.occupied && lastStay && lastStay.kind === 'checkout');
    if (canFront() && !s.occupied) acts.push(['checkin', ic('user') + ' Гость заселился']);
    if (canStay() && (s.occupied || leaving && s.hk === 'inspected')) acts.push(['checkout', ic('door') + ' Гость выехал'], ['checkout_lug', ic('luggage') + ' Выехал, вещи в номере']);
    if (s.flag === 'luggage') acts.push(['flag_off', ic('checkc') + ' Вещи забрали: можно убирать']);
    else if (flagOf(s)) acts.push(['flag_off', ic('undo') + ' Снять отметку «' + FLAG[s.flag][0].toLowerCase() + '»']);
    if (canStay() && s.occupied && s.flag !== 'late_out') acts.push(['late_out', ic('clock') + ' Поздний выезд…']);
    if (s.occupied && flagOf(s) !== 'dnd') acts.push(['dnd', ic('moon') + ' Не беспокоить']);
    if (canFront() && s.occupied) acts.push(['move', ic('arrowr') + ' Переселить гостя…']);
    if (canStay() && (s.occupied || leaving) && s.hk !== 'ooo') acts.push(['extend', ic('checkc') + (extOn(s) ? ' Продление: изменить дату' : ' Гость продлил')]);
    // переписка с гостем номера: открывает окно «Сообщения»
    if (chat && s.occupied && (!canChat || canChat())) acts.push(['chat', ic('chat') + ' Написать гостю']);
    if (canManage()) acts.push(s.hk === 'ooo' ? ['ooo_off', ic('undo') + ' Вернуть в продажу'] : ['ooo', ic('ban') + ' Снять с продажи']);
    if (canManage()) acts.push([s.deep ? 'deep_off' : 'deep', s.deep ? ic('sparkles') + ' Генеральная уборка: снять' : ic('sparkles') + ' Нужна генеральная уборка']);
    const card = q('#hkSheet .hk-card');
    // карточка перерисовывается при любом обновлении номера: открытый блок «Гость продлил» и выбранную дату сохраняем
    const ex = q('#hkExt'), keepExt = ex && card.dataset.room === room && !ex.classList.contains('hide') ? q('#hkExtTo').value : null;
    card.dataset.room = room;
    card.innerHTML = `
      <div class="hk-hd"><div><h2>Номер ${esc(room)}</h2><span class="hk-st ${c}">${l}</span>${s.deep ? ' <span class="hk-st orange">генеральная</span>' : ''}</div><button class="hk-x" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      ${me.owner ? `<div class="seg hk-type">${Object.entries(TYPES).map(([k, v]) => `<button data-type="${k}" class="${rm.type === k ? 'on' : ''}">${v}</button>`).join('')}</div>` : `<p class="orig">${TYPES[rm.type] || ''}${s.by_name ? ` · обновил(а) ${esc(s.by_name)}, ${t(s.updated_at)}` : ''}</p>`}
      ${flagOf(s) ? `<div class="hk-flag ${FLAG[s.flag][1]}">${ic(s.flag === 'luggage' ? 'luggage' : s.flag === 'dnd' ? 'moon' : 'clock')} ${esc(flagText(s))}</div>` : ''}
      ${s.mb_check ? `<div class="hk-grp hk-mbc"><h4>${ic('candy')} Гость выехал: проверьте мини-бар</h4>
        <div class="hk-row"><button class="btn" data-a="mb_ok">Мини-бар: норма</button></div>
        <p class="orig">Если что-то взято, отметьте это ниже в «Мини-баре» и нажмите «Записать». Ресепшн получит результат сразу.</p></div>` : ''}
      <div class="hk-acts">${acts.map(([a, txt]) => `<button class="btn ${a === 'ok' || a === 'clean_done' || a === 'clean_start' ? '' : 'ghost'}" data-a="${a}" ${a ? '' : 'disabled'}>${txt}</button>`).join('')}</div>

      <div class="hk-grp hk-ext hide" id="hkExt"><h4>Гость продлил: до какого числа</h4>
        <div class="hk-row"><input type="date" id="hkExtTo" min="${nextDay(bishkek())}" value="${s.ext_to || ''}"><button class="btn" data-a="extend_ok">Сохранить</button></div>
        <p class="orig">Не знаете дату — оставьте пустым: отметка «продлил» будет стоять до конца дня. Ресепшн получит уведомление.</p></div>
      ${guestBlock(room)}
      <div class="hk-grp"><h4>Пожелание гостя</h4>
        <div class="hk-row"><input id="hkWish" placeholder="Например: уборка после 12:00, аллергия на перо" value="${esc(s.wish || '')}"><button class="btn ghost" data-a="wish">Сохранить</button></div></div>

      <div class="hk-grp"><h4>Мини-бар</h4>
        <div class="hk-mb">${items.map(i => `<div class="hk-mbi"><span>${esc(i.name)} <small>${money(i.price)}</small></span><span class="hk-cnt"><button data-mb="${i.id}" data-d="-1">−</button><b>${minibar[i.id] || 0}</b><button data-mb="${i.id}" data-d="1">+</button></span></div>`).join('')}</div>
        <div class="hk-row"><button class="btn ghost" data-a="minibar">Записать взятое</button>${s.mb_check ? '' : '<button class="btn ghost" data-a="mb_ok">Проверено: норма</button>'}</div></div>

      <div class="hk-grp"><h4>Комментарий или фото</h4>
        <div class="hk-cat">${Object.entries(NOTE_CAT).map(([k, v], i) => `<button data-cat="${k}" class="${i === 0 ? 'on' : ''}">${ic(NOTE_IC[k])} ${v}</button>`).join('')}</div>
        <textarea id="hkNote" rows="2" placeholder="Что случилось: порвана штора, сломан фен, гость забыл зарядку…"></textarea>
        <div class="hk-row"><label class="btn ghost hk-file">${ic('camera')} Фото<input type="file" id="hkPhoto" accept="image/*" capture="environment" hidden></label><span id="hkPhotoName" class="orig"></span><button class="btn" data-a="note">Добавить</button></div></div>

      <div class="hk-grp"><h4>Поручение по номеру</h4>
        <div class="hk-tasks">${TASKS.map(([n], i) => `<button class="btn ghost" data-task="${i}">${n}</button>`).join('')}</div>
        <p class="orig">Попадёт во вкладку «Заявки» нужной службе.</p></div>

      <div class="hk-grp"><h4>История</h4><div class="hk-hist">${(evs || []).map(evText).join('') || '<p class="orig">Пока пусто</p>'}</div></div>`;
    if (keepExt !== null) { q('#hkExt').classList.remove('hide'); q('#hkExtTo').value = keepExt; }
    q('#hkSheet').classList.remove('hide');
    photos(card);
  }

  async function action(a, room) {
    const s = state[room];
    if (a === 'close') { q('#hkSheet').classList.add('hide'); openRoom = null; minibar = {}; return; }
    if (a === 'chat') { q('#hkSheet').classList.add('hide'); openRoom = null; minibar = {}; return chat(room); }
    if (a === 'clean_start') {
      if (s.flag === 'luggage' && !confirm(`В номере ${room} остались вещи гостя, отметка «не убирать». Всё равно начать уборку?`)) return;
      return setState(room, { hk: 'cleaning' }, { kind: 'status', hk: 'cleaning', text: s.deep ? 'генеральная' : null });
    }
    if (a === 'clean_done') return setState(room, { hk: 'cleaned' }, { kind: 'status', hk: 'cleaned' });
    if (a === 'ok') return setState(room, { hk: 'inspected', deep: false }, { kind: 'inspect', ok: true });
    if (a === 'back') { const why = prompt('Что переделать? (горничная увидит это в истории)'); if (why === null) return; return setState(room, { hk: 'dirty' }, { kind: 'inspect', ok: false, text: why }); }
    if (a === 'checkin') return setState(room, { occupied: true, ext_on: null, ext_to: null }, { kind: 'checkin' });
    if (a === 'extend') { const b = q('#hkExt'); b.classList.toggle('hide'); if (!b.classList.contains('hide')) b.scrollIntoView({ block: 'nearest' }); return; }
    if (a === 'extend_ok') {
      const day = bishkek(), to = q('#hkExtTo').value || null;
      if (to && to <= day) { alert('Дата выезда должна быть позже сегодняшнего дня'); return; }
      q('#hkExt').classList.add('hide');
      return setState(room, { occupied: true, ext_on: day, ext_to: to }, { kind: 'extend', text: to ? 'до ' + d(to) : null });
    }
    if (a === 'checkout') { if (!confirm(`Номер ${room}: гость выехал? Номер станет «Грязный», пожелание гостя очистится. Горничные получат просьбу проверить мини-бар.`)) return; return setState(room, { occupied: false, hk: 'dirty', wish: null, ext_on: null, ext_to: null, flag: null, flag_note: null, flag_at: null }, { kind: 'checkout' }); }
    // гость сдал ключ, но вещи ещё в номере: убирать нельзя, пока не заберут
    if (a === 'checkout_lug') { if (!confirm(`Номер ${room}: гость выехал, но вещи остались в номере? На доске появится отметка «не убирать».`)) return; return setState(room, { occupied: false, hk: 'dirty', wish: null, ext_on: null, ext_to: null, flag: 'luggage', flag_note: null, flag_at: new Date().toISOString() }, { kind: 'checkout', text: 'вещи в номере, не убирать' }); }
    if (a === 'late_out') {
      const till = prompt(`Номер ${room}: поздний выезд. До которого часа? Например: 15:00`, '15:00'); if (till === null) return;
      const m = /^(\d{1,2})[:.]?(\d{2})?$/.exec(till.trim()); if (!m || +m[1] > 23) { alert('Напишите время, например 15:00'); return; }
      const note = 'до ' + String(+m[1]).padStart(2, '0') + ':' + (m[2] || '00');
      return setState(room, { flag: 'late_out', flag_note: note, flag_at: new Date().toISOString() }, { kind: 'note', text: 'Поздний выезд: ' + note });
    }
    if (a === 'dnd') return setState(room, { flag: 'dnd', flag_note: null, flag_at: new Date().toISOString() }, { kind: 'note', text: 'Не беспокоить: гость просит не входить' });
    if (a === 'flag_off') { const was = s.flag; return setState(room, { flag: null, flag_note: null, flag_at: null }, { kind: 'note', text: was === 'luggage' ? 'Вещи забрали: можно убирать' : 'Отметка снята: ' + (FLAG[was] ? FLAG[was][0].toLowerCase() : '') }); }
    if (a === 'move') {
      const free = rooms.filter(r => state[r.number] && !state[r.number].occupied && state[r.number].hk !== 'ooo').map(r => r.number);
      const to = prompt(`Переселить гостя из ${room}. В какой номер?\nСвободны: ${free.join(', ') || 'нет'}`); if (to === null) return;
      const n = to.trim(); if (!n) return;
      if (!state[n]) { alert('Нет такого номера: ' + n); return; }
      if (n === room) { alert('Гость уже в этом номере'); return; }
      if (state[n].occupied) { alert('Номер ' + n + ' занят'); return; }
      if (state[n].hk !== 'inspected' && !confirm(`Номер ${n} сейчас «${HK[state[n].hk][0]}», не «Готов». Всё равно переселить?`)) return;
      const { error } = await sb.rpc('move_guest', { p_from: room, p_to: n });
      if (error) { alert('Не получилось: ' + error.message); return; }
      alert(`Гость переселён в ${n}. Открытые заявки переехали вместе с ним. Попросите гостя отсканировать QR-код в новом номере: чат консьержа привязан к номеру.`);
      openRoom = n; await load(); return; // load сам нарисует открытый номер
    }
    if (a === 'mb_ok') {
      const err = await log(room, { kind: 'minibar', items: [], total: 0 });
      if (err) { alert('Не удалось записать: ' + err.message); return; }
      minibar = {}; if (state[room]) state[room].mb_check = false; render(); return drawRoom(room);
    }
    if (a === 'ooo') { const why = prompt('Почему номер снимаем с продажи?'); if (why === null) return; return setState(room, { hk: 'ooo' }, { kind: 'status', hk: 'ooo', text: why }); }
    if (a === 'ooo_off') return setState(room, { hk: 'dirty' }, { kind: 'status', hk: 'dirty', text: 'вернули в продажу, нужна уборка' });
    if (a === 'deep' || a === 'deep_off') return setState(room, { deep: a === 'deep' }, { kind: 'status', hk: s.hk, text: a === 'deep' ? 'нужна генеральная уборка' : 'генеральная уборка снята' });
    if (a === 'wish') { const w = q('#hkWish').value.trim(); return setState(room, { wish: w || null }, { kind: 'wish', text: w || 'снято' }); }
    if (a === 'minibar') {
      const list = items.filter(i => minibar[i.id] > 0).map(i => ({ name: i.name, n: minibar[i.id], price: i.price }));
      if (!list.length) { alert('Отметьте, что взято из мини-бара (кнопка +)'); return; }
      const total = list.reduce((a, i) => a + i.n * i.price, 0);
      const err = await log(room, { kind: 'minibar', items: list, total });
      if (err) { alert('Не удалось записать: ' + err.message); return; }
      minibar = {}; if (state[room]) state[room].mb_check = false; render(); return drawRoom(room);
    }
    if (a === 'note') {
      const text = q('#hkNote').value.trim(), file = q('#hkPhoto').files[0], cat = q('.hk-cat button.on').dataset.cat;
      if (!text && !file) { alert('Напишите комментарий или добавьте фото'); return; }
      let photo = null;
      if (file) {
        const blob = await shrink(file), path = `${room}/${Date.now()}.jpg`;
        const { error } = await sb.storage.from('room-photos').upload(path, blob, { contentType: 'image/jpeg' });
        if (error) { alert('Фото не загрузилось: ' + error.message); return; }
        photo = path;
      }
      await log(room, { kind: 'note', text: NOTE_CAT[cat] + (text ? ': ' + text : ''), photo }); return drawRoom(room);
    }
  }

  async function task(i, room) {
    const [name, role] = TASKS[i];
    if (!confirm(`Номер ${room}: «${name}». Отправить поручение?`)) return;
    const { error } = await sb.from('tickets').insert({ room, lang: 'ru', guest_text: name, guest_text_ru: name, staff_role: role, task_ru: `Номер ${room} · ${name} (поручил(а) ${me.name})`, urgent: false, reason: 'staff', status: 'new' });
    alert(error ? 'Не удалось: ' + error.message : 'Поручение отправлено');
  }

  // ---- Сводка смены: дневная 08–20, ночная 20–08 ----
  function shiftStart() { const d = new Date(), h = d.getHours(), s = new Date(d); s.setMinutes(0, 0, 0); if (h >= 8 && h < 20) s.setHours(8); else { if (h < 8) s.setDate(s.getDate() - 1); s.setHours(20); } return s; }
  async function drawShift(hours) {
    const from = hours ? new Date(Date.now() - hours * 3600e3) : shiftStart();
    const { data: ev } = await sb.from('room_events').select('*').gte('created_at', from.toISOString()).order('created_at', { ascending: false }).limit(1000);
    const { data: tk } = await sb.from('tickets').select('id,room,task_ru,status,accepted_by').gte('created_at', from.toISOString()).eq('demo', false);
    const E = ev || [];
    const cleaned = {}; E.filter(e => e.kind === 'status' && e.hk === 'cleaned').forEach(e => (cleaned[e.by_name || '—'] ||= []).push(e.room));
    const inspOk = E.filter(e => e.kind === 'inspect' && e.ok), inspBack = E.filter(e => e.kind === 'inspect' && !e.ok);
    const mb = E.filter(e => e.kind === 'minibar'), notes = E.filter(e => e.kind === 'note' && !/^(Поздний выезд|Не беспокоить|Отметка снята|Вещи забрали)/.test(e.text || '')), hand = E.filter(e => e.kind === 'handover');
    const st = Object.values(state), cnt = k => st.filter(s => s.hk === k).length;
    const T = tk || [], open = T.filter(x => x.status !== 'done' && x.status !== 'cancelled');
    const li = a => a.length ? '<ul class="an-list">' + a.join('') + '</ul>' : '<p class="orig">—</p>';
    const card = q('#hkSheet .hk-card');
    card.innerHTML = `
      <div class="hk-hd"><div><h2>Сводка смены</h2><span class="orig">с ${t(from)}</span></div><button class="hk-x" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="seg" id="hkShiftSeg"><button data-h="0" class="${hours ? '' : 'on'}">Эта смена</button><button data-h="24" class="${hours === 24 ? 'on' : ''}">Сутки</button></div>
      <div class="hk-grp"><h4>Сейчас</h4><p>Готовы: <b>${st.filter(s => s.hk === 'inspected' && !s.occupied).length}</b> · Заняты: <b>${st.filter(s => s.occupied).length}</b> · Грязные: <b>${cnt('dirty')}</b> · Убираются: <b>${cnt('cleaning')}</b> · Ждут проверки: <b>${cnt('cleaned')}</b> · Не продаются: <b>${cnt('ooo')}</b></p></div>
      <div class="hk-grp"><h4>Убрано</h4>${li(Object.entries(cleaned).map(([w, r]) => `<li><b>${esc(w)}</b>: ${r.length} — ${r.map(esc).join(', ')}</li>`))}
        <p>Проверка: принято <b>${inspOk.length}</b>, возвращено <b>${inspBack.length}</b></p>${li(inspBack.map(e => `<li>${esc(e.room)}: ${esc(e.text || '')}</li>`))}</div>
      <div class="hk-grp"><h4>Мини-бар</h4>${li(mb.map(e => `<li>${esc(e.room)}: ${(e.items || []).length ? (e.items || []).map(i => `${esc(i.name)} ×${i.n}`).join(', ') + (e.total ? ` = <b>${e.total} сом</b>` : '') : 'норма'}</li>`))}</div>
      <div class="hk-grp"><h4>Поломки, порча, забытые вещи</h4>${li(notes.map(e => `<li>${esc(e.room)}: ${esc(e.text || '')}${e.photo ? ' ' + ic('camera') : ''}</li>`))}</div>
      <div class="hk-grp"><h4>Заявки и поручения</h4><p>Всего <b>${T.length}</b>, не закрыто <b>${open.length}</b></p>${li(open.map(x => `<li>${esc(x.task_ru)}${x.accepted_by ? ' · ' + esc(x.accepted_by) : ' · <b>никто не взял</b>'}</li>`))}</div>
      <div class="hk-grp"><h4>Передать следующей смене</h4><textarea id="hkHand" rows="3" placeholder="Что важно знать следующей смене"></textarea><button class="btn" data-a="handover">Сохранить</button>${li(hand.map(e => `<li>${t(e.created_at)} · <b>${esc(e.by_name || '')}</b>: ${esc(e.text || '')}</li>`))}</div>`;
    q('#hkSheet').classList.remove('hide'); openRoom = null;
  }

  // ---- Мини-бар: позиции и цены (правит владелец) ----
  async function drawMinibarAdmin() {
    const { data } = await sb.from('minibar_items').select('*').order('sort');
    const row = x => `<div class="hk-mba" data-id="${x.id || ''}"><input class="n" placeholder="Название" value="${esc(x.name || '')}"><input class="p" inputmode="numeric" placeholder="Цена, сом" value="${x.price || ''}"><label class="chk"><input type="checkbox" class="a" ${x.active === false ? '' : 'checked'}> в продаже</label></div>`;
    const card = q('#hkSheet .hk-card');
    card.dataset.room = '';
    card.innerHTML = `
      <div class="hk-hd"><div><h2>Мини-бар</h2><span class="orig">Позиции и цены, по которым горничные записывают взятое</span></div><button class="hk-x" data-a="close" aria-label="Закрыть">${ic('x')}</button></div>
      <div class="hk-grp"><div id="hkMbRows">${(data || []).map(row).join('')}</div>
        <div class="hk-row"><button class="btn ghost" id="hkMbAdd">+ Позиция</button><button class="btn" id="hkMbSave">Сохранить</button><span class="orig" id="hkMbMsg"></span></div>
        <p class="orig">Пока цена не задана, в записи мини-бара сумма не считается: её выставит ресепшн. Снятая галочка убирает позицию из списка, старые записи остаются.</p></div>`;
    q('#hkSheet').classList.remove('hide'); openRoom = null;
    q('#hkMbAdd').onclick = () => q('#hkMbRows').insertAdjacentHTML('beforeend', row({}));
    q('#hkMbSave').onclick = async () => {
      const rows = [...root.querySelectorAll('.hk-mba')].map((r, i) => ({ id: +r.dataset.id || null, name: r.querySelector('.n').value.trim(), price: Math.max(0, Math.round(+r.querySelector('.p').value.replace(',', '.').replace(/[^\d.]/g, '')) || 0), active: r.querySelector('.a').checked, sort: i + 1 })).filter(x => x.name);
      q('#hkMbSave').disabled = true; let err = null;
      for (const x of rows) {
        const { id, ...v } = x;
        const r = id ? await sb.from('minibar_items').update(v).eq('id', id) : await sb.from('minibar_items').insert(v);
        if (r.error) { err = r.error.message; break; }
      }
      q('#hkMbSave').disabled = false;
      if (err) { q('#hkMbMsg').textContent = 'Ошибка: ' + err; return; }
      await load(); drawMinibarAdmin();
    };
  }

  root.addEventListener('click', async e => {
    const f = e.target.closest('#hkFilter button');
    if (f) { filter = f.dataset.v; root.querySelectorAll('#hkFilter button').forEach(b => b.classList.toggle('on', b === f)); render(); return; }
    const tile = e.target.closest('.hk-tile'); if (tile) { minibar = {}; drawRoom(tile.dataset.room); return; }
    if (e.target.id === 'hkShiftBtn') { drawShift(0); return; }
    if (e.target.closest('#hkMbBtn')) { drawMinibarAdmin(); return; }
    if (e.target.closest('#hkMbAdd, #hkMbSave')) return;
    if (e.target.id === 'hkSheet') { q('#hkSheet').classList.add('hide'); openRoom = null; return; }
    const sh = e.target.closest('#hkShiftSeg button'); if (sh) { drawShift(+sh.dataset.h); return; }
    const cat = e.target.closest('.hk-cat button'); if (cat) { root.querySelectorAll('.hk-cat button').forEach(b => b.classList.toggle('on', b === cat)); return; }
    const ty = e.target.closest('.hk-type button');
    if (ty) { const { error } = await sb.rpc('set_room_type', { p_room: openRoom, p_type: ty.dataset.type }); if (error) return alert(error.message); const rm = rooms.find(r => r.number === openRoom); if (rm) rm.type = ty.dataset.type; render(); drawRoom(openRoom); return; }
    const m = e.target.closest('[data-mb]');
    if (m) { const id = m.dataset.mb; minibar[id] = Math.max(0, (minibar[id] || 0) + +m.dataset.d); m.parentNode.querySelector('b').textContent = minibar[id]; return; }
    const tb = e.target.closest('[data-task]'); if (tb) { task(+tb.dataset.task, openRoom); return; }
    const b = e.target.closest('[data-a]'); if (!b || !b.dataset.a) return;
    if (b.dataset.a === 'handover') { const x = q('#hkHand').value.trim(); if (!x) return; await log(null, { kind: 'handover', text: x }); drawShift(0); return; }
    b.disabled = true; try { await action(b.dataset.a, openRoom); } finally { b.disabled = false; }
  });
  root.addEventListener('change', e => { if (e.target.id === 'hkPhoto') q('#hkPhotoName').innerHTML = e.target.files[0] ? ic('clip') + ' ' + esc(e.target.files[0].name) : ''; });

  return { load };
}
