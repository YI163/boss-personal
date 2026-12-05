const base = process.argv[2] || 'http://127.0.0.1:9333';
const step = Number(process.argv[3] || 700);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const post = async (path, data) => {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data || {}) });
  const t = await r.text();
  if (!r.ok) throw new Error(t);
  return JSON.parse(t);
};
const expr = `(() => {
  const f = document.querySelector('iframe[src*="frame/recommend"]');
  const d = f && f.contentDocument;
  const w = f && f.contentWindow;
  if (!d || !w) return { ok:false };
  const before = { cards: d.querySelectorAll('.candidate-card-wrap').length, top: w.scrollY, h: d.documentElement.scrollHeight };
  w.scrollBy(0, ${step});
  return { ok:true, before };
})()`;
const r1 = await post('/eval', { expression: expr, awaitPromise: false });
await sleep(1800);
const r2 = await post('/eval', { expression: `(() => {
  const f = document.querySelector('iframe[src*="frame/recommend"]');
  const d = f && f.contentDocument;
  const w = f && f.contentWindow;
  if (!d || !w) return { ok:false };
  return { ok:true, cards: d.querySelectorAll('.candidate-card-wrap').length, top: w.scrollY, h: d.documentElement.scrollHeight, footer: !!d.querySelector('.finished-wrap .btn-refresh') };
})()`, awaitPromise: false });
console.log(JSON.stringify({ step, before: r1.result, after: r2.result }, null, 2));
