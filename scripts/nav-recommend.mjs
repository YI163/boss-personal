import { PACING, between, sleep } from '../lib/pacing.mjs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
async function post(p, body) {
  const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return await r.json();
}
async function ev(expression) {
  const d = await post('/eval', { expression, awaitPromise: true });
  if (d.error) throw new Error(d.error);
  return d.value;
}

const before = await ev(`(() => ({ url: location.href, origin: performance.timeOrigin }))()`);
if (before.url.includes('/passport/') || before.url.includes('/verify')) {
  console.log(JSON.stringify({ ok: false, reason: 'verification-page', ...before }, null, 2));
  process.exit(2);
}
if (before.url.includes('/web/chat/recommend')) {
  console.log(JSON.stringify({ ok: true, already: true, ...before }, null, 2));
  process.exit(0);
}

await ev(`(() => {
  const items = [...document.querySelectorAll('a,li,div')]
    .filter(e => (e.innerText || '').trim() === '推荐牛人' && e.getBoundingClientRect().width > 0);
  const el = items.sort((a, b) => a.getBoundingClientRect().width - b.getBoundingClientRect().width)[0];
  if (el) el.click();
  return !!el;
})()`);
for (let i = 0; i < 20; i++) {
  await sleep(500);
  const st = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
    const d = f && f.contentDocument;
    return { url: location.href, origin: performance.timeOrigin, cards: d ? d.querySelectorAll('.candidate-card-wrap').length : 0 };
  })()`);
  if (st.url.includes('/web/chat/recommend') && st.cards >= 15) {
    console.log(JSON.stringify({ ok: true, before, after: st }, null, 2));
    process.exit(st.origin === before.origin ? 0 : 3);
  }
}
console.log(JSON.stringify({ ok: false, reason: 'recommend-not-loaded' }, null, 2));
process.exit(4);
