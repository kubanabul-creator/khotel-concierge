// Раздел «Табель» (27.12.2026): план смен на месяц, приход и уход, просьбы, журнал. База — supabase/sql/2026-12-27-tabel.sql
// и 2026-12-28-tabel-keepers.sql (кто заполняет, проверка месяца, отдача в «Кассу»), 2026-12-28-tabel-plan.sql (график), 2026-12-28-tabel-skip.sql (общие входы).
// «График» — план на месяц вперёд: черновик, на утверждении, утверждён (поля gp, gs, ge). Утверждённый сам становится табелем (plan, ps, pe),
// дальше в «Табеле» отмечают, как было на деле; график при этом остаётся прежним, отличия видны в клетке.
// Главное правило табеля: план — основа, люди отмечают только исключения. Приход отмечается сам, когда панель открыли в отеле около начала
// смены; забыл открыть — смена идёт по плану. Опоздание ставит только человек, прогул программа не ставит никогда.
// Место телефона берём только за buf минут до и после начала и конца смены; координаты никуда не отправляем, считаем расстояние здесь.
import { errText } from './bills.js';

const H = 36e5, MIN = 6e4, DAY = 864e5;
const PLAN = { work: 'Работает', off: 'Выходной', vac: 'Отпуск', sick: 'Больничный', train: 'Стажировка', none: 'Не заполнено' };
const SHORT = { off: 'В', vac: 'О', sick: 'Б', train: 'С' };
const MONTHS = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
const num = h => String(Math.round(h * 2) / 2).replace('.', ',');
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? b : c;
// расстояние между двумя точками, метры
export const metres = (a, b, c, d) => { const r = x => x * Math.PI / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
// в здании GPS ошибается: погрешность, которую назвал телефон, засчитываем в пользу человека, но не больше 150 м
export const inside = (p, cfg) => p.acc > 1000 ? null : metres(p.lat, p.lng, cfg.lat, cfg.lng) - Math.min(p.acc || 0, 150) <= cfg.r;

export function initTabel({ sb, me, esc, root, ask, toast, roleName, roleOrder, acts, idle, openOf, giveBack, onTab, onWait }) {
  let my = null, myAt = 0, skew = 0, M = null, mon = '', monP = '', monT = '', seg = 'grid', roleF = '', logs = null, logDays = 7, logWho = '', fail = '', missing = false, busy = false, geoWas = '';
  const q = s => root.querySelector(s);
  const cfg = () => (M && M.cfg) || (my && my.cfg) || {};
  const tz = () => cfg().tz || 'Asia/Bishkek';
  const now = () => Date.now() + skew;                      // часы телефона могут врать: считаем по часам базы
  const dayOf = v => new Date(v).toLocaleDateString('sv-SE', { timeZone: tz() });
  const hm = v => new Date(v).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: tz() });
  const today = () => dayOf(now());
  const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const wd = d => new Date(d + 'T00:00:00Z').getUTCDay();
  const nice = d => new Date(d + 'T00:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
  // «день + ЧЧ:ММ» по часам отеля → момент времени
  const at = (d, t) => { const u = Date.parse(d + 'T' + t + ':00Z'), off = Date.parse(new Date(u).toLocaleString('sv-SE', { timeZone: tz() }).replace(' ', 'T') + 'Z') - u; return u - off; };
  // время рядом с опорным: у смены через полночь «00:30» — это уже следующий день
  const near = (day, t, base) => { let v = at(day, t); if (v < base - 12 * H) v += DAY; return v; };
  const iso = v => new Date(v).toISOString();
  const first = n => String(n || '').trim().split(/\s+/)[0] || '';
  const t0 = d => +new Date(d.t0), t1 = d => +new Date(d.t1), end = d => d.left_t ? +new Date(d.left_t) : t1(d), beg = d => d.came ? +new Date(d.came) : t0(d);
  const late = d => d.came && beg(d) - t0(d) >= MIN ? Math.round((beg(d) - t0(d)) / MIN) : 0;
  const mins = m => m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч' + (m % 60 ? ' ' + m % 60 + ' мин' : '');

  async function rpc(name, args, quiet) {
    let r; try { r = await sb.rpc(name, args); } catch (e) { r = { error: { message: 'fetch' } }; }
    if (r.error) { if (!quiet) toast('Не получилось', errText(r.error)); return { error: r.error }; }
    return { data: r.data };
  }
  const sync = d => { if (d && d.now) skew = +new Date(d.now) - Date.now(); };

  // ── месяц ──
  const span = () => { const [y, m] = mon.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate(); return { from: mon + '-01', to: mon + '-' + n, n }; };
  const list = () => (M ? M.people : []).filter(p => !roleF || p.role === roleF);
  const editable = () => !!M && M.fills;
  const cellOf = (login, day) => M.map.get(login + day);
  function setM(d) { M = d; M.map = new Map(d.days.map(x => [x.login + x.day, x]));
    // проверенный месяц заполняющий только смотрит (в базе то же правило, shift_days_lock)
    // общие входы (cfg.skip) — не люди: в таблицах их нет, вести табель других они могут. Уже поставленные смены не прячем
    M.all = d.people; const skip = (d.cfg && d.cfg.skip) || [];
    if (skip.length) M.people = d.people.filter(p => !skip.includes(p.login) || d.days.some(x => x.login === p.login && (x.plan || x.gp)));
    M.checks ||= []; M.plans ||= []; M.fills = d.people.some(p => p.edit);
    // can — веду этого человека, draft — его график ещё можно менять, edit — можно менять табель
    d.people.forEach(p => { p.can = p.edit; p.draft = p.can && !planned(p.role); p.edit = p.can && (M.check || !M.checks.some(k => k.role === p.role && k.month === mon)); }); }

  // ── состояние графика службы ──
  const planOf = (role, m = mon) => (M.plans || []).find(p => p.role === role && p.month === m) || {};
  const planned = (role, m) => !!planOf(role, m).ok_at;
  const inMon = d => d.day.slice(0, 7) === mon;
  const roleOf = login => (M.people.find(p => p.login === login) || {}).role;
  const daysOf = () => { const { n } = span(); return Array.from({ length: n }, (_, i) => mon + '-' + String(i + 1).padStart(2, '0')); };
  // в черновике день, который уже идёт в табеле, показываем как в табеле: менять его там
  const fixed = (d, role) => !!d && !!d.plan && !planned(role);
  const gOf = (d, role) => !d ? null : fixed(d, role) ? [d.plan, d.ps, d.pe] : d.gp ? [d.gp, d.gs, d.ge] : null;
  const hrs = (a, b) => { const m = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), x = (m(b) - m(a)) / 60; return x > 0 ? x : x + 24; };
  const gText = g => !g ? 'не заполнено' : g[0] === 'work' ? `${g[1].slice(0, 5)}–${g[2].slice(0, 5)}` : PLAN[g[0]].toLowerCase();
  const gaps = role => { const D = daysOf(); return M.people.filter(p => p.role === role && p.active).reduce((s, p) => s + D.filter(d => !gOf(cellOf(p.login, d), role)).length, 0); };
  const filled = role => M.days.some(d => roleOf(d.login) === role && inMon(d) && gOf(d, role));
  // службы, которым ведут график: назначен заполняющий или уже что-то стоит
  const kept = r => !!(cfg().keep || {})[r] || filled(r);
  const monName = m => MONTHS[+m.slice(5) - 1].toLowerCase();
  const nextMon = m => { const [y, k] = m.split('-').map(Number); return new Date(Date.UTC(y, k, 1)).toISOString().slice(0, 7); };

  // клетка: текст, класс и подсказка
  function cell(d) {
    const c = cell0(d);
    if (d && d.plan && d.gp && (d.gp !== d.plan || (d.plan === 'work' && (d.gs !== d.ps || d.ge !== d.pe)))) { c.c += ' chg'; c.s += `. По графику: ${gText([d.gp, d.gs, d.ge])}`; }
    return c;
  }
  function gcell(d, role) {
    const g = gOf(d, role); if (!g) return { t: '', c: 'none', s: PLAN.none };
    return { t: g[0] === 'work' ? num(hrs(g[1], g[2])) : SHORT[g[0]], c: g[0] === 'work' ? 'work plan' : g[0], s: g[0] === 'work' ? gText(g) : PLAN[g[0]] };
  }
  function cell0(d) {
    if (!d || !d.plan) return { t: '', c: 'none', s: PLAN.none };
    if (d.plan !== 'work') return { t: SHORT[d.plan], c: d.plan, s: PLAN[d.plan] };
    if (d.absent) return { t: 'Н', c: 'abs', s: 'Не вышел' + (d.note ? ': ' + d.note : '') };
    const base = (t1(d) - t0(d)) / H, diff = Math.round((end(d) - t1(d)) / H * 2) / 2, lt = late(d), past = end(d) < now();
    const blind = past && !d.came && !d.seen_at && !d.left_at;
    return { t: num(base), d: diff ? (diff > 0 ? '+' : '−') + num(Math.abs(diff)) : '', c: 'work' + (t0(d) > now() ? ' plan' : past ? '' : ' cur') + (lt ? ' late' : '') + (blind ? ' blind' : ''),
      s: `${hm(d.t0)}–${hm(d.t1)}` + (lt ? `, опоздание ${mins(lt)}` : '') + (diff ? `, ${diff > 0 ? 'задержка до' : 'уход в'} ${hm(end(d))}` : '') + (blind ? ', в отеле не замечен' : '') };
  }
  function sums(login) {
    const s = { n: 0, h: 0, over: 0, less: 0, late: 0, abs: 0 };
    for (const d of M.days) {
      if (d.login !== login || d.plan !== 'work' || t0(d) > now()) continue;
      if (d.absent) { s.abs++; continue; }
      s.n++; s.h += (end(d) - beg(d)) / H; const x = (end(d) - t1(d)) / H; if (x > 0) s.over += x; else s.less -= x; if (late(d)) s.late++;
    }
    return s;
  }
  const roles = () => [...new Set(M.people.map(p => p.role))].sort((a, b) => roleOrder(a) - roleOrder(b));

  function gridHtml(G) {
    const days = daysOf(), td = today(), W = G ? 2 : 3;
    const cls = d => ([0, 6].includes(wd(d)) ? ' we' : '') + (d === td ? ' td' : '');
    let h = `<table class="tb-g"><thead><tr><th class="nm">Сотрудник</th>${days.map((d, i) => `<th class="d${cls(d)}">${i + 1}<small>${WD[wd(d)]}</small></th>`).join('')}<th class="s">Смен</th><th class="s">Часов</th>${G ? '' : '<th class="s">Сверх</th>'}</tr></thead><tbody>`;
    for (const r of G ? roles().filter(x => !roleF || x === roleF) : tabRoles()) {
      const L = M.people.filter(p => p.role === r); if (!L.length) continue;
      const on = d => L.filter(p => { const c = cellOf(p.login, d); return G ? (gOf(c, r) || [])[0] === 'work' : c && c.plan === 'work' && !c.absent; }).length;
      const any = L.some(p => days.some(d => { const c = cellOf(p.login, d); return G ? gOf(c, r) : c && c.plan; }));
      h += `<tr class="g"><th class="nm">${esc(roleName(r))}</th>${days.map(d => { const k = on(d); return `<td class="${any && !k && d >= td ? 'zero' : ''}" title="${any ? 'На смене: ' + k : ''}">${any ? k : ''}</td>`; }).join('')}<td colspan="${W}"></td></tr>`;
      for (const p of L) {
        const s = G ? { n: 0, h: 0 } : sums(p.login), open = d => G ? p.draft && !fixed(cellOf(p.login, d), r) : p.edit;
        if (G) days.forEach(d => { const g = gOf(cellOf(p.login, d), r); if (g && g[0] === 'work') { s.n++; s.h += hrs(g[1], g[2]); } });
        h += `<tr><th class="nm" title="${esc(p.name)}">${esc(p.name)}</th>${days.map(d => { const x = cellOf(p.login, d), c = G ? gcell(x, r) : cell(x); return `<td class="c ${c.c}${cls(d)}"><button type="button" data-c="${esc(p.login)}|${d}"${open(d) || c.c !== 'none' ? '' : ' disabled'} aria-label="${esc(p.name)}, ${nice(d)}: ${esc(c.s)}" title="${esc(c.s)}">${c.t}${c.d ? `<i>${c.d}</i>` : ''}</button></td>`; }).join('')}
          <td class="s">${s.n || ''}</td><td class="s">${s.h ? num(s.h) : ''}</td>${G ? '' : `<td class="s">${s.over ? '+' + num(s.over) : ''}${s.less ? `<small>−${num(s.less)}</small>` : ''}</td>`}</tr>`;
      }
    }
    return h + '</tbody></table>';
  }
  const legP = `<p class="tb-leg"><span><i class="k work plan">12</i>смена</span><span><i class="k off">В</i>выходной</span><span><i class="k vac">О</i>отпуск</span><span><i class="k sick">Б</i>больничный</span><span><i class="k train">С</i>стажировка</span>`;
  const legend = `${legP.replace('work plan', 'work')}<span><i class="k off chg">В</i>не по графику</span><span><i class="k abs">Н</i>не вышел</span><span><i class="k work late">12</i>опоздал</span><span><i class="k work blind">12</i>в отеле не замечен</span></p>`;

  // табель показываем только службам с утверждённым графиком
  const tabRoles = () => roles().filter(r => (!roleF || r === roleF) && (planned(r) || M.days.some(d => d.plan && roleOf(d.login) === r)));
  const names = L => L.map(r => esc(roleName(r))).join(', ');
  // что с графиками: в «Табеле» — почему службы нет в таблице и что пора составить следующий месяц
  function askHtml() {
    const card = (c, h, p, m, t) => `<div class="tb-card tb-ask${c}"><div><b>${h}</b><p>${p}</p></div><button type="button" class="btn ghost" data-plan="${m}">${t}</button></div>`, mine = r => M.people.some(p => p.role === r && p.can), R = roles().filter(r => kept(r) && mine(r));
    const no = R.filter(r => !planned(r) && (!roleF || r === roleF)), cur = today().slice(0, 7), nx = nextMon(cur);
    let h = no.length && mon >= cur ? card('', `График на ${monName(mon)} не утверждён`, (no.length === R.length && no.length > 3 ? 'Все службы' : names(no)) + '. Смены появятся здесь после утверждения', mon, 'Открыть') : '';
    if (mon === cur) {
      const wait = R.filter(r => !planned(r, nx) && planOf(r, nx).sent_at), todo = R.filter(r => !planned(r, nx) && !planOf(r, nx).sent_at);
      if (M.check && wait.length) h += card(' tb-req', `График на ${monName(nx)} ждёт утверждения`, names(wait), nx, 'Открыть');
      else if (todo.length && +today().slice(8) >= 20) h += card('', `Пора составить график на ${monName(nx)}`, todo.length === R.length && todo.length > 3 ? 'Все службы' : names(todo), nx, 'Составить');
    }
    return h;
  }
  // «График»: на каком шаге каждая служба
  function planHtml() {
    const rs = roles().filter(r => (!roleF || r === roleF) && kept(r)), past = mon < today().slice(0, 7); if (!rs.length) return '';
    const done = rs.filter(r => planned(r)).length, wait = rs.filter(r => !planned(r) && planOf(r).sent_at).length, dt = v => nice(dayOf(v));
    const rows = rs.map(r => {
      const p = planOf(r), g = gaps(r), e = g ? `, пустых дней: ${g}` : '';
      const st = p.ok_at ? `<small class="ok">Утверждён${p.ok_by ? `: ${esc(p.ok_name || '')}, ${dt(p.ok_at)}` : ''}</small>` : p.sent_at ? `<small class="wt">Ждёт утверждения. Прислано: ${esc(p.sent_name || '')}, ${dt(p.sent_at)}${e}</small>`
        : p.back_at ? `<small class="wt">Вернули на доработку${p.back_note ? `: ${esc(p.back_note)}` : ''}</small>` : `<small>${filled(r) ? 'Черновик' + e : 'Не составлен'}</small>`;
      return `<div><div><b>${esc(roleName(r))}</b>${st}</div>${M.check && !past && (p.ok_at || p.sent_at) ? `<button type="button" class="btn ghost" data-back="${esc(r)}">Вернуть</button>` : ''}</div>`;
    });
    return `<details class="tb-card tb-chk-l"${planOpen || rs.length === 1 ? ' open' : ''}><summary><b>Утверждение</b><span class="${done === rs.length ? 'ok' : ''}">${done === rs.length ? 'утверждён' : wait ? `ждут: ${wait}` : `${done} из ${rs.length}`}</span></summary>${rows.join('')}</details>`;
  }
  // службы для кнопки «Утвердить» (проверяющий) или «Отправить на утверждение» (заполняющий)
  const ready = () => roles().filter(r => (!roleF || r === roleF) && filled(r) && !planned(r) && (M.check || (!planOf(r).sent_at && M.people.some(p => p.role === r && p.can))));
  async function pass() {
    const L = ready(), sent = L.filter(r => planOf(r).sent_at), on = M.check ? (sent.length ? sent : L.length === 1 ? L : []) : L, m = monName(mon); if (!L.length) return;
    const body = `<div class="tb-ppl">${L.map(r => { const g = gaps(r); return `<label><input type="checkbox" name="tbR" value="${esc(r)}"${on.includes(r) ? ' checked' : ''}>${esc(roleName(r))}<small>${[M.check && !planOf(r).sent_at && 'ещё не прислали', g && `пустых дней: ${g}`].filter(Boolean).join(', ')}</small></label>`; }).join('')}</div>`;
    const d = await form(M.check ? `Утвердить график на ${m}?` : `Отправить график на ${m}?`, M.check ? 'Он станет табелем, и сотрудники увидят свои смены. Замены потом отмечают в табеле.' : 'Его утвердит владелец или бухгалтер.', M.check ? 'Утвердить' : 'Отправить', body);
    if (!d) return;
    const who = [...d.querySelectorAll('[name=tbR]:checked')].map(x => x.value); if (!who.length) return void toast(M.check ? 'Не утверждено' : 'Не отправлено', 'Отметьте службы');
    let n = 0; for (const r of who) { const a = await rpc(M.check ? 'shift_plan_ok' : 'shift_plan_send', { p_month: mon + '-01', p_role: r }); if (a.error) break; n++; }
    if (n) toast(M.check ? 'График утверждён' : 'Отправлено на утверждение', who.slice(0, n).map(roleName).join(', '));
    await reload();
  }
  async function giveBackPlan(role) {
    const ok = planned(role), d = await form('Вернуть на доработку?', `${roleName(role)}, ${monName(mon)}. ${ok ? 'Будущие смены уйдут из табеля в черновик, пока график не утвердят снова. Прошедшие дни останутся.' : 'Заполняющий увидит, что исправить.'}`, 'Вернуть', '<label class="tb-note">Что исправить<input name="tbN" maxlength="200" autocomplete="off" placeholder="Необязательно"></label>');
    if (!d) return;
    const r = await rpc('shift_plan_back', { p_month: mon + '-01', p_role: role, p_note: val(d, 'tbN').trim() || null });
    if (!r.error) toast('Возвращено', `${roleName(role)}, ${monName(mon)}`);
    await reload();
  }

  // кто сегодня работает: спокойная сводка, не тревога
  function todayHtml() {
    if (!editable()) return '';
    const L = M.days.filter(d => d.plan === 'work' && !d.absent && M.people.some(p => p.login === d.login && p.can) && now() > t0(d) - (cfg().buf || 30) * MIN && now() < end(d));
    if (!L.length) return '';
    const name = l => esc((M.people.find(p => p.login === l) || {}).name || l), no = L.filter(d => !d.came);
    return `<div class="tb-card tb-now"><b>Сейчас по плану на смене: ${L.length}</b>${no.length ? `<p>Пока не отметились: ${no.map(d => name(d.login)).join(', ')}. Если они в отеле, делать ничего не нужно.</p>` : '<p>Все отметились.</p>'}</div>`;
  }
  const reqHtml = () => (M.reqs || []).filter(r => r.kind === 'leave' && r.login !== me.login && (M.people.find(p => p.login === r.login) || {}).can).map(r => `<div class="tb-card tb-req"><div><b>${esc(r.name)} просит отпустить в ${hm(r.till)}</b>${r.note ? `<p>${esc(r.note)}</p>` : ''}</div><div class="tb-act"><button type="button" class="btn" data-yes="${r.id}">Отпустить</button><button type="button" class="btn ghost" data-no="${r.id}">Отказать</button></div></div>`).join('');

  // проверка закончившегося месяца: по службам, у бухгалтера и владельца своя отметка
  function checkHtml() {
    if (mon >= today().slice(0, 7) || !M.days.length) return '';
    const days = daysOf(); // службу без назначенного и без единой смены (например, кафе арендатора) не проверяем: kept
    const rs = roles().filter(r => (!roleF || r === roleF) && kept(r) && (M.check || M.people.some(p => p.role === r && p.edit) || M.checks.some(k => k.role === r))), rows = rs.map(r => {
      const K = M.checks.filter(k => k.role === r), L = M.people.filter(p => p.role === r && p.active), gaps = L.reduce((s, p) => s + days.filter(d => !(cellOf(p.login, d) || {}).plan).length, 0);
      const st = K.length ? `<small class="ok">Проверили: ${K.map(k => esc(k.name || k.login)).join(', ')}</small>` : `<small>${gaps ? `Не проверено, пустых дней: ${gaps}` : 'Не проверено'}</small>`;
      const b = !M.check ? '' : (K.some(k => k.login === me.login) ? '' : `<button type="button" class="btn ghost" data-chk="${esc(r)}">Проверено</button>`) + (K.length ? `<button type="button" class="btn ghost" data-unchk="${esc(r)}">Вернуть</button>` : '');
      return `<div><div><b>${esc(roleName(r))}</b>${st}</div>${b}</div>`;
    });
    const done = rs.filter(r => M.checks.some(k => k.role === r)).length;
    return rows.length ? `<details class="tb-card tb-chk-l"${chkOpen ? ' open' : ''}><summary><b>Проверка месяца</b><span class="${done === rs.length ? 'ok' : ''}">${done === rs.length ? 'всё проверено' : `${done} из ${rs.length}`}</span></summary>${rows.join('')}${!M.check && done ? '<p>Проверенную службу исправляет тот, кто проверяет табель.</p>' : ''}</details>` : '';
  }

  // ── мой день ──
  function mineHtml() {
    const p = M.people.find(x => x.login === me.login); if (!p || me.owner) return '';
    const c = my && my.cur, lv = my && my.leave;
    let h = '';
    if (c) {
      const st = c.came ? (late(c) ? `Приход: ${hm(c.came)}` : 'Приход отмечен') : now() < t0(c) + (cfg().buf || 30) * MIN ? 'Приход отметится сам, когда вы откроете панель в отеле' : 'Приход не отмечен: смена идёт по плану';
      const wait = lv && lv.status === 'new' ? `<p class="tb-wait">Вы отпросились в ${hm(lv.till)}. Ждём ответа старшего.</p>` : lv && lv.status === 'no' && lv.done_by && now() < end(c) ? '<p class="tb-wait">Отпустить не могут.</p>' : '';
      h = `<div class="tb-card tb-me"><small>${dayOf(c.t0) === today() ? 'Сегодня' : nice(c.day)}</small><b>${hm(c.t0)} – ${hm(end(c))}</b><p>${st}</p>${wait}
        <div class="tb-act">${!c.came && now() < t0(c) + 3 * H ? '<button type="button" class="btn ghost" data-my="late">Опаздываю</button>' : ''}${!c.came && now() > t0(c) ? '<button type="button" class="btn ghost" data-my="came">Я пришёл</button>' : ''}${now() < end(c) - 15 * MIN && !(lv && lv.status === 'new') ? '<button type="button" class="btn ghost" data-my="leave">Отпроситься</button>' : ''}${now() > end(c) - 30 * MIN ? '<button type="button" class="btn ghost" data-my="stay">Ещё работаю</button>' : ''}</div></div>`;
    } else if (mon === today().slice(0, 7)) { // в другом месяце следующей смены не видно: ближайшая может быть в этом
      const nx = M.days.filter(d => d.login === me.login && d.plan === 'work' && t0(d) > now()).sort((a, b) => t0(a) - t0(b))[0];
      h = `<div class="tb-card tb-me"><small>Сейчас смены нет</small><b>${nx ? `Следующая: ${nice(nx.day)}, ${hm(nx.t0)}` : 'До конца месяца смен нет'}</b></div>`;
    }
    const y = M.map.get(me.login + plus(today(), -1));
    if (y && y.plan === 'work' && !y.absent && end(y) < now()) h += `<button type="button" class="tb-lnk" data-my="yest">Вчера я ушёл позже: исправить</button>`;
    if (cfg().lat != null && geoWas === 'denied') h += '<p class="tb-foot">Доступ к месту закрыт, поэтому приход сам не отмечается. Смена всё равно идёт по плану. Открыть доступ можно в настройках телефона для этого сайта.</p>';
    return h;
  }
  function calHtml() {
    const { n } = span(), pad = (wd(mon + '-01') + 6) % 7, s = sums(me.login);
    let h = `<div class="tb-card tb-cal"><div class="tb-w">${['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(x => `<span>${x}</span>`).join('')}</div><div class="tb-w">${'<span></span>'.repeat(pad)}`;
    for (let i = 1; i <= n; i++) { const d = mon + '-' + String(i).padStart(2, '0'), c = cell(cellOf(me.login, d)); h += `<span class="c ${c.c}${d === today() ? ' td' : ''}" title="${esc(c.s)}"><em>${i}</em><b>${c.t || '·'}${c.d ? `<i>${c.d}</i>` : ''}</b></span>`; }
    const no = !planned((M.people.find(p => p.login === me.login) || {}).role) && !M.days.some(d => d.login === me.login && d.plan && inMon(d)) && mon >= today().slice(0, 7);
    return h + `</div><p class="tb-sum">${no ? `График на ${monName(mon)} ещё не утверждён.</p></div>` : ''}` + (no ? '' : `Отработано: <b>${s.n} ${plural(s.n, 'смена', 'смены', 'смен')}, ${num(s.h)} ч</b>${s.over ? `, сверх плана ${num(s.over)} ч` : ''}</p></div>`);
  }

  // ── журнал ──
  const pn = v => PLAN[v] || v;
  const rm = l => `${roleName(l.now)}, ${monName(l.day.slice(0, 7))}`;
  const tm = v => v === 'plan' ? 'по плану' : v;
  function logText(l) {
    const self = l.by_login === l.login, d = l.day ? nice(l.day) : '';
    const fx = v => v === 'absent' ? 'не вышел' : (v || '').split('–').map(tm).join(' – ');
    return ({
      plan: () => l.now === 'fill' ? `Табель: ${l.note}` : `${d}: ${pn(l.was)} → ${pn(l.now)}`,
      gplan: () => l.now === 'fill' ? `График, черновик: ${l.note}` : `${d}, в графике: ${pn(l.was)} → ${pn(l.now)}`,
      gsend: () => `График отправлен на утверждение: ${rm(l)}`, gok: () => `График утверждён: ${rm(l)}`, gback: () => `График возвращён: ${rm(l)}`,
      came: () => `${d}: пришёл в ${l.now}${l.was ? ` (было ${l.was})` : ''}`, left: () => `${d}: закончил в ${l.now}${l.was ? ` (было ${l.was})` : ''}`,
      ask_leave: () => `${d}: просит отпустить в ${l.now}`, leave_yes: () => `${d}: отпустили в ${l.now}`, leave_no: () => `${d}: отпустить отказали`,
      ask_stay: () => `${d}: просят задержаться до ${l.now}`, stay_yes: () => `${d}: согласился остаться до ${l.now}`, stay_no: () => `${d}: остаться не может`,
      fix: () => `${d}: исправлено, было ${fx(l.was)}, стало ${fx(l.now)}`, shut: () => `${d}: смена закрыта сама в ${l.now}`, cfg: () => `Настройки: ${l.note}, смена ${l.now}`,
      check: () => `Табель проверен: ${roleName(l.now)}, ${MONTHS[+l.day.slice(5, 7) - 1].toLowerCase()}`, uncheck: () => `Табель возвращён на исправление: ${roleName(l.now)}, ${MONTHS[+l.day.slice(5, 7) - 1].toLowerCase()}`,
    }[l.act] || (() => l.act))() + (l.note && !['cfg'].includes(l.act) && l.now !== 'fill' ? ` · ${l.note}` : '') + (l.act === 'came' && self && !l.note ? ' · сам указал' : '');
  }
  function logHtml() {
    const pick = `<div class="tb-row"><div class="seg">${[[1, 'Сегодня'], [7, '7 дней'], [31, '31 день']].map(([n, t]) => `<button type="button" data-ld="${n}" class="${n === logDays ? 'on' : ''}">${t}</button>`).join('')}</div>
      <select data-lw aria-label="Чьи записи"><option value="">Все сотрудники</option>${M.people.map(p => `<option value="${esc(p.login)}"${p.login === logWho ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select>${logs && logs.length ? '<button type="button" class="btn ghost" data-do="logx">Скачать для Excel</button>' : ''}</div>`;
    if (!logs) return pick + '<p class="tb-foot">Загрузка…</p>';
    if (!logs.length) return pick + '<div class="tb-card tb-none"><b>Записей нет</b><p>Здесь видно каждое действие с табелем: кто, когда и что изменил. Записи нельзя исправить или удалить.</p></div>';
    let prev = '', h = '';
    for (const l of logs) { const d = dayOf(l.at); if (d !== prev) { h += `${prev ? '</div>' : ''}<h3 class="tb-t">${d === today() ? 'Сегодня' : nice(d)}</h3><div class="tb-card tb-log">`; prev = d; } h += `<div><time>${hm(l.at)}</time><div><b>${esc(l.name || l.login)}</b><p>${esc(logText(l))}</p></div><span>${l.by_login === l.login ? 'сам(а)' : esc(l.by_name || '')}</span></div>`; }
    return pick + h + '</div><p class="tb-foot">Записи нельзя исправить или удалить.' + (logs.length >= 1000 ? ' Показаны последние 1000.' : '') + '</p>';
  }

  // ── настройки ──
  function keepOpts(role) {
    const v = (cfg().keep || {})[role] || '', P = M.all.filter(p => p.active || p.login === v), rs = roles(), o = (k, t) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(t)}</option>`;
    return o('', 'Не назначен') + (v[0] === '@' && !rs.includes(v.slice(1)) ? o(v, roleName(v.slice(1))) : '') + `<optgroup label="Вся служба">${rs.map(r => o('@' + r, roleName(r))).join('')}</optgroup><optgroup label="Один человек">${P.map(p => o(p.login, p.name)).join('')}</optgroup>`;
  }
  function cfgHtml() {
    const c = cfg();
    return `<div class="tb-card tb-set">
      <label class="tb-sw"><span><b>Табель включён</b><small>Сотрудники увидят свой график, приход начнёт отмечаться сам</small></span><input type="checkbox" role="switch" data-k="on"${c.on ? ' checked' : ''}></label>
      <label><span>Начало смены</span><input type="time" data-k="start" value="${esc(c.start || '')}"></label>
      <label><span>Конец смены</span><input type="time" data-k="end" value="${esc(c.end || '')}"></label>
      <label><span>Запас до и после, минут<small>Только в это время панель смотрит, в отеле ли человек</small></span><input type="number" inputmode="numeric" min="5" max="120" data-k="buf" value="${+c.buf || 30}"></label></div>
      <h3 class="tb-t">Кто заполняет</h3>
      <div class="tb-card tb-set">${roles().map(r => `<label><span>${esc(roleName(r))}</span><select data-keep="${esc(r)}">${keepOpts(r)}</select></label>`).join('')}</div>
      <p class="tb-foot">Проверяют владелец и те, у кого в «Доступах» отмечено «Проверяет табель всех служб». Они же утверждают график.</p>
      <details class="tb-card tb-set tb-skip"><summary><span>Кого нет в табеле<small>Общие входы: за ними работают разные люди</small></span><b>${(c.skip || []).length || 'нет'}</b></summary>${M.all.filter(p => p.active).map(p => `<label><span>${esc(p.name)}<small>${esc(roleName(p.role))}</small></span><input type="checkbox" data-skip="${esc(p.login)}"${(c.skip || []).includes(p.login) ? ' checked' : ''}></label>`).join('')}</details>
      <h3 class="tb-t">Для «Кассы»</h3>
      <div class="tb-card tb-set"><label><span>Какие часы передавать<small>По графику: опоздания и задержки видны рядом, на оплату сами не влияют</small></span><select data-k="pay"><option value="plan">По графику</option><option value="fact"${c.pay === 'fact' ? ' selected' : ''}>Отработанные</option></select></label></div>
      <h3 class="tb-t">Где находится отель</h3>
      <div class="tb-card tb-set"><label><span>Широта</span><input inputmode="decimal" data-k="lat" placeholder="не задана" value="${c.lat ?? ''}"></label><label><span>Долгота</span><input inputmode="decimal" data-k="lng" placeholder="не задана" value="${c.lng ?? ''}"></label>
      <label><span>Радиус, метров<small>В здании GPS ошибается: меньше 150 лучше не ставить</small></span><input type="number" inputmode="numeric" min="50" max="2000" data-k="r" value="${+c.r || 200}"></label>
      <button type="button" class="tb-lnk" data-do="here">Я сейчас в отеле: взять моё место</button></div>
      <button type="button" class="btn" data-do="cfg">Сохранить</button>
      <p class="tb-foot">Новые часы действуют для смен, которые поставят после сохранения. Координаты сотрудников не хранятся: только «в отеле» и время.</p>`;
  }

  // ── экран ──
  function draw() {
    if (!M) { root.innerHTML = `<p class="tb-foot">${esc(fail || 'Загрузка…')}</p>`; return; }
    const g = q('.tb-scroll'), sx = g ? [g.scrollLeft, g.dataset.m] : null, ed = editable(), [y, m] = mon.split('-').map(Number);
    if (!ed && ['grid', 'plan'].includes(seg)) seg = 'mine'; if (ed && seg === 'mine' && !M.people.some(p => p.login === me.login)) seg = 'grid';
    const tabs = [ed && ['plan', 'График'], ed && ['grid', 'Табель'], M.people.some(p => p.login === me.login) && ['mine', 'Мои смены'], M.log && ['log', 'Журнал'], me.owner && ['cfg', 'Настройки']].filter(Boolean);
    const monNav = `<div class="tb-mon"><button type="button" data-mon="-1" aria-label="Предыдущий месяц">‹</button><b>${MONTHS[m - 1]} ${y}</b><button type="button" data-mon="1" aria-label="Следующий месяц">›</button></div>`;
    const rs = roles(), pick = rs.length > 1 ? `<select data-role aria-label="Служба"><option value="">Все службы</option>${rs.map(r => `<option value="${esc(r)}"${r === roleF ? ' selected' : ''}>${esc(roleName(r))}</option>`).join('')}</select>` : '';
    const btn = (k, t, c = '') => `<button type="button" class="btn${c}" data-do="${k}">${t}</button>`, rd = seg === 'plan' && (M.check ? ready().some(r => planOf(r).sent_at) || (ready().length && !list().some(p => p.draft && p.active && kept(p.role) && !filled(p.role))) : ready().length);
    root.innerHTML = `<div class="tb">${tabs.length > 1 ? `<div class="seg tb-seg">${tabs.map(([k, t]) => `<button type="button" data-seg="${k}" class="${k === seg ? 'on' : ''}">${t}</button>`).join('')}</div>` : ''}
      ${fail ? `<p class="tb-warn">${esc(fail)}</p>` : ''}${ed && !cfg().on && seg !== 'cfg' ? `<div class="tb-warn"><span>Табель пока выключен: сотрудники его не видят. ${me.owner ? 'Заполните месяц и включите в «Настройках».' : 'Заполнять уже можно.'}</span></div>` : ''}
      ${seg === 'plan' ? `${planHtml()}<div class="tb-row">${monNav}${pick}<span class="tb-sp"></span>${list().some(p => p.draft && p.active) ? btn('fill', 'Заполнить', rd ? ' ghost' : '') : ''}${ready().length ? btn('pass', M.check ? 'Утвердить' : 'Отправить на утверждение', rd ? '' : ' ghost') : ''}${M.days.some(inMon) ? btn('xls', 'Скачать для Excel', ' ghost') : ''}</div>
        <div class="tb-scroll" data-m="p${mon}">${gridHtml(true)}</div>${legP}</p>`
      : seg === 'grid' ? `${reqHtml()}${askHtml()}${todayHtml()}${checkHtml()}<div class="tb-row">${monNav}${pick}<span class="tb-sp"></span>${blank().length ? btn('fill', 'Поставить смены новому', ' ghost') : ''}${tabRoles().length ? btn('xls', 'Скачать для Excel', ' ghost') : ''}</div>
        ${tabRoles().length ? `<div class="tb-scroll" data-m="${mon}">${gridHtml()}</div>${legend}` : mon < today().slice(0, 7) ? '<div class="tb-card tb-none"><b>За этот месяц табеля нет</b></div>' : ''}` : seg === 'mine' ? `${mineHtml()}<div class="tb-row">${monNav}</div>${calHtml()}` : seg === 'log' ? logHtml() : cfgHtml()}</div>`;
    const n = q('.tb-scroll'); if (!n) return;
    if (sx && sx[1] === n.dataset.m) n.scrollLeft = sx[0];
    else { const c = n.querySelector('th.td'); if (c) n.scrollLeft = Math.max(0, c.offsetLeft - n.clientWidth / 2); } // сегодняшний день — посередине
  }

  let lastSig = '', chkOpen = false, planOpen = false;
  // утверждённая служба, а у человека ни одного дня: вышел на работу посреди месяца
  const blank = () => mon < today().slice(0, 7) ? [] : list().filter(p => p.edit && p.active && planned(p.role) && !M.days.some(d => d.login === p.login && d.plan && inMon(d)));
  // у «Графика» свой месяц: по умолчанию следующий
  async function go(to, m) {
    if (seg === 'plan') monP = mon; else if (['grid', 'mine'].includes(seg)) monT = mon; // «Журнал» и «Настройки» своего месяца не имеют
    seg = to; const want = m || (to === 'plan' ? monP || nextMon(today().slice(0, 7)) : ['grid', 'mine'].includes(to) ? monT || today().slice(0, 7) : mon);
    if (want !== mon) { mon = want; await load(); } else draw();
    if (to === 'log') loadLog();
  }
  // quiet — ежеминутное обновление: если ничего не изменилось, экран не перерисовываем
  async function load(quiet) {
    if (!mon) mon = today().slice(0, 7);
    if (!M) draw();
    const want = mon, s = span(), [r] = await Promise.all([rpc('shift_month', { p_from: s.from, p_to: s.to }, true), refresh()]);
    if (want !== mon) return;
    if (r.error) { fail = 'Не обновилось: ' + errText(r.error); return draw(); }
    const sig = JSON.stringify([mon, seg, my && my.cur, my && my.leave, { ...r.data, now: 0 }]), same = quiet && sig === lastSig && !fail; lastSig = sig;
    fail = ''; sync(r.data); setM(r.data); if (same) return; if (!root.contains(document.activeElement) || !/^(INPUT|SELECT)$/.test(document.activeElement.tagName)) draw();
    if (seg === 'log') loadLog();
  }
  async function loadLog() {
    const r = await rpc('shift_logs', { p_from: plus(today(), 1 - logDays), p_to: today(), p_login: logWho || null });
    logs = r.error ? [] : r.data || []; if (seg === 'log') draw();
  }
  const reload = async () => { await load(); };

  // окно с полями: ask() рисует страница, поля оживляем здесь
  function form(title, text, ok, body, wire) {
    const p = ask(title, text, ok, 'Отмена', body), d = [...document.querySelectorAll('dialog.ask')].pop();
    if (d && wire) wire(d);
    return p;
  }
  const radios = (name, items, v) => `<div class="tb-chips" role="radiogroup">${items.map(([k, t]) => `<label><input type="radio" name="${name}" value="${k}"${k === v ? ' checked' : ''}><span>${t}</span></label>`).join('')}</div>`;
  const val = (d, n) => (d.querySelector(`[name=${n}]:checked`) || d.querySelector(`[name=${n}]`) || {}).value || '';

  const KINDS = [['work', 'Работает'], ['off', 'Выходной'], ['vac', 'Отпуск'], ['sick', 'Больничный'], ['train', 'Стажировка'], ['none', 'Пусто']];
  // клетка: план на день и, если день уже начался, что было на самом деле
  async function edit(login, day) {
    const p = M.people.find(x => x.login === login), c = cellOf(login, day), was = (c && c.plan) || 'none';
    if (!p.edit) { const x = cell(c); return void toast(`${first(p.name)}, ${nice(day)}`, x.s); }
    if (!c?.plan && !planned(p.role)) return void toast('График ещё не утверждён', 'Смены ставят в «Графике»');
    const live = c && c.plan === 'work' && t0(c) - 3 * H < now(), cur = live && !c.absent && now() < end(c) && now() > t0(c) - H;
    const body = `${c && c.gp ? `<small class="tb-by">По графику: ${gText([c.gp, c.gs, c.ge])}</small>` : ''}${radios('tbP', KINDS, was)}
      <div class="tb-f" data-for="work"><label>С<input type="time" name="tbS" value="${c && c.ps ? c.ps.slice(0, 5) : cfg().start}"></label><label>До<input type="time" name="tbE" value="${c && c.pe ? c.pe.slice(0, 5) : cfg().end}"></label></div>
      ${live ? `<div class="tb-fact" data-for="work"><b>Как было на самом деле</b><div class="tb-f"><label>Пришёл<input type="time" name="tbC" value="${c.came ? hm(c.came) : hm(c.t0)}"></label><label>Ушёл<input type="time" name="tbL" value="${hm(end(c))}"></label></div>
        <label class="tb-chk"><input type="checkbox" name="tbA"${c.absent ? ' checked' : ''}>Не вышел на смену</label>${c.came_at ? `<small>Отмечено в ${hm(c.came_at)}: ${{ geo: 'само, в отеле', work: 'само, по работе в панели', self: 'указал сам', boss: 'указал старший' }[c.came_by] || ''}</small>` : ''}</div>` : ''}
      ${cur ? `<div class="tb-fact" data-for="work"><b>Попросить задержаться</b>${radios('tbO', [['0', 'Нет'], ['1', '+1 час'], ['2', '+2 часа'], ['3', '+3 часа']], '0')}<small>Сотруднику придёт просьба, смена продлится, когда он согласится</small></div>` : ''}
      <label class="tb-note">Комментарий<input name="tbN" maxlength="200" autocomplete="off" value="${esc((c && c.note) || '')}" placeholder="Необязательно"></label>`;
    let need = '', d;
    for (;;) {
      d = await form(p.name, nice(day) + need, 'Сохранить', body, x => {
        const show = () => x.querySelectorAll('[data-for]').forEach(e => { e.hidden = val(x, 'tbP') !== 'work'; });
        x.addEventListener('change', show); show(); if (need) { x.querySelector('[name=tbA]').checked = true; x.querySelector('[name=tbN]').focus(); }
      });
      if (!d) return;
      const A = d.querySelector('[name=tbA]');
      if (val(d, 'tbP') === 'work' && A && A.checked && !val(d, 'tbN').trim()) { need = '\n\nНапишите в комментарии, почему человек не вышел.'; continue; }
      break;
    }
    const plan = val(d, 'tbP'), note = val(d, 'tbN').trim(), ps = val(d, 'tbS'), pe = val(d, 'tbE'), base = c && c.plan === 'work';
    if (plan !== was || (plan === 'work' && base && (ps !== c.ps.slice(0, 5) || pe !== c.pe.slice(0, 5)))) {
      if (plan === 'work' && !(ps && pe)) return void toast('Не сохранено', 'Укажите начало и конец смены');
      const r = await rpc('shift_plan', { p_rows: [{ login, day, plan: plan === 'none' ? null : plan, ps: plan === 'work' ? ps : null, pe: plan === 'work' ? pe : null }], p_note: note || null });
      if (r.error) return;
    }
    if (live && plan === 'work') {
      const A = d.querySelector('[name=tbA]').checked, C = val(d, 'tbC'), L = val(d, 'tbL');
      const cn = C && C !== hm(c.came || c.t0) ? iso(near(day, C, t0(c))) : c.came, ln = L && L !== hm(end(c)) ? iso(near(day, L, t0(c))) : c.left_t;
      if (A !== c.absent || cn !== c.came || ln !== c.left_t || note !== (c.note || '')) { const r = await rpc('shift_fix', { p_login: login, p_day: day, p_came: cn, p_left: ln, p_absent: A, p_note: note || null }); if (r.error) return; }
    }
    const o = cur && plan === 'work' ? +val(d, 'tbO') : 0;
    if (o) { const r = await rpc('shift_ask', { p_login: login, p_day: day, p_kind: 'stay', p_till: iso(end(c) + o * H), p_note: note || null }); if (!r.error) toast('Просьба отправлена', `${first(p.name)}: до ${hm(end(c) + o * H)}`); }
    await reload();
  }

  // клетка графика: только план, без отметок
  async function editPlan(login, day) {
    const p = M.people.find(x => x.login === login), c = cellOf(login, day), g = gOf(c, p.role), was = g ? g[0] : 'none';
    if (!p.draft) return void toast(`${first(p.name)}, ${nice(day)}`, gcell(c, p.role).s + (p.can ? '. График утверждён, замены отмечайте в «Табеле»' : ''));
    if (fixed(c, p.role)) return void toast(`${first(p.name)}, ${nice(day)}`, 'Этот день уже идёт в табеле, исправьте его там');
    const d = await form(p.name, nice(day), 'Сохранить', `${radios('tbP', KINDS, was)}<div class="tb-f" data-for="work"><label>С<input type="time" name="tbS" value="${g && g[1] ? g[1].slice(0, 5) : cfg().start}"></label><label>До<input type="time" name="tbE" value="${g && g[2] ? g[2].slice(0, 5) : cfg().end}"></label></div>`,
      x => { const show = () => x.querySelectorAll('[data-for]').forEach(e => { e.hidden = val(x, 'tbP') !== 'work'; }); x.addEventListener('change', show); show(); });
    if (!d) return;
    const plan = val(d, 'tbP'), ps = val(d, 'tbS'), pe = val(d, 'tbE');
    if (plan === 'work' && !(ps && pe)) return void toast('Не сохранено', 'Укажите начало и конец смены');
    if (plan === was && (plan !== 'work' || (ps === g[1].slice(0, 5) && pe === g[2].slice(0, 5)))) return;
    await rpc('shift_draft', { p_rows: [{ login, day, plan: plan === 'none' ? null : plan, ps: plan === 'work' ? ps : null, pe: plan === 'work' ? pe : null }] });
    await reload();
  }

  async function fill() {
    const G = seg === 'plan', L = G ? list().filter(p => p.draft && p.active) : blank(), s = span(), start = today() > s.from && today() <= s.to ? today() : s.from;
    if (!L.length) return;
    const body = `<b class="tb-lb">Как работают</b>${radios('tbG', [['2/2', '2 через 2'], ['3/3', '3 через 3'], ['wk', 'Пн–Пт'], ['6/1', '6 через 1'], ['1/3', 'Сутки через трое'], ['1/0', 'Каждый день']], '2/2')}
      <div class="tb-f"><label>Первая смена<input type="date" name="tbD" value="${start}"></label><label>По<input type="date" name="tbT" value="${s.to}"></label></div>
      <div class="tb-f"><label>С<input type="time" name="tbS" value="${cfg().start}"></label><label>До<input type="time" name="tbE" value="${cfg().end}"></label></div>
      <b class="tb-lb">Кому</b><div class="tb-ppl">${L.map(p => `<label><input type="checkbox" name="tbW" value="${esc(p.login)}">${esc(p.name)}<small>${esc(roleName(p.role))}</small></label>`).join('')}</div>
      <label class="tb-chk"><input type="checkbox" name="tbK" checked>Не менять дни, которые уже заполнены</label>`;
    const d = await form(G ? `График на ${monName(mon)}` : 'Смены новому сотруднику', 'Смены и выходные встанут сами. Потом поправьте только исключения.', 'Заполнить', body, x => x.addEventListener('change', e => {
      if (e.target.name === 'tbG') x.querySelector('[name=tbE]').value = e.target.value === '1/3' ? val(x, 'tbS') : cfg().end; // сутки: конец равен началу
    }));
    if (!d) return;
    const who = [...d.querySelectorAll('[name=tbW]:checked')].map(x => x.value), g = val(d, 'tbG'), from = val(d, 'tbD'), to = val(d, 'tbT'), keep = d.querySelector('[name=tbK]').checked;
    if (!who.length) return void toast('Не заполнено', 'Отметьте, кому поставить график');
    if (!from || !to || to < from || Date.parse(to) - Date.parse(from) > 92 * DAY) return void toast('Не заполнено', 'Проверьте даты: срок до трёх месяцев');
    const [w, o] = g === 'wk' ? [0, 0] : g.split('/').map(Number), rows = [];
    // дни за пределами открытого месяца: чтобы не затереть заполненное, сначала читаем их
    let map = M.map; if (keep && (from < s.from || to > s.to)) { map = new Map(); for (let a = from; a <= to; a = plus(a, 60)) { const r = await rpc('shift_month', { p_from: a, p_to: plus(a, 59) < to ? plus(a, 59) : to }); if (r.error) return; r.data.days.forEach(x => map.set(x.login + x.day, x)); } }
    for (const l of who) for (let i = 0, x = from; x <= to; i++, x = plus(from, i)) {
      const c = map.get(l + x); if (c && (G && c.plan || keep && (c.plan || c.gp))) continue;
      const on = g === 'wk' ? ![0, 6].includes(wd(x)) : i % (w + o) < w;
      rows.push({ login: l, day: x, plan: on ? 'work' : 'off', ps: on ? val(d, 'tbS') : null, pe: on ? val(d, 'tbE') : null });
    }
    if (!rows.length) return void toast('Менять нечего', 'Эти дни уже заполнены');
    const r = await rpc(G ? 'shift_draft' : 'shift_plan', { p_rows: rows }); if (r.error) return;
    toast('График заполнен', `${who.length} ${plural(who.length, 'сотрудник', 'сотрудника', 'сотрудников')}, смен: ${rows.filter(x => x.plan === 'work').length}`);
    await reload();
  }

  // отпустили: что делать с заявками, которые человек не закончил. Старший передаёт другим или берёт себе
  async function leftovers(login) {
    const p = M.people.find(x => x.login === login), L = p ? openOf(p.name) : [];
    if (!L.length) return;
    const d = await form(`Не закончено: ${L.length}`, `${p.name} ведёт эти заявки. Что с ними сделать?`, 'Готово', `<div class="tb-chips"><button type="button" data-all="me">Беру все себе</button><button type="button" data-all="new">Передать все</button></div><div class="tb-lf">${L.map(t => `<div><p>${esc(t.text)}</p>${radios('tbQ' + t.id, [['new', 'Передать другому'], ['me', 'Беру себе'], ['keep', 'Закончит сам']], 'new')}</div>`).join('')}</div><small>«Передать другому» вернёт заявку в «Новые»: её увидит вся служба.</small>`,
      x => x.addEventListener('click', e => { const b = e.target.closest('[data-all]'); if (b) x.querySelectorAll(`input[value=${b.dataset.all}]`).forEach(i => { i.checked = true; }); }));
    if (d) for (const t of L) { const v = val(d, 'tbQ' + t.id); if (v !== 'keep') await giveBack(t.id, v === 'me'); }
  }

  async function answer(id, yes) {
    const r = (M.reqs || []).find(x => x.id === id), a = await rpc('shift_answer', { p_id: id, p_yes: yes });
    if (!a.error && yes && r && r.kind === 'leave') await leftovers(r.login);
    await reload();
  }

  async function mine(kind) {
    const c = my && my.cur;
    if (kind === 'yest') {
      const y = M.map.get(me.login + plus(today(), -1)); if (!y) return;
      const d = await form('Когда вы закончили вчера?', `По плану: ${hm(y.t1)}`, 'Сохранить', `<div class="tb-f"><label>Закончил в<input type="time" name="tbL" value="${hm(end(y))}"></label></div><label class="tb-note">Почему задержались<input name="tbN" maxlength="200" autocomplete="off"></label>`);
      if (d && val(d, 'tbL')) { const r = await rpc('shift_say', { p_day: y.day, p_what: 'left', p_at: iso(near(y.day, val(d, 'tbL'), t0(y))), p_note: val(d, 'tbN') || null }); if (!r.error) toast('Записано', 'Старший увидит это в табеле'); }
    } else if (!c) return;
    else if (kind === 'came') {
      const d = await form('Во сколько вы пришли?', `Смена с ${hm(c.t0)}`, 'Сохранить', `<div class="tb-f"><label>Пришёл в<input type="time" name="tbC" value="${hm(c.t0)}"></label></div>`);
      if (d && val(d, 'tbC')) await rpc('shift_say', { p_day: c.day, p_what: 'came', p_at: iso(near(c.day, val(d, 'tbC'), t0(c))) });
    }
    else if (kind === 'late') {
      const base = Math.max(now(), t0(c)), d = await form('Опаздываете?', `Смена с ${hm(c.t0)}. Старший увидит, когда вас ждать.`, 'Сообщить', radios('tbM', [['15', 'на 15 мин'], ['30', 'на 30 мин'], ['60', 'на 1 час'], ['120', 'на 2 часа']], '15') + '<label class="tb-note">Причина<input name="tbN" maxlength="200" autocomplete="off" placeholder="Необязательно"></label>');
      if (d) { const v = base + +val(d, 'tbM') * MIN, r = await rpc('shift_say', { p_day: c.day, p_what: 'came', p_at: iso(v), p_note: val(d, 'tbN') || null }); if (!r.error) toast('Старший увидит', `Вас ждут к ${hm(v)}`); }
    } else if (kind === 'leave') {
      const from = Math.max(now(), t0(c)), d = await form('Когда нужно уйти?', `Смена до ${hm(end(c))}. Старший ответит, и вам придёт уведомление.`, 'Отпроситься', `<div class="tb-f"><label>Уйти в<input type="time" name="tbL" value="${hm(Math.min(from + H, end(c) - 30 * MIN))}"></label></div><label class="tb-note">Причина<input name="tbN" maxlength="200" autocomplete="off"></label>`);
      if (d && val(d, 'tbL')) { const r = await rpc('shift_ask', { p_login: me.login, p_day: c.day, p_kind: 'leave', p_till: iso(near(c.day, val(d, 'tbL'), t0(c))), p_note: val(d, 'tbN') || null }); if (!r.error) toast('Просьба отправлена', 'Ждём ответа старшего'); }
    } else if (kind === 'stay') await stayOn(c);
    await reload();
  }
  async function stayOn(c) {
    const v = Math.max(end(c), now()) + H, r = await rpc('shift_say', { p_day: c.day, p_what: 'left', p_at: iso(v) });
    if (!r.error) toast('Смена продлена', `До ${hm(v)}`);
  }

  // ── выгрузка ── (точка с запятой и метка кодировки: так файл сразу открывается в русском Excel)
  function save(name, rows) {
    const cell = v => { let s = String(v ?? ''); if (/^[=+\-@]/.test(s) && !/^[+\-]?\d+(,\d+)?$/.test(s)) s = "'" + s; return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const byRole = L => L.sort((a, b) => roleOrder(a.role) - roleOrder(b.role) || a.name.localeCompare(b.name));
  function xlsPlan() {
    const days = daysOf(), rows = [['Сотрудник', 'Служба', ...days.map((_, i) => i + 1), 'Смен', 'Часов']];
    for (const p of byRole(list())) {
      let n = 0, h = 0; const C = days.map(d => { const g = gOf(cellOf(p.login, d), p.role); if (g && g[0] === 'work') { n++; h += hrs(g[1], g[2]); } return gcell(cellOf(p.login, d), p.role).t; });
      if (C.some(Boolean)) rows.push([p.name, roleName(p.role), ...C, n, num(h)]);
    }
    save(`График ${mon}.csv`, rows);
  }
  function xls() {
    const days = daysOf();
    const rows = [['Сотрудник', 'Служба', ...days.map((_, i) => i + 1), 'Смен', 'Часов', 'Сверх плана, ч', 'Ушёл раньше, ч', 'Опозданий', 'Не вышел']];
    for (const p of byRole(list().filter(x => tabRoles().includes(x.role)))) {
      const s = sums(p.login);
      rows.push([p.name, roleName(p.role), ...days.map(d => { const c = cellOf(p.login, d); return !c || !c.plan ? '' : c.plan === 'work' && !c.absent ? num((end(c) - beg(c)) / H) : cell(c).t; }), s.n, num(s.h), num(s.over), num(s.less), s.late, s.abs]);
    }
    save(`Табель ${mon}.csv`, rows);
  }

  // ── приход и уход: раз в минуту, пока панель на экране ──
  function place() {
    return new Promise(res => {
      if (!navigator.geolocation) return res({ err: 'none' });
      navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }), e => res({ err: e.code === 1 ? 'denied' : 'none' }), { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    });
  }
  // true — в отеле, false — нет, null — неизвестно
  async function here(c) {
    const f = cfg(); if (f.lat == null || f.lng == null) return null;
    const key = 'kh-geo:' + me.login;
    if (store.get(key) !== 'yes') {
      if (store.get(key) === 'no:' + c.day) return null;
      const d = await ask('Приход будет отмечаться сам', `Панель проверит, что вы в отеле, только около начала и конца смены (${f.buf} минут до и после). Где именно вы находитесь, не сохраняется и никому не видно.\n\nСейчас телефон спросит разрешение на доступ к месту.`, 'Понятно', 'Не сейчас');
      store.set(key, d ? 'yes' : 'no:' + c.day); if (!d) return null;
    }
    const p = await place(); geoWas = p.err || 'ok';
    return p.err ? null : inside(p, f);
  }
  async function refresh() {
    const r = await rpc('shift_my', {}, true);
    if (r.error) { if (r.error.code === 'PGRST202') { missing = true; onTab(false); } return; }
    my = r.data; myAt = Date.now(); if (!my) return onTab(false);
    sync(my); onTab(!!my.cfg.on || !!me.owner || !!my.boss); // кто заполняет, готовит месяц до включения
    onWait((my.cfg.on ? +my.wait || 0 : 0) + (+my.plan_wait || 0));
  }
  const shown = () => root.offsetParent && !document.hidden;
  async function tick() {
    if (busy || missing || document.hidden) return;
    busy = true;
    try {
      if (!my || Date.now() - myAt > (my.cfg.on ? 50e3 : 600e3)) await refresh();
      if (!my || !my.cfg.on || !idle()) return;
      const s = my.stay, c = my.cur;
      if (s && store.get('kh-stay') !== String(s.id)) {
        store.set('kh-stay', String(s.id)); // закрыл окно без ответа — просьба останется в разделе, второй раз не всплывает
        const d = await ask(`Можете задержаться до ${hm(s.till)}?`, `Просит ${s.by_name || 'старший'}.${s.note ? '\n' + s.note : ''}`, 'Останусь', 'Не могу');
        if (d !== null) { await rpc('shift_answer', { p_id: s.id, p_yes: !!d }); await refresh(); if (shown()) load(); } else store.set('kh-stay', '');
        return;
      }
      if (!c) return;
      const n = now(), buf = (my.cfg.buf || 30) * MIN, a = t0(c), z = end(c), key = me.login + c.day, atStart = !c.came && n >= a - buf && n <= a + buf, atEnd = n >= z - buf && n <= z + buf;
      const upd = r => { if (r.data) { const had = c.came; my.cur = r.data; if (!had && r.data.came) toast('Вы на смене', +new Date(r.data.came) > now() ? `Начало в ${hm(r.data.came)}, приход отмечен` : `Приход: ${hm(r.data.came)}`); if (shown()) load(); } };
      // принимал заявки после начала смены — уже работает, спрашивать не о чем
      if (!c.came && n > a && acts().some(x => x.name === me.name && +new Date(x.at) >= a && +new Date(x.at) <= n)) return upd(await rpc('shift_here', { p_work: true }, true));
      if (atStart || (atEnd && store.get('kh-end') !== key + z)) {
        const on = await here(c);
        if (on) { upd(await rpc('shift_here', { p_work: false }, true)); if (atEnd && n < z) return; }
        if (atEnd && n >= z + 5 * MIN) {
          store.set('kh-end', key + z);
          if (on) { const d = await ask('Смена закончилась. Ещё работаете?', `По плану до ${hm(z)}`, 'Ещё работаю', 'Закончил(а)'); if (d) { await stayOn(c); await refresh(); if (shown()) load(); } }
        }
        return;
      }
      // открыл панель, когда смена давно идёт: люди забывают, поэтому спрашиваем, а не записываем опоздание. Один раз за смену
      if (!c.came && n > a + buf && n < z - H && store.get('kh-late') !== key) {
        store.set('kh-late', key);
        const d = await ask(`Вы пришли к ${hm(a)}?`, 'Приход сегодня не отмечен. Если просто забыли открыть панель, ничего страшного.', 'Да, вовремя', 'Пришёл позже');
        let t = d ? a : null;
        if (d === false) { const x = await form('Во сколько вы пришли?', '', 'Сохранить', `<div class="tb-f"><label>Пришёл в<input type="time" name="tbC" value="${hm(n)}"></label></div><label class="tb-note">Причина<input name="tbN" maxlength="200" autocomplete="off" placeholder="Необязательно"></label>`); if (x && val(x, 'tbC')) upd(await rpc('shift_say', { p_day: c.day, p_what: 'came', p_at: iso(near(c.day, val(x, 'tbC'), a)), p_note: val(x, 'tbN') || null })); }
        if (t) upd(await rpc('shift_say', { p_day: c.day, p_what: 'came', p_at: iso(t), p_note: 'забыл отметить' }));
      }
    } finally { busy = false; }
  }

  root.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    const D = b.dataset;
    if (D.seg) return go(D.seg);
    if (D.plan) return go('plan', D.plan);
    if (D.back) return giveBackPlan(D.back);
    if (D.mon) { const [y, m] = mon.split('-').map(Number), d = new Date(Date.UTC(y, m - 1 + +D.mon, 1)); mon = d.toISOString().slice(0, 7); return load(); }
    if (D.c) { const [l, d] = D.c.split('|'); return seg === 'plan' ? editPlan(l, d) : edit(l, d); }
    if (D.ld) { logDays = +D.ld; logs = null; draw(); return loadLog(); }
    if (D.yes || D.no) { b.disabled = true; return answer(+(D.yes || D.no), !!D.yes); }
    if (D.chk || D.unchk) {
      const role = D.chk || D.unchk, m = MONTHS[+mon.slice(5) - 1].toLowerCase();
      if (D.unchk && !(await ask('Вернуть на исправление?', `${roleName(role)}, ${m}: отметки «Проверено» снимутся у всех, и табель снова можно будет менять.`, 'Вернуть', 'Отмена'))) return;
      b.disabled = true; const r = await rpc('shift_check', { p_month: mon + '-01', p_role: role, p_yes: !!D.chk }); b.disabled = false;
      if (r.error) return; b.blur(); toast(D.chk ? 'Проверено' : 'Возвращено', `${roleName(role)}, ${m}`); return reload();
    }
    if (D.my) return mine(D.my);
    if (D.do === 'fill') return fill();
    if (D.do === 'pass') return pass();
    if (D.do === 'xls') return seg === 'plan' ? xlsPlan() : xls();
    if (D.do === 'logx') return save(`Журнал табеля ${today()}.csv`, [['Когда', 'Сотрудник', 'Что', 'Кто сделал'], ...logs.map(l => [`${dayOf(l.at)} ${hm(l.at)}`, l.name || l.login, logText(l), l.by_name])]);
    if (D.do === 'here') {
      b.textContent = 'Определяю…'; const p = await place(); b.textContent = 'Я сейчас в отеле: взять моё место';
      if (p.err) return toast('Место не определилось', p.err === 'denied' ? 'Разрешите доступ к месту в настройках браузера' : 'Попробуйте ещё раз у окна или на улице');
      q('[data-k=lat]').value = p.lat.toFixed(6); q('[data-k=lng]').value = p.lng.toFixed(6);
      return toast('Место взято', `Точность ${Math.round(p.acc)} м. Нажмите «Сохранить»`);
    }
    if (D.do === 'cfg') {
      const v = k => q(`[data-k=${k}]`).value.trim().replace(',', '.'), f = k => v(k) === '' ? null : +v(k), lat = f('lat'), lng = f('lng');
      if (!v('start') || !v('end')) return toast('Не сохранено', 'Укажите начало и конец смены');
      if ((lat == null) !== (lng == null) || Number.isNaN(lat) || Number.isNaN(lng) || Math.abs(lat || 0) > 90 || Math.abs(lng || 0) > 180) return toast('Не сохранено', 'Проверьте широту и долготу');
      b.disabled = true;
      const r = await rpc('shift_cfg_save', { p: { on: q('[data-k=on]').checked, start: v('start'), end: v('end'), buf: Math.round(f('buf')) || 30, r: Math.round(f('r')) || 200, lat, lng, pay: v('pay'), skip: [...root.querySelectorAll('[data-skip]:checked')].map(x => x.dataset.skip), keep: { ...cfg().keep, ...Object.fromEntries([...root.querySelectorAll('[data-keep]')].map(x => [x.dataset.keep, x.value])) } } });
      b.disabled = false; if (r.error) return;
      b.blur(); toast('Сохранено', r.data.on ? 'Табель включён' : 'Табель выключен'); return reload();
    }
  });
  root.addEventListener('toggle', e => { if (e.target.matches('.tb-chk-l')) { if (seg === 'plan') planOpen = e.target.open; else chkOpen = e.target.open; } }, true);
  root.addEventListener('change', e => {
    if (e.target.matches('[data-role]')) { roleF = e.target.value; e.target.blur(); draw(); }
    if (e.target.matches('[data-lw]')) { logWho = e.target.value; e.target.blur(); logs = null; draw(); loadLog(); }
  });
  setInterval(tick, 30000);
  setInterval(() => { if (shown() && M && ['plan', 'grid', 'mine'].includes(seg) && !document.querySelector('dialog[open]')) load(true); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { myAt = 0; tick(); } });

  // текущая смена вошедшего; null — табель выключен или смены сейчас нет
  return { load, tick, shift: () => my && my.cfg.on && my.cur ? { from: t0(my.cur), to: end(my.cur), now: now(), till: hm(end(my.cur)) } : null };
}
