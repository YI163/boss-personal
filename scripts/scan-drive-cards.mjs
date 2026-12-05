import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://127.0.0.1:9333';
const OUT = path.resolve('data/drive-scan');
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => Math.round(a + Math.random() * (b - a));

async function post(p, body) {
  const r = await fetch(BASE + p, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d.value;
}
const ev = (expression, awaitPromise = false) => post('/eval', { expression, awaitPromise });

const cards = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  return d ? [...d.querySelectorAll('.candidate-card-wrap')].map((c, i) => ({
    i, name: (c.querySelector('.name')?.innerText || '').trim(),
    text: (c.innerText || '').replace(/\\s+/g, ' ').trim()
  })) : [];
})()`);

const BAD = /比亚迪|汽车电动座椅|汽车座椅/;
const MECH = /机械|结构|传动|机构/;
const MIN_INDEX = Number(process.env.MIN_INDEX || 0);
const eligible = cards.filter(c => c.i >= MIN_INDEX && c.name && !c.name.includes('*') && MECH.test(c.text) && !BAD.test(c.text));
console.log('eligible', eligible.length, eligible.map(c => `${c.i}:${c.name}`).join(', '));

const results = [];
const t0 = await ev('performance.timeOrigin');
await sleep(rand(300, 700));
for (const c of eligible) {
  await sleep(rand(250, 650));
  const click = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
    const d = f && f.contentDocument;
    const el = d && d.querySelectorAll('.candidate-card-wrap')[${c.i}];
    if (!el) return { clicked: false };
    (el.querySelector('.row.name-wrap') || el).click();
    return { clicked: true };
  })()`);
  if (!click.clicked) { results.push({ ...c, ok: false, reason: 'no card' }); continue; }
  await sleep(rand(4200, 6200));
  const read = await ev(`(async () => {
    const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
    if (!f) return { ok: false, reason: 'no c-resume' };
    const w = f.contentWindow, d = w.document;
    // expand "查看全部" if present
    const all = [...d.querySelectorAll('*')].filter(el => !el.children.length && /查看全部|展开全部|展开/.test((el.innerText || '').trim()));
    for (const el of all.slice(0, 8)) { try { el.click(); } catch {} }
    await new Promise(r => setTimeout(r, 500));
    // 关键：滚动的容器在父页面，不在 c-resume frame 内
    for (const root of [document, d]) {
      for (const sel of ['.resume-detail-wrap', '.resume-item-detail', '.resume-center-side', '.resume-middle-wrap', '.resume-layout-wrap']) {
        for (const el of root.querySelectorAll(sel)) {
          try { el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); } catch { el.scrollTop = el.scrollHeight; }
          el.dispatchEvent(new Event('scroll', { bubbles: true }));
          await new Promise(r => setTimeout(r, 220 + Math.random() * 260));
        }
      }
    }
    try { w.scrollTo({ top: d.body.scrollHeight, behavior: 'smooth' }); } catch { w.scrollTo(0, d.body.scrollHeight); }
    await new Promise(r => setTimeout(r, 900 + Math.random() * 600));
    const c = d.querySelector('canvas');
    let canvas = null;
    if (c) {
      let data = null;
      try { data = c.toDataURL().length; } catch (e) { data = null; }
      canvas = { w: c.width, h: c.height, data };
    }
    const out = { ok: true, marker: !!w.__bossCopyExactInstalled, hasRead: typeof w.__dshBossCopyRead === 'function',
      canvas, origin: performance.timeOrigin };
    if (out.hasRead) { try { out.read = await w.__dshBossCopyRead(2000); } catch (e) { out.readError = String(e); } }
    return out;
  })()`, true);
  const originOk = read.origin === t0;
  const text = read.read?.text || '';
  const file = path.join(OUT, `${String(c.i).padStart(2, '0')}-${c.name.replace(/[\\\\/:*?"<>|]/g, '_')}.txt`);
  fs.writeFileSync(file, text, 'utf8');
  results.push({ i: c.i, name: c.name, ok: !!read.ok, marker: read.marker, hasRead: read.hasRead,
    len: text.length, collapsed: read.read?.collapsed, canvas: read.canvas, originOk, file,
    head: text.slice(0, 120) });
  console.log('READ', c.i, c.name, text.length, 'marker', read.marker, 'originOk', originOk);
  const close = await ev(`(() => {
    const ws = [...document.querySelectorAll('.boss-popup__wrapper')];
    const w = ws[ws.length - 1]; const b = w && w.querySelector('.close-btn');
    if (b) { b.click(); return { closed: true }; } return { closed: false };
  })()`);
  console.log('close', c.i, JSON.stringify(close));
  const now = await ev('performance.timeOrigin');
  if (now !== t0) { console.log('ABORT origin changed'); break; }
  await sleep(rand(1800, 3200));
}
fs.writeFileSync(path.join(OUT, 'scan.json'), JSON.stringify({ t0, eligible, results }, null, 2), 'utf8');
console.log('done', results.length);
