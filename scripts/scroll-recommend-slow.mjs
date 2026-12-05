// Smooth, randomized scroll of the recommend iframe; loads the next chunk only.
// Never refreshes or navigates.
const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => Math.round(a + Math.random() * (b - a));
async function post(path, body) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
const ev = async (expression, awaitPromise = false) =>
  (await post('/eval', { expression, awaitPromise })).value;

const stateExpr = `(() => {
  const f=[...document.querySelectorAll('iframe[src*="recommend"]')].find(x=>(x.src||'').includes('/web/frame/recommend'));
  const d=f && f.contentWindow.document;
  if (!d) return { cards: 0, top: 0, h: 0, footer: false };
  const el=d.documentElement;
  return { cards:d.querySelectorAll('.candidate-card-wrap').length, top:el.scrollTop, h:el.scrollHeight, footer:!!d.querySelector('.finished-wrap .btn-refresh') };
})()`;

const origin0 = await ev('performance.timeOrigin');
const before = await ev(stateExpr);
let state = before;

for (let n = 0; n < 26; n++) {
  const step = rand(120, 240);
  const pause = rand(120, 280);
  state = await ev(`(async () => {
    const f=[...document.querySelectorAll('iframe[src*="recommend"]')].find(x=>(x.src||'').includes('/web/frame/recommend'));
    const d=f && f.contentWindow.document;
    if (!d) return { cards: 0, top: 0, h: 0, footer: false };
    const el=d.documentElement;
    const target = Math.min(el.scrollTop + ${step}, el.scrollHeight);
    try { el.scrollTo({ top: target, behavior: 'smooth' }); } catch { el.scrollTop = target; }
    await new Promise(r=>setTimeout(r, ${pause}));
    return { cards:d.querySelectorAll('.candidate-card-wrap').length, top:el.scrollTop, h:el.scrollHeight, footer:!!d.querySelector('.finished-wrap .btn-refresh') };
  })()`, true);
  await sleep(rand(380, 760));
  if (state.footer) break;
}

await sleep(rand(900, 1600));
const after = await ev(stateExpr);
const origin1 = await ev('performance.timeOrigin');
console.log(JSON.stringify({
  before, state: after, after,
  origin0, origin1, sameOrigin: origin1 === origin0,
}, null, 2));
