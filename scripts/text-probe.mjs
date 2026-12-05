// One-shot text-layer probe for BOSS resume modal.
// Usage: node scripts/text-probe.mjs "尚女士"
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const edgeUserData = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'Edge', 'User Data');
const [port, wsPath] = fs.readFileSync(path.join(edgeUserData, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/);
const wsUrl = `ws://127.0.0.1:${port}${wsPath}`;

class CDP {
  constructor(ws) { this.ws = ws; this.seq = 0; this.pending = new Map(); this.session = null; }
  static async connect() {
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new CDP(ws);
    ws.onmessage = event => {
      const m = JSON.parse(event.data);
      if (m.id && c.pending.has(m.id)) {
        const p = c.pending.get(m.id); c.pending.delete(m.id);
        m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result);
      }
    };
    return c;
  }
  send(method, params = {}) {
    const id = ++this.seq;
    const msg = { id, method, params };
    if (this.session) msg.sessionId = this.session;
    this.ws.send(JSON.stringify(msg));
    return new Promise((res, rej) => {
      this.pending.set(id, { resolve: res, reject: rej });
      setTimeout(() => { if (this.pending.delete(id)) rej(new Error('timeout ' + method)); }, 20_000);
    });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

const q = s => JSON.stringify(String(s));

const readExpr = `(() => {
  const clean = (root) => {
    if (!root) return '';
    const clone = root.cloneNode(true);
    clone.querySelectorAll('script,style,noscript,template').forEach(n => n.remove());
    return (clone.textContent || '').replace(/\\s+/g, ' ').trim();
  };
  const modals = [...document.querySelectorAll('.boss-popup__wrapper, [role=dialog], .geek-detail-popup')]
    .filter(x => !/\\bv-leave/.test(x.className));
  const modal = modals.at(-1);
  if (!modal) return { open: false };
  const frames = [...modal.querySelectorAll('iframe[src]')].map(f => {
    const d = f.contentDocument;
    const body = d && d.body;
    return {
      src: (f.src || '').slice(0, 120),
      inner: body ? (body.innerText || '').trim() : '',
      content: body ? clean(body) : '',
      htmlLength: body ? (body.innerHTML || '').length : 0,
    };
  });
  return {
    open: true,
    modalInner: (modal.innerText || '').trim(),
    modalContent: clean(modal),
    frames,
    hiddenTextNodes: (() => {
      const walker = document.createTreeWalker(modal, NodeFilter.SHOW_TEXT);
      let n = 0, sample = '';
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!(node.nodeValue || '').trim()) continue;
        const el = node.parentElement;
        if (!el) continue;
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0) {
          n++;
          if (sample.length < 200) sample += node.nodeValue.trim().slice(0, 40) + ' | ';
        }
      }
      return { count: n, sample };
    })(),
  };
})()`;

async function main() {
  const name = process.argv[2];
  if (!name) throw new Error('用法：node scripts/text-probe.mjs "姓名"');
  const c = await CDP.connect();
  try {
    const { targetInfos } = await c.send('Target.getTargets');
    const page = targetInfos.find(t => t.type === 'page' && /zhipin\.com/.test(t.url));
    if (!page) throw new Error('找不到 BOSS 页面');
    const { sessionId } = await c.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
    c.session = sessionId;
    await c.eval(`(() => {
      const m = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => !/\\bv-leave/.test(x.className)).at(-1);
      const b = m && m.querySelector('.close-btn');
      if (b) b.click();
      return true;
    })()`);
    await sleep(500);
    const clicked = await c.eval(`(() => {
      const f = [...document.querySelectorAll('iframe[src]')].find(x => x.src.includes('/web/frame/recommend'));
      const d = f && f.contentDocument;
      const cards = d ? [...d.querySelectorAll('.candidate-card-wrap')] : [];
      const card = cards.find(x => (((x.querySelector('.name') || {}).innerText || '').trim()) === ${q(name)});
      if (!card) return false;
      (card.querySelector('.row.name-wrap') || card).click();
      return true;
    })()`);
    if (!clicked) throw new Error('找不到卡片：' + name);
    let snap = null;
    let bestContent = '';
    let bestInner = '';
    for (let i = 0; i < 20; i++) {
      await sleep(500);
      snap = await c.eval(readExpr);
      if (!snap.open) continue;
      bestContent = [snap.modalContent, ...snap.frames.map(f => f.content)].sort((a, b) => b.length - a.length)[0] || '';
      bestInner = [snap.modalInner, ...snap.frames.map(f => f.inner)].sort((a, b) => b.length - a.length)[0] || '';
      if (bestContent.length > 500 || /工作经历|教育经历/.test(bestContent)) break;
    }
    console.log(JSON.stringify({
      name,
      modalInnerLength: snap?.modalInner?.length || 0,
      modalContentLength: snap?.modalContent?.length || 0,
      frames: (snap?.frames || []).map(f => ({ src: f.src, inner: f.inner.length, content: f.content.length, html: f.htmlLength })),
      hidden: snap?.hiddenTextNodes,
      bestContentLength: bestContent.length,
      bestInnerLength: bestInner.length,
      bestPreview: (bestContent || bestInner).slice(0, 1200),
      bestTail: (bestContent || bestInner).slice(-500),
    }, null, 2));
    const dir = path.join(os.tmpdir(), 'boss-text-probe');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name.replace(/[\\/:*?"<>|]/g, '_') + '.txt'), bestContent || bestInner, { mode: 0o600 });
    await c.eval(`(() => {
      const m = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => !/\\bv-leave/.test(x.className)).at(-1);
      const b = m && m.querySelector('.close-btn'); if (b) b.click();
    })()`);
  } finally {
    c.close();
  }
}

main().then(() => process.exit(0)).catch(e => { console.error(e.message); process.exit(1); });
