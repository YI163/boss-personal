import fs from 'node:fs';

const url = process.argv[2] || 'http://127.0.0.1:9340/neutral.html';
const scriptFile = process.argv[3] || 'scripts/expr-close-extra-dialogs.js';
const expression = fs.readFileSync(scriptFile, 'utf8');
const info = await fetch('http://127.0.0.1:9335/json/version').then(r => r.json());
const ws = new WebSocket(info.webSocketDebuggerUrl);
const pending = new Map();
let seq = 0;
const events = [];

ws.onmessage = (event) => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
    return;
  }
  if (m.method) events.push(m);
};
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('ws timeout')), 10000);
  ws.onopen = () => { clearTimeout(t); resolve(); };
  ws.onerror = () => reject(new Error('ws error'));
});

function send(method, params = {}, sessionId) {
  const id = ++seq;
  const msg = { id, method, params };
  if (sessionId) msg.sessionId = sessionId;
  ws.send(JSON.stringify(msg));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => { if (pending.delete(id)) reject(new Error('timeout ' + method)); }, 10000);
  });
}

const { targetId } = await send('Target.createTarget', { url });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
await new Promise(r => setTimeout(r, 500));

let evalError = null;
try {
  await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
} catch (error) {
  evalError = error.message;
}
await new Promise(r => setTimeout(r, 1500));

let state = null;
try {
  const r = await send('Runtime.evaluate', {
    expression: `({url: location.href, timeOrigin: performance.timeOrigin, log: window.__testLog || null, popups: document.querySelectorAll('.boss-popup__wrapper').length})`,
    returnByValue: true,
  }, sessionId);
  state = r.result?.value ?? r;
} catch (error) {
  state = { evalAfterError: error.message };
}

const navEvents = events
  .filter(e => e.method === 'Page.frameRequestedNavigation' || e.method === 'Page.frameNavigated' || e.method === 'Page.loadEventFired')
  .map(e => ({ method: e.method, reason: e.params?.reason, url: e.params?.url || e.params?.frame?.url, type: e.params?.type, frameId: e.params?.frameId || e.params?.frame?.id }));

console.log(JSON.stringify({ testedUrl: url, scriptFile, evalError, state, navEvents }, null, 2));
await send('Target.closeTarget', { targetId });
ws.close();
