// Общая переписка вкладки и значка «На экран Домой»: настоящая страница гостя и настоящий concierge, база в памяти, наружу ничего не уходит.
// Запуск: node tools/guest-sync-check.mjs (нужен playwright-core из ~/lemo-opuscar). OLD=<старый index.html> — проверить прежнюю страницу.
import fs from 'node:fs'; import path from 'node:path'; import { stripTypeScriptTypes } from 'node:module';
const SRC = new URL('../supabase/functions', import.meta.url).pathname, OUT = fs.mkdtempSync('/tmp/khsync-') + '/';
fs.rmSync(OUT, { recursive: true, force: true });
const stubs = { 'npm:@anthropic-ai/sdk': 'ai', 'npm:@supabase/supabase-js@2': 'sb', 'npm:web-push@3.6.7': 'wp' };
for (const fn of ['concierge', 'ring', 'cafe']) {
  fs.mkdirSync(OUT + fn, { recursive: true });
  for (const f of fs.readdirSync(path.join(SRC, fn)).filter(f => f.endsWith('.ts'))) {
    let s = stripTypeScriptTypes(fs.readFileSync(path.join(SRC, fn, f), 'utf8'));
    for (const [k, v] of Object.entries(stubs)) s = s.replaceAll(`"${k}"`, `"../${v}.mjs"`);
    fs.writeFileSync(OUT + fn + '/' + f.replace('.ts', '.mjs'), s.replace(/from "\.\/(\w+)\.ts"/g, 'from "./$1.mjs"').replace(/from '\.\/(\w+)\.ts'/g, "from './$1.mjs'"));
  }
}
fs.writeFileSync(OUT + 'ai.mjs', `export default class { constructor(){ this.beta={messages:{create:async q=>{ const all=JSON.stringify(q.messages.at(-1)), t=globalThis.LASTASK||''; const A=(i,x={})=>({i,n:null,h:null,at:null,hour:null,item:null,items:[],task:null,type:null,age:null,known:null,...x});
 const towel=/полотен/i.test(t), wake=/разбуд/i.test(t), food=/пицц/i.test(t);
 const u={lang:'ru',guest_text_ru:t,reply: towel?'Хорошо, принесём полотенца.':wake?'Разбудим вас.':food?'Закажите в меню кафе.':'Завтрак с 7 до 10.',actions:[towel?A('amenity',{n:2,item:'полотенце',items:['полотенце'],type:'towel',task:'принести 2 полотенца'}):wake?A('wake_up',{at:'07:30',task:'побудка в 07:30'}):food?A('food_order',{item:'пицца',known:true}):A('faq',{known:true})],order_summary:towel?'Принести 2 полотенца':'',staff_task_ru:towel?'Принести 2 полотенца':wake?'побудка в 07:30':'',reply_declined:'',clarify_question:''};
 return {stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(u)}]} }}} } }`);
fs.writeFileSync(OUT + 'wp.mjs', `export default { setVapidDetails(){}, sendNotification: async (sub, p) => { globalThis.SENT.push([sub.who, JSON.parse(p)]); return { statusCode: 201 }; } }`);
fs.writeFileSync(OUT + 'sb.mjs', `export const createClient = () => globalThis.DBC;`);
const now = Date.now(), ago = m => new Date(now - m * 60e3).toISOString(), inn = m => new Date(now + m * 60e3).toISOString();
const K = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
let D, id = 1000, tick = [];
const reset = () => {
  globalThis.SENT = []; tick = [];
  const people = [['owner', 'all', true], ['front1', 'front'], ['bell1', 'bell'], ['bell2', 'bell'], ['eng1', 'eng'], ['maid1', 'maid'], ['senior1', 'senior'], ['kitchen1', 'kitchen'], ['waiter1', 'waiter'], ['sec1', 'security'], ['cafe1', 'Кафе']];
  D = { staff: people.map(([login, role, owner]) => ({ login, role, owner: !!owner, active: true, name: login, rest_until: null, email: login + '@x' })),
    role_access: [{ role: 'front', items: ['tickets', 'tickets_all', 'hk', 'hk_front'] }, { role: 'senior', items: ['hk', 'hk_inspect'] }, ...['bell', 'eng', 'maid', 'kitchen', 'waiter', 'security', 'Кафе'].map(role => ({ role, items: ['tickets'] }))],
    push_subscriptions: people.map(([login]) => ({ login, endpoint: 'e-' + login, sub: { who: login } })), guest_push_subscriptions: [{ room: '305', endpoint: 'g', sub: { who: 'ГОСТЬ' }, lang: 'zh', last_seen_at: ago(1) }],
    settings: [{ key: 'hook_secret', value: 's' }, { key: 'vapid_jwk', value: JSON.stringify({ publicKey: { x: K, y: K }, privateKey: { d: K } }) }],
    tickets: [], guest_messages: [], conversation_log: [], room_presence: [], room_events: [{ id: 1, room: '305', kind: 'checkout', created_at: ago(9000) }], room_state: [], hook_queue: [], rooms: [{ number: '305', token: 'k', active: true }], room_bills: [], chat_reset: [], ticket_drafts: [] };
};
const cmp = (a, b) => { const x = Date.parse(a), y = Date.parse(b); return typeof a === 'string' && !isNaN(x) && !isNaN(y) && /\d{4}-/.test(a) ? x - y : a > b ? 1 : a < b ? -1 : 0; };
const op = (c, o, v) => r => { const x = r[c]; const n = o.startsWith('not.') ? (o = o.slice(4), true) : false; let y;
  if (o === 'is') y = v === 'null' || v === null ? x == null : x === v; else if (o === 'eq') y = x != null && String(x) === String(v); else if (o === 'neq') y = x != null && String(x) !== String(v);
  else if (o === 'in') y = (Array.isArray(v) ? v : v.replace(/^\(|\)$/g, '').split(',').map(z => z.replace(/"/g, ''))).map(String).includes(String(x));
  else if (x == null) y = false; else if (o === 'gte') y = cmp(x, v) >= 0; else if (o === 'gt') y = cmp(x, v) > 0; else if (o === 'lte') y = cmp(x, v) <= 0; else if (o === 'lt') y = cmp(x, v) < 0;
  else if (o === 'ilike' || o === 'like') y = new RegExp('^' + String(v).replace(/%/g, '.*').replace(/\\_/g, '_') + '$', 'i').test(x); else throw new Error('op ' + o); return n ? !y : y; };
const split = s => { const out = []; let d = 0, q = false, cur = ''; for (const ch of s) { if (ch === '"') q = !q; if (!q && ch === '(') d++; if (!q && ch === ')') d--; if (ch === ',' && !d && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
const cond = s => { const m = /^(and|or)\((.*)\)$/.exec(s); if (m) { const l = split(m[2]).map(cond); return r => m[1] === 'and' ? l.every(f => f(r)) : l.some(f => f(r)); } const p = /^(\w+)\.((?:not\.)?\w+)\.(.*)$/s.exec(s); return op(p[1], p[2], p[3].replace(/^"|"$/g, '')); };
const from = t => { const F = []; let act = 'select', arg, one = 0, lim = 1e9, head = 0, ord = []; const T = D[t] ||= [];
  const run = () => { let rows = T.filter(r => F.every(f => f(r)));
    if (act === 'insert') { rows = [arg].flat().map(x => ({ ...(t === 'ticket_drafts' ? { state: 'pending' } : {}), id: t === 'ticket_drafts' ? crypto.randomUUID() : ++id, created_at: new Date().toISOString(), demo: false, from_guest: false, status: 'new', urgent: false, ...x })); T.push(...rows); }
    if (act === 'update') rows.forEach(r => Object.assign(r, arg)); if (act === 'delete') rows.forEach(r => T.splice(T.indexOf(r), 1));
    for (const [c, asc] of ord.reverse()) rows = [...rows].sort((a, b) => cmp(a[c], b[c]) * (asc ? 1 : -1)); rows = rows.slice(0, lim); if (head) return { count: rows.length, data: null };
    return { data: one ? (rows[0] ? { ...rows[0] } : null) : rows.map(x => ({ ...x })), error: null }; };
  const q = { select: (_, o) => { if (o?.head) head = 1; return q; }, insert: a => (act = 'insert', arg = a, q), update: a => (act = 'update', arg = a, q), upsert: a => (act = 'insert', arg = a, q), delete: () => (act = 'delete', q),
    or: s => (F.push(cond(`or(${s})`)), q), not: (c, o, v) => (F.push(op(c, 'not.' + o, v)), q), order: (c, o) => (ord.push([c, o?.ascending !== false]), q), limit: n => (lim = n, q), maybeSingle: () => (one = 1, q), single: () => (one = 1, q), then: (a, b) => Promise.resolve().then(run).then(a, b) };
  for (const o of ['eq', 'neq', 'in', 'is', 'gte', 'gt', 'lte', 'lt', 'ilike', 'like']) q[o] = (c, v) => (F.push(op(c, o, v)), q); return q; };
globalThis.DBC = { from, rpc: async n => { if (n === 'eng_tick') { const r = tick; tick = []; return { data: r }; } return { data: null, error: { message: n } }; }, auth: { getUser: async () => ({ data: {} }) } };
const bg = []; globalThis.EdgeRuntime = { waitUntil: p => bg.push(p) };
let H; globalThis.Deno = { env: { get: k => k === 'ANTHROPIC_API_KEY' ? 'x' : 'http://x' }, serve: f => { H = f; } };
const realT = globalThis.setTimeout; globalThis.setTimeout = (f, ms, ...a) => realT(f, ms >= 15000 ? 1 : ms, ...a); // паузы ring по 20 секунд
console.error = () => {}; const log = console.log; console.log = () => {};
await import(OUT + 'concierge/index.mjs'); const C = H; await import(OUT + 'ring/index.mjs'); const RING = H;
const call = async (h, b) => { const r = await h(new Request('http://x', { method: 'POST', body: JSON.stringify(b) })); while (bg.length) await bg.shift(); return [r.status, await r.json().catch(() => null)]; };
const who = () => [...new Set(SENT.map(x => x[0]))].sort().join(','), T = x => { const t = { id: ++id, room: '305', lang: 'zh', guest_text: '电视坏了', staff_role: 'eng', task_ru: 'Номер 305 · не работает телевизор', urgent: false, status: 'new', demo: false, created_at: ago(1), esc_level: 0, work_level: 0, due_level: 0, ...x }; D.tickets.push(t); return t; };
let bad = 0; const ok = (n, got, want) => { const c = typeof want === 'function' ? want(got) : got === want; if (!c) bad++; log(c ? 'ок ' : 'НЕТ', n, c && got === '' ? '(никому)' : typeof got === 'string' ? '→ ' + got : JSON.stringify(got)); };



await import(OUT + 'cafe/index.mjs'); const CAFE = H;
const setup = () => { reset(); D.rooms = ['305', '210', '308'].map(number => ({ number, token: 'kkkkkkkkkkkkkkkkkkkkkkkk', active: true })); D.cafe_orders = []; D.staff.forEach(s => s.shift_at = ago(5)); };
const K2 = 'kkkkkkkkkkkkkkkkkkkkkkkk', LG = ['ru', 'en', 'zh', 'tr', 'ky'];

globalThis.setTimeout = realT; const DOCS = new URL('../docs/', import.meta.url).pathname; import { join } from 'node:path'; import { homedir } from 'node:os'; import { createServer } from 'node:http';
const pw = await import(join(homedir(), 'lemo-opuscar/node_modules/playwright-core/index.mjs')); const eng = process.argv[2] || 'chromium', br = await pw[eng].launch();
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', webmanifest: 'application/json' };
const OLD = process.env.OLD; // страница до правки
const srv = createServer((q, r) => { const p = new URL(q.url, 'http://x').pathname.slice(1) || 'index.html'; try { const b = p === 'index.html' && OLD ? fs.readFileSync(OLD) : fs.readFileSync(DOCS + p); r.writeHead(200, { 'Content-Type': MIME[p.split('.').pop()] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0, '127.0.0.1'); await new Promise(k => srv.on('listening', k));
const BASE = `http://127.0.0.1:${srv.address().port}/`, W = ms => new Promise(r => realT(r, ms)), errs = [], urls = {};
async function phone(name, url, icon = false, skew = 0) {
  const cx = await br.newContext({ viewport: { width: 440, height: 900 }, serviceWorkers: 'block' });
  await cx.addInitScript(([icon, skew]) => { if (icon) Object.defineProperty(navigator, 'standalone', { get: () => true }); try { localStorage.setItem('kh-guide', 'true'); localStorage.setItem('kh-noinstall', 'true'); } catch (e) {} if (skew) { const n = Date.now; Date.now = () => n() + skew; } window.__SPOKEN = []; }, [icon, skew]);
  await cx.route(/^https:/, async r => { const u = r.request().url(); if (!u.includes('/functions/v1/concierge')) return r.abort(); const b = JSON.parse(r.request().postData() || '{}'); if (b.action === 'ask') globalThis.LASTASK = b.text; if (cx.slow && b.action === 'ask') await W(cx.slow); const [st, j] = await call(C, b); if (cx.drop && b.action === 'ask') { cx.drop = 0; return r.abort(); } await r.fulfill({ status: st, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(j) }).catch(() => {}); });
  const pg = await cx.newPage(); pg.setDefaultTimeout(4000); pg.on('pageerror', e => errs.push(name + ': ' + e.message)); await pg.goto(BASE + url); await pg.waitForTimeout(900);
  return { cx, pg, say: async (t, o = {}) => { await pg.evaluate(([t, o]) => { send(t, o); }, [t, o]); await pg.waitForTimeout(700 + (cx.slow || 0)); }, sync: async () => { await pg.evaluate(() => poll()); await pg.waitForTimeout(350); },
    chat: () => pg.evaluate(() => [...document.querySelectorAll('#chat .msg')].map(d => { const c = d.cloneNode(true); c.querySelectorAll('.meta,.tcancel,.rate').forEach(x => x.remove()); return (d.classList.contains('me') ? 'Я' : d.classList.contains('staff') ? 'СОТР' : 'К') + ': ' + c.innerText.replace(/\s+/g, ' ').trim(); })), url: () => pg.evaluate(() => location.pathname.slice(1) + location.search), close: () => cx.close() };
}
const staff = (text, x = {}) => { const m = { id: ++id, room: '210', ticket_id: null, staff_name: 'Айгуль Иванова', text_ru: text, text_guest: text, lang: 'ru', from_guest: false, demo: false, created_at: new Date().toISOString(), seen_at: null, delivered_at: null, ...x }; D.guest_messages.push(m); return m; };
const begin = () => { setup(); D.room_events = [{ id: 1, room: '210', kind: 'checkout', created_at: ago(3 * 1440) }]; D.settings.push({ key: 'hotel_info', value: 'Завтрак с 7 до 10.' }); };
const Q = `?r=210&t=${K2}&l=ru`, n = (c, re) => c.filter(x => re.test(x)).length, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tail = () => { log(errs.length ? 'ОШИБКИ СТРАНИЦЫ: ' + errs.join(' | ') : 'ошибок страницы нет'); log(bad ? 'ПЛОХИХ: ' + bad : 'всё сошлось'); };

// 1. случай владельца: просьба и ответ в браузере, ответ прочитан, потом значок
begin(); { const a = await phone('вкладка', Q); await a.say('Разбудите меня завтра в 07:30', { tile: true }); await a.say('Во сколько завтрак?'); staff('Написали'); await a.sync(); await a.sync(); await W(50); await a.sync();
  const ca = await a.chat(), u = await a.url(); ok('вкладка видит ответ', n(ca, /Написали/), 1); ok('ответ отмечен прочитанным', !!D.guest_messages.at(-1).seen_at, true); ok('в адресе отметка гостя', /[?&]s=\d{13}/.test(u), true);
  const i = await phone('значок', u, true); let ci = await i.chat(); ok('значок: та же переписка', ci, c => same(c, ca)); ok('значок: ответ сотрудника', n(ci, /Написали/), 1);
  // 2. дальше в обе стороны
  await i.say('Принесите полотенца', { tile: true }); staff('Полотенца несём'); await i.sync(); await a.sync(); await a.sync(); const c2 = await a.chat(); ci = await i.chat(); ok('вкладка получила написанное в значке', c2, c => n(c, /Я: Принесите полотенца/) === 1 && n(c, /СОТР.*Полотенца несём/) === 1); ok('оба экрана одинаковы', same(c2, ci), true);
  await i.pg.reload(); await i.pg.waitForTimeout(800); ok('значок после перезапуска без повторов', same(await i.chat(), ci), true); await a.pg.reload(); await a.pg.waitForTimeout(800); ok('вкладка после обновления без повторов', same(await a.chat(), c2), true);
  // 3. новый гость того же номера (выезд не отметили): чужого не видит
  const g = await phone('новый гость', Q); const cg = await g.chat(); ok('новый гость: чужой переписки нет', cg, c => n(c, /Написали|завтрак|Разбудите|несём|полотенца$/i) === 0); await g.close();
  // 4. старый значок без отметки
  const o = await phone('старый значок', Q, true); ok('значок, поставленный раньше: переписка есть', await o.chat(), c => n(c, /Написали/) === 1 && n(c, /Я: Разбудите/) === 1); await o.close(); await a.close(); await i.close(); }
// 5. черновик: подтвердили на другом экране
begin(); { const a = await phone('вкладка', Q); await a.say('Принесите полотенца'); const u = await a.url(), i = await phone('значок', u, true); let ci = await i.chat(); ok('значок видит «Подтвердить»', ci, c => n(c, /Принести 2 полотенца/) === 1 && n(c, /Я: Принесите/) === 1);
  await i.pg.click('button[data-act=confirm]'); await W(500); ok('заявка одна', D.tickets.length, 1); await a.sync(); const ca = await a.chat(); ok('во вкладке кнопки больше нет', await a.pg.$$eval('button[data-act=confirm]', x => x.length), 0); ok('во вкладке есть ответ и заявка', ca, c => n(c, /Хорошо, принесём/) === 1); await a.sync(); await i.sync(); ok('повторов нет', [await a.chat(), await i.chat()], ([x, y]) => x.length === 3 && y.length === 3); await a.close(); await i.close(); }
// 6. связь оборвалась, ответ не дошёл: после сверки ошибка сменяется ответом, заявка не двоится
begin(); { const a = await phone('обрыв', Q); a.cx.drop = 1; await a.say('Разбудите меня завтра в 07:30', { tile: true }); const c0 = await a.chat(); await a.sync(); const c1 = await a.chat(); ok('обрыв: до и после', [c0, c1], ([x, y]) => x.length === 2 && y.length === 2 && n(y, /Я: Разбудите/) === 1 && n(y, /Разбудим|передан/) === 1); await a.close(); }
// 7. опрос во время ответа: без повторов
begin(); { const a = await phone('медленно', Q); a.cx.slow = 600; const p = a.say('Во сколько завтрак?'); for (let k = 0; k < 12; k++) { await a.pg.evaluate(() => { poll(); }); await W(110); } await p; await a.sync(); ok('медленный ответ: без повторов', await a.chat(), c => c.length === 2); await a.close(); }
// 8. часы телефона спешат на 3 часа
begin(); { const a = await phone('часы', Q, false, 3 * 36e5); await a.say('Во сколько завтрак?'); await a.say('Во сколько завтрак?'); await a.sync(); ok('часы спешат: без повторов', await a.chat(), c => c.length === 4); await a.close(); }
// 9. переписка, накопленная до обновления (старая страница), потом новая: без повторов
begin(); { const at = Date.now() - 3600e3, iso = d => new Date(at + d).toISOString(); D.conversation_log.push({ id: 11, room: '210', demo: false, guest_text: 'Привет', reply: 'Здравствуйте', verdict: 'ok', ticket_id: null, created_at: iso(2000) }, { id: 12, room: '210', demo: false, guest_text: '[Кафе] Капучино ×1', reply: '', verdict: 'ok', ticket_id: 5, created_at: iso(9000) }); const m = staff('Добрый день', { created_at: iso(60000), seen_at: iso(61000) });
  const cx = await phone('до обновления', 'hello.html'); await cx.pg.goto(BASE + 'manifest-guest.webmanifest'); await cx.pg.evaluate(([at, mid, t, c]) => { localStorage.setItem('kh-lang', 'true'); localStorage.setItem('kh-ui', '"ru"'); localStorage.setItem('kh-auth', JSON.stringify({ room: '210', token: t, out: 1 })); localStorage.setItem('kh-chat-210', JSON.stringify({ ts: Date.now(), lastMsg: mid, readUpto: mid, msgs: [{ k: 'me', text: 'Привет', at, tk: 'read' }, { k: 'bot', text: 'Здравствуйте', at: at + 2500 }, { k: 'staff', text: 'Добрый день', name: 'Айгуль', at: c }] })); }, [at, m.id, K2, Date.parse(m.created_at)]);
  await cx.pg.goto(BASE); await cx.pg.waitForTimeout(900); await cx.sync(); ok('старая переписка: без повторов', await cx.chat(), c => c.length === 3); ok('отметка гостя — с первого сообщения', +(/s=(\d+)/.exec(await cx.url()) || [])[1], at); await cx.close(); }
// 10. гость выехал: значок и вкладка закрываются, новый гость чист
begin(); { const a = await phone('вкладка', Q); await a.say('Во сколько завтрак?'); const u = await a.url(), i = await phone('значок', u, true); D.room_events.push({ id: 50, room: '210', kind: 'checkout', created_at: new Date().toISOString() }); await i.sync(); ok('выезд: значок закрыт', await i.pg.evaluate(() => !!document.querySelector('.blocked')), true); ok('выезд: адрес очищен', await i.url(), x => !/[?&][rts]=/.test(x));
  const s2 = await phone('чужая отметка', u, true); ok('после выезда старая ссылка переписку не отдаёт', (await s2.chat()).length, 0); await s2.close(); await a.close(); await i.close(); }
// 11. старая страница с новым сервером и срочное
begin(); { const r = await call(C, { action: 'status', room: '210', token: K2, since: 0, seen: 0 }); ok('старая страница: ответ прежний', r, x => x[0] === 200 && !('chat' in x[1]) && !('drafts' in x[1]));
  const e = await call(C, { action: 'status', room: '210', token: 'zzzzzzzzzzzzzzzzzzzzzzzz', since: 0, from: 0 }); ok('чужой ключ — отказ', e[0], 403);
  D.conversation_log.push({ id: 21, room: '210', demo: false, guest_text: 'Пожар', reply: 'Срочно передали', verdict: 'urgent', ticket_id: null, created_at: ago(5) }, { id: 22, room: '305', demo: false, guest_text: 'чужой номер', reply: 'x', verdict: 'ok', ticket_id: null, created_at: ago(5) }, { id: 23, room: '210', demo: false, guest_text: 'до заезда', reply: 'x', verdict: 'ok', ticket_id: null, created_at: ago(5 * 1440) }); staff('давно', { created_at: ago(5 * 1440), seen_at: ago(5 * 1440) });
  const i = await phone('значок', Q, true); ok('только свой номер и своё проживание; у срочной кнопки звонка', [await i.chat(), await i.pg.$$eval('.callrec.sos', x => x.length)], ([c, b]) => c.length === 2 && b === 1); await i.close(); }
tail(); process.exit(bad || errs.length ? 1 : 0);
