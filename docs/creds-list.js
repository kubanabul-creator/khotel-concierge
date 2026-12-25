// «Список для группы» (вкладка «Сотрудники», видит только владелец): имя, логин и одноразовый пароль тех, кто ещё
// не задал свой. Отправляется картинкой или текстом. Пароли, которые сотрудники придумали сами, сюда не попадают.
const HOW = ['Откройте ссылку и войдите: логин и пароль — в вашей строке.', 'Придумайте свой пароль: этот сразу перестанет действовать.', 'Добавьте страницу на экран «Домой» и включите уведомления.'];
const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function listText(groups, link) {
  return ['K Hotel — вход в панель для сотрудников', link, '', ...HOW.map((t, i) => `${i + 1}. ${t}`), '',
    'Имя — логин — одноразовый пароль',
    ...groups.flatMap(([g, us]) => ['', g + ':', ...us.map(u => `${u.name} — ${u.login} — ${u.pass}`)])].join('\n');
}

// Картинка 1080 px: в WhatsApp таблица текстом рассыпается, а так столбцы остаются ровными
export function listImage(groups, link) {
  const W = 1080, P = 56, ROW = 72, GH = 64, n = groups.reduce((s, [, us]) => s + us.length, 0), top = 440;
  const c = document.createElement('canvas'); c.width = W; c.height = top + groups.length * GH + n * ROW + P;
  const x = c.getContext('2d'), X = [P + 24, 500, 800], F = (w, s) => { x.font = `${w} ${s}px -apple-system, "SF Pro Text", Helvetica, Arial, sans-serif`; };
  const fit = (t, max, w, s) => { do F(w, s--); while (x.measureText(t).width > max && s > 16); };
  x.textBaseline = 'middle'; x.fillStyle = '#f2f2f7'; x.fillRect(0, 0, W, c.height);
  x.fillStyle = '#000'; F(700, 46); x.fillText('K Hotel — вход для сотрудников', P, 82);
  x.fillStyle = '#0a66d6'; fit(link.replace(/^https?:\/\//, ''), W - 2 * P, 500, 32); x.fillText(link.replace(/^https?:\/\//, ''), P, 146);
  x.fillStyle = '#3c3c43'; HOW.forEach((t, i) => { fit(`${i + 1}. ${t}`, W - 2 * P, 400, 29); x.fillText(`${i + 1}. ${t}`, P, 212 + i * 46); });
  x.fillStyle = '#6c6c70'; F(600, 26); ['Имя', 'Логин', 'Одноразовый пароль'].forEach((t, i) => { if (i === 2) fit(t, W - P - X[2] - 8, 600, 26); x.fillText(t, X[i], 398); });
  let y = top - 14;
  for (const [g, us] of groups) {
    x.fillStyle = '#6c6c70'; F(600, 26); x.fillText(g, P + 24, y + GH / 2 + 6); y += GH;
    x.fillStyle = '#fff'; x.beginPath(); x.roundRect(P, y, W - 2 * P, us.length * ROW, 24); x.fill();
    us.forEach((u, i) => {
      const m = y + ROW / 2;
      if (i) { x.fillStyle = '#d8d8dc'; x.fillRect(P + 24, y, W - 2 * P - 24, 1); }
      x.fillStyle = '#000'; fit(u.name, X[1] - X[0] - 20, 500, 31); x.fillText(u.name, X[0], m);
      fit(u.login, X[2] - X[1] - 20, 400, 31); x.fillText(u.login, X[1], m);
      fit(u.pass, W - P - X[2] - 16, 700, 34); x.fillText(u.pass, X[2], m);
      y += ROW;
    });
  }
  return new Promise(r => c.toBlob(r, 'image/png'));
}

// load() → сотрудники с одноразовым паролем [{ name, login, group, pass }] (pass пустой — посмотреть нельзя) или null, если пароли
// не загрузились; issue(u) выдаёт новый одноразовый и возвращает его; copy(text) → удалось ли
export async function openCredsList({ load, issue, copy, link }) {
  const d = document.createElement('dialog'); d.className = 'creds clist';
  const shut = () => { d.close(); d.remove(); };
  let people = [], img = null, text = '';
  const draw = async (note = '') => {
    const known = people.filter(u => u.pass), miss = people.filter(u => !u.pass), by = us => { const m = new Map(); us.forEach(u => m.set(u.group, [...(m.get(u.group) || []), u])); return [...m]; };
    text = listText(by(known), link); img = null;
    d.innerHTML = `<h3>Список для группы</h3>${people.length ? `<p>Ещё не задали свой пароль: ${people.length}. Кто войдёт и задаст свой, из списка пропадёт.</p>
      <div class="clbox"><table><thead><tr><th>Имя</th><th>Логин</th><th>Одноразовый пароль</th></tr></thead><tbody>${by(people).map(([g, us]) => `<tr class="clg"><td colspan="3">${escH(g)}</td></tr>` + us.map(u => `<tr><td>${escH(u.name)}</td><td>${escH(u.login)}</td><td class="clp">${u.pass ? escH(u.pass) : '<span class="none">нужен новый</span>'}</td></tr>`).join('')).join('')}</tbody></table></div>
      ${miss.length ? `<p class="clmiss">Без пароля: ${miss.length}. Прежний одноразовый посмотреть нельзя, поэтому в отправку они не попадут, пока вы не выдадите новый.</p><button class="btn ghost" data-c="issue">Выдать новые: ${miss.length}</button>` : ''}
      <p>В группе каждый увидит и чужие строки, и до первого входа по ним может войти другой. Попросите всех войти сразу, а потом удалите сообщение.</p>` : '<p>Все сотрудники уже задали свои пароли: отправлять нечего.</p>'}
      <p class="perr" role="status">${escH(note)}</p>
      <div class="ubtns">${known.length ? '<button class="btn" data-c="img" disabled>Отправить картинкой</button> <button class="btn ghost" data-c="copy">Скопировать текстом</button> ' : ''}<button class="btn ghost" data-c="close">Закрыть</button></div>`;
    if (!known.length) return;
    // готовим заранее: iPhone открывает «Поделиться» только сразу по нажатию
    const blob = await listImage(by(known), link); img = blob && new File([blob], 'k-hotel-vhod.png', { type: 'image/png' });
    const b = d.querySelector('[data-c=img]'); if (b && img) b.disabled = false;
  };
  d.onclose = () => d.remove();
  d.onclick = async e => {
    const b = e.target.closest('button'); if (!b) return;
    const c = b.dataset.c, err = d.querySelector('.perr');
    if (c === 'close') return shut();
    if (c === 'copy') { b.textContent = await copy(text) ? 'Скопировано ✓' : 'Не скопировалось'; return; }
    if (c === 'img') {
      // ссылка на картинке не нажимается: кладём её в буфер, чтобы вставить следом
      let linked = false; if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => { linked = true; }, () => {});
      const tail = () => linked ? ' Ссылка скопирована: вставьте её следующим сообщением.' : '';
      if (navigator.canShare && navigator.canShare({ files: [img] })) {
        try { await navigator.share({ files: [img] }); err.textContent = 'Картинка передана.' + tail(); return; } catch (x) { if (x.name === 'AbortError') return; }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(img); a.download = img.name; a.click(); await new Promise(r => setTimeout(r, 200)); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      err.textContent = 'Картинка сохранена в загрузки: прикрепите её в группу.' + tail(); return;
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
