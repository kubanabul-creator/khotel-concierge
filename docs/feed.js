// Раздел «Лента смены»: общая лента хаускипинга и ресепшна вместо группы WhatsApp.
// События раздела «Номера» (заезд, выезд, убрано, принято, продлил, мини-бар, заметки) попадают сюда сами — триггер в базе.
// Сотрудники пишут текст, прикладывают фото и голосовые, под объявлениями и происшествиями отмечают «Прочитал(а)».
// Данные: таблица feed, файлы в бакете feed-media.

const EV = {
  checkin: ['user', 'blue'], checkout: ['door', 'orange'], extend: ['checkc', 'green'], cleaning: ['broom', 'grey'],
  cleaned: ['sparkles', 'violet'], ready: ['checkc', 'green'], back: ['undo', 'red'], ooo: ['ban', 'grey'], sale: ['undo', 'grey'],
  minibar: ['candy', 'grey'], note: ['note', 'grey'], handover: ['clipboard', 'grey'],
};
const KINDS = [['msg', 'Сообщение'], ['announce', 'Объявление'], ['incident', 'Происшествие']];
const LATE_MIN = 3, PAGE = 150;
// объявление и происшествие уходят уведомлением всем: перед отправкой переспрашиваем
const SURE = { incident: ['Отправить как происшествие?', 'Срочное уведомление получат все сотрудники, включая тех, кто отдыхает.'], announce: ['Отправить объявление всем?', 'Уведомление получат все сотрудники.'] };

// onRoom(номер) — открыть карточку в «Номерах» (canRoom — открыт ли сотруднику этот раздел), ask — окно вопроса панели
export function initFeed({ sb, me, esc, root, roleName, onUnread, onNew, onRoom, canRoom, ask }) {
  let items = [], rooms = [], loaded = false, loading = false, chan = null, pres = null, subbed = false, kind = 'msg', file = null, rec = null, recT = 0, recBusy = false, online = [], busy = false, more = true, moreBusy = false, pinUntil = 0, peekN = 0, recCancel = false, voiceUp = 0;
  // подписанные ссылки на фото и голосовые: выдаются на 6 часов, через 5 берём заново
  const urls = {}, TTL = 5 * 3600e3;
  const url = m => urls[m] && Date.now() - urls[m].at < TTL ? urls[m].u : '';
  const q = s => root.querySelector(s);
  const ic = window.ic;
  const seenKey = 'kh-feed-seen-' + me.login;
  const visible = () => !root.classList.contains('hide') && document.visibilityState === 'visible';
  const hm = v => new Date(v).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  const dayKey = v => new Date(v).toLocaleDateString('sv-SE');
  const dayName = v => { const k = dayKey(v), t = dayKey(Date.now()), y = dayKey(Date.now() - 864e5); return k === t ? 'Сегодня' : k === y ? 'Вчера' : new Date(v).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }); };
  const mine = x => x.by_login === me.login;
  const acked = x => (x.acks || []).some(a => a.login === me.login);
  // отметку ждём только от объявлений и происшествий: состояние заездов и выездов видно в «Номерах»
  const needAck = x => x.kind === 'announce' || x.kind === 'incident';
  // в непрочитанное идут только сообщения людей: автособытия из «Номеров» копились бы десятками
  const counts = x => x.kind !== 'event' && !mine(x);
  const late = x => needAck(x) && !(x.acks || []).length && Date.now() - new Date(x.created_at).getTime() > LATE_MIN * 60000;
  const short = n => { const w = String(n || '').trim().split(/\s+/); return w.length > 1 ? w[0] + ' ' + w[1][0] + '.' : w[0] || ''; };
  const who = x => x.by_name ? esc(short(x.by_name)) + (x.by_role && roleName ? ` <i>${esc(roleName(x.by_role))}</i>` : '') : 'Система';

  root.innerHTML = `
    <div class="fd">
      <div class="fd-on" id="fdOn"></div>
      <div class="fd-list" id="fdList"><p class="orig">Загрузка…</p></div>
      <form class="fd-form" id="fdForm" autocomplete="off">
        <button type="button" class="fd-new hide" id="fdNew">Новые сообщения</button>
        <div class="fd-opts">
          <select id="fdRoom" aria-label="Номер"><option value="">Без номера</option></select>
          <div class="seg fd-kind" id="fdKind">${KINDS.map(([k, n]) => `<button type="button" data-k="${k}" class="${k === 'msg' ? 'on' : ''}">${n}</button>`).join('')}</div>
        </div>
        <div class="fd-pv hide" id="fdPv"></div>
        <div class="fd-row">
          <label class="fd-ib" title="Фото">${ic('camera')}<input type="file" id="fdFile" accept="image/*" hidden></label>
          <textarea id="fdText" rows="1" placeholder="Сообщение" enterkeyhint="enter"></textarea>
          <button type="button" class="fd-ib hide" id="fdRecX" title="Отменить запись" aria-label="Отменить запись">${ic('x')}</button>
          <button type="button" class="fd-ib" id="fdMic" title="Голосовое сообщение">${ic('mic')}</button>
          <button type="submit" class="fd-send" id="fdSend" aria-label="Отправить">${ic('send')}</button>
        </div>
        <p class="err" id="fdErr"></p>
      </form>
    </div>`;

  // ---- данные ----
  async function load() {
    if (loading) return;
    if (!loaded) {
      loading = true;
      try {
        const [a, b] = await Promise.all([
          sb.from('feed').select('*').order('id', { ascending: false }).limit(PAGE),
          sb.from('rooms').select('number').eq('active', true).neq('number', 'TEST').order('number'),
        ]);
        if (a.error || b.error) throw new Error((a.error || b.error).message);
        items = (a.data || []).slice().sort((x, y) => x.id - y.id); more = (a.data || []).length >= PAGE;
        rooms = (b.data || []).map(x => x.number);
        q('#fdRoom').innerHTML = '<option value="">Без номера</option>' + rooms.map(n => `<option value="${esc(n)}">№ ${esc(n)}</option>`).join('');
        loaded = true; listen(); presence(); draw(true);
      } catch (e) {
        q('#fdList').innerHTML = '<p class="empty">Лента не загрузилась. Проверьте интернет.<br><button type="button" class="btn ghost" id="fdRetry">Повторить</button></p>';
        loading = false; return;
      }
      loading = false;
    } else { draw(true); catchUp(); }
    markSeen();
  }
  // realtime не досылает пропущенное (телефон был заблокирован, пропала сеть): дочитываем последние записи
  async function catchUp() {
    if (!loaded) return;
    const { data, error } = await sb.from('feed').select('*').order('id', { ascending: false }).limit(PAGE);
    if (error || !data) return;
    const m = new Map(items.map(x => [x.id, x])); for (const x of data) m.set(x.id, x);
    const before = items.length ? items[items.length - 1].id : 0;
    items = [...m.values()].sort((x, y) => x.id - y.id);
    const fresh = items.length && items[items.length - 1].id > before;
    // лента прокручена вверх: новое не видно, прочитанным не помечаем (кнопка «Новые сообщения»)
    const end = visible() && nearBottom();
    draw(fresh && end);
    if (end) markSeen(); else unread();
  }

  function listen() {
    if (chan) return;
    chan = sb.channel('feed')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'feed' }, p => {
        const x = p.new; if (!x || !x.id) return;
        const i = items.findIndex(y => y.id === x.id);
        // при изменении (отметка «Прочитал(а)») длинный текст в событии не приходит — дополняем тем, что уже есть
        if (i >= 0) items[i] = { ...items[i], ...x }; else { items.push(x); items.sort((a, b) => a.id - b.id); }
        const show = visible(), end = show && (nearBottom() || (i < 0 && mine(x)));
        draw(i < 0 && end);
        if (end) markSeen(); else unread();
        // новая запись, пока лента не на экране: панель даёт звук и плашку
        if (i < 0 && p.eventType === 'INSERT' && !show && !mine(x) && onNew) onNew(x);
      });
    // после обрыва связи подписка восстанавливается сама — дочитываем пропущенное
    chan.subscribe(s => { if (s === 'SUBSCRIBED') { if (subbed) catchUp(); subbed = true; } });
  }
  // кто сейчас в программе: отдельный канал, подключается сразу после входа
  function presence() {
    if (pres) return;
    try {
      pres = sb.channel('feed-on', { config: { presence: { key: me.login } } });
      pres.on('presence', { event: 'sync' }, () => {
        const st = pres.presenceState ? pres.presenceState() : {};
        online = Object.values(st).map(a => a[0]).filter(Boolean);
        drawOnline();
      });
      pres.subscribe(s => { if (s === 'SUBSCRIBED' && pres.track) pres.track({ login: me.login, name: me.name, role: me.role }).catch(() => {}); });
    } catch (e) {}
  }

  function drawOnline() {
    const seen = new Set(), list = online.filter(o => o.login && !seen.has(o.login) && seen.add(o.login));
    q('#fdOn').innerHTML = list.length ? `<span class="fd-dot"></span>Сейчас в программе: ${list.map(o => `<b>${esc(short(o.name))}</b>${o.role && roleName ? ` <i>${esc(roleName(o.role))}</i>` : ''}`).join(', ')}` : '';
  }

  // ---- непрочитанное ----
  const lastSeen = () => Number(localStorage.getItem(seenKey) || 0);
  function unread() { if (onUnread) onUnread(items.filter(x => x.id > lastSeen() && counts(x)).length); newBtn(); }
  function markSeen() { if (items.length) localStorage.setItem(seenKey, String(items[items.length - 1].id)); if (onUnread) onUnread(0); newBtn(); }
  // кнопка «Новые сообщения»: лента на экране, прокручена вверх, а внизу есть чужое непрочитанное
  function newBtn() { q('#fdNew').classList.toggle('hide', !(loaded && visible() && !nearBottom() && items.some(x => x.id > lastSeen() && counts(x)))); }

  // ---- вывод ----
  const nearBottom = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
  function media(x) {
    let h = '';
    if (x.photo) h += `<img class="fd-img" data-m="${esc(x.media_bucket + '|' + x.photo)}" alt="фото" loading="lazy">`;
    if (x.audio) h += `<audio class="fd-au" data-m="${esc(x.media_bucket + '|' + x.audio)}" controls preload="none"></audio>`;
    return h;
  }
  function acksLine(x, extra = '') {
    const a = x.acks || [];
    const names = a.length ? `<span class="fd-acks">${ic('check')} ${a.map(v => `${esc(short(v.name))} ${hm(v.at)}`).join(', ')}</span>` : '';
    // у событий из «Номеров» отметки нет (прежние показываем); у сообщений людей кнопка мягкая, у объявлений заметная
    const btn = x.kind !== 'event' && !mine(x) && !acked(x) ? `<button type="button" class="fd-ok${needAck(x) ? '' : ' soft'}" data-ack="${x.id}">Прочитал(а)</button>` : '';
    return names || btn || extra ? `<div class="fd-foot">${names}${btn}${extra}</div>` : '';
  }
  function item(x) {
    const room = x.room ? `<span class="fd-room">№ ${esc(x.room)}</span>` : '';
    if (x.kind === 'event') {
      const [icon, col] = EV[x.ev] || ['dot', 'grey'];
      const go = onRoom && x.room && (!canRoom || canRoom()) ? `<button type="button" class="fd-go" data-room="${esc(x.room)}">Открыть номер</button>` : '';
      return `<div class="fd-ev ${col}" data-id="${x.id}"><span class="fd-ei">${ic(icon)}</span><div class="fd-eb"><p>${room}<b>${esc(x.text || '')}</b></p>${media(x)}<small>${who(x)} · ${hm(x.created_at)}</small>${acksLine(x, go)}</div></div>`;
    }
    const head = x.kind === 'announce' ? `<div class="fd-tag">${ic('megaphone')} Объявление всем</div>` : x.kind === 'incident' ? `<div class="fd-tag">${ic('alert')} Происшествие</div>` : '';
    return `<div class="fd-msg ${x.kind}${mine(x) ? ' me' : ''}${late(x) ? ' late' : ''}" data-id="${x.id}"><div class="fd-b">${head}<div class="fd-who">${who(x)}</div>${room}${x.text ? `<p>${esc(x.text).replace(/\n/g, '<br>')}</p>` : ''}${media(x)}<small>${hm(x.created_at)}</small>${acksLine(x)}</div></div>`;
  }
  function draw(toBottom) {
    const box = q('#fdList');
    if (!items.length) { box.innerHTML = '<p class="empty">Пока пусто. Отметьте заезд или выезд в «Номерах» — событие появится здесь само. Или напишите сообщение ниже.</p>'; return; }
    let last = '', h = more ? '<button type="button" class="btn ghost fd-more" id="fdMore">Показать раньше</button>' : '';
    for (const x of items) { const k = dayKey(x.created_at); if (k !== last) { h += `<div class="fd-day"><span>${dayName(x.created_at)}</span></div>`; last = k; } h += item(x); }
    // уже загруженные фото и голосовые переносим в новый список: иначе перерисовка обрывает воспроизведение
    const old = new Map([...box.querySelectorAll('[data-m]')].filter(e => e.getAttribute('src')).map(e => [e.dataset.m, e]));
    box.innerHTML = h;
    for (const el of box.querySelectorAll('[data-m]')) { const o = old.get(el.dataset.m); if (o && (url(o.dataset.m) || (o.tagName === 'AUDIO' && !o.paused))) el.replaceWith(o); }
    sign(box);
    if (toBottom && visible()) { pinUntil = Date.now() + 5000; requestAnimationFrame(toEnd); }
  }
  const toEnd = () => window.scrollTo({ top: document.documentElement.scrollHeight });
  // подписанные ссылки на файлы (бакеты закрытые)
  async function sign(box) {
    const els = [...box.querySelectorAll('[data-m]')], need = {};
    const put = el => { const u = url(el.dataset.m); if (u && el.getAttribute('src') !== u && (el.tagName !== 'AUDIO' || el.paused)) el.src = u; };
    for (const el of els) { const m = el.dataset.m; if (url(m)) put(el); else { const i = m.indexOf('|'); (need[m.slice(0, i)] ||= new Set()).add(m.slice(i + 1)); } }
    for (const b of Object.keys(need)) {
      const paths = [...need[b]];
      const { data } = await sb.storage.from(b).createSignedUrls(paths, 6 * 3600);
      (data || []).forEach((d, i) => { if (d && d.signedUrl) urls[b + '|' + paths[i]] = { u: d.signedUrl, at: Date.now() }; });
    }
    for (const el of root.querySelectorAll('[data-m]')) put(el);
  }
  // подсветка «никто не отметил» появляется со временем
  setInterval(() => { if (loaded && visible() && items.some(x => late(x) && !root.querySelector(`[data-id="${x.id}"]`)?.classList.contains('late'))) draw(false); }, 30000);

  // ---- отправка ----
  const err = t => { q('#fdErr').textContent = t || ''; };
  async function shrink(f) {
    try {
      const bmp = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    } catch (e) { return f; }
  }
  async function upload(blob, ext, type) {
    const path = `${new Date().toISOString().slice(0, 10)}/${me.login}-${Date.now()}.${ext}`;
    const { error } = await sb.storage.from('feed-media').upload(path, blob, { contentType: type });
    if (error) throw new Error(error.message);
    return path;
  }
  async function send(extra) {
    if (busy) return;
    const text = q('#fdText').value.trim();
    if (!text && !file && !(extra && extra.audio)) return;
    busy = true; q('#fdSend').disabled = true; err('');
    // у голосового спросили ещё до загрузки записи
    if (!extra && !(await sure(kind))) { busy = false; q('#fdSend').disabled = false; return; }
    try {
      const row = { kind, room: q('#fdRoom').value || null, text: text || null, ...(extra || {}) };
      if (file) { const b = await shrink(file); row.photo = await upload(b, 'jpg', 'image/jpeg'); }
      const { data, error } = await sb.from('feed').insert(row).select().maybeSingle();
      if (error) throw new Error(error.message);
      if (data && data.id && !items.some(y => y.id === data.id)) { items.push(data); }
      q('#fdText').value = ''; q('#fdRoom').value = ''; grow(); setFile(null); setKind('msg');
      draw(true); markSeen();
    } catch (e) { err('Не отправилось: ' + e.message + '. Проверьте интернет и попробуйте ещё раз.'); }
    busy = false; q('#fdSend').disabled = false;
  }
  async function sure(k) { return !ask || !SURE[k] || !!(await ask(...SURE[k], 'Отправить', 'Отмена')); }
  function setKind(k) { kind = k; root.querySelectorAll('#fdKind button').forEach(b => b.classList.toggle('on', b.dataset.k === k)); q('#fdForm').dataset.kind = k; }
  function setFile(f) {
    file = f || null; if (!f) q('#fdFile').value = '';
    const pv = q('#fdPv'); pv.classList.toggle('hide', !f);
    pv.innerHTML = f ? `${ic('clip')} <span>${esc(f.name || 'Фото')}</span><button type="button" id="fdNoFile" aria-label="Убрать фото">${ic('x')}</button>` : '';
  }
  const grow = () => { const t = q('#fdText'); t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 132) + 'px'; };

  // ---- голосовое: нажал — запись, нажал ещё раз — отправка, крестик — отмена ----
  function recUi() {
    const b = q('#fdMic'); b.classList.toggle('rec', !!rec);
    b.innerHTML = rec ? `<span class="fd-rt">${Math.floor(recT / 60)}:${String(recT % 60).padStart(2, '0')}</span>` : ic('mic');
    b.title = rec ? 'Остановить и отправить' : 'Голосовое сообщение';
    q('#fdRecX').classList.toggle('hide', !rec);
  }
  async function toggleRec() {
    if (rec) { rec.stop(); return; }
    if (recBusy) return;
    err('');
    if (!navigator.mediaDevices || !window.MediaRecorder) { err('Этот браузер не умеет записывать голос. Напишите текстом.'); return; }
    let stream, timer;
    recBusy = true;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { recBusy = false; err('Нет доступа к микрофону: разрешите его в настройках браузера.'); return; }
    recBusy = false;
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    const chunks = []; const r = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
    r.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    r.onstop = async () => {
      stream.getTracks().forEach(t => t.stop()); clearInterval(timer); const secs = recT; rec = null; recT = 0; recUi();
      if (recCancel) { recCancel = false; return; }
      const mime = (r.mimeType || type || 'audio/webm').split(';')[0], ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
      const blob = new Blob(chunks, { type: mime });
      if (secs < 1 || !blob.size) { err('Запись слишком короткая.'); return; }
      // вид сообщения запоминаем: пока запись загружается, переключатель могли тронуть
      const k = kind; voiceUp++;
      try { if (await sure(k)) { const path = await upload(blob, ext, mime); while (busy) await new Promise(ok => setTimeout(ok, 150)); await send({ audio: path, kind: k }); } } catch (e) { err('Голосовое не отправилось: ' + e.message); }
      voiceUp--;
    };
    rec = r; recT = 0; recCancel = false; r.start(); recUi();
    timer = setInterval(() => { recT++; recUi(); if (recT >= 120 && r.state !== 'inactive') r.stop(); }, 1000);
  }

  // ---- события интерфейса ----
  q('#fdForm').addEventListener('submit', e => { e.preventDefault(); send(); });
  q('#fdText').addEventListener('input', grow);
  q('#fdText').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !matchMedia('(max-width:999px)').matches) { e.preventDefault(); send(); } });
  q('#fdFile').addEventListener('change', e => setFile(e.target.files[0]));
  q('#fdMic').addEventListener('click', toggleRec);
  q('#fdRecX').addEventListener('click', () => { if (rec) { recCancel = true; rec.stop(); } });
  q('#fdNew').addEventListener('click', () => { toEnd(); markSeen(); });
  // докрутили до конца — всё прочитано
  window.addEventListener('scroll', () => { if (loaded && items.length && visible() && items[items.length - 1].id > lastSeen() && nearBottom()) markSeen(); }, { passive: true });
  root.addEventListener('click', async e => {
    const k = e.target.closest('#fdKind button'); if (k) { setKind(k.dataset.k); return; }
    if (e.target.closest('#fdNoFile')) { setFile(null); return; }
    if (e.target.closest('#fdRetry')) { load(); return; }
    const go = e.target.closest('.fd-go'); if (go) { onRoom(go.dataset.room); return; }
    const img = e.target.closest('.fd-img'); if (img && img.src) { window.open(img.src, '_blank'); return; }
    if (e.target.closest('#fdMore')) {
      const first = items[0]; if (!first || moreBusy) return;
      moreBusy = true;
      const { data, error } = await sb.from('feed').select('*').lt('id', first.id).order('id', { ascending: false }).limit(PAGE);
      moreBusy = false;
      if (error) { err('Не загрузилось: ' + error.message); return; }
      const h0 = document.documentElement.scrollHeight;
      more = (data || []).length >= PAGE;
      items = [...(data || []).filter(v => !items.some(y => y.id === v.id)).sort((a, b) => a.id - b.id), ...items];
      draw(false);
      window.scrollTo({ top: window.scrollY + document.documentElement.scrollHeight - h0 }); return;
    }
    const a = e.target.closest('[data-ack]');
    if (a) {
      a.disabled = true; const id = Number(a.dataset.ack), x = items.find(y => y.id === id);
      const { error } = await sb.rpc('feed_ack', { p_id: id });
      if (error) { a.disabled = false; err('Не сохранилось: ' + error.message); return; }
      if (x && !acked(x)) { x.acks = [...(x.acks || []), { login: me.login, name: me.name, at: new Date().toISOString() }]; draw(false); }
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && loaded) catchUp(); });
  // пока догружаются фото, держим ленту у последнего сообщения; любое движение пальцем или колесом это отменяет
  root.addEventListener('load', e => { if (e.target.matches && e.target.matches('.fd-img') && Date.now() < pinUntil && visible()) toEnd(); }, true);
  ['wheel', 'touchmove'].forEach(t => window.addEventListener(t, () => { pinUntil = 0; }, { passive: true }));

  // непрочитанное считаем и до первого открытия вкладки
  async function peek() {
    presence();
    if (loaded) return unread();
    let list = [];
    if (localStorage.getItem(seenKey) === null) {
      // новое устройство: всё, что уже в ленте, считаем прочитанным, а не показываем «99»
      const { data, error } = await sb.from('feed').select('id').order('id', { ascending: false }).limit(1);
      if (!error) localStorage.setItem(seenKey, String(data && data[0] ? data[0].id : 0));
    } else list = (await sb.from('feed').select('id,by_login').neq('kind', 'event').gt('id', lastSeen()).order('id', { ascending: false }).limit(99)).data || [];
    peekN = list.filter(x => x.by_login !== me.login).length;
    if (onUnread) onUnread(peekN);
    if (!chan) sb.channel('feed-peek').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'feed' }, p => {
      if (loaded || !p.new || p.new.by_login === me.login) return;
      if (p.new.kind !== 'event') { peekN++; if (onUnread) onUnread(peekN); }
      if (onNew) onNew(p.new);
    }).subscribe();
  }

  // busy: пишется или загружается голосовое, выбрано фото, есть недописанный текст — панель не перезагружает страницу сама
  return { load, peek, busy: () => !!rec || recBusy || !!voiceUp || !!file || busy || !!q('#fdText').value.trim() };
}
