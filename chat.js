/* Чат. Отвечает модель через worker.js на Cloudflare: ключ хранится там и на страницу не попадает. */
const $ = i => document.getElementById(i), log = $('log'), PLAY = '<svg viewBox="0 0 20 20"><path d="M5 2.5v15l12-7.5z"/></svg>', STOP = '<svg viewBox="0 0 20 20"><path d="M4 3h4v14H4zm8 0h4v14h-4z"/></svg>';
const KEEP = 'alina-talk', note = t => { $('note').textContent = t; }, ABOUT = 'Alina — нейросеть и может ошибаться';
let playing = null, busy = false, talk = [];
try { talk = JSON.parse(localStorage.getItem(KEEP)) || []; } catch { talk = []; }
const keep = m => { talk = [...talk, m].slice(-60); try { localStorage.setItem(KEEP, JSON.stringify(talk)); } catch { } };
async function ask(wish) {
  if (busy) return; busy = true; Fur.thinking = true; note(ABOUT);
  const dots = document.createElement('div'); dots.className = 'm dots'; dots.setAttribute('aria-label', 'Alina пишет'); dots.innerHTML = '<i></i><i></i><i></i>'; add(dots, '#fff0f5,.22,26');
  let r; try { r = await (await fetch(window.ALINA_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ talk: talk.slice(-24), wish }) })).json(); }
  catch { r = { error: 'Нет связи с Alina. Проверь интернет и попробуй ещё раз' }; }
  dots.remove(); Fur.dirty = true; busy = false; Fur.thinking = false;
  if (r.error) return note(r.error === 'nokey' ? 'Alina пока без ума: на сервере нет ключа' : r.error);
  keep({ mine: false, text: r.text, kind: r.kind }); show(r, true);
}
const show = (m, live) => m.kind === 'voice' ? voice(m.text) : m.kind === 'video' ? video(m.text, live) : say(m.text, m.mine);

function add(el, fur) {
  el.dataset.fur = fur; log.append(el); log.scrollTop = log.scrollHeight; Fur.dirty = true;
  requestAnimationFrame(() => { const b = el.getBoundingClientRect(); Fur.burst(b.left + b.width / 2, b.top + b.height / 2, Math.max(b.width, 150) * .8, 7); }); return el;
}
function say(text, mine) { const d = document.createElement('div'); d.className = 'm' + (mine ? ' me' : ''); d.textContent = text; add(d, mine ? '#d62878,.24,26' : '#fff0f5,.22,26'); }

/* Голос берётся из браузера или системы: бесплатно, но в файл его не сохранить */
const synth = window.speechSynthesis, seconds = s => Math.max(2, s.length / 13), clock = s => `0:${String(Math.round(s)).padStart(2, '0')}`;
const russian = () => { const v = (synth?.getVoices() || []).filter(x => x.lang.toLowerCase().startsWith('ru')); return v.find(x => /female|irina|svetlana|milena|dariya|google/i.test(x.name)) || v[0]; };
synth?.getVoices();
function stop() { const p = playing; playing = null; synth?.cancel(); if (p) { clearInterval(p.timer); p.end(); } Fur.talk = 0; }
function speak(text, step, end) {
  stop(); let v = russian(); const total = seconds(text), t0 = performance.now(), me = playing = { end };
  const done = () => { if (playing === me) stop(); };
  if (v) { const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.pitch = 1.25; u.rate = 1.03; const mute = () => { if (playing !== me) return; v = null; $('note').textContent = 'Голос здесь не запустился, поэтому показываю без звука'; }; u.onstart = () => me.heard = true; u.onend = () => me.heard ? done() : mute(); u.onerror = mute; me.u = u; synth.speak(u); }
  else note('В этом браузере нет русского голоса, поэтому показываю без звука');
  me.timer = setInterval(() => { const s = (performance.now() - t0) / 1000; Fur.talk = Math.abs(Math.sin(s * 11) * .6 + Math.sin(s * 17.3) * .4); step(Math.min(1, s / total), s); if (s > (v ? total * 2.5 + 3 : total)) done(); }, 40);
}
function voice(text) {
  const d = document.createElement('div'), b = document.createElement('button'), w = document.createElement('div'), c = document.createElement('span'), total = seconds(text);
  d.className = 'm note'; b.type = 'button'; b.className = 'play'; b.dataset.fur = '#d62878,.36,24'; b.innerHTML = PLAY; b.setAttribute('aria-label', 'Слушать голосовое'); w.className = 'bars'; c.className = 'time'; c.textContent = clock(total);
  for (let i = 0; i < 26; i++) { const x = document.createElement('i'); x.style.height = 22 + 78 * Math.abs(Math.sin(i * 1.7 + text.charCodeAt(i % text.length))) + '%'; w.append(x); }
  d.append(b, w, c); add(d, '#fff0f5,.22,30');
  const show = k => [...w.children].forEach((x, i) => x.classList.toggle('on', i < k * 26));
  let on = false; b.onclick = () => { if (on) return stop(); speak(text, (k, s) => { show(k); c.textContent = clock(s); }, () => { on = false; b.innerHTML = PLAY; show(0); c.textContent = clock(total); }); on = true; b.innerHTML = STOP; };
}
function video(text, live) {
  const d = document.createElement('button'), c = document.createElement('canvas'); d.type = 'button'; d.className = 'round'; d.title = text; d.setAttribute('aria-label', 'Смотреть видеосообщение'); d.append(c); add(d, '#e0457f,.75,200');
  let on = false; const run = () => { if (on) return stop(); speak(text, () => {}, () => { on = false; Fur.once = true; }); on = true; Fur.circle = c; Fur.once = false; };
  d.onclick = run; if (live) run(); else Fur.queue.push(c);
}
$('voice').onclick = () => ask('voice');
$('video').onclick = () => ask('video');
$('form').onsubmit = e => { e.preventDefault(); const t = $('text').value.trim(); if (!t || busy) return; $('text').value = ''; keep({ mine: true, text: t }); say(t, true); ask(); };
$('again').onclick = () => { if (busy || !confirm('Стереть этот разговор? Вернуть его будет нельзя.')) return; stop(); Fur.circle = null; Fur.queue = []; talk = []; localStorage.removeItem(KEEP); log.replaceChildren(); hello(); };
$('text').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('form').requestSubmit(); } };

/* Мурчание, пока гладишь. Звук включается после первого нажатия: так требуют браузеры */
let purr;
addEventListener('pointerdown', () => {
  if (purr) return; const a = new AudioContext(), n = a.createBuffer(1, a.sampleRate * 2, a.sampleRate), d = n.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) d[i] = (l = l * .97 + (Math.random() * 2 - 1) * .03) * 5;
  const s = a.createBufferSource(), f = a.createBiquadFilter(), am = a.createGain(), o = a.createOscillator(), og = a.createGain(), g = a.createGain(); s.buffer = n; s.loop = true; f.type = 'lowpass'; f.frequency.value = 240; am.gain.value = .5; o.frequency.value = 24; og.gain.value = .5; g.gain.value = 0;
  s.connect(f).connect(am).connect(g).connect(a.destination); o.connect(og).connect(am.gain); s.start(); o.start(); purr = g;
  setInterval(() => g.gain.setTargetAtTime(Fur.petting ? .5 : 0, a.currentTime, .25), 100);
});
const hello = () => say('Привет! Я Alina. Можешь меня погладить, а можешь просто поболтать.');
hello(); talk.forEach(m => show(m, false));
const bottom = () => { log.scrollTop = log.scrollHeight; Fur.dirty = true; };
new ResizeObserver(bottom).observe(log); document.fonts.ready.then(bottom);
