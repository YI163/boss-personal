import fs from 'node:fs';
import { PACING, between } from '../lib/pacing.mjs';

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
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const origin0 = await ev('performance.timeOrigin');
let clicked = false;
let attempts = 0;
for (let i = 0; i < 160; i++) {
  attempts = i + 1;
  const state = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
    const d = f && f.contentDocument;
    if (!d) return { ready: false };
    const sc = d.scrollingElement || d.documentElement;
    const btn = d.querySelector('.finished-wrap .btn-refresh');
    const cards = d.querySelectorAll('.candidate-card-wrap').length;
    const text = (d.body.innerText || '').slice(-120);
    if (!btn) {
      sc.scrollTop = sc.scrollHeight;
      d.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
    return { ready: true, cards, hasButton: !!btn, btnText: btn ? (btn.innerText || '').trim() : '', text };
  })()`);
  if (!state.ready) throw new Error('recommend iframe missing');
  if (state.hasButton) {
    await sleep(between(PACING.beforeRefreshClickMs));
    await ev(`(() => {
      const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
      const d = f.contentDocument;
      const btn = d.querySelector('.finished-wrap .btn-refresh');
      if (!btn) return false;
      btn.click();
      return true;
    })()`);
    clicked = true;
    break;
  }
  await sleep(between(PACING.scrollDelayMs));
}
if (!clicked) {
  console.log(JSON.stringify({ clicked: false, attempts, origin0, reason: 'refresh button not found after scrolling' }, null, 2));
  process.exit(2);
}
let after = null;
await sleep(between(PACING.afterRefreshClickMs));
for (let i = 0; i < 30; i++) {
  await sleep(400);
  after = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
    const d = f && f.contentDocument;
    return {
      timeOrigin: performance.timeOrigin,
      cards: d ? d.querySelectorAll('.candidate-card-wrap').length : 0,
      hasButton: !!(d && d.querySelector('.finished-wrap .btn-refresh')),
      url: location.href
    };
  })()`);
  if (after.timeOrigin !== origin0) break;
  if (after.cards >= 15 && !after.hasButton) break;
}
const ok = after && after.timeOrigin === origin0 && after.cards >= 15 && !after.hasButton;
console.log(JSON.stringify({ clicked: true, attempts, origin0, after, ok }, null, 2));
process.exit(ok ? 0 : 3);
