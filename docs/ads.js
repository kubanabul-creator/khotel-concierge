// Реклама на главном экране гостя: закреплена под шапкой и видна всегда, раскрыта, пока гость не начал писать, потом узкая полоса (решение владельца 27.12.2026).
// Сейчас это Dingo — свой сервис владельца. Правила: всегда подписана «Реклама»; никаких всплывающих окон;
// пока открыта клавиатура на невысоком экране, полоса прячется, чтобы было видно переписку. Выключить целиком: ON = false.
// Счётчик (функция ads) считает только показы и нажатия по дням и языкам: ни номера, ни гостя в нём нет.
(() => {
  const ON = true;
  const HIT = 'https://drbgghnbymqosxeijxhh.supabase.co/functions/v1/ads';
  // после новогодних праздников (по Бишкеку) карточка сама меняется на обычную
  const holiday = () => Date.now() < Date.parse('2027-01-08T00:00:00+06:00');
  const X = {
    ru: { ad: 'Реклама', h: 'Дом в горах на праздники', g: 'Дом для отдыха в горах', s: 'У склона или с сауной, по всему Кыргызстану', p: 'Жильё для отдыха по всему Кыргызстану: дома, коттеджи и номера.', k: 'Каракол', ks: 'Зимой катаются на лыжах', i: 'Север Иссык-Куля', is: 'Чолпон-Ата и соседние сёла', bh: 'Новогодняя подборка', bg: 'Смотреть на dingo.kg', n: 'Откроется сайт dingo.kg. Бронирование и оплата там, не в отеле.' },
    ky: { ad: 'Жарнама', h: 'Майрамга тоодогу үй', g: 'Тоодо эс алуу үчүн үй', s: 'Лыжа жолуна жакын же сауналуу, бүт Кыргызстан боюнча', p: 'Бүт Кыргызстан боюнча эс алуу үчүн турак жай: үйлөр, коттеждер жана бөлмөлөр.', k: 'Каракол', ks: 'Кышында лыжа тебишет', i: 'Ысык-Көлдүн түндүгү', is: 'Чолпон-Ата жана жанындагы айылдар', bh: 'Жаңы жылдык тандоо', bg: 'dingo.kg сайтынан көрүү', n: 'dingo.kg сайты ачылат. Брондоо жана төлөм ошол жакта, мейманканада эмес.' },
    en: { ad: 'Ad', h: 'A mountain house for the holidays', g: 'A holiday home in the mountains', s: 'By the slopes or with a sauna, all over Kyrgyzstan', p: 'Places to stay all over Kyrgyzstan: houses, cottages and rooms.', k: 'Karakol', ks: 'Skiing in winter', i: 'North shore of Issyk-Kul', is: 'Cholpon-Ata and nearby villages', bh: 'New Year collection', bg: 'See on dingo.kg', n: 'Opens dingo.kg. You book and pay there, not at the hotel.' },
    zh: { ad: '广告', h: '假日山间小屋', g: '山间度假小屋', s: '靠近雪道或带桑拿，遍布吉尔吉斯斯坦', p: '吉尔吉斯斯坦各地的度假住宿：独栋房屋、小别墅和客房。', k: '卡拉科尔', ks: '冬季可滑雪', i: '伊塞克湖北岸', is: '乔蓬阿塔及附近村庄', bh: '新年精选', bg: '前往 dingo.kg', n: '将打开 dingo.kg 网站。请在该网站预订和付款，与酒店无关。' },
    tr: { ad: 'Reklam', h: 'Yılbaşı için dağ evi', g: 'Dağda tatil evi', s: 'Pist yakınında veya saunalı, tüm Kırgızistan’da', p: 'Tüm Kırgızistan’da tatil konaklaması: evler, kır evleri ve odalar.', k: 'Karakol', ks: 'Kışın kayak yapılır', i: 'Issık Göl’ün kuzeyi', is: 'Çolpon-Ata ve yakın köyler', bh: 'Yılbaşı seçkisi', bg: 'dingo.kg’de gör', n: 'dingo.kg açılır (İngilizce). Rezervasyon ve ödeme orada yapılır, otelde değil.' },
  };
  const SITE = { ru: 'ru', ky: 'ky', en: 'en', zh: 'zh-CN', tr: 'en' };
  const x = () => X[ui] || X.en, title = () => holiday() ? x().h : x().g;
  const url = p => `https://dingo.kg/${SITE[ui] || 'en'}/${p}`;
  const chev = '<svg class="ico c" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>';
  const mount = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>';

  document.head.insertAdjacentHTML('beforeend', `<style>
  .adpin{flex:none;position:relative;z-index:2;margin:8px 12px 0;border-radius:20px;overflow:hidden;border:1px solid rgba(255,255,255,.8);background:rgba(255,255,255,.82);box-shadow:inset 0 1px 1px #fff,0 6px 18px rgba(31,45,110,.14);transition:transform .45s cubic-bezier(.2,.9,.25,1),filter .45s;transform-origin:50% 0}
  html.glass .adpin{position:absolute;left:12px;right:12px;top:calc(var(--head,70px) + 6px);margin:0;background:linear-gradient(135deg,rgba(255,255,255,.8),rgba(255,255,255,.62));-webkit-backdrop-filter:blur(18px) saturate(180%);backdrop-filter:blur(18px) saturate(180%)}
  body:has(>.sheetbg:not([style*="none"]))>.adpin{transform:scale(.95);filter:brightness(.92)}
  .adcard{display:block;width:100%;padding:0;border:0;background:none;font:inherit;color:var(--ink);text-align:left;cursor:pointer}
  .adcard:active,.adrow:active{background:rgba(214,222,246,.8)}
  .adcard .in{display:flex;align-items:center;gap:10px;min-height:52px;padding:6px 12px 6px 7px}
  .adrow{display:flex;align-items:center;gap:12px;min-height:64px;padding:9px 12px}
  .adcard .th{flex:none;width:40px;height:40px;border-radius:13px;background:url(ad-dingo.jpg) 82% 60%/190px}
  .adcard .big{display:block;background:url(ad-dingo.jpg) 50% 64%/cover}
  .adcard .t,.adrow .t{flex:1;min-width:0}
  .adcard b,.adrow b{display:block;font-size:16px;font-weight:700;line-height:1.25}
  .adcard b{font-size:15px}
  .adcard small,.adrow small{display:block;font-size:13.5px;color:#565e7c;line-height:1.35}
  .adcard small{font-size:12.5px;line-height:1.25}
  .adcard .s{display:none}
  .adcard svg.c,.adrow svg.c{flex:none;width:17px;height:17px;color:#7b819b}
  @media(max-width:400px){html.glass .adpin{left:8px;right:8px}}
  @media(max-width:340px){html.glass .adpin{left:4px;right:4px}}
  @media(max-height:620px){html.kb .adpin{display:none}}
  /* раскрытая карточка с фотографией; на низких экранах главного экрана места под неё нет — там кнопки отеля */
  .adcard .big{height:0;transition:height .28s cubic-bezier(.2,.9,.25,1)}
  .adpin.big .th{display:none}.adpin.big .in{min-height:60px;padding:8px 14px}.adpin.big b{font-size:16px}.adpin.big small{font-size:13.5px;line-height:1.35}
  @media(min-height:560px){.adpin.big:not(.home) .big{height:80px}}
  @media(min-height:730px){.adpin.big .big{height:72px}}
  @media(min-height:790px) and (min-width:380px){.adpin.big .big,.adpin.big:not(.home) .big{height:96px}}
  @media(min-height:880px) and (min-width:380px){.adpin.big .big,.adpin.big:not(.home) .big{height:150px}.adpin.big .s{display:block}}
  @media(max-height:729px){.adpin.big.home .th{display:block}.adpin.big.home .in{min-height:52px;padding:6px 12px 6px 7px}.adpin.big.home b{font-size:15px}.adpin.big.home small{font-size:12.5px;line-height:1.25}}
  /* кнопки отеля — у нижней панели, ближе к пальцу */
  main.home .tiles{margin-top:auto}
  main.home .hello{padding:6px 8px 4px}main.home .hello b{margin:0}
  @media(max-height:700px),(max-width:380px){main.home .hello b{font-size:18px}}
  /* кыргызские подписи длиннее: уступаем им место, чтобы приветствие не уходило под шапку */
  @media(min-height:730px) and (max-height:879px){html[lang=ky] .adpin.big.home .big{height:68px}}
  @media(max-height:789px){html[lang=ky] main.home .hello{display:none}}
  .adhero{flex:none;height:178px;border-radius:22px;background:url(ad-dingo.jpg) 50% 60%/cover}
  .adbar{display:flex;align-items:center;justify-content:space-between}.adbar img{height:30px;display:block}.adbar span{font-size:13px;font-weight:700;color:#565e7c}
  .adlist{flex:none;border-radius:22px;overflow:hidden;background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.9)}
  .adrow{color:var(--ink);text-decoration:none;position:relative}
  .adrow+.adrow::before{content:'';position:absolute;left:66px;right:0;top:0;height:1px;transform:scaleY(.5);background:rgba(60,60,90,.35)}
  .adrow .e{flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:13px;color:#fff}.adrow .e svg{width:22px;height:22px}
  .sheet a.adgo{display:flex;align-items:center;justify-content:center;text-decoration:none;text-align:center}
  </style>`);

  function hit(ev) {
    if (!room || !token || room === 'TEST') return;
    try { fetch(HIT, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room, token, ad: 'dingo', ev, lang: ui }) }).catch(() => {}); } catch (e) {}
  }
  // показ считаем один раз за открытие страницы: главный экран перерисовывается часто
  let seen = false;
  // Раскрыта, пока гость не пишет. Сжимается, когда он поставил курсор в поле или отправил просьбу (текстом, кнопкой, голосом).
  // Убрал клавиатуру, ничего не написав, — раскрывается снова; после отправки остаётся узкой до следующего открытия страницы.
  let pin = null, was = '', sent = false, mine = null, away = 0;
  const field = document.querySelector('#text');
  const size = () => { if (pin) pin.classList.toggle('big', !(sent || (field && (document.activeElement === field || field.value.trim())))); };
  if (field) for (const t of ['focus', 'blur', 'input']) field.addEventListener(t, () => setTimeout(size, t === 'blur' ? 150 : 0));
  // приложение с главного экрана не перезагружается: вернулся через 10 минут и позже — карточка снова раскрыта
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else if (away && Date.now() - away > 600e3) { sent = false; size(); } });
  // home — главный экран без переписки; n — сколько сообщений гостя в переписке
  window.adPin = (home, n) => {
    const head = document.querySelector('body>header');
    if (!ON || !room || !token || !head) return;
    if (!pin) { pin = document.createElement('div'); pin.className = 'adpin'; head.after(pin); }
    if (mine !== null && n > mine) sent = true;
    mine = n;
    pin.classList.toggle('home', !!home); size();
    // страница перерисовывается часто: разметку меняем, только когда сменился язык или текст
    const html = `<button class="adcard" data-ad="open"><span class="big"></span><span class="in"><span class="th"></span><span class="t"><small>${x().ad} · Dingo</small><b>${title()}</b><small class="s">${x().s}</small></span>${chev}</span></button>`;
    if (html !== was) { was = html; pin.innerHTML = html; }
    if (window.glassFit) glassFit(pin);
    if (!seen) { seen = true; hit('view'); }
  };
  const row = (ico, c, b, s, p) => `<a class="adrow" data-ad="go" href="${url(p)}" target="_blank" rel="noopener"><span class="e ${c}">${ico}</span><span class="t"><b>${b}</b><small>${s}</small></span>${chev}</a>`;
  function openAd() {
    const l = x(); pk = { kind: 'ad' };
    sheet(title(), `<div class="adhero"></div><div class="adbar"><img src="ad-dingo-logo.png" alt="Dingo"><span>${l.ad}</span></div>
      <p class="sub" style="font-size:15.5px;color:#3c4463">${l.p}</p>
      <div class="adlist">${row(mount, 'blue', l.k, l.ks, 'destinations/karakol')}${row(ic('droplet'), 'cyan', l.i, l.is, 'destinations/issyk-kul-north')}</div>
      <a class="bigbtn adgo" data-ad="go" href="${url(holiday() ? 'collections/new-year' : 'destinations/karakol')}" target="_blank" rel="noopener">${holiday() ? l.bh : l.bg}</a>
      <p class="sub">${l.n}</p>`, false);
  }
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('[data-ad]'); if (!a) return;
    hit(a.dataset.ad);
    if (a.dataset.ad === 'open') openAd();
  });
})();
