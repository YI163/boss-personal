// Continuously scroll the recommend iframe with real wheel events so the page visibly moves and loads cards.
// It never navigates or reloads the browser; at the true end it clicks the page's own "刷新" button.
import { setTimeout as sleep } from 'node:timers/promises';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const maxCycles = Number(process.env.MAX_CYCLES || 200);
const delayMs = Number(process.env.SCROLL_DELAY_MS || 2200);

async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

const stateExpr = `(() => {
  const f=[...document.querySelectorAll('iframe[src*="recommend"]')].find(x=>(x.src||'').includes('/web/frame/recommend'));
  const d=f && f.contentDocument;
  if (!d) return { cards:0, top:0, h:0, footer:false };
  const el=d.documentElement;
  return { cards:d.querySelectorAll('.candidate-card-wrap').length, top:Math.round(el.scrollTop), h:el.scrollHeight, footer:!!d.querySelector('.finished-wrap .btn-refresh') };
})()`;

const refreshExpr = `(() => {
  const f=[...document.querySelectorAll('iframe[src*="recommend"]')].find(x=>(x.src||'').includes('/web/frame/recommend'));
  const d=f && f.contentDocument;
  const b=d && d.querySelector('.finished-wrap .btn-refresh');
  if (!b) return { clicked:false };
  b.click();
  return { clicked:true };
})()`;

const wheel = { type: 'mouseWheel', x: 700, y: 500, deltaX: 0, deltaY: 700 };

let last = null;
for (let i = 1; i <= maxCycles; i++) {
  try {
    await post('/cdp', { method: 'Input.dispatchMouseEvent', params: wheel });
    await sleep(delayMs);
    const s = (await post('/eval', { expression: stateExpr })).value;
    if (!last || s.cards !== last.cards || s.footer) {
      console.log(JSON.stringify({ cycle: i, ...s, at: new Date().toISOString() }));
      last = s;
    }
    if (s.footer) {
      console.log(JSON.stringify({ cycle: i, action: 'page-refresh', ...s }));
      const r = (await post('/eval', { expression: refreshExpr })).value;
      console.log(JSON.stringify({ cycle: i, refresh: r }));
      await sleep(2500);
    }
  } catch (e) {
    console.error(JSON.stringify({ cycle: i, error: String(e && e.message || e) }));
    await sleep(3000);
  }
}
console.log(JSON.stringify({ done: true, cycles: maxCycles }));
