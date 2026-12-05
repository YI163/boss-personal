// KOL job only: open recommend cards, read full resume, save raw text.
// No scoring, no favorites, no messages. One card at a time.
// Usage:
//   node scripts/kol-capture-one.mjs <index>
//   node scripts/kol-capture-one.mjs <from> <to>
import fs from 'node:fs';
import path from 'node:path';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const OUT = process.env.KOL_RAW_DIR || 'data/kol/raw';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => Math.round(a + Math.random() * (b - a));
const safe = (s) => String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'unknown';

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

const from = Number(process.argv[2] || 0);
const toArg = process.argv[3];
const to = toArg === undefined ? from : Number(toArg);
const origin0 = await ev('performance.timeOrigin');
const cards = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  if (!f) return { error: 'no recommend frame' };
  const d = f.contentWindow.document;
  return [...d.querySelectorAll('.candidate-card-wrap')].map((c, i) => {
    const name = (c.querySelector('.name')?.innerText || c.querySelector('.row.name-wrap')?.innerText || '').trim().split('\\n')[0];
    return { i, name, text: (c.innerText || '').trim().slice(0, 500) };
  });
})()`);
if (!Array.isArray(cards)) throw new Error(JSON.stringify(cards));
fs.mkdirSync(OUT, { recursive: true });

async function closePopup() {
  return ev(`(() => {
    const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
    const p = pops.at(-1);
    if (!p) return { closed: false };
    const btn = [...p.querySelectorAll('.close-btn')]
      .filter(b => b.getBoundingClientRect().width > 0)
      .sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    if (btn) btn.click();
    return { closed: !!btn };
  })()`);
}

const results = [];
for (let i = from; i <= to; i++) {
  const card = cards[i];
  if (!card) { results.push({ i, ok: false, reason: 'no-card' }); break; }
  const name = card.name;
  if (/[*＊]/.test(name)) {
    results.push({ i, name, ok: false, reason: 'masked-name' });
    continue;
  }

  const click = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
    const d = f && f.contentWindow.document;
    const c = d && d.querySelectorAll('.candidate-card-wrap')[${i}];
    if (!c) return { clicked: false };
    c.scrollIntoView({ block: 'center' });
    const el = c.querySelector('.row.name-wrap') || c.querySelector('.name') || c;
    el.click();
    return { clicked: true, name: (c.querySelector('.name')?.innerText || '').trim().split('\\n')[0] };
  })()`);
  if (!click.clicked) { results.push({ i, name, ok: false, reason: 'click-failed' }); continue; }
  await sleep(rand(1000, 1600));

  let frame = null;
  for (let t = 0; t < 50; t++) {
    await sleep(rand(180, 340));
    frame = await ev(`(() => {
      const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
      if (!f) return null;
      const w = f.contentWindow;
      const c = w.document?.querySelector('canvas');
      let data = null;
      if (c) { try { data = c.toDataURL().length; } catch { data = null; } }
      return {
        hasRead: typeof w.__dshBossCopyRead === 'function',
        canvas: c ? { w: c.width, h: c.height, data } : null,
        visibility: w.document?.visibilityState,
      };
    })()`);
    if (frame?.hasRead && frame.canvas && frame.canvas.w > 400 && frame.canvas.h > 400 && (frame.canvas.data === null || frame.canvas.data > 10000)) break;
  }
  if (!frame?.hasRead) {
    results.push({ i, name, ok: false, reason: 'no-readable-frame', frame });
    await closePopup();
    await sleep(rand(700, 1200));
    continue;
  }

  const read = await ev(`(async () => {
    const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
    const w = f.contentWindow;
    const smooth = async (ms) => {
      for (const el of [...document.querySelectorAll('.resume-detail-wrap, .resume-item-detail')]) {
        if (el.scrollHeight > el.clientHeight) {
          try { el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); } catch { el.scrollTop = el.scrollHeight; }
          el.dispatchEvent(new Event('scroll', { bubbles: true }));
        }
      }
      await new Promise(r => setTimeout(r, ms));
    };
    await smooth(700 + Math.random() * 500);
    const first = await w.__dshBossCopyRead(3000);
    await smooth(450 + Math.random() * 450);
    const second = await w.__dshBossCopyRead(2500);
    return { first, second, timeOrigin: performance.timeOrigin, topUrl: location.href };
  })()`, true);

  if (read.timeOrigin !== origin0) {
    results.push({ i, name, ok: false, reason: 'origin-changed', origin0, now: read.timeOrigin });
    break;
  }
  const text = (read.second?.text || read.first?.text || '').trim();
  const fileName = `${String(i).padStart(2, '0')}-${safe(name)}.txt`;
  const filePath = path.join(OUT, fileName);
  fs.writeFileSync(filePath, text, 'utf8');
  const meta = {
    index: i,
    name,
    job: '海外红人营销负责人 _ 零次方 _ 深圳 20-40K',
    topUrl: read.topUrl,
    origin: read.timeOrigin,
    chars: text.length,
    collapsed: !!read.second?.collapsed,
    firstChars: (read.first?.text || '').length,
    secondChars: (read.second?.text || '').length,
    capturedAt: new Date().toISOString(),
    source: 'boss-recommend',
  };
  fs.writeFileSync(filePath.replace(/\.txt$/, '.meta.json'), JSON.stringify(meta, null, 2), 'utf8');
  results.push({ i, name, ok: true, chars: text.length, collapsed: !!read.second?.collapsed, file: filePath });

  await closePopup();
  await sleep(rand(800, 1400));
}
console.log(JSON.stringify({ origin0, cards: cards.length, from, to, results }, null, 2));
