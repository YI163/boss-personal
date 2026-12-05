import fs from 'node:fs';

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
  return { clicked: true, name, cards: cards.length };
})()`);
console.log(JSON.stringify({ click }, null, 2));

const out = { click, initial: null, dims: null, scrolls: [], combined: '' };
for (let i = 0; i < 12; i++) {
  await new Promise(r => setTimeout(r, 250));
  const got = await evalMain(`(async () => {
    const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
    if (!f) return null;
    const w = f.contentWindow, d = w.document;
    const c = d.querySelector('canvas');
    let text = '';
    try { text = (await w.__dshBossCopyRead(800)).text; } catch (e) { text = ''; }
    const scrollables = [];
    for (const el of [d.documentElement, d.body, ...d.querySelectorAll('*')]) {
      try { if (el.scrollHeight > el.clientHeight + 2) scrollables.push({ tag: el.tagName, cls: String(el.className).slice(0, 50), sh: el.scrollHeight, ch: el.clientHeight, st: el.scrollTop }); } catch (e) {}
    }
    return { href: w.location.href, vis: w.document.visibilityState, text, canvas: c ? { w: c.width, h: c.height } : null, scrollables: scrollables.slice(0, 12) };
  })()`, true);
  if (!got) continue;
  if (!out.initial && got.text) out.initial = got.text;
  if (got.scrollables.length) out.dims = got.scrollables;
  const lines = got.text.split('\n').filter(Boolean);
  if (lines.length) out.scrolls.push({ top: got.scrollables[0]?.st ?? null, lines: lines.length });
  for (const line of lines) if (!out.combined.includes(line)) out.combined += (out.combined ? '\n' : '') + line;
  if (got.text) break;
}
console.log(JSON.stringify({ initialLen: out.initial?.length, dims: out.dims, firstLines: out.initial?.split('\n').slice(0, 8) }, null, 2));
console.log(out.initial || '');
fs.writeFileSync('data/visible-capture.json', JSON.stringify(out, null, 2));
