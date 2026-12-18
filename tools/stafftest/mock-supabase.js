// Подставной Supabase для проверки панели без входа: данные в памяти, запись — в window.__LOG
const now = Date.now(), ago = m => new Date(now - m * 60000).toISOString();
const DB = window.__DB = {
  staff: [{ login: 'aigul', email: 'aigul@staff.khotel.internal', name: 'Айгуль Тестова', role: 'front', owner: false, active: true }],
  settings: [{ key: 'custom_roles', value: '[]' }],
  role_access: [{ role: 'front', items: ['tickets', 'hk', 'log', 'info', 'tickets_all', 'hk_front'], name: null }],
  tickets: [
    { id: 101, room: '204', lang: 'en', guest_text: 'Could you bring two towels to my room please', guest_text_ru: 'Принесите, пожалуйста, два полотенца в номер', staff_role: 'maid', task_ru: 'Номер 204 · принести 2 полотенца', urgent: false, reason: null, status: 'accepted', accepted_by: 'Айгуль Тестова', created_at: ago(14), accepted_at: ago(12), done_at: null, demo: false },
    { id: 102, room: '301', lang: 'zh', guest_text: '房间的空调不工作', guest_text_ru: 'В номере не работает кондиционер', staff_role: 'eng', task_ru: 'Номер 301 · не работает кондиционер', urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(12), demo: false },
    { id: 103, room: '208', lang: 'tr', guest_text: 'Banyoda su sızıntısı var', guest_text_ru: 'В ванной протечка воды', staff_role: 'eng', task_ru: 'Номер 208 · протечка воды в ванной', urgent: true, reason: 'срочно', status: 'new', accepted_by: null, created_at: ago(4), demo: false },
    { id: 104, room: '212', lang: 'ru', guest_text: 'Можно поздний выезд до 15:00?', guest_text_ru: null, staff_role: 'front', task_ru: 'Номер 212 · поздний выезд до 15:00', urgent: false, reason: null, status: 'new', accepted_by: null, created_at: ago(0.3), demo: false },
    { id: 105, room: '305', lang: 'en', guest_text: 'Is there a pharmacy nearby open at night?', guest_text_ru: 'Есть ли рядом аптека, открытая ночью?', staff_role: 'front', task_ru: 'Номер 305 · гость спросил: есть ли рядом ночная аптека', urgent: false, reason: 'в справке отеля нет ответа', status: 'accepted', accepted_by: 'Айгуль Тестова', created_at: ago(50), accepted_at: ago(48), demo: false },
    { id: 106, room: '203', lang: 'en', guest_text: 'Wake me up at 7', guest_text_ru: 'Разбудите меня в 7', staff_role: 'front', task_ru: 'Номер 203 · побудка в 07:00', urgent: false, reason: null, status: 'done', accepted_by: 'Айгуль Тестова', created_at: ago(200), accepted_at: ago(198), done_at: ago(60), guest_rating: 1, demo: false },
  ],
  guest_messages: [
    { id: 1, room: '204', ticket_id: 101, staff_name: 'Айгуль Тестова', text_ru: 'Большие или маленькие полотенца вам нужны?', text_guest: 'Do you need large or small towels?', lang: 'en', from_guest: false, created_at: ago(11), demo: false },
    { id: 2, room: '204', ticket_id: 101, staff_name: null, text_ru: 'Большие, пожалуйста', text_guest: 'Large ones please', lang: 'en', from_guest: true, created_at: ago(9), demo: false },
    { id: 3, room: '305', ticket_id: 105, staff_name: 'Айгуль Тестова', text_ru: 'Да, круглосуточная аптека в 300 метрах, на углу.', text_guest: 'Yes, there is a 24-hour pharmacy 300 m away, on the corner.', lang: 'en', from_guest: false, created_at: ago(47), demo: false },
  ],
};
window.__LOG = [];
function q(table) {
  const filters = []; let single = false, op = 'select', patch = null;
  const run = () => {
    const all = DB[table] || (DB[table] = []);
    let r = all.filter(row => filters.every(f => f(row)));
    if (op === 'update') { r.forEach(x => Object.assign(x, patch)); window.__LOG.push({ table, op, patch, n: r.length }); r = r.map(x => ({ ...x })); }
    if (op === 'insert' || op === 'upsert') { const rows = Array.isArray(patch) ? patch : [patch]; all.push(...rows); r = rows; window.__LOG.push({ table, op, patch }); }
    if (op === 'delete') { r.forEach(x => all.splice(all.indexOf(x), 1)); window.__LOG.push({ table, op, n: r.length }); }
    return { data: single ? (r[0] || null) : r.map(x => ({ ...x })), error: null, count: r.length };
  };
  const api = new Proxy({}, { get(_, k) {
    if (k === 'then') return (res, rej) => Promise.resolve(run()).then(res, rej);
    if (k === 'update') return v => { op = 'update'; patch = v; return api; };
    if (k === 'insert' || k === 'upsert') return v => { op = k; patch = v; return api; };
    if (k === 'delete') return () => { op = 'delete'; return api; };
    if (k === 'eq') return (c, v) => { filters.push(r => String(r[c]) === String(v)); return api; };
    if (k === 'neq') return (c, v) => { filters.push(r => String(r[c]) !== String(v)); return api; };
    if (k === 'in') return (c, vs) => { filters.push(r => vs.map(String).includes(String(r[c]))); return api; };
    if (k === 'maybeSingle' || k === 'single') return () => { single = true; return api; };
    return () => api;
  } });
  return api;
}
const chans = window.__CH = {};
export function createClient() {
  return {
    auth: { getSession: async () => ({ data: { session: { access_token: 'x', user: { email: 'aigul@staff.khotel.internal' } } } }), signOut: async () => ({}), signInWithPassword: async () => ({ error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    from: q,
    channel(name) { const c = { on(_t, f, cb) { (chans[f.table] ||= []).push(cb); return c; }, subscribe() { return c; } }; return c; },
    removeChannel() {}, storage: { from: () => ({ upload: async () => ({ error: null }), getPublicUrl: () => ({ data: { publicUrl: '' } }), createSignedUrl: async () => ({ data: null }) }) },
  };
}
// имитация события realtime: window.__emit('guest_messages', 'INSERT', row)
window.__emit = (table, eventType, row) => { if (eventType === 'INSERT') (DB[table] ||= []).push(row); (chans[table] || []).forEach(cb => cb({ eventType, new: row })); };
const realFetch = window.fetch.bind(window);
window.fetch = async (url, opt) => {
  if (String(url).includes('/functions/v1/')) {
    const b = JSON.parse(opt?.body || '{}'); window.__LOG.push({ fn: b.action, body: b });
    const out = b.action === 'staff_reply' ? { ok: true, id: 900 + window.__LOG.length, text_guest: '[EN] ' + b.text, lang: 'en' } : b.action === 'staff_draft' ? { draft: 'Здравствуйте! Поздний выезд возможен до [время], стоимость [сумма].' } : {};
    return new Response(JSON.stringify(out), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(url, opt);
};
