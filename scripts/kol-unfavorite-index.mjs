// Open a KOL recommend card by index, verify resume text, un-favorite, verify 收藏.
// Usage: node scripts/kol-unfavorite-index.mjs <index> <expected-name> <out-json>
import fs from 'node:fs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const index = Number(process.argv[2]);
const expected = process.argv[3] || '';
const out = process.argv[4] || `data/kol/rejected-a-${index}.json`;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => Math.round(a + Math.random() * (b - a));

async function post(p, body) {
  const r = await fetch(base + p, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok || d.error) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
async function ev(expression, awaitPromise = false) {
  const d = await post('/eval', { expression, awaitPromise });
  return d.value;
}

const origin0 = await ev('performance.timeOrigin');
const card = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentWindow.document;
  const cards = d ? [...d.querySelectorAll('.candidate-card-wrap')] : [];
  const c = cards[${index}];
  if (!c) return { ok: false, reason: 'no-card', count: cards.length };
  const name = (c.querySelector('.name')?.innerText || c.querySelector('.row.name-wrap')?.innerText || '').trim().split('\\n')[0];
  return { ok: true, name, count: cards.length };
})()`);
if (!card.ok) throw new Error(JSON.stringify(card));
if (expected && card.name !== expected) throw new Error(`name mismatch: ${card.name} != ${expected}`);

const click = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentWindow.document;
  const c = d && d.querySelectorAll('.candidate-card-wrap')[${index}];
  if (!c) return { clicked: false };
  c.scrollIntoView({ block: 'center' });
  (c.querySelector('.row.name-wrap') || c.querySelector('.name') || c).click();
  return { clicked: true };
})()`);
if (!click.clicked) throw new Error('click failed');
await sleep(rand(900, 1500));

let frame = null;
for (let t = 0; t < 50; t++) {
  await sleep(rand(180, 300));
  frame = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
    if (!f) return null;
    const w = f.contentWindow;
    const c = w.document?.querySelector('canvas');
    let data = null;
    if (c) { try { data = c.toDataURL().length; } catch { data = null; } }
    return { hasRead: typeof w.__dshBossCopyRead === 'function', canvas: c ? { w: c.width, h: c.height, data } : null };
  })()`);
  if (frame?.hasRead && frame.canvas && frame.canvas.w > 400 && frame.canvas.h > 400 && (frame.canvas.data === null || frame.canvas.data > 10000)) break;
}
if (!frame?.hasRead) throw new Error('no readable c-resume frame: ' + JSON.stringify(frame));

const text = await ev(`(async () => {
  const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
  const w = f.contentWindow;
  for (const el of [...document.querySelectorAll('.resume-detail-wrap, .resume-item-detail')]) {
    if (el.scrollHeight > el.clientHeight) {
      try { el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); } catch { el.scrollTop = el.scrollHeight; }
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
  }
  await new Promise(r => setTimeout(r, 900));
  const r = await w.__dshBossCopyRead(3000);
  return { text: r.text || '', collapsed: !!r.collapsed };
})()`, true);
if (expected && !text.text.includes(expected)) throw new Error('resume text does not contain expected name; abort');

const fav = await ev(`(() => {
  const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
  const p = pops.at(-1);
  if (!p) return { clicked: false, reason: 'no-popup' };
  const els = [...p.querySelectorAll('.like-icon-and-text')];
  const btn = els.find(e => (e.innerText || '').trim() === '已收藏') || els[0];
  if (!btn) return { clicked: false, reason: 'no-favorite-button' };
  const before = (btn.innerText || '').trim();
  btn.click();
  return { clicked: true, before };
})()`);
if (!fav.clicked) throw new Error(JSON.stringify(fav));
await sleep(rand(900, 1400));

const after = await ev(`(() => {
  const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
  const p = pops.at(-1);
  if (!p) return { found: false };
  const els = [...p.querySelectorAll('.like-icon-and-text')];
  return { found: true, texts: els.map(e => (e.innerText || '').trim()) };
})()`);

await ev(`(() => {
  const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
  const p = pops.at(-1);
  if (!p) return;
  const btn = [...p.querySelectorAll('.close-btn')].filter(b => b.getBoundingClientRect().width > 0)
    .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
  if (btn) btn.click();
})()`);
await sleep(rand(700, 1200));

const origin1 = await ev('performance.timeOrigin');
const record = {
  candidate: card.name,
  index,
  job: '海外红人营销负责人 _ 零次方 _ 深圳 20-40K',
  chars: text.text.length,
  collapsed: text.collapsed,
  origin0,
  origin1,
  sameOrigin: origin0 === origin1,
  favorite: { before: fav.before, after: after.texts || [], unfavorited: (after.texts || []).includes('收藏') && !(after.texts || []).includes('已收藏') },
  textPreview: text.text.slice(0, 500),
  capturedAt: new Date().toISOString(),
};
fs.mkdirSync('data/kol', { recursive: true });
fs.writeFileSync(out, JSON.stringify(record, null, 2), 'utf8');
console.log(JSON.stringify(record, null, 2));
