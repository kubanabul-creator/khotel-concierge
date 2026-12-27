// Голосовые сообщения: свой плеер вместо системного (у каждого браузера он свой) и живая шкала во время записи.
// Запись скачиваем один раз, когда она показалась на экране: из неё и форма звука, и точная длина, и само воспроизведение
// (у записей из Chrome браузер длину не знает, а подписанная ссылка живёт несколько часов).
const BARS = 40, RATES = [1, 1.5, 2], RKEY = 'kh-voice-rate';
const mmss = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const I = {
  play: '<path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

// средняя громкость по отрезкам записи, 0…1; самый громкий — единица
export function peaks(data, n = BARS) {
  const step = data.length / n, out = [];
  for (let i = 0; i < n; i++) { let s = 0, c = 0; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j += 8) { s += data[j] * data[j]; c++; } out.push(Math.sqrt(s / (c || 1))); }
  const top = Math.max(...out) || 1;
  return out.map(v => v / top);
}

// getUrl(key) — ссылка на запись. node(key) — плеер: один на запись, перерисовка ленты его не обрывает
export function initVoice(getUrl) {
  const all = new Map(); let now = null, raf = 0;
  let rate = 1; try { rate = RATES.includes(+localStorage.getItem(RKEY)) ? +localStorage.getItem(RKEY) : 1; } catch (e) {}
  const seen = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { seen.unobserve(e.target); e.target.load(); } }), { rootMargin: '200px' });
  const tick = () => { raf = 0; if (now) { now.paint(); raf = requestAnimationFrame(tick); } };

  function make(key) {
    const el = document.createElement('div'), au = new Audio(); let len = 0, job = null, bad = '';
    el.className = 'vo';
    el.innerHTML = `<button type="button" class="vo-p">${svg('play')}</button><div class="vo-m"><div class="vo-w" role="slider" tabindex="0" aria-label="Место в записи" aria-valuemin="0">${'<i></i>'.repeat(BARS)}</div><div class="vo-t"><span></span><button type="button" class="vo-r" aria-label="Скорость"></button></div></div>`;
    const btn = el.querySelector('.vo-p'), w = el.querySelector('.vo-w'), bars = [...w.children], time = el.querySelector('.vo-t span'), rb = el.querySelector('.vo-r');
    au.preload = 'metadata';
    const total = () => len || (isFinite(au.duration) ? au.duration : 0);
    el.paint = () => {
      const t = total(), at = au.currentTime, on = !au.paused;
      bars.forEach((b, i) => b.classList.toggle('on', !!t && at > 0 && i / BARS < at / t));
      time.textContent = bad || (on || at > 0 ? mmss(at) : t ? mmss(t) : '…');
      time.classList.toggle('bad', !!bad); rb.textContent = String(rate).replace('.', ',') + '×';
      w.setAttribute('aria-valuemax', Math.round(t)); w.setAttribute('aria-valuenow', Math.round(at)); w.setAttribute('aria-valuetext', mmss(at));
    };
    const face = () => { const on = !au.paused; if (btn.dataset.on !== String(on)) { btn.dataset.on = on; btn.innerHTML = svg(on ? 'pause' : 'play'); btn.setAttribute('aria-label', on ? 'Пауза' : 'Слушать голосовое'); } el.paint(); };
    el.load = () => job ||= (async () => {
      const u = await getUrl(key).catch(() => ''); if (!u) throw new Error('url');
      const blob = await fetch(u).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); });
      au.src = URL.createObjectURL(blob);
      // форма звука — украшение: браузер не разобрал запись — остаётся ровная шкала
      try {
        const C = window.OfflineAudioContext || window.webkitOfflineAudioContext, b = await new C(1, 44100, 44100).decodeAudioData(await blob.arrayBuffer());
        len = b.duration; peaks(b.getChannelData(0)).forEach((v, i) => { bars[i].style.height = Math.round(12 + v * 88) + '%'; });
      } catch (e) {}
      bad = ''; el.paint();
    })().catch(() => { job = null; bad = 'Не загрузилось'; el.paint(); });
    const play = async () => {
      if (!au.src) await el.load(); if (!au.src) return;
      if (now && now !== el) now.stop();
      au.playbackRate = rate;
      try { await au.play(); } catch (e) { if (e.name === 'NotSupportedError') { bad = 'Этот браузер не открывает запись'; el.paint(); } }
    };
    el.stop = () => au.pause();
    el.rate = () => { au.playbackRate = rate; el.paint(); };
    btn.onclick = () => au.paused ? play() : au.pause();
    rb.onclick = () => { rate = RATES[(RATES.indexOf(rate) + 1) % RATES.length]; try { localStorage.setItem(RKEY, rate); } catch (e) {} all.forEach(x => x.rate()); };
    // перемотка: нажать или вести по шкале, стрелки — по 3 секунды
    const seek = x => { const r = w.getBoundingClientRect(), t = total(); if (t && au.src) { au.currentTime = Math.min(t - .05, Math.max(0, (x - r.left) / r.width) * t); el.paint(); } };
    w.onpointerdown = e => { w.setPointerCapture(e.pointerId); seek(e.clientX); w.onpointermove = m => seek(m.clientX); };
    w.onpointerup = w.onpointercancel = () => { w.onpointermove = null; };
    w.onkeydown = e => { const d = { ArrowLeft: -3, ArrowRight: 3 }[e.key]; if (d && au.src) { e.preventDefault(); au.currentTime = Math.min(total() - .05, Math.max(0, au.currentTime + d)); el.paint(); } };
    au.onplay = () => { now = el; face(); if (!raf) raf = requestAnimationFrame(tick); };
    au.onpause = () => { if (now === el) now = null; face(); };
    au.onended = () => { au.currentTime = 0; face(); };
    au.onloadedmetadata = au.onseeked = el.paint;
    face(); seen.observe(el);
    return el;
  }
  return { node: key => { if (!all.has(key)) all.set(key, make(key)); return all.get(key); }, playing: () => !!now };
}

// Живая шкала записи: рисует громкость микрофона в box, возвращает функцию «остановить»
export function meter(stream, box) {
  box.innerHTML = '<i></i>'.repeat(BARS);
  const bars = [...box.children], hist = Array(BARS).fill(0); let ctx = null, t = 0;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)(); const an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    const buf = new Uint8Array(an.fftSize);
    t = setInterval(() => { an.getByteTimeDomainData(buf); let s = 0; for (const v of buf) s += (v - 128) ** 2; hist.push(Math.min(1, Math.sqrt(s / buf.length) / 32)); hist.shift(); bars.forEach((b, i) => { b.style.height = Math.round(10 + hist[i] * 90) + '%'; }); }, 90);
  } catch (e) {}
  return () => { clearInterval(t); if (ctx) ctx.close().catch(() => {}); };
}
