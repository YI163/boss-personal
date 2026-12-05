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
const state = () => ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  const sc = d && (d.scrollingElement || d.documentElement);
  return {
    origin: performance.timeOrigin,
    cards: d ? d.querySelectorAll('.candidate-card-wrap').length : 0,
    footer: !!(d && d.querySelector('.finished-wrap .btn-refresh')),
    scrollTop: sc ? sc.scrollTop : 0,
    scrollHeight: sc ? sc.scrollHeight : 0,
    text: d ? (d.body.innerText || '').slice(-80) : '',
  };
})()`);

const before = await state();
if (!before.cards) {
  console.log(JSON.stringify({ ok: false, reason: 'recommend missing', before }, null, 2));
  process.exit(2);
}
await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f.contentDocument;
  const sc = d.scrollingElement || d.documentElement;
  sc.scrollTop = sc.scrollHeight;
  d.dispatchEvent(new Event('scroll', { bubbles: true }));
  return true;
})()`);
await sleep(between(PACING.scrollDelayMs) + 900);
const after = await state();
const changed = after.cards !== before.cards;
console.log(JSON.stringify({
  ok: after.origin === before.origin,
  before, after, changed,
  atEnd: after.footer,
}, null, 2));
process.exit(after.origin === before.origin ? 0 : 3);
