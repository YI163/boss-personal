// Persistent single CDP connection to the user's main Edge.
// Edge prompts once per WebSocket; this process keeps that one socket alive and
// exposes a tiny localhost HTTP bridge so later commands never reconnect.
// Usage: node scripts/session.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const PORT = Number(process.env.CDP_BRIDGE_PORT || 9333);
const edgeUserData = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'User Data');
const [devtoolsPort, wsPath] = fs.readFileSync(path.join(edgeUserData, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/);
const wsUrl = `ws://127.0.0.1:${devtoolsPort}${wsPath}`;

class CDP {
  constructor(ws) { this.ws = ws; this.seq = 0; this.pending = new Map(); this.session = null; this.events = []; this.waiters = []; }
  static async connect() {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('WebSocket open timeout; Edge authorization not completed')), 180_000);
      ws.onopen = () => { clearTimeout(timer); resolve(); };
      ws.onerror = () => { clearTimeout(timer); reject(new Error('WebSocket handshake failed')); };
    });
    const c = new CDP(ws);
    ws.onmessage = event => {
      const m = JSON.parse(event.data);
      if (m.id && c.pending.has(m.id)) {
        const p = c.pending.get(m.id); c.pending.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
        return;
      }
      if (m.method) {
        c.events.push(m);
        if (c.events.length > 500) c.events.splice(0, c.events.length - 500);
        for (let i = c.waiters.length - 1; i >= 0; i--) {
          const w = c.waiters[i];
          if (w.method && m.method !== w.method) continue;
          if (w.urlContains && !JSON.stringify(m.params || {}).includes(w.urlContains)) continue;
          c.waiters.splice(i, 1);
          clearTimeout(w.timer);
          w.resolve(m);
        }
      }
    };
    ws.onclose = () => { console.error('CDP socket closed'); process.exit(3); };
    return c;
  }
  waitFor(method, urlContains, timeoutMs = 30_000) {
    const existing = [...this.events].reverse().find(m =>
      (!method || m.method === method) && (!urlContains || JSON.stringify(m.params || {}).includes(urlContains)));
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve, reject) => {
      const waiter = { method, urlContains, resolve, timer: null };
      waiter.timer = setTimeout(() => {
        const i = this.waiters.indexOf(waiter);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error('timeout waiting for ' + method + ' ' + urlContains));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }
  send(method, params = {}) {
    const id = ++this.seq;
    const msg = { id, method, params };
    if (this.session) msg.sessionId = this.session;
    this.ws.send(JSON.stringify(msg));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => { if (this.pending.delete(id)) reject(new Error('timeout ' + method)); }, 30_000);
    });
  }
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 1200));
    return r.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

function json(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(data) });
  res.end(data);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

let cdp = null;
let pageUrl = '';
let targetId = '';

async function attach() {
  const { targetInfos } = await cdp.send('Target.getTargets');
  const page = targetInfos.find(t => t.type === 'page' && /zhipin\.com/.test(t.url));
  if (!page) throw new Error('找不到 BOSS 页面');
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  cdp.session = sessionId;
  pageUrl = page.url;
  targetId = page.targetId;
  // Keep the renderer "focused/visible" without bringing the Edge window to the
  // foreground. This lets the resume canvas paint while avoiding the window-focus
  // route reset that reloads the recommend iframe.
  try {
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  } catch (error) {
    console.error('focus emulation unavailable:', error.message);
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && req.url === '/status') {
      return json(res, 200, { ready: !!cdp, pageUrl, targetId, events: cdp.events.length });
    }
    if (req.method === 'GET' && req.url === '/events') {
      return json(res, 200, { events: cdp.events.slice(-200) });
    }
    if (req.method === 'POST' && req.url === '/clear') {
      cdp.events.length = 0;
      return json(res, 200, { cleared: true });
    }
    if (req.method === 'POST' && req.url === '/wait') {
      const body = JSON.parse(await readBody(req));
      const event = await cdp.waitFor(body.method, body.urlContains, body.timeoutMs || 30_000);
      return json(res, 200, { event });
    }
    if (req.method === 'GET' && req.url === '/targets') {
      const result = await cdp.send('Target.getTargets');
      return json(res, 200, result);
    }
    if (req.method === 'POST' && req.url === '/eval') {
      const body = JSON.parse(await readBody(req));
      if (typeof body.expression !== 'string' || !body.expression) return json(res, 400, { error: 'expression required' });
      const value = await cdp.evaluate(body.expression);
      return json(res, 200, { value });
    }
    if (req.method === 'POST' && req.url === '/cdp') {
      const body = JSON.parse(await readBody(req));
      if (!body.method) return json(res, 400, { error: 'method required' });
      const result = await cdp.send(body.method, body.params || {});
      return json(res, 200, { result });
    }
    if (req.method === 'POST' && req.url === '/reattach') {
      cdp.session = null;
      await attach();
      return json(res, 200, { pageUrl, targetId });
    }
    return json(res, 404, { error: 'not found' });
  } catch (error) {
    return json(res, 500, { error: error.message });
  }
});

console.error('connecting one CDP socket; if Edge shows an authorization dialog, allow it once');
cdp = await CDP.connect();
await attach();
server.listen(PORT, '127.0.0.1', () => {
  console.error(`READY http://127.0.0.1:${PORT}/status page=${pageUrl}`);
});
