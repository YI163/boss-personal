import fs from 'node:fs';
import path from 'node:path';

const bridge = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const sourcePath = path.resolve('..', '..', 'boss-copy-ext-ref', 'boss-copy-ext', 'capture-v3.js');
const capture = fs.readFileSync(sourcePath, 'utf8');
const wrapper = `
;(() => {
  if (!/\\/web\\/frame\\/c-resume\\//.test(location.pathname)) return;
  window.__bossCopyExactInstalled = true;
  window.__dshBossCopyRead = (timeout = 900) => new Promise((resolve) => {
    const id = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random();
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; window.removeEventListener('message', on); resolve({ text: '', collapsed: false, timeout: true }); } }, timeout);
    function on(e) {
      if (e.source !== window || e.origin !== location.origin) return;
      const d = e.data;
      if (!d || d.type !== 'BOSS_COPY_RENDERED_RESULT' || d.id !== id) return;
      done = true; clearTimeout(timer); window.removeEventListener('message', on);
      resolve({ text: typeof d.text === 'string' ? d.text : '', collapsed: !!d.collapsed });
    }
    window.addEventListener('message', on);
    window.postMessage({ type: 'BOSS_COPY_RENDERED_READ', id }, location.origin);
  });
})();
`;
const source = capture + wrapper;

async function cdp(method, params = {}) {
  const r = await fetch(bridge + '/cdp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, params }),
  });
  const data = await r.json();
  if (!r.ok || data.result?.error) throw new Error(JSON.stringify(data).slice(0, 1200));
  return data.result;
}

await cdp('Page.enable');
const result = await cdp('Page.addScriptToEvaluateOnNewDocument', { source, runImmediately: true });
console.log(JSON.stringify({ sourcePath, sourceBytes: source.length, ...result }, null, 2));
