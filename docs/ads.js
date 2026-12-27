// Верх окна меню гостя: «Поездки и досуг» и реклама. Реклама показывается только там (кнопка с плитками внизу), строкой,
// и закрывается вместе с ним. В переписке её нет: гости путали её с сообщениями (решение владельца 27.12.2026).
// Сейчас это Dingo — свой сервис владельца. Правила: всегда подписана «Реклама»; никаких всплывающих окон. Выключить целиком: ON = false.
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
  .adrow:active{background:rgba(214,222,246,.8)}
  .adrow{display:flex;align-items:center;gap:12px;min-height:64px;padding:9px 12px}
  .adrow .t{flex:1;min-width:0}.adrow b{display:block;font-size:16px;font-weight:700;line-height:1.25}
  .adrow small{display:block;font-size:13.5px;color:#565e7c;line-height:1.35}
  .adrow svg.c{flex:none;width:17px;height:17px;color:#7b819b}
  /* кнопки отеля — у нижней панели, ближе к пальцу */
  main.home .tiles{margin-top:auto}
  main.home .hello{padding:6px 8px 4px}main.home .hello b{margin:0}
  @media(max-height:700px),(max-width:380px){main.home .hello b{font-size:18px}}
  /* кыргызские подписи длиннее: уступаем им место, чтобы приветствие не уходило под шапку */
  @media(max-height:789px){html[lang=ky] main.home .hello{display:none}}
  .adhero{flex:none;height:178px;border-radius:22px;background:url(ad-dingo.jpg) 50% 60%/cover}
  .adbar{display:flex;align-items:center;justify-content:space-between}.adbar img{height:30px;display:block}.adbar span{font-size:13px;font-weight:700;color:#565e7c}
  .adlist{flex:none;border-radius:22px;overflow:hidden;background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.9)}
  .adrow{color:var(--ink);text-decoration:none;position:relative}
  .adrow+.adrow::before{content:'';position:absolute;left:66px;right:0;top:0;height:1px;transform:scaleY(.5);background:rgba(60,60,90,.35)}
  .adrow .e{flex:none;display:grid;place-items:center;width:42px;height:42px;color:#27304f}.adrow .e svg{width:27px;height:27px;stroke-width:1.7}
  button.adrow{width:100%;border:0;background:none;font:inherit;text-align:left;cursor:pointer;position:relative}
  .adrow+button.adrow::before{content:'';position:absolute;left:66px;right:0;top:0;height:1px;transform:scaleY(.5);background:rgba(60,60,90,.35)}
  .adrow .th{flex:none;width:42px;height:42px;border-radius:13px;background:url(ad-dingo.jpg) 82% 60%/200px}
  @media(max-width:360px){.trips .adrow{gap:9px;padding:9px 10px}.trips .adrow+.adrow::before{left:60px}}
  .sheet a.adgo{display:flex;align-items:center;justify-content:center;text-decoration:none;text-align:center}
  </style>`);

  function hit(ev) {
    if (!room || !token || room === 'TEST') return;
    try { fetch(HIT, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ room, token, ad: 'dingo', ev, lang: ui }) }).catch(() => {}); } catch (e) {}
  }
  // показ считаем один раз за открытие страницы: меню открывают по многу раз
  let seen = false;
  // Верх окна меню (index.html, кнопка меню): «Поездки и досуг» и под ним одна строка рекламы Dingo
  const P = {
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z"/>', mount: '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
    plane: '<path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>', snow: '<path d="M12 2v20M2 12h20M4.93 4.93l14.14 14.14M19.07 4.93 4.93 19.07"/>',
  };
  const sv = k => P[k] ? `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${P[k]}</svg>` : ic(k);
  const TR = {
    ru: { t: 'Поездки и досуг', s: 'Аэропорт, экскурсии, горы, массаж', n: 'Цену и время подтвердит ресепшн в чате.', ask: v => `Хочу заказать: ${v}. Пусть ресепшн подтвердит цену и время.`,
      it: { air: ['Трансфер в аэропорт', 'Водитель встретит у входа'], ala: ['Ала-Арча', 'Горный парк, около 6 часов'], bur: ['Башня Бурана', 'Древний город, полдня'], iss: ['Иссык-Куль', 'Озеро, на весь день'], ski: ['Горы зимой', 'Дорога, прокат лыж, инструктор'], car: ['Машина напрокат', 'Подадут к отелю'], spa: ['Массаж и баня', 'В городе, с дорогой'] } },
    ky: { t: 'Саякат жана эс алуу', s: 'Аэропорт, экскурсиялар, тоолор, массаж', n: 'Баасын жана убактысын ресепшн чатта ырастайт.', ask: v => `Буйрутма бергим келет: ${v}. Баасын жана убактысын ресепшн ырастасын.`,
      it: { air: ['Аэропортко жеткирүү', 'Айдоочу эшиктен тосуп алат'], ala: ['Ала-Арча', 'Тоо паркы, болжол менен 6 саат'], bur: ['Бурана мунарасы', 'Байыркы шаар, жарым күн'], iss: ['Ысык-Көл', 'Көлгө, күнү бою'], ski: ['Кышкы тоолор', 'Жол, лыжа ижарасы, инструктор'], car: ['Унаа ижарасы', 'Мейманканага алып келишет'], spa: ['Массаж жана мончо', 'Шаарда, жолу менен'] } },
    en: { t: 'Trips and leisure', s: 'Airport, tours, mountains, massage', n: 'Reception will confirm the price and time in the chat.', ask: v => `I would like to book: ${v}. Please ask reception to confirm the price and time.`,
      it: { air: ['Airport transfer', 'The driver meets you at the door'], ala: ['Ala-Archa', 'Mountain park, about 6 hours'], bur: ['Burana Tower', 'Ancient city, half a day'], iss: ['Issyk-Kul', 'The lake, full day'], ski: ['Winter mountains', 'Transport, ski rental, instructor'], car: ['Car rental', 'Delivered to the hotel'], spa: ['Massage and sauna', 'In town, ride included'] } },
    zh: { t: '出行与休闲', s: '机场、游览、山区、按摩', n: '价格和时间由前台在聊天中确认。', ask: v => `我想预订：${v}。请前台确认价格和时间。`,
      it: { air: ['机场接送', '司机在门口接您'], ala: ['阿拉阿尔恰', '山地公园，约6小时'], bur: ['布拉纳塔', '古城，半天'], iss: ['伊塞克湖', '湖区一整天'], ski: ['冬季山区', '交通、租雪具、教练'], car: ['租车', '送车到酒店'], spa: ['按摩和桑拿', '市内，含接送'] } },
    tr: { t: 'Gezi ve eğlence', s: 'Havalimanı, turlar, dağlar, masaj', n: 'Fiyatı ve saati resepsiyon sohbette onaylar.', ask: v => `Rezervasyon yapmak istiyorum: ${v}. Fiyatı ve saati resepsiyon onaylasın.`,
      it: { air: ['Havalimanı transferi', 'Sürücü kapıda karşılar'], ala: ['Ala Arça', 'Dağ parkı, yaklaşık 6 saat'], bur: ['Burana Kulesi', 'Antik şehir, yarım gün'], iss: ['Issık Göl', 'Göl, tam gün'], ski: ['Kış dağları', 'Ulaşım, kayak kiralama, eğitmen'], car: ['Araç kiralama', 'Otele teslim'], spa: ['Masaj ve sauna', 'Şehirde, ulaşım dahil'] } },
  };
  const IC = { air: ['plane', 'cyan'], ala: ['mount', 'green'], bur: ['mount', 'brown'], iss: ['mount', 'blue'], ski: ['snow', 'blue'], car: ['key', 'slate'], spa: ['sparkles', 'pink'] };
  const tr = () => TR[ui] || TR.en;
  window.adMenu = () => {
    if (!ON || !room || !token) return '';
    const l = tr();
    if (!seen) { seen = true; hit('view'); }
    const second = `<button class="adrow" data-ad="open"><span class="th"></span><span class="t"><small>${x().ad} · Dingo</small><b>${title()}</b></span>${chev}</button>`;
    return `<div class="adlist trips"><button class="adrow" data-trips><span class="e green">${sv('compass')}</span><span class="t"><b>${l.t}</b><small>${l.s}</small></span>${chev}</button>${second}</div>`;
  };
  function openTrips() {
    const l = tr(); pk = { kind: 'trips' };
    sheet(l.t, `<div class="adlist">${Object.keys(IC).map(k => `<button class="adrow" data-trip="${k}"><span class="e ${IC[k][1]}">${sv(IC[k][0])}</span><span class="t"><b>${l.it[k][0]}</b><small>${l.it[k][1]}</small></span>${chev}</button>`).join('')}</div><p class="sub">${l.n}</p>`, false);
  }
  // выбранная поездка уходит на ресепшн обычной просьбой с плитки: цену и время согласуют там
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-trips],[data-trip]'); if (!b) return;
    if (b.hasAttribute('data-trips')) { openTrips(); return; }
    const k = b.dataset.trip, l = tr(); closeSheet(); send(l.ask(l.it[k][0]), { tile: true });
  });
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
