// Объёмные кнопки «Тень и блик» (выбор владельца 19.12.2026, по образцу Shopify Polaris):
// градиент, светлый блик по верхнему краю, тень снизу. При нажатии кнопка опускается
// (у гостя на 2 px, в панели персонала на 1 px), тень исчезает, внутри появляется затемнение.
// Окна снизу выезжают с пружинкой, экран позади отступает вглубь, как на iPhone.
// Подключается одной строкой перед </head>; стили страниц не меняет, только дополняет.
(() => {
  const staff = /staff/.test(location.pathname);
  // яркие кнопки со сплошной заливкой
  const P = [
    '.bigbtn:not(.ghost)', '.round:not(.ghost)', '.scanbtn', '.cbtns .yes', '.install button', '.pushcta button',
    '.wifi .row button', '.cafe .stp button.add', '.btn:not(.ghost)', '.cr-send', '.svci button', '#send',
  ].join(',');
  // кнопки, у которых своя градиентная заливка: только блик, тень и нажатие
  const G = ['.bigmic', '.cafe .cartbtn'].join(',');
  // белые и светлые кнопки, плитки, карточки-кнопки
  // (.cf-tile в меню кафе не трогаем: у неё своя заливка цветом раздела при наведении)
  const W = [
    '.tile', '.round.ghost', '.cbtns .no', '.opts button', '.qr2 button', '.rate button', '.langgrid button',
    '.btn.ghost', '.hk-tile', '.chat-fab', '.cafe .stp button:not(.add)', '.cf-pillbtn',
    '.menu-btn', '.chat-top', '.qchips button', '.hk-cat button', '.cafe .xbtn', '.hk-x',
  ].join(',');
  // «ползунки» переключателей (языки, вкладки-сегменты)
  const S = ['.langs button.on', '.devsw button.on', '.seg button.on'].join(',');
  // строки списков и карточки-сообщения: без рельефа, но нажатие чувствуется
  const Q = ['.cl-r', '.lastmsg', '.tk', '.tabs button'].join(',');
  // круглые кнопки-иконки
  const I = ['.cw-b', '.cr-ai', '.cr-ib', '.vclose', '.svc-row button'].join(',');
  const on = s => s.split(',').map(x => `:root ${x}:is(:active,.is-p):not(:disabled)`).join(',');
  const r = s => s.split(',').map(x => ':root ' + x).join(',');

  const css = `
:root{--pd:${staff ? '1px' : '2px'}}
${r(P)},${r(G)},${r(W)},${r(S)},:root .tabs button,:root .langs button,:root .devsw button,:root .seg button,:root .bigbtn.ghost{transition:transform .09s ease,box-shadow .09s ease,filter .15s ease}
${r(P)}{background-image:linear-gradient(rgba(255,255,255,.22),rgba(255,255,255,0) 55%,rgba(0,0,0,.08));box-shadow:inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(0,0,40,.18),0 1px 1px rgba(0,0,40,.22),0 4px 12px rgba(21,40,120,.22)}
${on(P)}{transform:translateY(var(--pd));background-image:linear-gradient(rgba(0,0,0,.12),rgba(0,0,0,.02));box-shadow:inset 0 2px 5px rgba(0,0,40,.35)}
${r(G)}{box-shadow:inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(0,0,40,.2),0 1px 1px rgba(0,0,40,.22),0 6px 16px rgba(51,96,242,.3)}
:root .bigmic.rec{box-shadow:inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(60,0,0,.2),0 1px 1px rgba(60,0,0,.22),0 6px 16px rgba(229,72,77,.32)}
${on(G)}{transform:translateY(var(--pd));filter:brightness(.93);box-shadow:inset 0 2px 6px rgba(0,0,40,.38)}
${r(W)}{background-image:linear-gradient(rgba(255,255,255,.75),rgba(255,255,255,0) 60%,rgba(21,27,52,.035));box-shadow:inset 0 1px 0 #fff,inset 0 -1px 0 rgba(21,27,52,.05),0 1px 0 rgba(21,27,52,.12),0 3px 7px rgba(21,27,52,.08)}
${on(W)}{transform:translateY(var(--pd));background-image:linear-gradient(rgba(21,27,52,.05),rgba(21,27,52,.01));box-shadow:inset 0 2px 4px rgba(21,27,52,.14)}
:root .tile .e{box-shadow:inset 0 1px 0 rgba(255,255,255,.45),inset 0 -1px 0 rgba(0,0,0,.14),0 1px 2px rgba(20,30,60,.22)}
:root .langs,:root .devsw,:root .seg{box-shadow:inset 0 1px 2px rgba(21,27,52,.1)}
${r(S)}{background-image:linear-gradient(#fff,#f5f7fb);box-shadow:inset 0 1px 0 #fff,0 1px 0 rgba(21,27,52,.1),0 2px 6px rgba(21,27,52,.12)}
:root :is(.langs,.devsw,.seg) button:is(:active,.is-p){transform:scale(.96)}
:root .bigbtn.ghost:is(:active,.is-p){transform:translateY(1px);opacity:.8}
${r(Q)},${r(I)}{transition:transform .12s ease,filter .12s ease,background-color .12s}
${Q.split(',').map(x => `:root ${x}:is(:active,.is-p)`).join(',')}{transform:scale(.985);filter:brightness(.95)}
${I.split(',').map(x => `:root ${x}:is(:active,.is-p)`).join(',')}{transform:scale(.88);filter:brightness(.9)}
@media(hover:hover){${P.split(',').map(x => `:root ${x}:hover:not(:disabled):not(.is-p)`).join(',')},${G.split(',').map(x => `:root ${x}:hover:not(.is-p)`).join(',')}{filter:brightness(1.07) saturate(1.08)}
${W.split(',').map(x => `:root ${x}:hover:not(.is-p)`).join(',')}{box-shadow:inset 0 1px 0 #fff,inset 0 -1px 0 rgba(21,27,52,.05),0 1px 0 rgba(21,27,52,.16),0 5px 12px rgba(21,27,52,.11)}}

/* окна снизу: выезжают с пружинкой, экран позади отступает вглубь */
@keyframes p3up{from{transform:translateY(100%)}}
@keyframes p3fade{from{background-color:rgba(21,27,52,0)}}
@keyframes p3pop{from{transform:scale(.92) translateY(12px);opacity:0}}
:root .sheetbg{animation:p3fade .3s ease}
:root .sheetbg .sheet{animation:p3up .5s cubic-bezier(.2,1.12,.3,1)}
:root body>:is(header,main,footer){transition:transform .45s cubic-bezier(.2,.9,.25,1),filter .45s,border-radius .45s;transform-origin:50% 0}
:root body:has(>.sheetbg:not([style*="none"])) :is(body>header,body>main,body>footer){transform:scale(.95);filter:brightness(.92)}
:root body:has(>.sheetbg:not([style*="none"]))>header{border-radius:18px 18px 0 0}
/* переходы между вкладками и окнами панели */
@keyframes p3tab{from{opacity:0;transform:translateY(10px)}}
@keyframes p3drop{from{opacity:0;transform:translateY(-10px) scale(.98)}}
@keyframes p3right{from{transform:translateX(28%);opacity:.4}}
:root .wrap:not(.hide){animation:p3tab .34s cubic-bezier(.2,.9,.3,1)}
:root .side.open .side-menu{animation:p3drop .28s cubic-bezier(.2,1.1,.3,1);transform-origin:50% 0}
:root .chat-win.open{animation:p3pop .34s cubic-bezier(.2,1.15,.3,1);transform-origin:100% 100%}
:root .chat-win.inroom .chat-room-pane{animation:p3right .32s cubic-bezier(.2,.9,.3,1)}
:root .hk-sheet{animation:p3fade .3s ease}
:root .hk-sheet .hk-card{animation:p3up .5s cubic-bezier(.2,1.12,.3,1)}
:root .cafe.on{animation:p3right .38s cubic-bezier(.2,.9,.3,1)}
:root dialog[open]{animation:p3pop .34s cubic-bezier(.2,1.15,.3,1)}
:root dialog[open]::backdrop{animation:p3fade .3s ease}
@media(prefers-reduced-motion:reduce){:root *{animation:none!important;transition:none!important}:root body>*{transform:none!important}}
`;
  const st = document.createElement('style');
  st.id = 'press3d';
  st.textContent = css;
  document.head.append(st);

  // На iPhone :active срабатывает не всегда, поэтому нажатие отмечаем сами (класс is-p)
  const SEL = 'button,.btn,[role=button]';
  let cur = null;
  const up = () => { if (!cur) return; const b = cur; cur = null; setTimeout(() => b.classList.remove('is-p'), 70); };
  addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest(SEL);
    if (!b || b.disabled) return;
    cur = b; b.classList.add('is-p');
  }, { passive: true, capture: true });
  for (const t of ['pointerup', 'pointercancel', 'dragstart', 'blur']) addEventListener(t, up, { passive: true, capture: true });
  addEventListener('scroll', up, { passive: true, capture: true });
})();
