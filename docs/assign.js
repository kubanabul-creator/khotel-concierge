// Раздел «Поручения» для руководства: выбрать службу, нажать готовое поручение, написать своё или надиктовать — и видеть, кто принял и кто сделал.
// Поручение — та же заявка с reason = 'staff' (sendTask в hk.js): уведомление, «звонок» и напоминания идут по общим правилам.
// Готовые поручения: свои списки служб лежат в settings.task_presets ({ служба: [тексты] }), чего там нет — берётся из PRESETS.
// Поручение можно дать лично выбранным людям (функция базы task_people): у каждого своя заявка, здесь и у ресепшна они показаны вместе.
import { sendTask, taskDue } from './hk.js';

const PRESETS = {
  maid: ['Убрать номер', 'Генеральная уборка номера', 'Сменить бельё и полотенца', 'Подготовить номер к заезду', 'Пополнить мини-бар', 'Убрать холл и коридоры', 'Собрать бельё в прачечную', 'Проверить запас полотенец и воды'],
  senior: ['Проверить убранные номера', 'Составить график уборки на завтра', 'Пересчитать бельё и полотенца', 'Подготовить список расходников', 'Проверить чистоту коридоров'],
  front: ['Позвонить гостю', 'Подготовить счёт гостю', 'Проверить оплату брони', 'Подготовить ключи к заезду', 'Сверить заезды на завтра', 'Вызвать такси гостю', 'Подойти ко мне'],
  bell: ['Встретить гостей с багажом', 'Отнести багаж в номер', 'Забрать багаж из номера', 'Отнести воду в номер', 'Убрать территорию у входа', 'Подойти на ресепшн'],
  eng: ['Проверить кондиционер', 'Починить сантехнику', 'Проверить горячую воду', 'Заменить лампочку', 'Проверить телевизор и Wi-Fi', 'Проверить дверной замок', 'Осмотреть номер и устранить поломку'],
  security: ['Обойти территорию', 'Проверить парковку', 'Проверить камеры', 'Закрыть двери на ночь', 'Подойти на ресепшн'],
  waiter: ['Завтрак в номер', 'Забрать посуду из номера', 'Отнести посуду и приборы', 'Отнести кипяток', 'Накрыть столы к завтраку', 'Убрать столы после завтрака', 'Подойти на ресепшн'],
  kitchen: ['Накрыть ранний завтрак', 'Подготовить завтрак на группу', 'Проверить запас продуктов', 'Убрать зал после завтрака'],
  driver: ['Встретить гостя в аэропорту', 'Отвезти гостя', 'Заправить машину', 'Помыть машину'],
  tours: ['Подобрать экскурсию гостю', 'Связаться с гидом', 'Подготовить список услуг'],
};
const MAX = 500, REC_MAX = 60;
const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
const low = s => norm(s).toLowerCase();

// «к 15:00», «до 9.30», «в 15 часов» → '15:00'
export function timeIn(text) {
  const m = /(?:^|\s)(?:к|до|в|на)\s+(\d{1,2})(?:[:.](\d{2})(?!\d)|\s+час(?:ам|ов|а|у)?(?![а-яё]))/i.exec(text);
  return m && +m[1] < 24 && +(m[2] || 0) < 60 ? m[1].padStart(2, '0') + ':' + (m[2] || '00') : '';
}
// один известный номер в тексте → этот номер; два разных — не гадаем
export function roomIn(text, rooms) {
  const f = [...new Set((String(text).match(/\d+/g) || []).filter(n => rooms.includes(n)))];
  return f.length === 1 ? f[0] : '';
}

export function initAssign({ sb, me, esc, root, roleName, seeAll, also, toast, ask, stt, onSent }) {
  const ic = window.ic;
  let svcs = null, role = '', rooms = [], own = {}, stamp = null, edit = null, rows = [], hist = 0, seq = 0;
  let rec = null, recT = 0, wait = false, sending = false, failed = false, shown = false, staff = [], to = new Set();
  const autoSet = { room: '', time: '' }; // что подставили из надиктованного: человек поменял — больше не трогаем
  root.innerHTML = `<div class="as">
    <div class="as-svc" id="asSvc" role="tablist" aria-label="Служба"></div>
    <p class="as-warn hide" id="asWarn"></p>
    <div class="as-main">
    <section class="as-card">
      <div class="as-h"><h3>Готовые поручения</h3><button type="button" class="as-lnk" id="asEdit">Изменить</button></div>
      <div id="asPre"></div>
    </section>
    <section class="as-card">
      <div class="as-in"><textarea id="asText" rows="2" maxlength="${MAX}" placeholder="Напишите поручение или скажите голосом" aria-label="Текст поручения"></textarea>
        <button type="button" class="as-mic" id="asMic" aria-label="Надиктовать поручение">${ic('mic')}</button></div>
      <div class="as-rec hide" id="asRec"><i></i><span id="asRecT"></span><button type="button" class="btn ghost" data-r="no">Отмена</button><button type="button" class="btn" data-r="ok">Готово</button></div>
      <div class="as-opt"><label><span>Номер</span><select id="asRoom"><option value="">Без номера</option></select></label>
        <label><span>К какому времени</span><input type="time" id="asTime"></label>
        <div class="seg hide" id="asDay"><button type="button" data-d="0" class="on">Сегодня</button><button type="button" data-d="1">Завтра</button></div></div>
      <div class="as-who hide" id="asWho"></div>
      <button type="button" class="btn as-send" id="asSend"></button>
      <p class="as-msg" id="asMsg" role="status"></p>
    </section>
    </div>
    <section class="as-list"><h3 id="asHt">Отправленные</h3><div id="asRows"></div></section></div>`;
  const q = s => root.querySelector(s), text = q('#asText');
  const say = (t, bad) => { const m = q('#asMsg'); m.textContent = t || ''; m.classList.toggle('bad', !!bad); };
  const grow = () => { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight + 2, 200) + 'px'; };
  const list = r => Array.isArray(own[r]) ? own[r] : PRESETS[r] || [];
  const svc = () => (svcs || []).find(s => s.role === role);

  // ---- службы ----
  function drawSvc() {
    q('#asSvc').innerHTML = (svcs || []).map(s => `<button type="button" role="tab" aria-selected="${s.role === role}" class="${s.role === role ? 'on' : ''}" data-s="${esc(s.role)}">${esc(name(s.role))}</button>`).join('');
    const s = svc(), w = q('#asWarn');
    w.classList.toggle('hide', !s || s.phones > 0);
    if (s && !s.phones) w.textContent = `В службе «${name(role)}» ни у кого не включены уведомления на телефон. Поручение увидят, только когда откроют панель.`;
    // поручение технику и охране сначала получает беллбой (tickets_route_empty в базе), личное — сразу названный человек
    if (['eng', 'security'].includes(role) && s && (svcs || []).some(x => x.role === 'bell' && x.people)) { w.classList.remove('hide'); w.textContent = `Поручение всей службе сначала получит беллбой. Чтобы его сразу получил ${role === 'eng' ? 'техник' : 'охранник'}, выберите человека по имени.`; }
    drawWho();
    q('#asHt').textContent = role ? 'Отправленные · ' + name(role) : 'Отправленные';
  }
  const name = r => r === 'maid' ? 'Хаускипинг' : roleName(r);

  // ---- кому: вся служба или выбранные люди ----
  const first = n => String(n || '').trim().split(/\s+/)[0];
  const picked = () => staff.filter(p => p.role === role && to.has(p.login));
  function drawWho() {
    const l = staff.filter(p => p.role === role && p.login !== me.login).sort((a, b) => b.on_shift - a.on_shift || a.name.localeCompare(b.name, 'ru')), sel = picked();
    const w = q('#asWho'); w.classList.toggle('hide', !l.length);
    const mute = sel.filter(p => !p.phones).map(p => first(p.name)), away = sel.filter(p => p.phones && !p.on_shift).map(p => first(p.name));
    w.innerHTML = !l.length ? '' : `<span class="as-wl">Кому</span><div class="as-wb"><button type="button" data-who="" aria-pressed="${!sel.length}" class="${sel.length ? '' : 'on'}">Вся служба</button>${l.map(p => `<button type="button" data-who="${esc(p.login)}" aria-pressed="${to.has(p.login)}" class="${to.has(p.login) ? 'on' : ''}${p.on_shift ? '' : ' off'}">${esc(p.name)}${p.on_shift ? '' : '<small>не на смене</small>'}</button>`).join('')}</div>
      <p class="as-no">${sel.length > 1 ? 'У каждого будет своя задача, и каждый закроет свою.' : sel.length ? 'Задачу увидит и закроет только этот человек.' : 'Задачу возьмёт тот, кто примет первым.'}${mute.length ? ` <b>Уведомления выключены: ${esc(mute.join(', '))}.</b>` : ''}${away.length ? ` <b>Не на смене, уведомление может не прийти: ${esc(away.join(', '))}.</b>` : ''}</p>`;
    q('#asSend').textContent = !role ? 'Отправить' : 'Отправить · ' + (sel.length > 3 ? sel.length + ' сотрудникам' : sel.length ? sel.map(p => first(p.name)).join(', ') : name(role));
  }

  // ---- готовые поручения ----
  const has = t => low(text.value).includes(low(t));
  function drawPre() {
    const box = q('#asPre'), l = edit || list(role);
    q('#asEdit').textContent = edit ? 'Готово' : 'Изменить';
    if (edit) box.innerHTML = `<div class="as-ed">${l.map((t, i) => `<div><span>${esc(t)}</span><button type="button" data-del="${i}" aria-label="Убрать: ${esc(t)}">${ic('x')}</button></div>`).join('')}</div>
      <div class="as-add"><input id="asNew" maxlength="120" autocomplete="off" placeholder="Новое готовое поручение" aria-label="Новое готовое поручение"><button type="button" class="btn ghost" id="asAdd">Добавить</button></div>`;
    else box.innerHTML = l.length ? `<div class="as-pre">${l.map((t, i) => `<button type="button" data-p="${i}" class="${has(t) ? 'on' : ''}" aria-pressed="${has(t)}">${esc(t)}</button>`).join('')}</div>`
      : '<p class="as-no">Для этой службы готовых поручений пока нет. Нажмите «Изменить», чтобы добавить.</p>';
  }
  function pickPre(t) {
    const v = norm(text.value);
    if (has(t)) { const i = v.toLowerCase().indexOf(low(t)); text.value = norm(v.slice(0, i) + ' ' + v.slice(i + norm(t).length)).replace(/^[.,;\s]+|(?:[.,;]\s*)+$/g, '').replace(/([.,;])\s*[.,;]+/g, '$1'); }
    else text.value = v ? v.replace(/[.,;\s]+$/, '') + '. ' + t : t;
    say(''); grow(); drawPre();
  }
  async function readPre() {
    const { data, error } = await sb.from('settings').select('value,updated_at').eq('key', 'task_presets').maybeSingle();
    if (error || !data) return false;
    try { own = JSON.parse(data.value || '{}') || {}; } catch (e) { own = {}; }
    stamp = data.updated_at; return true;
  }
  async function savePre() {
    const mine = edit, r = role;
    if (JSON.stringify(mine) === JSON.stringify(list(r))) { edit = null; return drawPre(); }
    // списки других служб мог поменять кто-то ещё: читаем свежие и кладём туда только свою службу
    for (let k = 0; k < 2; k++) {
      if (!(await readPre())) break;
      const next = { ...own, [r]: mine };
      const { data, error } = await sb.from('settings').update({ value: JSON.stringify(next), updated_at: new Date().toISOString() }).eq('key', 'task_presets').eq('updated_at', stamp).select('updated_at');
      if (error) break;
      if (data && data.length) { own = next; stamp = data[0].updated_at; edit = null; drawPre(); return toast('Готовые поручения сохранены', name(r)); }
    }
    say('Список не сохранился. Проверьте связь и нажмите «Готово» ещё раз.', true);
  }
  function addPre() {
    const i = q('#asNew'), t = norm(i.value); if (!t) return true;
    if (edit.length >= 30) { say('Не больше 30 готовых поручений на службу', true); return false; }
    if (!edit.some(x => low(x) === low(t))) edit = [...edit, t[0].toUpperCase() + t.slice(1)];
    say(''); drawPre(); return true;
  }

  // ---- отправленные ----
  const clock = d => new Date(d).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
  const day = d => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bishkek' });
  const dayT = d => day(d) === day(Date.now()) ? 'Сегодня' : day(d) === day(Date.now() - 864e5) ? 'Вчера' : day(d) === day(Date.now() + 864e5) ? 'Завтра' : new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Asia/Bishkek' });
  const ago = d => { const m = Math.max(0, Math.floor((Date.now() - new Date(d)) / 6e4)); return m < 1 ? 'только что' : m < 60 ? m + ' мин' : m < 1440 ? Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + m % 60 + ' мин' : '') : Math.floor(m / 1440) + ' дн'; };
  const by = t => { const m = /\(поручил\(а\) ([^()]+)\)\s*$|· записал\(а\) ([^·]+?)\s*$/.exec(t.task_ru || ''); return m ? (m[1] || m[2]).trim() : ''; };
  const state = t => t.status === 'new' ? ['wait', 'clock', 'Не принято · ' + ago(t.created_at)] : t.status === 'accepted' ? ['work', 'check', `Принято ${clock(t.accepted_at || t.created_at)} · ${t.accepted_by || ''}`]
    : t.status === 'done' ? ['done', 'checkc', `Сделано ${clock(t.done_at || t.created_at)} · ${t.done_by || t.accepted_by || ''}`] : ['off', 'ban', 'Отменено'];
  function drawRows() {
    let h = '', d = ''; const seen = new Set();
    for (const t of rows) {
      const g = t.group_id ? rows.filter(x => x.group_id === t.group_id) : [];
      if (g.length > 1) { if (seen.has(t.group_id)) continue; seen.add(t.group_id); }
      if (dayT(t.created_at) !== d) { d = dayT(t.created_at); h += `<div class="as-day">${d}</div>`; }
      const live = g.filter(x => x.status !== 'cancelled'), ok = live.filter(x => x.status === 'done').length;
      const [c, i, s] = g.length < 2 ? state(t) : !live.length ? ['off', 'ban', 'Отменено'] : ok === live.length ? ['done', 'checkc', `Сделали все: ${ok}`] : [live.every(x => x.status === 'new') ? 'wait' : 'work', 'clock', `Сделали ${ok} из ${live.length}`];
      h += `<article class="as-t ${c}"><p>${t.room && t.room !== '—' ? `<b>№ ${esc(t.room)}</b> ` : ''}${esc(t.guest_text_ru || t.guest_text)}</p>
        <small>${esc(by(t))}${by(t) ? ' · ' : ''}${clock(t.created_at)}${t.due_at ? ` · сделать к ${clock(t.due_at)}${day(t.due_at) === day(t.created_at) ? '' : ', ' + dayT(t.due_at).toLowerCase()}` : ''}${t.from_role && t.from_role !== 'duty' && t.from_role !== t.staff_role ? (t.staff_role === 'bell' ? ' · сначала у беллбоя' : ' · ушло на ресепшн: в службе никого нет') : ''}</small>
        ${g.length > 1 ? `<ul class="as-g">${[...g].sort((x, y) => String(x.for_name).localeCompare(y.for_name, 'ru')).map(x => `<li class="${state(x)[0]}"><b>${esc(x.for_name)}</b><span>${esc(state(x)[2].replace(/ · (?!\d).*$/, ''))}</span>${x.status === 'new' ? `<button type="button" class="as-lnk" data-cancel="${x.id}">Отменить</button>` : ''}</li>`).join('')}</ul>` : t.for_name ? `<small>Лично: ${esc(t.for_name)}</small>` : ''}
        <div class="as-f"><span class="as-st">${ic(i)} ${esc(s)}</span>${g.length < 2 && t.status === 'new' ? `<button type="button" class="as-lnk" data-cancel="${t.id}">Отменить</button>` : ''}</div></article>`;
    }
    q('#asRows').innerHTML = h || `<p class="as-no">${failed ? 'Список не загрузился. Проверьте связь.' : hist ? 'Поручений этой службе за две недели не было.' : 'Загрузка…'}</p>`;
  }
  async function loadRows() {
    if (!role) return;
    const my = ++seq, r = role, rs = r === 'maid' ? ['maid', 'laundry'] : [r];
    const base = () => sb.from('tickets').select('*').eq('reason', 'staff').eq('demo', false).gte('created_at', new Date(Date.now() - 14 * 864e5).toISOString()).order('id', { ascending: false }).limit(50);
    // служба без сотрудников: база переадресует поручение ресепшну, исходная служба остаётся в from_role
    const [a, b] = await Promise.all([base().in('staff_role', rs), base().in('from_role', rs)]);
    if (my !== seq) return;
    failed = !!a.error; hist = 1;
    if (!a.error) rows = [...new Map([...(a.data || []), ...(b.data || [])].map(t => [t.id, t])).values()].filter(t => t.room !== 'TEST').sort((x, y) => y.id - x.id).slice(0, 50);
    drawRows();
  }

  // ---- голос ----
  function recUi() {
    q('#asRec').classList.toggle('hide', !rec && !wait);
    q('#asRec').classList.toggle('think', wait);
    q('#asRecT').textContent = wait ? 'Распознаю речь…' : `Говорите · 0:${String(recT).padStart(2, '0')}`;
    q('#asMic').classList.toggle('on', !!rec); q('#asMic').disabled = wait;
    q('#asSend').disabled = !!rec || wait || sending;
    window.khRec = !!rec; // пока идёт запись, «звонок» не играет (ring.js): на iPhone он оборвал бы микрофон
  }
  let starting = false;
  async function startRec() {
    if (rec || wait || starting) return;
    say('');
    if (!navigator.mediaDevices || !window.MediaRecorder) return say('Этот браузер не умеет записывать голос. Напишите текстом.', true);
    starting = true; let stream;
    try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch (e) {}
    const free = () => { stream && stream.getTracks().forEach(t => t.stop()); try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) {} };
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch (e) { free(); starting = false; return say(e && e.name === 'NotAllowedError' ? 'Нет доступа к микрофону. Разрешите его для этой страницы в настройках телефона.' : 'Микрофон не включился. Попробуйте ещё раз.', true); }
    starting = false;
    if (!shown) return free(); // пока спрашивали разрешение, раздел закрыли
    const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    const mr = new MediaRecorder(stream, type ? { mimeType: type } : undefined), chunks = [], my = { mr, drop: false };
    mr.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const t0 = Date.now(), timer = setInterval(() => { recT = Math.min(59, Math.floor((Date.now() - t0) / 1000)); recUi(); if (Date.now() - t0 > REC_MAX * 1000) stopRec(true); }, 500);
    mr.onstop = async () => {
      clearInterval(timer); free(); rec = null; recT = 0;
      const blob = new Blob(chunks, { type: mr.mimeType || type || 'audio/mp4' });
      if (my.drop) return recUi();
      if (Date.now() - t0 < 700 || !blob.size) { recUi(); return say('Запись слишком короткая. Нажмите на микрофон и говорите, затем «Готово».', true); }
      wait = true; recUi();
      try { heard(await stt(blob)); } catch (e) { say(e.message, true); }
      wait = false; recUi();
    };
    rec = my; recT = 0; mr.start(250); recUi();
  }
  function stopRec(keep) { if (!rec) return; rec.drop = !keep; if (rec.mr.state !== 'inactive') rec.mr.stop(); }
  function heard(t) {
    t = norm(t); if (!t) return say('Речь не разобрал. Скажите ещё раз или напишите.', true);
    const v = norm(text.value); text.value = (v ? v.replace(/[.\s]+$/, '') + '. ' + t : t).slice(0, MAX); grow(); drawPre();
    const got = [], rm = roomIn(t, rooms), tm = timeIn(t), R = q('#asRoom'), T = q('#asTime');
    if (rm && (!R.value || R.value === autoSet.room)) { R.value = autoSet.room = rm; got.push('номер ' + rm); }
    if (tm && (!T.value || T.value === autoSet.time)) {
      const tomorrow = /завтра/i.test(t);
      if (!taskDue(tm, tomorrow).error) { T.value = autoSet.time = tm; setDay(tomorrow); when(); got.push(`время ${tm}${tomorrow ? ', завтра' : ''}`); }
    }
    say('Проверьте текст и нажмите «Отправить».' + (got.length ? ' Из сказанного подставлено: ' + got.join(', ') + '.' : ''));
  }

  // ---- время, отправка ----
  const setDay = tm => q('#asDay').querySelectorAll('button').forEach(b => b.classList.toggle('on', (b.dataset.d === '1') === tm));
  const when = () => q('#asDay').classList.toggle('hide', !q('#asTime').value);
  async function send() {
    if (sending || rec || wait) return;
    const t = norm(text.value), r = role, room = q('#asRoom').value, tm = q('#asTime').value;
    if (!r) return;
    if (t.length < 3) { say('Выберите готовое поручение, напишите или скажите, что сделать', true); return; }
    let due = null;
    if (tm) { const w = taskDue(tm, q('#asDay [data-d="1"]').classList.contains('on')); if (w.error) return say(w.error, true); due = w.due; }
    sending = true; recUi(); say('Отправляю…');
    const people = picked();
    const { error } = await sendTask(sb, me, { room, role: r, text: t, due, people });
    sending = false; recUi();
    if (error) return say(error, true); // набранное остаётся
    text.value = ''; q('#asRoom').value = ''; q('#asTime').value = ''; autoSet.room = autoSet.time = ''; setDay(false); when(); grow(); say(''); drawPre(); to.clear(); drawWho();
    toast('Поручение отправлено', [people.length ? people.map(p => first(p.name)).join(', ') : name(r), room ? 'Номер ' + room : '', t].filter(Boolean).join(' · '));
    loadRows(); onSent();
  }

  // ---- события ----
  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || !root.contains(b)) return;
    if (b.dataset.s) {
      if (b.dataset.s === role) return;
      if (edit) { if (!addPre()) return; await savePre(); if (edit) return; }
      role = b.dataset.s; rows = []; hist = 0; to.clear(); say('');
      try { localStorage.setItem('kh-as', role); } catch (x) {}
      drawSvc(); drawPre(); drawRows(); q('#asSvc .on').scrollIntoView({ block: 'nearest', inline: 'center' }); return loadRows();
    }
    if ('who' in b.dataset) { const l = b.dataset.who; if (!l) to.clear(); else if (!to.delete(l)) to.add(l); return drawWho(); }
    if (b.dataset.p) return pickPre(list(role)[+b.dataset.p]);
    if (b.dataset.del) { edit = edit.filter((_, i) => i !== +b.dataset.del); return drawPre(); }
    if (b.dataset.d) return setDay(b.dataset.d === '1');
    if (b.dataset.r) return stopRec(b.dataset.r === 'ok');
    if (b.id === 'asAdd') { if (addPre()) q('#asNew').focus(); return; }
    if (b.id === 'asEdit') { if (!edit) { edit = [...list(role)]; say(''); return drawPre(); } if (!addPre()) return; b.disabled = true; await savePre(); b.disabled = false; return; }
    if (b.id === 'asMic') return rec ? stopRec(true) : startRec();
    if (b.id === 'asSend') return send();
    if (b.dataset.cancel) {
      const t = rows.find(x => x.id === +b.dataset.cancel); if (!t) return;
      if (!(await ask(t.for_name ? 'Отменить поручение для ' + t.for_name + '?' : 'Отменить поручение?', t.guest_text_ru || t.guest_text, 'Отменить поручение', 'Оставить'))) return;
      // отменить можно, только пока его никто не принял
      const { data, error } = await sb.from('tickets').update({ status: 'cancelled' }).eq('id', t.id).eq('status', 'new').select('id');
      if (error) toast('Не отменилось', 'Проверьте связь и попробуйте ещё раз'); else if (!data || !data.length) toast('Уже принято', 'Поручение взяли в работу, отменить его нельзя');
      loadRows(); onSent();
    }
  });
  text.addEventListener('input', () => { grow(); say(''); if (!edit) drawPre(); });
  root.addEventListener('keydown', e => { if (e.target.id === 'asNew' && e.key === 'Enter') { e.preventDefault(); if (addPre()) q('#asNew').focus(); } });
  for (const ev of ['input', 'change']) q('#asTime').addEventListener(ev, when);
  setInterval(() => { if (shown && document.visibilityState === 'visible') drawRows(); }, 30000);

  let late = 0;
  return {
    async load() {
      shown = true; if (role) loadRows();
      // людей отдаёт task_people(); функции в базе ещё нет — выбор людей не показываем, поручение идёт службе
      const [s, r, , pp] = await Promise.all([sb.rpc('task_services'), sb.from('rooms').select('number').eq('active', true).neq('number', 'TEST').order('number'), edit ? null : readPre(), sb.rpc('task_people')]);
      if (!pp.error && Array.isArray(pp.data)) staff = pp.data;
      if (s.error || !s.data) { if (!svcs) { q('#asSvc').innerHTML = ''; say('Список служб не загрузился. Проверьте связь и откройте раздел ещё раз.', true); } return; }
      // без «Видит заявки всех служб» человек не увидит, приняли ли поручение, поэтому ему доступны только свои подчинённые
      svcs = s.data.filter(x => seeAll() || also().includes(x.role));
      const order = Object.keys(PRESETS), at = x => { const i = order.indexOf(x.role); return i < 0 ? 99 : i; };
      svcs.sort((x, y) => at(x) - at(y));
      const list0 = (r.data || []).map(x => String(x.number)).filter(n => n !== '—').sort((x, y) => x.localeCompare(y, 'ru', { numeric: true }));
      if (list0.length && list0.join() !== rooms.join()) { rooms = list0; const R = q('#asRoom'), v = R.value; R.innerHTML = '<option value="">Без номера</option>' + rooms.map(n => `<option value="${esc(n)}">№ ${esc(n)}</option>`).join(''); R.value = v; }
      const was = role; let keep = role; if (!keep) try { keep = localStorage.getItem('kh-as') || ''; } catch (e) {}
      role = svcs.some(x => x.role === keep) ? keep : svcs[0] ? svcs[0].role : '';
      drawSvc(); if (!edit) drawPre(); if (role !== was) { drawRows(); loadRows(); }
      if (!role) say('Нет служб, которым можно дать поручение: в «Сотрудниках» никого нет.', true);
    },
    leave() { shown = false; stopRec(false); },
    changed(t) { if (shown && t && t.reason === 'staff') { clearTimeout(late); late = setTimeout(loadRows, 300); } },
    busy: () => !!rec || wait || sending || !!edit || !!norm(text.value),
  };
}
