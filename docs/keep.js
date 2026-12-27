// Место на экране не сбивается, когда список перерисовали или над ним что-то выросло (Safari сам за этим не следит).
// Перед перерисовкой запоминаем, где стоит карточка под рукой, после — подкручиваем страницу так, чтобы она стояла там же.
const TOP = 90; // высота шапки и полосы «Не принято»: карточка под ними не видна
let px = -1, py = -1;
const at = e => { px = e.clientX; py = e.clientY; };
addEventListener('pointermove', at, { passive: true }); addEventListener('pointerdown', at, { passive: true });

const keyOf = e => e.dataset.id ? 'i' + e.dataset.id : e.dataset.arow ? 'a' + e.dataset.arow : '';
const colOf = e => e.closest('.col')?.dataset.s || '';
// видимые карточки: ключ, верх, колонка (доска из трёх колонок прокручивается вместе, а растёт каждая сама)
export const seen = (box, sel) => [...box.querySelectorAll(sel)].map(e => ({ e, k: keyOf(e), r: e.getBoundingClientRect(), c: colOf(e) }))
  .filter(x => x.k && x.r.height && x.r.bottom > TOP && x.r.top < innerHeight).map(({ e, k, r, c }) => ({ e, k, y: r.top, c }));

export function settle(box, sel, was, hand = null) {
  if (!was.length) return 0;
  const now = new Map([...box.querySelectorAll(sel)].map(e => [keyOf(e) + '|' + colOf(e), e]));
  const shift = x => { const e = now.get(x.k + '|' + x.c), r = e && e.getBoundingClientRect(); return r && r.height ? r.top - x.y : null; };
  let d = null;
  if (hand) for (const x of [hand, ...was.filter(y => y.c === hand.c)]) if ((d = shift(x)) != null) break;
  // рука не на доске: у каждой колонки свой сдвиг, берём средний по порядку — двигаем как можно меньше
  if (d == null) {
    const by = new Map(); for (const x of was) if (!by.has(x.c)) { const v = shift(x); if (v != null) by.set(x.c, v); }
    const l = [...by.values()].sort((a, b) => a - b); d = l.length ? l[Math.floor((l.length - 1) / 2)] : 0;
  }
  if (Math.abs(d) > 1) scrollBy({ top: d, behavior: 'instant' });
  return d;
}

export function keepPlace(box, sel, redraw) {
  // список не на экране или стоим в самом верху (там новое и должно быть видно) — просто перерисовываем
  if (!box || !box.offsetParent || scrollY < 40) return redraw();
  const was = seen(box, sel), el = px < 0 ? null : document.elementFromPoint(px, py), inside = el && box.contains(el);
  const card = inside ? el.closest(sel) : null, col = inside ? el.closest('.col') : null;
  const hand = was.find(x => x.e === card) || (col && was.find(x => x.c === col.dataset.s)) || null;
  redraw();
  settle(box, sel, was, hand);
}

// Доска на компьютере: каждая колонка (.colb) прокручивается сама и сама держит место
export function keepCols(box, sel, redraw) {
  if (!box || !box.offsetParent) return redraw();
  const el = px < 0 ? null : document.elementFromPoint(px, py), card = el && box.contains(el) ? el.closest(sel) : null;
  const was = [...box.querySelectorAll('.colb')].map(b => {
    const r = b.getBoundingClientRect(), l = [...b.querySelectorAll(sel)].map(e => ({ e, k: keyOf(e), r: e.getBoundingClientRect() })).filter(x => x.r.bottom > r.top && x.r.top < r.bottom);
    return { c: colOf(b), st: b.scrollTop, l: (card && b.contains(card) ? [...l.filter(x => x.e === card), ...l] : l).map(x => ({ k: x.k, y: x.r.top - r.top })) };
  });
  redraw();
  for (const w of was) {
    const b = [...box.querySelectorAll('.colb')].find(x => colOf(x) === w.c); if (!b) continue;
    if (w.st < 10) continue; // колонка стояла в начале: новое сверху должно быть видно
    b.scrollTop = w.st;
    const now = new Map([...b.querySelectorAll(sel)].map(e => [keyOf(e), e])), a = w.l.find(x => now.has(x.k));
    if (a) b.scrollTop += now.get(a.k).getBoundingClientRect().top - b.getBoundingClientRect().top - a.y;
  }
}
