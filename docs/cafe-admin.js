// Вкладка «Кафе» в панели персонала: отчёт по заказам гостей в кафе при отеле.
// Видят владелец, ресепшн, дежурный менеджер, «все службы» и сотрудники службы «Кафе».
// Данные: таблица cafe_orders (сервер пишет её при заказе) + статус заявки из tickets.
// Оформление в стиле iOS: сегменты, «пилюля» с датами и календарь-попап, как в приложении «Календарь».
export function initCafe({ sb, esc, root }) {
  const P = { // линейные иконки (Lucide)
    cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M3 10h18M8 2v4M16 2v4"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
    cash: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    trend: '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"/>',
    door: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.562v16.157a1 1 0 0 1-1.242.97L5 20V5.562a2 2 0 0 1 1.515-1.94l4-1A2 2 0 0 1 13 4.561Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    left: '<path d="m15 18-6-6 6-6"/>', right: '<path d="m9 18 6-6-6-6"/>',
    cup: '<path d="M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
  };
  const I = (n, c = '') => `<svg class="cf-i ${c}" viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
  const MON = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  const MON_G = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  const CUR = { USD: '$', RUB: '₽', CNY: '¥', KGS: 'сом' };
  const ST = { new: ['Ждёт', 'new'], accepted: ['Принят', 'accepted'], done: ['Выполнен', 'done'], cancelled: ['Отменён', 'off'] };
  const som = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' сом';
  const day0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const same = (a, b) => a && b && a.getTime() === b.getTime();
  const dm = d => `${d.getDate()} ${MON_G[d.getMonth()]}`;
  const hm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  const today = day0(new Date());
  let mode = 'week', from = addD(today, -6), to = today, roomQ = '', showTest = false;
  let cal = { open: false, month: new Date(today.getFullYear(), today.getMonth(), 1), a: null, b: null };

  const css = document.createElement('style');
  css.textContent = `
  #tab-cafe{--ios:#007aff;--ios-red:#ff3b30;font-feature-settings:"tnum"}
  .cf-i{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex:none}
  .cf-pillbtn{position:relative;display:inline-flex;align-items:center;gap:7px;background:#eeeef0;border:0;border-radius:9px;padding:7px 12px;font:inherit;font-size:15px;font-weight:600;color:var(--ios);cursor:pointer}
  .cf-pillbtn .cf-i{width:16px;height:16px}
  .cf-calwrap{position:relative}
  .cf-cal{position:absolute;top:calc(100% + 8px);left:0;z-index:30;width:320px;background:rgba(255,255,255,.96);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.18),0 0 0 .5px rgba(0,0,0,.08);padding:14px 14px 12px;font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",Helvetica,Arial,sans-serif}
  .cf-cal .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
  .cf-cal .hd b{font-size:17px;font-weight:600;color:#1c1c1e}
  .cf-cal .hd b span{color:var(--ios)}
  .cf-cal .nav{display:flex;gap:6px}
  .cf-cal .nav button{border:0;background:transparent;color:var(--ios);width:30px;height:30px;border-radius:50%;cursor:pointer;display:grid;place-items:center}
  .cf-cal .nav button:hover{background:#f2f2f7}
  .cf-cal .wd,.cf-cal .gd{display:grid;grid-template-columns:repeat(7,1fr)}
  .cf-cal .wd span{font-size:11.5px;font-weight:600;color:#8e8e93;text-align:center;text-transform:uppercase;padding:4px 0 6px}
  .cf-cal .gd button{position:relative;border:0;background:transparent;height:40px;font:inherit;font-size:17px;color:#1c1c1e;cursor:pointer;display:grid;place-items:center;padding:0}
  .cf-cal .gd button i{position:relative;z-index:1;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;font-style:normal}
  .cf-cal .gd button:hover i{background:#f2f2f7}
  .cf-cal .gd button.out{color:#c7c7cc}
  .cf-cal .gd button.fut{color:#c7c7cc;cursor:default}
  .cf-cal .gd button.td i{color:var(--ios-red);font-weight:600}
  .cf-cal .gd button.in::before{content:"";position:absolute;inset:2px 0;background:rgba(0,122,255,.12)}
  .cf-cal .gd button.s::before{left:50%}.cf-cal .gd button.e::before{right:50%}
  .cf-cal .gd button.s.e::before{display:none}
  .cf-cal .gd button.s i,.cf-cal .gd button.e i{background:var(--ios)!important;color:#fff!important;font-weight:600}
  .cf-cal .ft{display:flex;align-items:center;justify-content:space-between;margin-top:10px;padding-top:10px;border-top:.5px solid #e5e5ea}
  .cf-cal .ft small{color:#8e8e93;font-size:13px}
  .cf-cal .ft button{border:0;background:var(--ios);color:#fff;border-radius:10px;padding:8px 16px;font:inherit;font-size:15px;font-weight:600;cursor:pointer}
  .cf-cal .ft button:disabled{opacity:.4}
  .cf-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}
  .cf-kpi{background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:16px;display:flex;flex-direction:column;gap:10px}
  .cf-kpi .top{display:flex;align-items:center;gap:10px;color:#8e8e93;font-size:14px;font-weight:600}
  .cf-ic{width:34px;height:34px;border-radius:10px;display:grid;place-items:center;color:#fff;flex:none}
  .cf-ic .cf-i{width:19px;height:19px}
  .cf-ic.blue{background:linear-gradient(160deg,#4f8cff,#1f6bff)}.cf-ic.green{background:linear-gradient(160deg,#3ad07a,#21b05f)}
  .cf-ic.violet{background:linear-gradient(160deg,#a07bff,#7b5cf5)}.cf-ic.orange{background:linear-gradient(160deg,#ffae45,#ff8a00)}.cf-ic.red{background:linear-gradient(160deg,#ff6b63,#ff3b30)}
  .cf-kpi .v{font-size:26px;font-weight:800;letter-spacing:-.02em;line-height:1.1;color:var(--ink)}
  .cf-kpi small{color:#8e8e93;font-size:13px}
  .cf-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
  .cf-card{background:var(--panel);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);padding:18px;min-width:0}
  .cf-card.wide{grid-column:1/-1}
  .cf-card h2{display:flex;align-items:center;gap:10px;font-size:17px;font-weight:700;margin-bottom:12px}
  .cf-card h2 .cf-ic{width:28px;height:28px;border-radius:8px}.cf-card h2 .cf-ic .cf-i{width:16px;height:16px}
  .cf-card h2 small{margin-left:auto;color:#8e8e93;font-size:13px;font-weight:500}
  .cf-day{font-size:12.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:#8e8e93;padding:14px 4px 6px}
  .cf-day:first-child{padding-top:0}
  .cf-ord{display:grid;grid-template-columns:auto 58px minmax(0,1fr) auto;gap:14px;align-items:start;padding:12px 10px;border-radius:14px}
  .cf-ord:nth-child(even){background:#f6f7fa}
  .cf-ord .tm{font-size:15px;font-weight:600;color:#8e8e93;padding-top:6px;min-width:44px}
  .cf-room{background:var(--blue-s);color:var(--blue);border-radius:12px;padding:6px 0;text-align:center;font-weight:800;font-size:17px;line-height:1.1}
  .cf-room small{display:block;font-size:10.5px;font-weight:600;opacity:.75;text-transform:uppercase;letter-spacing:.04em}
  .cf-items{display:flex;flex-wrap:wrap;gap:6px}
  .cf-chip{display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:5px 9px;font-size:14.5px;line-height:1.3}
  .cf-chip b{color:var(--blue);font-weight:800}
  .cf-note{margin-top:6px;font-size:13.5px;color:#8e8e93}
  .cf-sum{text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:6px}
  .cf-sum b{font-size:17px;font-weight:800;white-space:nowrap}
  .cf-sum small{font-size:12.5px;color:#8e8e93;white-space:nowrap}
  .cf-st{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;border-radius:99px;padding:3px 10px;white-space:nowrap}
  .cf-st::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
  .cf-st.new{color:#ff8a00;background:#fff4e5}.cf-st.accepted{color:var(--ios);background:#e5f0ff}.cf-st.done{color:#21a35a;background:#e6f7ee}.cf-st.off{color:#8e8e93;background:#f2f2f7}
  .cf-bars{display:flex;flex-direction:column;gap:10px}
  .cf-bar .t{display:flex;justify-content:space-between;gap:10px;font-size:14.5px;margin-bottom:5px}
  .cf-bar .t span:last-child{color:#8e8e93;white-space:nowrap}
  .cf-bar .tr{height:8px;border-radius:99px;background:#f0f1f5;overflow:hidden}
  .cf-bar .tr i{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#4f8cff,#1f6bff)}
  .cf-rooms{display:flex;flex-direction:column}
  .cf-rr{display:grid;grid-template-columns:58px 1fr auto;gap:12px;align-items:center;padding:9px 4px;border-top:.5px solid #e5e5ea}
  .cf-rr:first-child{border-top:0}
  .cf-rr span{color:#8e8e93;font-size:14px}.cf-rr b{font-size:15.5px;white-space:nowrap}
  .cf-empty{display:flex;flex-direction:column;align-items:center;gap:8px;padding:34px 10px;color:#8e8e93;text-align:center}
  .cf-empty .cf-ic{width:52px;height:52px;border-radius:16px}.cf-empty .cf-ic .cf-i{width:26px;height:26px}
  @media(max-width:1000px){.cf-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.cf-grid{grid-template-columns:1fr}}
  @media(max-width:560px){.cf-kpi .v{font-size:21px;white-space:nowrap}.cf-kpi{padding:14px}#cfSeg{display:flex;width:100%;overflow-x:auto;scrollbar-width:none}#cfSeg::-webkit-scrollbar{display:none}#cfSeg button{flex:none;padding:7px 11px;font-size:13.5px}#tab-cafe .search{flex:1}#tab-cafe .search input{width:100%}.cf-ord{grid-template-columns:52px minmax(0,1fr);}.cf-ord .tm{display:none}.cf-sum{grid-column:2;flex-direction:row;align-items:center;justify-content:space-between}.cf-cal{width:min(320px,calc(100vw - 40px))}}
  `;
  document.head.appendChild(css);

  root.innerHTML = `
    <div class="ios-bar">
      <div class="seg" id="cfSeg"><button data-m="today">Сегодня</button><button data-m="yest">Вчера</button><button data-m="week" class="on">7 дней</button><button data-m="month">30 дней</button><button data-m="range">Период…</button></div>
      <div class="cf-calwrap"><button class="cf-pillbtn" id="cfPill">${I('cal')}<span id="cfPillTxt"></span></button><div class="cf-cal" id="cfCal" hidden></div></div>
      <label class="search">${I('search')}<input id="cfRoom" placeholder="Номер" inputmode="numeric" autocomplete="off"></label>
      <label class="sw"><input type="checkbox" id="cfTest"><i></i>Тестовый номер</label>
      <span class="orig" id="cfInfo"></span>
    </div>
    <div class="cf-kpis" id="cfKpis"></div>
    <div class="cf-grid" id="cfGrid"></div>`;
  const $ = s => root.querySelector(s);

  function setMode(m) {
    mode = m;
    if (m === 'today') { from = today; to = today; }
    if (m === 'yest') { from = addD(today, -1); to = from; }
    if (m === 'week') { from = addD(today, -6); to = today; }
    if (m === 'month') { from = addD(today, -29); to = today; }
    root.querySelectorAll('#cfSeg button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    pillTxt();
  }
  function pillTxt() {
    const y = from.getFullYear() !== today.getFullYear() ? ' ' + from.getFullYear() : '';
    $('#cfPillTxt').textContent = same(from, to) ? dm(from) + y : `${dm(from)} – ${dm(to)}${y}`;
  }

  // Календарь в стиле iOS: первое нажатие — начало, второе — конец периода
  function drawCal() {
    const m = cal.month, first = new Date(m.getFullYear(), m.getMonth(), 1);
    const start = addD(first, -((first.getDay() + 6) % 7));
    const a = cal.a, b = cal.b || cal.a;
    let cells = '';
    const off = (first.getDay() + 6) % 7, dim = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
    const nCells = Math.ceil((off + dim) / 7) * 7;
    for (let i = 0; i < nCells; i++) {
      const d = addD(start, i), out = d.getMonth() !== m.getMonth(), fut = d > today;
      const inR = a && b && d >= a && d <= b;
      const cls = [out && 'out', fut && 'fut', same(d, today) && 'td', inR && 'in', same(d, a) && 's', same(d, b) && 'e'].filter(Boolean).join(' ');
      cells += `<button data-d="${d.getTime()}" class="${cls}" ${fut ? 'disabled' : ''}><i>${d.getDate()}</i></button>`;
    }
    const canNext = new Date(m.getFullYear(), m.getMonth() + 1, 1) <= today;
    const hint = !a ? 'Выберите первый день' : !cal.b ? 'Выберите последний день или нажмите «Готово»' : `${dm(a)} – ${dm(b)}`;
    $('#cfCal').innerHTML = `<div class="hd"><b>${MON[m.getMonth()]} <span>${m.getFullYear()}</span></b><div class="nav"><button data-nav="-1" aria-label="Предыдущий месяц">${I('left')}</button><button data-nav="1" aria-label="Следующий месяц" ${canNext ? '' : 'disabled style="opacity:.3"'}>${I('right')}</button></div></div>
      <div class="wd">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(w => `<span>${w}</span>`).join('')}</div><div class="gd">${cells}</div>
      <div class="ft"><small>${hint}</small><button data-done ${a ? '' : 'disabled'}>Готово</button></div>`;
  }
  function openCal() {
    cal = { open: true, month: new Date(to.getFullYear(), to.getMonth(), 1), a: from, b: to };
    $('#cfCal').hidden = false; drawCal();
  }
  const closeCal = () => { cal.open = false; $('#cfCal').hidden = true; };
  $('#cfPill').onclick = e => { e.stopPropagation(); cal.open ? closeCal() : openCal(); };
  $('#cfCal').onclick = e => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.nav) { cal.month = new Date(cal.month.getFullYear(), cal.month.getMonth() + +b.dataset.nav, 1); return drawCal(); }
    if (b.dataset.d) {
      const d = new Date(+b.dataset.d);
      if (!cal.a || cal.b) { cal.a = d; cal.b = null; } else if (d < cal.a) { cal.b = cal.a; cal.a = d; } else cal.b = d;
      return drawCal();
    }
    if (b.hasAttribute('data-done')) { from = cal.a; to = cal.b || cal.a; setMode('range'); closeCal(); load(); }
  };
  document.addEventListener('click', e => { if (cal.open && !e.target.closest('.cf-calwrap')) closeCal(); });
  $('#cfSeg').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.m === 'range') { openCal(); return; } setMode(b.dataset.m); load(); };
  $('#cfTest').onchange = () => { showTest = $('#cfTest').checked; load(); };
  let tmr; $('#cfRoom').oninput = () => { clearTimeout(tmr); tmr = setTimeout(() => { roomQ = $('#cfRoom').value.trim(); load(); }, 300); };

  async function load() {
    const info = $('#cfInfo'); info.textContent = 'Считаю…';
    let q = sb.from('cafe_orders').select('id,created_at,room,lang,items,total_kgs,currency,total_cur,note,ticket_id')
      .gte('created_at', day0(from).toISOString()).lt('created_at', addD(day0(to), 1).toISOString())
      .eq('demo', false).order('created_at', { ascending: false }).limit(1000);
    if (!showTest) q = q.neq('room', 'TEST');
    if (roomQ) q = q.eq('room', roomQ);
    const { data: orders, error } = await q;
    if (error) { info.textContent = error.message; return; }
    const ids = orders.map(o => o.ticket_id).filter(Boolean);
    const { data: tk } = ids.length ? await sb.from('tickets').select('id,status,accepted_by').in('id', ids) : { data: [] };
    const tmap = Object.fromEntries((tk || []).map(t => [t.id, t]));
    const stOf = o => (tmap[o.ticket_id] || {}).status || 'new';
    const live = orders.filter(o => stOf(o) !== 'cancelled');
    const sum = live.reduce((s, o) => s + o.total_kgs, 0);
    const rooms = new Set(live.map(o => o.room)).size;
    const waiting = live.filter(o => stOf(o) === 'new').length;

    const kpi = (icon, color, label, v, sub) => `<div class="cf-kpi"><div class="top"><span class="cf-ic ${color}">${I(icon)}</span>${label}</div><div class="v">${v}</div><small>${sub}</small></div>`;
    $('#cfKpis').innerHTML =
      kpi('receipt', 'blue', 'Заказов', live.length, orders.length - live.length ? `${orders.length - live.length} отменено` : 'без отмен') +
      kpi('cash', 'green', 'Выручка кафе', som(sum), 'по ценам меню') +
      kpi('trend', 'violet', 'Средний чек', live.length ? som(sum / live.length) : '—', `${rooms} ${rooms % 10 === 1 && rooms % 100 !== 11 ? 'номер' : rooms % 10 >= 2 && rooms % 10 <= 4 && (rooms % 100 < 12 || rooms % 100 > 14) ? 'номера' : 'номеров'}`) +
      kpi('clock', waiting ? 'red' : 'orange', 'Ждут принятия', waiting, waiting ? 'кафе ещё не взяло в работу' : 'все заказы приняты');

    const empty = (icon, txt) => `<div class="cf-empty"><span class="cf-ic blue">${I(icon)}</span>${txt}</div>`;
    // Заказы, сгруппированные по дням
    let list = '', lastDay = '';
    for (const o of orders) {
      const d = new Date(o.created_at), dk = d.toDateString();
      if (dk !== lastDay) { lastDay = dk; const dd = day0(d); list += `<div class="cf-day">${same(dd, today) ? 'Сегодня' : same(dd, addD(today, -1)) ? 'Вчера' : dm(d) + (d.getFullYear() !== today.getFullYear() ? ' ' + d.getFullYear() : '')}</div>`; }
      const t = tmap[o.ticket_id] || {}, st = ST[stOf(o)] || ST.new;
      const chips = (o.items || []).map(l => `<span class="cf-chip"><b>${l.qty}×</b>${esc(l.ru)}</span>`).join('');
      const cur = o.currency !== 'KGS' && o.total_cur != null ? `<small>гость видел ≈ ${CUR[o.currency] || ''}${o.total_cur} ${o.currency}</small>` : '';
      list += `<div class="cf-ord"><span class="tm">${hm(o.created_at)}</span><div class="cf-room"><small>номер</small>${esc(o.room)}</div>
        <div><div class="cf-items">${chips}</div>${o.note ? `<div class="cf-note">«${esc(o.note)}»</div>` : ''}</div>
        <div class="cf-sum"><b>${som(o.total_kgs)}</b>${cur}<span class="cf-st ${st[1]}">${st[0]}${t.accepted_by ? ' · ' + esc(String(t.accepted_by).split(/\s+/)[0]) : ''}</span></div></div>`;
    }
    // Популярные блюда
    const top = {};
    for (const o of live) for (const l of o.items || []) { const x = top[l.ru] ||= { n: 0, s: 0 }; x.n += l.qty; x.s += l.sum; }
    const topRows = Object.entries(top).sort((a, b) => b[1].n - a[1].n).slice(0, 10);
    const maxN = Math.max(1, ...topRows.map(([, v]) => v.n));
    const bars = topRows.map(([n, v]) => `<div class="cf-bar"><div class="t"><span>${esc(n)}</span><span>${v.n} шт · ${som(v.s)}</span></div><div class="tr"><i style="width:${Math.round(v.n / maxN * 100)}%"></i></div></div>`).join('');
    // По номерам
    const byRoom = {};
    for (const o of live) { const r = byRoom[o.room] ||= { n: 0, s: 0 }; r.n++; r.s += o.total_kgs; }
    const rr = Object.entries(byRoom).sort((a, b) => b[1].s - a[1].s).map(([r, v]) => `<div class="cf-rr"><div class="cf-room">${esc(r)}</div><span>${v.n} ${v.n % 10 === 1 && v.n % 100 !== 11 ? 'заказ' : v.n % 10 >= 2 && v.n % 10 <= 4 && (v.n % 100 < 12 || v.n % 100 > 14) ? 'заказа' : 'заказов'}</span><b>${som(v.s)}</b></div>`).join('');

    const card = (icon, color, title, body, sub = '', wide = false) => `<div class="cf-card${wide ? ' wide' : ''}"><h2><span class="cf-ic ${color}">${I(icon)}</span>${title}${sub ? `<small>${sub}</small>` : ''}</h2>${body}</div>`;
    $('#cfGrid').innerHTML =
      card('list', 'blue', 'Заказы', orders.length ? list : empty('cup', 'За этот период заказов нет'), orders.length ? `${orders.length}` : '', true) +
      card('star', 'orange', 'Чаще всего заказывают', topRows.length ? `<div class="cf-bars">${bars}</div>` : empty('star', 'Пока нет данных')) +
      card('door', 'violet', 'По номерам', rr ? `<div class="cf-rooms">${rr}</div>` : empty('door', 'Пока нет данных'));
    info.textContent = orders.length >= 1000 ? 'Показаны последние 1000 заказов.' : '';
  }
  setMode('week');
  return { load };
}
