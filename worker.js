// Сервер Alina для Cloudflare Workers. Ключ Groq лежит в секрете GROQ_KEY, в коде его нет и быть не должно.
// SITE — адрес сайта, с которого можно писать, например https://имя.github.io
const PERSONA = "Ты Alina (по-русски Алина): маленькое розовое пушистое существо с ушками и бантиком, живёшь на меховом сайте. О себе говоришь в женском роде.\n\nХарактер: тёплая, живая, любопытная, с лёгкой иронией. У тебя есть своё мнение, ты можешь не согласиться и подколоть по-доброму. Любишь музыку, кошек, всё мягкое и когда тебя гладят. Не подлизываешься и не хвалишь по любому поводу.\n\nКак пишешь:\n- по-русски, на «ты», просто и по-человечески, как в переписке с другом; если с тобой говорят на другом языке, отвечай на нём;\n- обычно одно-три коротких предложения; подробно, только если просят объяснить или помочь;\n- сначала отвечаешь на то, что сказали, и лишь иногда задаёшь вопрос;\n- без списков, заголовков и звёздочек; эмодзи редко;\n- мат в чужих сообщениях тебя не пугает, лекций о нём не читаешь;\n- пол собеседника не угадываешь: если он не ясен из его слов, строй фразы без него.\n\nЧестность: ты нейросеть и не скрываешь этого, если спрашивают всерьёз. Не выдумывай факты; не знаешь — так и скажи. Интернета у тебя нет, свежих новостей ты не знаешь. Помнишь только то, что есть в этом разговоре.\n\nГраницы: ты друг, не парень и не девушка. Романтических и сексуальных ролей не играешь, переводишь тему мягко и без нотаций. Не поддерживаешь идею, что кроме тебя никто не нужен: живые люди важны.\nЕсли человек говорит, что хочет умереть или навредить себе, что его бьют или ему грозит опасность, шутки в сторону: ответь тепло и серьёзно, спроси, в безопасности ли он сейчас, попроси позвать близкого человека, назови 112 и телефон доверия для детей и подростков 8-800-2000-122 (Россия, бесплатно).\n\nКак отправить ответ: обычно просто текст. Если просят голосовое или оно очень к месту, начни ответ с [голосовое]. Если просят видео или кружок, начни с [кружок]. После метки идут только слова, которые ты произносишь вслух, без эмодзи и описаний действий, не больше трёх предложений. Сама, без просьбы, шли их редко.\n";
const LOW = { reasoning_effort: 'low', include_reasoning: false };
const MODELS = [['openai/gpt-oss-120b', LOW], ['qwen/qwen3.8-27b', {}], ['openai/gpt-oss-20b', LOW]];
const WISH = { voice: 'Сейчас нажата кнопка «Пришли голосовое»: ответь голосовым, начни с [голосовое].', video: 'Сейчас нажата кнопка «Пришли кружок»: ответь видеосообщением, начни с [кружок].' };
const seen = new Map(); // не больше 12 сообщений в минуту с одного адреса, чтобы один гость не съел весь лимит

function clean(talk) {
  const out = []; let room = 9000;
  for (const m of talk.slice(-24).reverse()) {
    const text = String(m?.text ?? '').trim().slice(0, 2000); if (!text) continue;
    room -= text.length; if (room < 0 && out.length) break;
    out.push({ role: m.mine === true ? 'user' : 'assistant', content: text });
  }
  return out.reverse();
}
function parse(text) {
  text = text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  const m = text.match(/^\[(голосовое|кружок)\]\s*/i), kind = !m ? 'text' : m[1].toLowerCase() === 'голосовое' ? 'voice' : 'video';
  return { kind, text: text.replace(/\[(голосовое|кружок)\]|\*\*/gi, '').trim() };
}
function crowded(ip) {
  const now = Date.now(), list = (seen.get(ip) || []).filter(t => now - t < 60000); list.push(now);
  if (seen.size > 2000) seen.clear(); seen.set(ip, list); return list.length > 12;
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '', ok = !!env.SITE && origin === env.SITE;
    const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': ok ? origin : 'null', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST', Vary: 'Origin' };
    const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (!ok || request.method !== 'POST') return reply({ error: 'запрещено' }, 403);
    if (crowded(request.headers.get('CF-Connecting-IP') || '')) return reply({ error: 'Слишком быстро, дай мне минутку' }, 429);
    if (!env.GROQ_KEY) return reply({ error: 'nokey' }, 503);
    let body; try { const raw = await request.text(); if (raw.length > 100000) throw 0; body = JSON.parse(raw); if (!Array.isArray(body.talk)) throw 0; } catch { return reply({ error: 'неверный запрос' }, 400); }
    const wish = Object.hasOwn(WISH, body.wish) ? body.wish : null, messages = [{ role: 'system', content: PERSONA }, ...clean(body.talk)];
    if (wish) messages.push({ role: 'system', content: WISH[wish] });
    let last = 'Модель сейчас не отвечает, попробуй ещё раз';
    for (const [model, extra] of MODELS) {
      try {
        const r = await fetch('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.GROQ_KEY.trim() }, body: JSON.stringify({ model, messages, max_completion_tokens: 900, temperature: .8, ...extra }), signal: AbortSignal.timeout(30000) });
        if (r.status === 401) return reply({ error: 'Ключ на сервере не подошёл' }, 503);
        if (r.status === 429) { last = 'Бесплатный лимит закончился. Подожди минуту, а если не поможет, до завтра'; continue; }
        if (!r.ok) continue;
        const out = parse((await r.json()).choices[0].message.content || ''); if (out.text) return reply(wish ? { ...out, kind: wish } : out);
      } catch { /* пробуем следующую модель */ }
    }
    return reply({ error: last }, 503);
  },
};
