import fs from 'node:fs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';

async function cdp(method, params = {}) {
  const r = await fetch(base + '/cdp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method, params }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  return data.result;
}

const source = fs.readFileSync('scripts/inject-wasm-hook.js', 'utf8');
await cdp('Page.enable');
const result = await cdp('Page.addScriptToEvaluateOnNewDocument', { source, runImmediately: true });
console.log(JSON.stringify({ installed: true, identifier: result.identifier }, null, 2));
