// Read-only BOSS resume text reader for the user's main Edge via the existing DevToolsActivePort.
// One browser connection, one target attach, no Page.navigate/reload, no extension.
// Usage:
//   node scripts/read-main.mjs cards
//   node scripts/read-main.mjs full "李女士"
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
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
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
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => { if (this.pending.delete(id)) reject(new Error('timeout ' + method)); }, 30_000);
    });
  }
  async evaluate(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800));
    return r.result.value;
  }
  close() { try { this.ws.close(); } catch {} }
}

const quote = value => JSON.stringify(String(value));

async function main() {
  const [cmd = 'cards', name = ''] = process.argv.slice(2);
  const c = await CDP.connect();
  try {
    const { targetInfos } = await c.send('Target.getTargets');
    const page = targetInfos.find(t => t.type === 'page' && /zhipin\.com/.test(t.url));
    if (!page) throw new Error('找不到 BOSS 页面');
    const { sessionId } = await c.send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
    c.session = sessionId;

    const cardsExpr = `(() => {
      const f = [...document.querySelectorAll('iframe[src]')].find(x => x.src.includes('/web/frame/recommend'));
      const d = f && f.contentDocument;
      if (!d) return { error: 'recommend iframe missing', href: location.href };
      const cards = [...d.querySelectorAll('.candidate-card-wrap')].map((card, index) => ({
        index,
        name: ((card.querySelector('.name') || {}).innerText || '').trim(),
        text: (card.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 260),
      })).filter(x => x.name);
      return { href: location.href, count: cards.length, cards };
    })()`;

    if (cmd === 'cards') {
      const data = await c.evaluate(cardsExpr);
      console.log(JSON.stringify(data, null, 2));
      return;
    }

    if (cmd !== 'full' || !name) throw new Error('用法：node scripts/read-main.mjs full "姓名"');
    const click = await c.evaluate(`(() => {
      const old = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => !/\\bv-leave/.test(x.className));
      const oldModal = old.at(-1);
      const oldClose = oldModal && oldModal.querySelector('.close-btn');
      if (oldClose) oldClose.click();
      return true;
    })()`);
    await sleep(500);
    const clicked = await c.evaluate(`(() => {
      const f = [...document.querySelectorAll('iframe[src]')].find(x => x.src.includes('/web/frame/recommend'));
      const d = f && f.contentDocument;
      const cards = d ? [...d.querySelectorAll('.candidate-card-wrap')] : [];
      const card = cards.find(x => (((x.querySelector('.name') || {}).innerText || '').trim()) === ${quote(name)});
      if (!card) return { clicked: false, error: 'card not found' };
      const target = card.querySelector('.row.name-wrap') || card;
      target.click();
      return { clicked: true };
    })()`);
    if (!clicked.clicked) throw new Error(clicked.error || '点击失败');
    await sleep(1200);

    const read = `(() => {
      const modals = [...document.querySelectorAll('.boss-popup__wrapper, [role=dialog], .geek-detail-popup')]
        .filter(x => !/\\bv-leave/.test(x.className));
      const modal = modals.at(-1);
      if (!modal) return { open: false };
      const frames = [...modal.querySelectorAll('iframe[src]')].map(f => {
        const d = f.contentDocument;
        const body = d && d.body;
        const scrollables = d ? [...d.querySelectorAll('*')].filter(n => n.clientHeight > 80 && n.scrollHeight > n.clientHeight + 30)
          .map(n => ({ tag: n.tagName, cls: String(n.className || '').slice(0, 60), sh: n.scrollHeight, ch: n.clientHeight })).slice(0, 8) : [];
        return { src: (f.src || '').slice(0, 100), textLength: body ? (body.innerText || '').length : 0,
          text: body ? (body.innerText || '').trim() : '', scrollables };
      });
      const modalScrollables = [...modal.querySelectorAll('*')]
        .filter(n => n.clientHeight > 80 && n.scrollHeight > n.clientHeight + 30)
        .map(n => ({ tag: n.tagName, cls: String(n.className || '').slice(0, 60), sh: n.scrollHeight, ch: n.clientHeight })).slice(0, 12);
      const modalText = (modal.innerText || '').trim();
      const frameText = frames.map(f => f.text || '').join('\\n');
      return {
        open: true,
        modalText,
        frameText,
        modalLength: modalText.length,
        frameLength: frameText.length,
        frames,
        modalScrollables,
        shadowHosts: [...modal.querySelectorAll('*')].filter(n => n.shadowRoot).length,
      };
    })()`;

    let best = '';
    let snapshot = null;
    for (let attempt = 0; attempt < 40; attempt++) {
      snapshot = await c.evaluate(read);
      if (!snapshot.open) throw new Error('简历浮窗没有打开');
      const loadedText = (snapshot.frameText || '') + '\n' + (snapshot.modalText || '');
      if (loadedText.length > 600 || /工作经历|教育经历|项目经历/.test(loadedText)) break;
      await sleep(400);
    }
    const scrollOne = `(() => {
      const modal = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => !/\\bv-leave/.test(x.className)).at(-1);
      if (!modal) return { moved: false, reason: 'no modal' };
      const frames = [...modal.querySelectorAll('iframe[src]')];
      const roots = frames.map(f => f.contentDocument).filter(Boolean);
      roots.push(modal);
      const seen = new Set();
      let candidates = 0;
      for (const root of roots) {
        const nodes = [root, ...root.querySelectorAll('*')];
        for (const node of nodes) {
          if (!node || node.nodeType !== 1 || seen.has(node)) continue;
          seen.add(node);
          if (node.clientHeight < 80 || node.scrollHeight <= node.clientHeight + 30) continue;
          candidates++;
          const before = node.scrollTop || 0;
          node.scrollTop = before + 520;
          if (Math.abs((node.scrollTop || 0) - before) > 2) {
            return { moved: true, candidates, tag: node.tagName, cls: String(node.className || '').slice(0, 80), before, after: node.scrollTop };
          }
        }
      }
      return { moved: false, candidates };
    })()`;

    for (let i = 0; i < 9; i++) {
      snapshot = await c.evaluate(read);
      if (!snapshot.open) throw new Error('简历浮窗没有打开');
      const current = (snapshot.frameText || '') + '\n' + (snapshot.modalText || '');
      if (current.length > best.length) best = current;
      const scrollResult = await c.evaluate(scrollOne);
      console.log('scroll', i + 1, JSON.stringify(scrollResult));
      if (!scrollResult.moved) break;
      await sleep(420);
    }
    console.log(JSON.stringify({
      name, href: page.url, textLength: best.length,
      preview: best.slice(0, 300),
      tail: best.slice(-300),
      diagnostics: snapshot ? {
        modalLength: snapshot.modalLength,
        frameLength: snapshot.frameLength,
        frames: snapshot.frames,
        modalScrollables: snapshot.modalScrollables,
        shadowHosts: snapshot.shadowHosts,
      } : null,
    }, null, 2));
    const dir = path.join(os.tmpdir(), 'boss-main-read');
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, String(name).replace(/[\\/:*?"<>|]/g, '_') + '-' + Date.now() + '.txt');
    fs.writeFileSync(file, best, { mode: 0o600 });
    console.log('FILE=' + file);
    await c.evaluate(`(() => {
      const modals = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => !/\\bv-leave/.test(x.className));
      const modal = modals.at(-1);
      const btn = modal && modal.querySelector('.close-btn');
      if (btn) btn.click();
    })()`);
  } finally {
    c.close();
  }
}

main().then(() => process.exit(0)).catch(error => { console.error(error.message); process.exit(1); });
