const base = 'http://127.0.0.1:9333';
async function ev(expression) {
  const r = await fetch(base + '/eval', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expression, awaitPromise: true }),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d.value;
}
const before = await ev(`(() => {
  const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => {
    const r = p.getBoundingClientRect();
    return r.width > 50 && r.height > 50;
  });
  const p = pops.at(-1);
  if (!p) return { popups: 0, timeOrigin: performance.timeOrigin };
  const btns = [...p.querySelectorAll('.close-btn')].filter(b => {
    const r = b.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }).sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right);
  const btn = btns[0];
  if (!btn) return { popups: pops.length, noClose: true, timeOrigin: performance.timeOrigin };
  const rect = btn.getBoundingClientRect();
  btn.click();
  return { popups: pops.length, clicked: true, rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height }, timeOrigin: performance.timeOrigin };
})()`);
await new Promise(r => setTimeout(r, 700));
const after = await ev(`(() => ({
  popups: [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50).length,
  resumes: document.querySelectorAll('iframe[src*="c-resume"]').length,
  timeOrigin: performance.timeOrigin,
  visibility: document.visibilityState
}))()`);
console.log(JSON.stringify({ before, after, sameOrigin: before.timeOrigin === after.timeOrigin }, null, 2));
