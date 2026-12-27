// Гостевая: сама страница неподвижна, прокручивается только лента переписки (просьба владельца 27.12.2026).
// Стили замка — в index.html (html, body, main); здесь то, чего на iPhone одними стилями не добиться.
(() => {
  // 1) Палец вне прокручиваемой области (шапка, реклама, низ, короткая лента) не должен тянуть страницу целиком.
  const canScroll = el => {
    for (let n = el; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      if (n.matches('input[type=range]')) return true;
      const s = getComputedStyle(n);
      if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 1) return true;
      if (/(auto|scroll)/.test(s.overflowX) && n.scrollWidth > n.clientWidth + 1) return true;
    }
    return false;
  };
  let free = true;
  document.addEventListener('touchstart', e => { free = e.touches.length > 1 || canScroll(e.target); }, { passive: true });
  document.addEventListener('touchmove', e => { if (!free && e.touches.length === 1 && e.cancelable) e.preventDefault(); }, { passive: false });

  // 2) Клавиатура: iPhone не сжимает страницу, а сдвигает её вверх вместе с шапкой.
  // Подгоняем страницу под видимую часть: шапка остаётся сверху, поле ввода — над клавиатурой.
  const vv = window.visualViewport, root = document.documentElement;
  if (!vv) return;
  // Гость читал последнее сообщение — после клавиатуры он видит его же, а не середину переписки.
  const chat = document.querySelector('#chat');
  let atEnd = true;
  if (chat) chat.addEventListener('scroll', () => { if (!moving) atEnd = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 60; }, { passive: true });
  let moving = 0;
  const toEnd = () => { if (chat && atEnd) chat.scrollTop = chat.scrollHeight; };
  const fit = () => {
    const a = document.activeElement, b = document.body;
    const kb = !!a && a.id === 'text' && vv.scale < 1.05 && root.clientHeight - vv.height > 120;
    if (kb !== root.classList.contains('kb')) { clearTimeout(moving); moving = setTimeout(() => { toEnd(); moving = 0; }, 400); }
    root.classList.toggle('kb', !!kb);
    b.style.top = kb ? vv.offsetTop + 'px' : '';
    b.style.bottom = kb ? 'auto' : '';
    b.style.height = kb ? vv.height + 'px' : '';
    if (moving) toEnd();
  };
  // Обычное касание поля заставляет iPhone подвинуть страницу к полю, и шапка на миг подпрыгивает.
  // Ставим курсор сами, без сдвига; если поле уже активно, не вмешиваемся: там касание двигает курсор.
  const text = document.querySelector('#text');
  let y0 = null;
  if (text) {
    text.addEventListener('touchstart', e => { y0 = e.touches.length === 1 ? e.touches[0].clientY : null; }, { passive: true });
    text.addEventListener('touchend', e => {
      if (y0 === null || document.activeElement === text || Math.abs(e.changedTouches[0].clientY - y0) > 10) return;
      e.preventDefault();
      text.focus({ preventScroll: true });
    });
  }
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  document.addEventListener('focusin', fit);
  document.addEventListener('focusout', () => setTimeout(() => { fit(); if (!root.classList.contains('kb')) scrollTo(0, 0); }, 60));
})();
