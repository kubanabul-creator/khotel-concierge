// Вкладка «Кафе» в панели персонала: отчёт по заказам гостей в кафе при отеле.
// Видят владелец, ресепшн, дежурный менеджер, «все службы» и сотрудники службы «Кафе».
// Данные: таблица cafe_orders (сервер пишет её при заказе) + статус заявки из tickets.
export function initCafe({ sb, esc, root }) {
  const DAYS = [['1', 'Сегодня'], ['7', '7 дней'], ['30', '30 дней'], ['90', '90 дней']];
  let days = '7';
  const fmtSom = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' сом';
  const CUR = { USD: '$', RUB: '₽', CNY: '¥', KGS: 'сом' };
  const ST = { new: ['Ждёт', 'new'], accepted: ['Принят', 'accepted'], done: ['Выполнен', 'done'], cancelled: ['Отменён', ''] };
  const time = t => { const d = new Date(t); return `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

  root.innerHTML = `
    <div class="ios-bar"><div class="seg" id="cfDays">${DAYS.map(([v, l]) => `<button data-v="${v}" class="${v === days ? 'on' : ''}">${l}</button>`).join('')}</div>
      <label class="orig" style="display:inline-flex;align-items:center;gap:6px"><input type="checkbox" id="cfTest"> тестовый номер</label><span class="orig" id="cfInfo"></span></div>
    <div class="kpis an-kpis" id="cfKpis"></div>
    <div class="an-grid" id="cfGrid"></div>`;
  root.querySelector('#cfDays').onclick = e => { const b = e.target.closest('button'); if (!b) return; days = b.dataset.v; root.querySelectorAll('#cfDays button').forEach(x => x.classList.toggle('on', x === b)); load(); };
  root.querySelector('#cfTest').onchange = load;

  async function load() {
    const info = root.querySelector('#cfInfo'); info.textContent = 'Считаю…';
    const since = days === '1' ? new Date(new Date().setHours(0, 0, 0, 0)).toISOString() : new Date(Date.now() - +days * 86400e3).toISOString();
    let q = sb.from('cafe_orders').select('id,created_at,room,lang,items,total_kgs,currency,total_cur,note,ticket_id').gte('created_at', since).eq('demo', false).order('created_at', { ascending: false }).limit(500);
    if (!root.querySelector('#cfTest').checked) q = q.neq('room', 'TEST');
    const { data: orders, error } = await q;
    if (error) { info.textContent = error.message; return; }
    const ids = orders.map(o => o.ticket_id).filter(Boolean);
    const { data: tk } = ids.length ? await sb.from('tickets').select('id,status,accepted_by').in('id', ids) : { data: [] };
    const tmap = Object.fromEntries((tk || []).map(t => [t.id, t]));
    const live = orders.filter(o => (tmap[o.ticket_id]?.status) !== 'cancelled');
    const sum = live.reduce((s, o) => s + o.total_kgs, 0);
    const rooms = new Set(live.map(o => o.room)).size;
    const waiting = live.filter(o => (tmap[o.ticket_id]?.status || 'new') === 'new').length;

    const k = (l, v, sub, cls = '') => `<div class="kpi"><span class="l">${l}</span><span class="v ${cls}">${v}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
    root.querySelector('#cfKpis').innerHTML =
      k('Заказов', live.length, `${orders.length - live.length} отменено`) +
      k('Сумма', fmtSom(sum), 'по ценам меню') +
      k('Средний чек', live.length ? fmtSom(sum / live.length) : '—', `${rooms} ${rooms === 1 ? 'номер' : 'номеров'}`) +
      k('Ждут принятия', waiting, waiting ? 'кафе ещё не взяло в работу' : 'все приняты', waiting ? 'bad' : 'good');

    // Что заказывают чаще всего
    const top = {};
    for (const o of live) for (const l of o.items || []) { const t = top[l.ru] ||= { n: 0, s: 0 }; t.n += l.qty; t.s += l.sum; }
    const topRows = Object.entries(top).sort((a, b) => b[1].n - a[1].n).slice(0, 12);
    // По номерам
    const byRoom = {};
    for (const o of live) { const r = byRoom[o.room] ||= { n: 0, s: 0 }; r.n++; r.s += o.total_kgs; }
    const roomRows = Object.entries(byRoom).sort((a, b) => b[1].s - a[1].s);

    const tbl = (head, rows) => rows.length ? `<div class="tw"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : '<p class="orig">Пока нет заказов</p>';
    const ordRows = orders.map(o => {
      const t = tmap[o.ticket_id] || {}, st = ST[t.status] || ST.new;
      const items = (o.items || []).map(l => `${esc(l.ru)} ×${l.qty}`).join('<br>');
      const cur = o.currency !== 'KGS' && o.total_cur != null ? `<br><small class="orig">гость видел ≈ ${o.total_cur} ${CUR[o.currency] || o.currency}</small>` : '';
      return `<tr><td>${time(o.created_at)}</td><td><b>${esc(o.room)}</b></td><td>${items}${o.note ? `<br><small class="orig">«${esc(o.note)}»</small>` : ''}</td><td style="white-space:nowrap"><b>${fmtSom(o.total_kgs)}</b>${cur}</td><td><span class="pill dot ${st[1]}">${st[0]}</span>${t.accepted_by ? `<br><small class="orig">${esc(t.accepted_by)}</small>` : ''}</td></tr>`;
    });
    const panels = [
      ['Заказы', tbl(['Время', 'Номер', 'Что заказали', 'Сумма', 'Статус'], ordRows), true],
      ['Чаще всего заказывают', tbl(['Блюдо', 'Штук', 'Сумма'], topRows.map(([n, v]) => `<tr><td>${esc(n)}</td><td>${v.n}</td><td>${fmtSom(v.s)}</td></tr>`))],
      ['По номерам', tbl(['Номер', 'Заказов', 'Сумма'], roomRows.map(([r, v]) => `<tr><td>${esc(r)}</td><td>${v.n}</td><td>${fmtSom(v.s)}</td></tr>`))],
    ];
    root.querySelector('#cfGrid').innerHTML = panels.map(([h, b, wide]) => `<div class="panel${wide ? ' wide' : ''}"><h2>${h}</h2>${b}</div>`).join('');
    info.textContent = orders.length >= 500 ? 'Показаны последние 500 заказов.' : '';
  }
  return { load };
}
