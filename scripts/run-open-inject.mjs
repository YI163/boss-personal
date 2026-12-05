import fs from 'node:fs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const src = fs.readFileSync(new URL('./canvas-capture.js', import.meta.url), 'utf8');

const expression = `(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const vis = () => [...document.querySelectorAll('.boss-popup__wrapper')].filter(w => !/v-leave/.test(w.className));
  const closeTop = () => {
    const m = vis().at(-1); if (!m) return null;
    const b = m.getBoundingClientRect();
    const btn = [...m.querySelectorAll('[class*="close" i], [aria-label="关闭"], [title="关闭"]')]
      .filter(el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.width <= 80 && r.height <= 80 && r.top < b.top + Math.min(b.height * 0.22, 120) && r.left > b.left + b.width * 0.62 && !/收藏|沟通|打招呼|购买|筛选/.test(el.textContent || ''); })
      .sort((a, z) => z.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    if (btn) btn.click(); return !!btn;
  };
  closeTop(); await sleep(600);
  const rec = [...document.querySelectorAll('iframe[src]')].find(x => x.src.includes('/web/frame/recommend'));
  const d = rec && rec.contentDocument;
  const card = d && [...d.querySelectorAll('.candidate-card-wrap')][0];
  if (!card) return { error: 'no card' };
  const name = ((card.querySelector('.name') || {}).innerText || '').trim();
  (card.querySelector('.row.name-wrap') || card).click();
  await sleep(2400);
  const rf = [...document.querySelectorAll('iframe[src*="/web/frame/c-resume/"]')].find(x => x.getClientRects().length);
  if (!rf) return { name, error: 'no c-resume frame', frames: [...document.querySelectorAll('iframe')].map(x => x.src.slice(0, 100)) };
  let injected = false, err = null;
  try { rf.contentWindow.eval(${JSON.stringify(src)}); injected = true; } catch (e) { err = String(e); }
  let read = null;
  try { read = rf.contentWindow.__dshCanvasRead ? rf.contentWindow.__dshCanvasRead() : null; } catch (e) { read = { error: String(e) }; }
  return { name, injected, err, installed: !!rf.contentWindow.__dshCanvasCaptureInstalled, hasRead: typeof rf.contentWindow.__dshCanvasRead === 'function', read };
})()`;

const r = await fetch(base + '/eval', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ expression }),
});
const data = await r.json();
console.log(JSON.stringify(data.value ?? data, null, 2));
