const base = 'http://127.0.0.1:9333';
async function ev(expression, awaitPromise = false) {
  const r = await fetch(base + '/eval', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expression, awaitPromise }),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d.value;
}
const i = Number(process.argv[2] || 0);
const before = await ev('performance.timeOrigin');
const click = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  const c = d && d.querySelectorAll('.candidate-card-wrap')[${i}];
  if (!c) return { clicked: false };
  const name = (c.querySelector('.name')?.innerText || '').trim();
  (c.querySelector('.row.name-wrap') || c).click();
  return { clicked: true, name };
})()`);
await new Promise(r => setTimeout(r, 5000));
const state = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
  return { before: ${JSON.stringify(before)}, after: performance.timeOrigin, popup: !!document.querySelector('.boss-popup__wrapper'), frame: !!f, src: f?.src || null };
})()`);
console.log(JSON.stringify({ click, state }, null, 2));
