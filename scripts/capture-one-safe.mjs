const base = 'http://127.0.0.1:9333';
async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await r.json();
}
async function evalMain(expression, awaitPromise = false) {
  const d = await post('/eval', { expression, awaitPromise });
  if (d.error) throw new Error(d.error);
  return d.value;
}
async function state() {
  return await evalMain(`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
    const d = f && f.contentDocument;
    const cards = d ? [...d.querySelectorAll('.candidate-card-wrap')] : [];
    return {
      timeOrigin: performance.timeOrigin,
      visibility: document.visibilityState,
      hasFocus: document.hasFocus(),
      cards: cards.length,
      names: cards.slice(0, 3).map(c => (c.querySelector('.name')?.innerText || '').trim()),
      resumes: [...document.querySelectorAll('iframe[src*="c-resume"]')].length
    };
  })()`);
}
const before = await state();
console.log('before', JSON.stringify(before));
if (!before.cards) {
  console.log('no cards; stop');
  process.exit(0);
}
const click = await evalMain(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  const c = d && d.querySelector('.candidate-card-wrap');
  if (!c) return { clicked: false };
  const name = (c.querySelector('.name')?.innerText || '').trim();
  (c.querySelector('.row.name-wrap') || c).click();
  return { clicked: true, name };
})()`);
console.log('click', JSON.stringify(click));
for (let i = 0; i < 16; i++) {
  await new Promise(r => setTimeout(r, 300));
  const s = await state();
  if (s.timeOrigin !== before.timeOrigin) {
    console.log('ABORT timeOrigin changed', JSON.stringify(s));
    process.exit(2);
  }
  if (s.resumes > 0) {
    const read = await evalMain(`(async () => {
      const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
      const w = f.contentWindow;
      const c = w.document?.querySelector('canvas');
      const out = {
        frameVisibility: w.document?.visibilityState,
        marker: !!w.__bossCopyExactInstalled,
        hasRead: typeof w.__dshBossCopyRead === 'function',
        canvas: c ? { w: c.width, h: c.height, data: c.toDataURL().length } : null
      };
      if (out.hasRead) {
        try { out.read = await w.__dshBossCopyRead(1500); } catch (e) { out.readError = String(e); }
      }
      return out;
    })()`, true);
    console.log('resume', JSON.stringify(read));
    process.exit(0);
  }
}
console.log('timeout no resume');
process.exit(3);
