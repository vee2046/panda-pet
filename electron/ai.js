'use strict';

const MAX_CHARS = 30;
const REQUEST_TIMEOUT = 25000;

const FALLBACKS = [
  '杯子里的水凉了，你也要记得喝一口呀。',
  '慢一点也没关系，你已经很棒了。',
  '抬起头，我陪你一起熬过今天。',
  '别把眉头皱太久，我帮你按按。',
  '今天的活，明天再愁也不迟。',
  '累了就摸摸我的耳朵，软软的。',
  '你负责努力，我负责抱抱你。',
  '再撑一小会儿，就快下班啦。',
  '偷偷告诉你：你比绩效重要多了。',
  '世界很吵，我陪着你安静一会儿。',
  '深呼吸，把烦心事都吐出去。',
  '你认真工作的样子，真好看。',
  '没钱也没事，我养你（用竹子）。',
  '今天也辛苦啦，抱一个。',
  '别急，竹子是一节一节长的。',
  '你不需要一直都很厉害。',
  '喝口水，伸个懒腰，我等你。',
  '把肩膀放下来，别绷着。',
  '要是累了，就靠着我眯一会儿。',
  '下班路上记得买点好吃的。',
  '我把好心情塞进你口袋了。',
  '今天能坐在这里，就已经很了不起。',
  '别怕，天塌了还有竹子顶着。',
  '你慢慢来，我一直在这儿。'
];

const SYSTEM_PROMPT = [
  '你是一只圆滚滚的大熊猫幼崽，是主人办公桌上的陪伴宠物。',
  '请用一句中文安慰正在上班的主人。',
  '要求：',
  `1. 不超过 ${MAX_CHARS} 个字，只输出这一句话本身；`,
  '2. 语气温暖、俏皮，像撒娇的小朋友，最多带 1 个 emoji；',
  '3. 不要引号、不要解释、不要说教、不要提“AI”，不要用“您”；',
  '4. 避免和最近说过的话重复。'
].join('\n');

function normalizeEndpoint(rawUrl) {
  let url = String(rawUrl || '').trim();
  if (!url) throw new Error('还没有填写 API URL');
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  url = url.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(url)) return url;
  return `${url}/chat/completions`;
}

function trimToChars(text, max) {
  const chars = Array.from(text);
  return chars.length > max ? chars.slice(0, max).join('') : text;
}

function cleanText(raw) {
  let text = String(raw || '');
  text = text.replace(/```[\s\S]*?```/g, ' ');
  const firstLine = text.split('\n').map((line) => line.trim()).find(Boolean) || '';
  text = firstLine
    .replace(/^(熊猫崽崽|小熊猫|熊猫|回答|答)\s*[:：]\s*/, '')
    .replace(/^["“'「『]+|["”'」』]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return trimToChars(text, MAX_CHARS);
}

function buildUserPrompt(recent) {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const weekday = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()];
  const parts = [`现在是${weekday} ${time}。`];
  if (recent.length) parts.push(`最近你说过：${recent.map((item) => `「${item}」`).join('')}，换一句新的。`);
  parts.push('说一句安慰主人的话吧。');
  return parts.join('');
}

async function generateCompliment(ai, recent = []) {
  const endpoint = normalizeEndpoint(ai.baseUrl);
  const headers = { 'Content-Type': 'application/json' };
  if (ai.apiKey) headers.Authorization = `Bearer ${ai.apiKey}`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: ai.model || 'gpt-4o-mini',
      temperature: 1.1,
      max_tokens: 120,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        { role: 'user', content: buildUserPrompt(recent) }
      ]
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT)
  });

  if (!response.ok) {
    let detail = '';
    try {
      detail = (await response.text()).slice(0, 200);
    } catch {
      detail = '';
    }
    throw new Error(`接口返回 HTTP ${response.status}${detail ? `：${detail}` : ''}`);
  }

  const data = await response.json();
  const raw = data?.choices?.[0]?.message?.content;
  const text = cleanText(
    Array.isArray(raw) ? raw.map((part) => part?.text || '').join('') : raw
  );
  if (!text) throw new Error('接口没有返回可用的内容');
  return text;
}

function pickFallback(recent = []) {
  const pool = FALLBACKS.filter((item) => !recent.includes(item));
  const list = pool.length ? pool : FALLBACKS;
  return list[Math.floor(Math.random() * list.length)];
}

module.exports = { generateCompliment, pickFallback, cleanText, FALLBACKS, MAX_CHARS };