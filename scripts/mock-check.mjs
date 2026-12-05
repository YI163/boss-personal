const info = await fetch('http://127.0.0.1:9336/json/version').then((r) => r.json());
const ws = new WebSocket(info.webSocketDebuggerUrl);
const pending = new Map();
let seq = 0;
ws.onmessage = (event) => {
  const m = JSON.parse(event.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  }
};
await new Promise((resolve, reject) => {
  const t = setTimeout(() => reject(new Error('ws timeout')), 10000);
  ws.onopen = () => { clearTimeout(t); resolve(); };
  ws.onerror = () => reject(new Error('ws error'));
});
function send(method, params = {}, sessionId) {
  const id = ++seq;
  const message = { id, method, params };
  if (sessionId) message.sessionId = sessionId;
  ws.send(JSON.stringify(message));
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    setTimeout(() => { if (pending.delete(id)) reject(new Error('timeout ' + method)); }, 10000);
  });
}
const { targetInfos } = await send('Target.getTargets');
const page = targetInfos.find((t) => t.type === 'page' && t.url.includes('mock-boss.html'));
if (!page) throw new Error('mock page not found');
const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
await send('Runtime.enable', {}, sessionId);
let metrics = null;
for (let i = 0; i < 30; i++) {
  const r = await send('Runtime.evaluate', {
    expression: `({url: location.href, ready: !!window.__mockMetrics, metrics: window.__mockMetrics || null, status: document.querySelector('#run-status')?.textContent || null})`,
    returnByValue: true,
  }, sessionId);
  const value = r.result?.value;
  if (value?.ready) { metrics = value; break; }
  await new Promise((r) => setTimeout(r, 500));
}
console.log(JSON.stringify(metrics, null, 2));
if (metrics?.metrics?.results) {
  for (const a of metrics.metrics.results) {
    console.log(`${a.candidate.name}\t${a.recommendation.code}\t${a.overall}\t海外${a.months.overseas}\t社区${a.months.directCommunity}\t社媒${a.months.directSocial}\t${a.hard.overseas.status}\t${a.evidence.grade}`);
  }
}
ws.close();
