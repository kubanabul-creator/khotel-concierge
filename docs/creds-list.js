// «Список для группы» (вкладка «Сотрудники», видит только владелец): имя, логин и одноразовый пароль тех, кто ещё
// не задал свой. Отправляется одним PDF или текстом. Пароли, которые сотрудники придумали сами, сюда не попадают.
const HOW = ['Откройте ссылку и войдите: логин и пароль — в вашей строке.', 'Придумайте свой пароль: этот сразу перестанет действовать.', 'Добавьте страницу на экран «Домой» и включите уведомления.'];
const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function listText(groups, link) {
  return ['K Hotel — вход в панель для сотрудников', link, '', ...HOW.map((t, i) => `${i + 1}. ${t}`), '',
    'Имя — логин — одноразовый пароль',
    ...groups.flatMap(([g, us]) => ['', g + ':', ...us.map(u => `${u.name} — ${u.login} — ${u.pass}`)])].join('\n');
}

// Один PDF на листах A4. Страницы рисуем на холсте и вкладываем картинками: так кириллица не требует шрифта в файле.
// Ссылка на панель в PDF нажимается.
const PW = 1240, PH = 1754, PAD = 84, PT = 595.28 / PW;
function drawPages(groups, link) {
  const ROW = 50, GH = 46, X = [PAD + 24, 560, 900], END = PH - 90, pages = [];
  let x, y, area;
  const F = (w, s) => { x.font = `${w} ${s}px -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif`; };
  const put = (t, px, py, max, w, s, color) => { x.fillStyle = color; do F(w, s--); while (x.measureText(t).width > max && s > 11); x.fillText(t, px, py); return x.measureText(t).width; };
  const page = () => {
    const c = document.createElement('canvas'); c.width = PW * 2; c.height = PH * 2; x = c.getContext('2d'); x.scale(2, 2);
    x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH); pages.push(c); y = 80;
    if (pages.length === 1) {
      put('K Hotel — вход для сотрудников', PAD, 104, PW - 2 * PAD, 700, 42, '#000');
      const w = put(link, PAD, 162, PW - 2 * PAD, 500, 25, '#0a66d6'); x.fillRect(PAD, 177, w, 1.5); area = [PAD, 142, w, 40];
      HOW.forEach((t, i) => put(`${i + 1}. ${t}`, PAD, 216 + i * 34, PW - 2 * PAD, 400, 22, '#3c3c43'));
      y = 330;
    }
    ['Имя', 'Логин', 'Одноразовый пароль'].forEach((t, i) => put(t, X[i], y, (X[i + 1] || PW - PAD) - X[i] - 12, 600, 20, '#6c6c70'));
    y += 20;
  };
  const head = t => { x.fillStyle = '#f2f2f7'; x.beginPath(); x.roundRect(PAD, y + 6, PW - 2 * PAD, GH - 10, 8); x.fill(); put(t, X[0], y + 6 + (GH - 10) / 2, 900, 600, 20, '#3c3c43'); y += GH; };
  page();
  for (const [g, us] of groups) {
    if (y + GH + ROW > END) page();
    head(g);
    us.forEach((u, i) => {
      if (y + ROW > END) { page(); head(g + ' (продолжение)'); } else if (i) { x.fillStyle = '#d8d8dc'; x.fillRect(X[0], y, PW - PAD - X[0], 1); }
      const m = y + ROW / 2;
      put(u.name, X[0], m, X[1] - X[0] - 20, 500, 24, '#000');
      put(u.login, X[1], m, X[2] - X[1] - 20, 400, 24, '#000');
      put(u.pass, X[2], m, PW - PAD - X[2] - 10, 700, 26, '#000');
      y += ROW;
    });
  }
  return { pages, area };
}
export async function listPdf(groups, link) {
  const { pages, area } = drawPages(groups, link), enc = new TextEncoder(), out = [], at = [];
  let len = 0;
  const add = d => { const u = typeof d === 'string' ? enc.encode(d) : d; out.push(u); len += u.length; };
  const obj = (n, ...body) => { at[n] = len; add(`${n} 0 obj\n`); body.forEach(add); add('\nendobj\n'); };
  const stream = (dict, d) => [`<< ${dict} /Length ${d.length} >>\nstream\n`, d, '\nendstream'];
  const H = PH * PT, W = PW * PT, f = v => v.toFixed(2), [ax, ay, aw, ah] = area;
  add('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Type /Annot /Subtype /Link /Border [0 0 0] /Rect [${f(ax * PT)} ${f(H - (ay + ah) * PT)} ${f((ax + aw) * PT)} ${f(H - ay * PT)}] /A << /S /URI /URI (${encodeURI(link).replace(/[()\\]/g, '\\$&')}) >> >>`);
  for (const [i, c] of pages.entries()) {
    const n = 4 + i * 3, jpg = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/jpeg', .9))).arrayBuffer());
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(W)} ${f(H)}] /Resources << /XObject << /I ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R${i ? '' : ' /Annots [3 0 R]'} >>`);
    obj(n + 1, ...stream('', enc.encode(`q ${f(W)} 0 0 ${f(H)} 0 0 cm /I Do Q`)));
    obj(n + 2, ...stream(`/Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, jpg));
  }
  const start = len;
  add(`xref\n0 ${at.length}\n0000000000 65535 f \n` + at.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + `trailer\n<< /Size ${at.length} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(out, { type: 'application/pdf' });
}

// load() → сотрудники с одноразовым паролем [{ name, login, group, pass }] (pass пустой — посмотреть нельзя) или null, если пароли
// не загрузились; issue(u) выдаёт новый одноразовый и возвращает его; copy(text) → удалось ли
export async function openCredsList({ load, issue, copy, link }) {
  const d = document.createElement('dialog'); d.className = 'creds clist';
  const shut = () => { d.close(); d.remove(); };
  let people = [], pdf = null, text = '';
  const draw = async (note = '') => {
    const known = people.filter(u => u.pass), miss = people.filter(u => !u.pass), by = us => { const m = new Map(); us.forEach(u => m.set(u.group, [...(m.get(u.group) || []), u])); return [...m]; };
    text = listText(by(known), link); pdf = null;
    d.innerHTML = `<h3>Список для группы</h3>${people.length ? `<p>Ещё не задали свой пароль: ${people.length}. Кто войдёт и задаст свой, из списка пропадёт.</p>
      <div class="clbox"><table><thead><tr><th>Имя</th><th>Логин</th><th>Одноразовый пароль</th></tr></thead><tbody>${by(people).map(([g, us]) => `<tr class="clg"><td colspan="3">${escH(g)}</td></tr>` + us.map(u => `<tr><td>${escH(u.name)}</td><td>${escH(u.login)}</td><td class="clp">${u.pass ? escH(u.pass) : '<span class="none">нужен новый</span>'}</td></tr>`).join('')).join('')}</tbody></table></div>
      ${miss.length ? `<p class="clmiss">Без пароля: ${miss.length}. Прежний одноразовый посмотреть нельзя, поэтому в отправку они не попадут, пока вы не выдадите новый.</p><button class="btn ghost" data-c="issue">Выдать новые: ${miss.length}</button>` : ''}
      <p>В группе каждый увидит и чужие строки, и до первого входа по ним может войти другой. Попросите всех войти сразу, а потом удалите сообщение.</p>` : '<p>Все сотрудники уже задали свои пароли: отправлять нечего.</p>'}
      <p class="perr" role="status">${escH(note)}</p>
      <div class="ubtns">${known.length ? '<button class="btn" data-c="pdf" disabled>Отправить PDF</button> <button class="btn ghost" data-c="copy">Скопировать текстом</button> ' : ''}<button class="btn ghost" data-c="close">Закрыть</button></div>`;
    if (!known.length) return;
    // готовим заранее: iPhone открывает «Поделиться» только сразу по нажатию
    try { pdf = new File([await listPdf(by(known), link)], 'K-Hotel-vhod-dlya-sotrudnikov.pdf', { type: 'application/pdf' }); }
    catch (x) { console.error('pdf', x); const p = d.querySelector('.perr'); if (p) p.textContent = 'PDF не собрался. Скопируйте список текстом.'; return; }
    const b = d.querySelector('[data-c=pdf]'); if (b) b.disabled = false;
  };
  d.onclose = () => d.remove();
  d.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const c = b.dataset.c, err = d.querySelector('.perr');
    if (c === 'close') return shut();
    if (c === 'copy') { b.textContent = await copy(text) ? 'Скопировано ✓' : 'Не скопировалось'; return; }
    if (c === 'pdf') {
      if (navigator.canShare && navigator.canShare({ files: [pdf] })) {
        try { await navigator.share({ files: [pdf] }); return; } catch (x) { if (x.name === 'AbortError') return; }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(pdf); a.download = pdf.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      err.textContent = 'PDF сохранён в загрузки: прикрепите его в группу.'; return;
    }
    if (c === 'issue') {
      d.querySelectorAll('button').forEach(z => { z.disabled = true; });
      const bad = [], miss = people.filter(u => !u.pass);
      for (const [i, u] of miss.entries()) { b.textContent = `Выдаём ${i + 1} из ${miss.length}…`; try { u.pass = await issue(u); } catch (x) { bad.push(`${u.name}: ${x.message}`); } }
      draw(bad.length ? 'Не выдан — ' + bad.join('; ') : '');
    }
  };
  d.innerHTML = '<h3>Список для группы</h3><p>Загружаем…</p>'; document.body.append(d); d.showModal();
  const got = await load();
  if (!got) { d.innerHTML = '<h3>Список для группы</h3><p>Пароли не загрузились. Закройте окно и попробуйте ещё раз.</p><div class="ubtns"><button class="btn ghost" data-c="close">Закрыть</button></div>'; return; }
  people = got; await draw();
}
