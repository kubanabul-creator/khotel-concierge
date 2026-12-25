// «Назад» и «вперёд» в панели персонала: раздел, чат номера и карточка номера — шаги одной истории браузера.
// Поэтому работают стрелка в шапке, системный жест и кнопка «назад» телефона, стрелки браузера и свайп по экрану.
//   view()       — что сейчас открыто: { tab, room, hk }
//   apply(v)     — открыть это; false — человек отказался уходить (есть несохранённое)
//   blocked()    — поверх открыто окно, из которого историей не уходят
//   onDraw(back) — есть ли куда вернуться (показать стрелку)
export function initNav({ view, apply, blocked, menu, onDraw, phone }) {
  const KEY = 'kh-nav', same = (a, b) => !!a && !!b && a.tab === b.tab && a.room === b.room && a.hk === b.hk;
  let stack = [], ys = [], i = 0, busy = false, skip = 0, timer = 0, on = false;
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(stack)); } catch (e) {} onDraw(i > 0, i < stack.length - 1); };
  const put = how => { history[how]({ kh: 1, i }, ''); save(); };

  // экран изменился по нажатию: новый шаг, а закрытие чата или карточки — возврат на шаг назад
  function check() {
    timer = 0; if (busy || !on || skip) return;
    const v = view(), cur = stack[i];
    if (same(v, cur)) return;
    const closing = v.tab === cur.tab && ((cur.hk && !v.hk && v.room === cur.room) || (cur.room && !v.room && v.hk === cur.hk));
    if (closing && same(stack[i - 1], v)) return history.back();
    if (closing) { stack[i] = v; return put('replaceState'); }
    stack = [...stack.slice(0, i + 1), v]; i++; ys[i] = v.tab === cur.tab ? scrollY : 0;
    put('pushState');
    if (phone() && v.tab !== cur.tab) scrollTo(0, 0);
  }
  const sync = () => { if (!timer) timer = setTimeout(check, 0); }; // «закрыть чат и открыть раздел» — один шаг, а не два

  const revert = to => { if (to === i) return; skip++; history.go(i - to); };
  addEventListener('popstate', async e => {
    if (skip) { skip--; return; }
    const st = e.state; if (!on || !st || !st.kh || !stack[st.i]) return;
    if (busy) return revert(st.i);
    if (menu.open()) { menu.close(); return revert(st.i); }
    if (blocked()) return revert(st.i);
    busy = true;
    try {
      if (await apply(stack[st.i]) === false) return revert(st.i);
      i = st.i;
      // открыть прежнее уже нельзя (доступ сняли, гость выехал): шаг запоминаем таким, какой экран есть
      const v = view(); if (!same(v, stack[i])) stack[i] = v;
      save();
      const y = ys[i] || 0; for (const ms of [0, 120, 400]) setTimeout(() => { if (i === st.i && Math.abs(scrollY - y) > 4 && document.documentElement.scrollHeight - innerHeight >= y) scrollTo(0, y); }, ms);
    } finally { busy = false; }
  });
  let moved = 0;
  addEventListener('scroll', () => { if (on && !busy && Date.now() - moved > 600) ys[i] = scrollY; }, { passive: true });
  addEventListener('popstate', () => { moved = Date.now(); }, true);

  // ── Свайп: вправо — назад, влево — вперёд ──
  const css = document.createElement('style');
  css.textContent = `.navsw{position:fixed;top:50%;z-index:90;width:48px;height:48px;margin-top:-24px;border-radius:50%;background:rgba(28,28,30,.88);color:#fff;display:grid;place-items:center;pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.25)}
    .navsw.l{left:-52px}.navsw.r{right:-52px}.navsw.ok{background:#3360f2}
    .navsw svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}`;
  document.head.append(css);
  const NEED = 80; // сколько провести пальцем, точек экрана
  let s = null;
  const end = () => { if (s && s.el) s.el.remove(); s = null; };
  // что само двигается вбок (таблицы, переключатели) или принимает палец (поля, звук, карточки), свайпом не считаем
  const own = el => {
    if (el.closest('input,textarea,select,audio,video,canvas,.ring,.toast,[contenteditable],.hk-hd')) return true;
    for (let n = el; n && n !== document.body; n = n.parentElement) if (n.scrollWidth > n.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(n).overflowX)) return true;
    return false;
  };
  document.addEventListener('touchstart', e => {
    end(); if (!on || !phone() || e.touches.length !== 1 || busy) return;
    const t = e.touches[0], m = menu.open();
    if (!m && (blocked() || own(e.target))) return;
    s = { x: t.clientX, y: t.clientY, menu: m, dir: 0, d: 0, el: null, at: i };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!s) return;
    if (e.touches.length !== 1) return end();
    const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
    if (!s.dir) {
      if (Math.hypot(dx, dy) < 12) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.6) return end(); // листают вверх-вниз
      s.dir = dx > 0 ? 1 : -1;
      if (!s.menu) {
        if (s.dir > 0 ? i < 1 : i >= stack.length - 1) return end(); // дальше некуда
        s.el = document.createElement('div'); s.el.className = 'navsw ' + (s.dir > 0 ? 'l' : 'r');
        s.el.innerHTML = `<svg viewBox="0 0 24 24"><path d="${s.dir > 0 ? 'M15 18l-6-6 6-6' : 'M9 18l6-6-6-6'}"/></svg>`;
        document.body.append(s.el);
      }
    }
    s.d = dx * s.dir;
    if (s.el) { s.el.style.transform = `translateX(${s.dir * Math.max(0, Math.min(s.d, NEED)) * .85}px)`; s.el.classList.toggle('ok', s.d >= NEED); }
  }, { passive: true });
  document.addEventListener('touchend', () => {
    const g = s; end(); if (!g || !g.dir || g.d < (g.menu ? 50 : NEED)) return;
    if (g.menu) { if (g.dir > 0) menu.close(); return; }
    if (i === g.at && Date.now() - moved > 500) history.go(-g.dir); // системный жест уже перелистнул — второй раз не надо
  });
  document.addEventListener('touchcancel', end);

  return {
    sync, back: () => { if (i > 0) history.back(); },
    // после входа: обновили страницу — остаёмся в том же разделе и не теряем историю
    start(restore) {
      const st = history.state; let old = [];
      try { old = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch (e) {}
      if (st && st.kh && old[st.i]) { stack = old; i = st.i; if (restore) restore(old[i]); }
      stack[i] = view(); history.scrollRestoration = 'manual'; on = true; put('replaceState');
    },
  };
}
