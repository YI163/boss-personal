const bridge = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';

async function evalMain(expression, awaitPromise = false) {
  const r = await fetch(bridge + '/cdp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'Runtime.evaluate', params: { expression, returnByValue: true, awaitPromise } }),
  });
  const d = await r.json();
  if (d.result?.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 1200));
  return d.result?.result?.value;
}

const click = await evalMain(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  if (!d) return { error: 'recommend iframe missing' };
  const cards = [...d.querySelectorAll('.candidate-card-wrap')];
  const c = cards[0];
  if (!c) return { clicked: false, cards: 0 };
  const name = (c.querySelector('.name')?.innerText || '').trim();
  (c.querySelector('.row.name-wrap') || c).click();
  return { clicked: true, name, cards: cards.length, topVisibility: document.visibilityState };
})()`);
console.log(JSON.stringify({ click }, null, 2));

let read = null;
for (let i = 0; i < 16; i++) {
  await new Promise(r => setTimeout(r, 250));
  read = await evalMain(`(async () => {
    const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
    if (!f) return { waiting: true, topVisibility: document.visibilityState };
    const w = f.contentWindow;
    const canvas = w.document?.querySelector('canvas');
    const out = {
      topVisibility: document.visibilityState,
      frameVisibility: w.document?.visibilityState,
      href: w.location.href,
      marker: !!w.__bossCopyExactInstalled,
      hasRead: typeof w.__dshBossCopyRead === 'function',
      canvas: canvas ? { w: canvas.width, h: canvas.height, data: canvas.toDataURL().length } : null,
    };
    if (out.hasRead) {
      try { out.read = await w.__dshBossCopyRead(1200); } catch (e) { out.readError = String(e); }
    }
    return out;
  })()`, true);
  if (read && read.read && read.read.text) break;
}
console.log(JSON.stringify({ read }, null, 2));
