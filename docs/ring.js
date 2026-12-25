// «Входящий звонок» в панели персонала: новая заявка звонит, пока её не примут.
// Обычная звонит до минуты, срочная — до 30 минут; кому и какая звонит, решает панель (opt.list).
// Звук рисуем сами (WebAudio), без файлов: мелодия зациклена и играет, даже если вкладка в фоне.
(() => {
  const css = `
  .ring{position:fixed;inset:0;z-index:95;border:0;margin:0;padding:calc(env(safe-area-inset-top) + 64px) 24px calc(env(safe-area-inset-bottom) + 44px);display:flex;flex-direction:column;align-items:center;text-align:center;color:#fff;background:linear-gradient(180deg,#24407f,#101a38 70%);animation:ringin .28s cubic-bezier(.2,.9,.3,1)}
  .ring.urg{background:linear-gradient(180deg,#9c1f2b,#2b0b12 72%)}
  @keyframes ringin{from{transform:scale(1.04)}}
  .ring .rk{font-size:17px;opacity:.85}
  .ring .rr{font-size:46px;font-weight:700;line-height:1.1;letter-spacing:-.5px;margin:8px 0 14px}
  .ring .rt{font-size:21px;line-height:1.35;max-width:min(22em,100%);flex-shrink:0;white-space:normal;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:6;-webkit-box-orient:vertical;overflow:hidden}
  .ring .rm{font-size:15px;opacity:.75;margin-top:10px}
  .ring .rs{margin-top:14px;font-size:15px;font-weight:600;padding:9px 14px;border-radius:12px;background:rgba(255,255,255,.18)}
  .ring .rs:empty{display:none}
  .ring .rb{margin-top:auto;width:100%;max-width:340px;display:flex;justify-content:space-between}
  .ring button{font:inherit;color:#fff;background:none;border:0;cursor:pointer;touch-action:manipulation}
  .ring .rb button{width:112px;display:flex;flex-direction:column;align-items:center;gap:9px;font-size:16px}
  .ring .rb i{width:76px;height:76px;border-radius:50%;display:grid;place-items:center;background:rgba(255,255,255,.24)}
  .ring .rb .yes i{background:#30b858;animation:ringpulse 1.3s ease-out infinite}
  .ring .rb svg{width:34px;height:34px}
  @keyframes ringpulse{0%{box-shadow:0 0 0 0 rgba(48,184,88,.6)}100%{box-shadow:0 0 0 22px rgba(48,184,88,0)}}
  .ring .ro{margin:22px 0 26px;font-size:17px;padding:10px 16px;text-decoration:underline;text-underline-offset:4px}
  /* на компьютере и когда человек печатает — плашка сверху, как звонок поверх открытого приложения */
  .ring.mini{inset:calc(env(safe-area-inset-top) + 12px) auto auto 50%;width:min(94vw,440px);transform:translateX(-50%);border-radius:26px;padding:18px 18px 16px;text-align:left;align-items:stretch;box-shadow:0 18px 50px rgba(0,0,0,.38);animation:ringdrop .3s cubic-bezier(.2,.9,.3,1)}
  @keyframes ringdrop{from{transform:translate(-50%,-24px)}}
  .ring.mini .rk{font-size:14px}.ring.mini .rr{font-size:28px;margin:2px 0 6px}.ring.mini .rt{font-size:17px;-webkit-line-clamp:3}
  .ring.mini .rm{font-size:14px;margin-top:6px}
  .ring.mini .ro{margin:8px 0 10px;padding:6px 0;font-size:15px;align-self:flex-start}
  .ring.mini .rb{max-width:none;gap:10px;margin-top:0}
  .ring.mini .rb button{flex:1;width:auto;flex-direction:row;justify-content:center;min-height:48px;border-radius:14px;background:rgba(255,255,255,.2);font-weight:600}
  .ring.mini .rb .yes{background:#249a48}.ring.mini .rb i{width:auto;height:auto;background:none!important;animation:none!important}
  .ring.mini .rb svg{width:20px;height:20px}
  .ringoff{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom) + 18px);transform:translateX(-50%);z-index:94;border:0;border-radius:16px;padding:14px 18px;font:600 16px/1.3 inherit;font-family:inherit;color:#fff;background:#d33a40;box-shadow:0 10px 30px rgba(0,0,0,.28);cursor:pointer;max-width:92vw}
  @media(prefers-reduced-motion:reduce){.ring,.ring *{animation:none!important}}`;
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));

  // ── Мелодии ── одна доля секунд считается в память и крутится по кругу
  const RATE = 44100;
  // звонкий тон: несколько гармоник, мягко ограниченных, — на динамике телефона он громче чистого
  const tone = (d, at, len, f, vol, f2 = f) => {
    const a = Math.floor(at * RATE), n = Math.floor(len * RATE); let ph = 0;
    for (let i = 0; i < n && a + i < d.length; i++) {
      ph += 2 * Math.PI * (f + (f2 - f) * i / n) / RATE;
      const env = Math.min(1, i / 220, (n - i) / 900);
      const s = Math.sin(ph) + .5 * Math.sin(2 * ph) + .32 * Math.sin(3 * ph);
      d[a + i] += Math.tanh(s * 1.9) * vol * env;
    }
  };
  const TUNES = {
    // обычная заявка: перелив, как у телефона, и короткая пауза
    call: [2.6, d => { [1319, 1047, 1319, 1568, 1319, 1047, 1319, 1568, 2093, 1568, 2093, 1568].forEach((f, i) => tone(d, i * .13, .125, f, .85)); }],
    // хаускипинг: тот же перелив тише, ниже и реже — телефон звонит в коридоре рядом с гостями
    soft: [3.2, d => { [659, 523, 659, 784, 1047].forEach((f, i) => tone(d, i * .17, .16, f, .38)); }],
    // срочная: сирена без пауз
    siren: [1.2, d => { tone(d, 0, .3, 900, .95, 1750); tone(d, .3, .3, 1750, .95, 900); tone(d, .6, .3, 900, .95, 1750); tone(d, .9, .3, 1750, .95, 900); }],
  };
  const made = {};
  const tune = (ac, k) => {
    if (made[k]) return made[k];
    const [sec, draw] = TUNES[k], b = ac.createBuffer(1, Math.floor(sec * RATE), RATE), d = b.getChannelData(0);
    draw(d); for (let i = 0; i < d.length; i++) d[i] = Math.max(-1, Math.min(1, d[i]));
    return made[k] = b;
  };
  let src = null, srcKind = '';
  function hush() {
    if (!src) return;
    try { src.stop(); } catch (e) {} try { src.disconnect(); } catch (e) {}
    src = null; srcKind = '';
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (e) {}
    try { navigator.vibrate && navigator.vibrate(0); } catch (e) {}
  }
  function play(kind, sec) {
    if (window.khRec) return false; // идёт запись голоса (assign.js)
    if (src && srcKind === kind) return true;
    hush();
    const ac = opt.ctx(); if (!ac) return false;
    if (ac.state !== 'running') { ac.resume().catch(() => {}); return false; }
    // iPhone: как у музыки, а не как у значков — тогда открытая панель звучит и при выключенном звуке сбоку
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
    src = ac.createBufferSource(); src.buffer = tune(ac, kind); src.loop = true; src.connect(ac.destination);
    src.start(); src.stop(ac.currentTime + sec); srcKind = kind;
    const me = src; src.onended = () => { if (src === me) hush(); };
    return true;
  }

  // ── Экран ──
  let opt = null, el = null, shown = '', busy = false;
  const later = new Map(); // заявка → до какого времени молчит на этом устройстве
  const keyOf = t => t.id + ':' + (t.resent_n || 0); // переотправленная звонит заново
  const typing = () => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  const drop = () => { if (el) el.remove(); el = null; shown = ''; };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const SVG = { x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', ok: '<path d="M20 6 9 17l-5-5"/>' };
  const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[k]}</svg>`;

  function draw(t, more, silent) {
    const mini = matchMedia('(min-width:641px)').matches || typing() || !!document.querySelector('dialog[open]');
    const key = [keyOf(t), more, mini, silent].join();
    // открытое окно с вопросом закрывает собой всю страницу: показываем звонок внутри него
    const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
    if (el && shown === key && el.parentNode === host) return;
    const fresh = !el; if (el) el.remove();
    shown = key; el = document.createElement('div');
    el.className = 'ring' + (mini ? ' mini' : '') + (t.urgent ? ' urg' : '');
    if (!fresh) el.style.animation = 'none';
    el.setAttribute('role', 'alertdialog'); el.setAttribute('aria-label', 'Новая заявка');
    el.innerHTML = `<div class="rk">${t.urgent ? 'Срочная заявка' : t.resent_n ? 'Ресепшн напоминает' : 'Новая заявка'} · ${esc(opt.service(t))}</div><div class="rr">${esc(opt.room(t))}</div>
      <div class="rt">${esc(opt.text(t))}</div>${more ? `<div class="rm">И ещё непринятых: ${more}</div>` : ''}
      <div class="rs">${silent ? 'Коснитесь экрана, чтобы включить звук' : ''}</div>
      <div class="rb"><button type="button" data-r="no"><i>${icon('x')}</i>Позже</button><button type="button" class="yes" data-r="yes"><i>${icon('ok')}</i>Принять</button></div>
      <button type="button" class="ro" data-r="open">Открыть заявку</button>`;
    if (mini) el.insertBefore(el.querySelector('.ro'), el.querySelector('.rb'));
    el.onclick = async e => {
      e.stopPropagation();
      const b = e.target.closest('[data-r]'); if (!b || busy) return;
      // срочная через две минуты позвонит снова, обычная на этом устройстве больше не звонит
      later.set(keyOf(t), Date.now() + (t.urgent ? 2 * 60e3 : 864e5));
      hush(); drop();
      if (b.dataset.r === 'open') opt.open(t.id);
      if (b.dataset.r === 'yes') { busy = true; try { await opt.accept(t.id); } finally { busy = false; } }
      sync();
    };
    host.append(el);
  }

  let blocked = 0, bar = null;
  function sync() {
    if (!opt) return;
    const now = Date.now();
    const list = busy ? [] : opt.list().filter(t => !(later.get(keyOf(t)) > now)).sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0) || a.id - b.id);
    const t = list[0];
    if (!t) { hush(); drop(); }
    else {
      const kind = t.urgent ? 'siren' : opt.soft() ? 'soft' : 'call';
      let ok = true;
      if (opt.sound()) { ok = play(kind, t.urgent ? 1800 : 60); if (ok && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate([600, 250]); }
      else hush();
      draw(t, list.length - 1, !ok);
    }
    // компьютер: после обновления страницы браузер молчит до первого нажатия — говорим об этом заранее, а не когда заявка уже пропущена
    const ac = opt.active() && opt.sound() && !t && !document.hidden && matchMedia('(hover:hover)').matches ? opt.ctx() : null;
    blocked = ac && ac.state !== 'running' ? blocked + 1 : 0;
    if (blocked > 4 && !bar) {
      bar = Object.assign(document.createElement('button'), { type: 'button', className: 'ringoff', textContent: 'Браузер выключил звук заявок. Нажмите, чтобы включить' });
      document.body.append(bar);
    }
    if (!blocked && bar) { bar.remove(); bar = null; }
  }

  window.KHRing = {
    init(o) { opt = o; setInterval(sync, 1000); sync(); },
    sync,
    on: () => !!el,
    // послушать: пара секунд мелодии (кнопка «Звук вкл.»)
    sample() { if (el) return; if (play(opt.soft() ? 'soft' : 'call', 2.4)) setTimeout(() => { if (!el) hush(); }, 2500); },
  };
})();
