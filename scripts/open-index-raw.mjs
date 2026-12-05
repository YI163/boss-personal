const base = 'http://127.0.0.1:9333';
async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await r.json();
}
async function ev(expression, awaitPromise = false) {
  const d = await post('/eval', { expression, awaitPromise });
  if (d.error) throw new Error(d.error);
  return d.value;
}
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => Math.round(a + Math.random() * (b - a));
const index = Number(process.argv[2] || 0);
const before = await ev(`performance.timeOrigin`);
await sleep(rand(250, 700));
const click = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  const c = d && d.querySelectorAll('.candidate-card-wrap')[${index}];
  if (!c) return { clicked: false };
  const name = (c.querySelector('.name')?.innerText || '').trim();
  (c.querySelector('.row.name-wrap') || c).click();
  return { clicked: true, name };
})()`);
console.log('click', JSON.stringify(click));
await new Promise(r => setTimeout(r, rand(4500, 6500)));
const read = await ev(`(async () => {
  const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
  if (!f) return { ok: false, reason: 'no c-resume' };
  const w = f.contentWindow;
  const c = w.document?.querySelector('canvas');
  const out = {
    ok: true, origin: performance.timeOrigin,
    frameVisibility: w.document?.visibilityState,
    marker: !!w.__bossCopyExactInstalled,
    hasRead: typeof w.__dshBossCopyRead === 'function',
    canvas: c ? { w: c.width, h: c.height, data: c.toDataURL().length } : null
  };
  if (out.hasRead) {
    try { out.read = await w.__dshBossCopyRead(2000); } catch (e) { out.readError = String(e); }
  }
  return out;
})()`, true);
console.log(JSON.stringify(read, null, 2));
if (read && read.ok) {
  await sleep(rand(400, 900));
  const close = await ev(`(() => {
    const wrappers = [...document.querySelectorAll('.boss-popup__wrapper')];
    const w = wrappers[wrappers.length - 1];
    const btn = w && w.querySelector('.close-btn');
    if (btn) { btn.click(); return { closed: true }; }
    return { closed: false };
  })()`);
  console.log('close', JSON.stringify(close));
  await sleep(rand(500, 1100));
}
