// Talk to the persistent CDP bridge (scripts/session.mjs) over localhost only.
// Usage:
//   node scripts/bridge.mjs status
//   node scripts/bridge.mjs eval-file path/to/expr.js
//   node scripts/bridge.mjs cdp Page.getFrameTree
//   node scripts/bridge.mjs cdp Runtime.evaluate '{"expression":"1+1"}'
import fs from 'node:fs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const [cmd, ...rest] = process.argv.slice(2);

async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  return data;
}

if (cmd === 'status') {
  const r = await fetch(base + '/status');
  console.log(JSON.stringify(await r.json(), null, 2));
} else if (cmd === 'eval-file') {
  const expression = fs.readFileSync(rest[0], 'utf8');
  const data = await post('/eval', { expression });
  console.log(JSON.stringify(data.value, null, 2));
} else if (cmd === 'cdp') {
  const method = rest[0];
  const params = rest[1] ? JSON.parse(rest[1]) : {};
  const data = await post('/cdp', { method, params });
  console.log(JSON.stringify(data.result, null, 2));
} else if (cmd === 'cdp-file') {
  const method = rest[0];
  const params = JSON.parse(fs.readFileSync(rest[1], 'utf8'));
  const data = await post('/cdp', { method, params });
  console.log(JSON.stringify(data.result, null, 2));
} else if (cmd === 'cdp-body') {
  const paramsFile = rest[0];
  const out = rest[1];
  const params = JSON.parse(fs.readFileSync(paramsFile, 'utf8'));
  const data = await post('/cdp', { method: 'Network.getResponseBody', params });
  const result = data.result;
  if (!result || typeof result.body !== 'string') throw new Error('no response body');
  const text = result.base64Encoded ? Buffer.from(result.body, 'base64').toString('utf8') : result.body;
  fs.writeFileSync(out, text, { mode: 0o600 });
  console.log(JSON.stringify({ file: out, length: text.length, base64: !!result.base64Encoded }));
} else if (cmd === 'eval-context') {
  const expression = fs.readFileSync(rest[0], 'utf8');
  const contextId = Number(rest[1]);
  const data = await post('/cdp', {
    method: 'Runtime.evaluate',
    params: { expression, contextId, returnByValue: true, awaitPromise: true },
  });
  const r = data.result;
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 1200));
  console.log(JSON.stringify(r.result.value, null, 2));
} else if (cmd === 'eval-context-file') {
  const expression = fs.readFileSync(rest[0], 'utf8');
  const contextId = Number(rest[1]);
  const out = rest[2];
  const data = await post('/cdp', {
    method: 'Runtime.evaluate',
    params: { expression, contextId, returnByValue: true, awaitPromise: true },
  });
  const r = data.result;
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 1200));
  const value = r.result.value;
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  fs.writeFileSync(out, text, { mode: 0o600 });
  console.log(JSON.stringify({ file: out, length: text.length }));
} else {

  console.error('usage: status | eval-file <path> | cdp <method> [json]');
  process.exit(2);
}
