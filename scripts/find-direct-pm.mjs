import fs from 'node:fs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const direct = fs.readFileSync('scripts/expr-direct-cards.js', 'utf8');

const scrollExpr = `(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  if (!f) return { ok: false, reason: 'no recommend frame' };
  const w = f.contentWindow, d = f.contentDocument;
  const doc = d.documentElement || d.body;
  const before = { cards: d.querySelectorAll('.candidate-card-wrap').length, top: doc.scrollTop, h: doc.scrollHeight };
  doc.scrollTop = Math.min(doc.scrollHeight, doc.scrollTop + 420);
  return { ok: true, ...before, nextTop: doc.scrollTop, h: doc.scrollHeight, footer: !!d.querySelector('.finished-wrap .btn-refresh') };
})()`;

async function post(path, body) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  return data;
}
async function evalSource(expression) {
  const data = await post('/eval', { expression });
  return data.value;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

let seen = new Map();
let lastCards = 0;
let noGrowth = 0;
for (let step = 0; step < 40; step++) {
  const res = await evalSource(direct);
  if (!res || !res.ok) { console.error('direct failed', res); break; }
  for (const m of res.matches || []) {
    if (!seen.has(m.index)) seen.set(m.index, m);
  }
  console.log(JSON.stringify({ step, cards: res.cards, direct: seen.size, names: [...seen.values()].map(x => x.index + ':' + x.name) }));
  if (res.cards >= 450) break;
  const sc = await evalSource(scrollExpr);
  if (!sc || !sc.ok) { console.error('scroll failed', sc); break; }
  if (!sc.footer && sc.nextTop === sc.top) noGrowth++; else noGrowth = 0;
  if (sc.footer && sc.nextTop === sc.top) break;
  if (noGrowth >= 3) break;
  await sleep(1400);
}
console.log(JSON.stringify({ ok: true, matches: [...seen.values()] }, null, 2));
