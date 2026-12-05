import fs from 'node:fs';
import path from 'node:path';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const outDir = path.resolve('data/attachments');
fs.mkdirSync(outDir, { recursive: true });

const indexPath = path.join(outDir, 'chat-attachment-index.json');
if (!fs.existsSync(indexPath)) {
  console.error('missing data/attachments/chat-attachment-index.json');
  console.error('run: node scripts/index-chat-attachments.mjs');
  process.exit(2);
}
const index = JSON.parse(fs.readFileSync(indexPath, 'utf8'));
const targets = (index.chatsWithFile || []).map((item) => ({
  name: item.name || item.id,
  id: item.id,
  file: item.fileName || '',
}));
if (!targets.length) {
  console.error('no chat attachments found in index');
  process.exit(2);
}

function safeName(name) {
  return name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
}

async function evaluate(expression) {
  const r = await fetch(base + '/eval', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expression }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
  return data.value;
}

const results = [];
for (const target of targets) {
  const expr = `(async () => {
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const clean = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
    const before = { href: location.href, timeOrigin: performance.timeOrigin };
    document.querySelectorAll('.boss-popup__wrapper').forEach((el) => el.remove());
    await sleep(100);
    const item = document.querySelector('.geek-item[data-id="${target.id}"]');
    if (!item) return { ok: false, error: 'chat item not found', before };
    item.click();
    for (let i = 0; i < 30; i++) {
      await sleep(100);
      if ([...document.querySelectorAll('.resume-btn-file')].some((b) => b.offsetWidth || b.offsetHeight)) break;
    }
    const fileBtn = [...document.querySelectorAll('.resume-btn-file')].find((b) => b.offsetWidth || b.offsetHeight);
    if (!fileBtn) return { ok: false, error: 'attachment button missing', before, body: clean(document.body.innerText).slice(0, 800) };
    fileBtn.click();
    let src = '';
    for (let i = 0; i < 60; i++) {
      await sleep(100);
      const frame = [...document.querySelectorAll('iframe')].find((f) => /pdf-viewer-b/.test(f.src));
      if (frame) { src = frame.src; break; }
    }
    if (!src) return { ok: false, error: 'pdf viewer frame missing', before, body: clean(document.body.innerText).slice(0, 800), iframes: [...document.querySelectorAll('iframe')].map((f) => f.src).filter(Boolean).slice(-10) };
    const inner = new URL(src).searchParams.get('url');
    if (!inner) return { ok: false, error: 'pdf url param missing', src };
    const innerUrl = new URL(inner, location.origin).href;
    const res = await fetch(innerUrl, { credentials: 'include' });
    const buf = new Uint8Array(await res.arrayBuffer());
    let binary = '';
    const chunk = 0x2000;
    for (let i = 0; i < buf.length; i += chunk) binary += String.fromCharCode(...buf.subarray(i, i + chunk));
    const base64 = btoa(binary);
    const afterFetch = { href: location.href, timeOrigin: performance.timeOrigin };
    document.querySelectorAll('.boss-popup__wrapper').forEach((el) => el.remove());
    return { ok: true, before, afterFetch, afterCleanup: { href: location.href, timeOrigin: performance.timeOrigin }, src, innerUrl, status: res.status, contentType: res.headers.get('content-type'), bytes: buf.length, base64 };
  })()`;
  process.stdout.write(`fetching ${target.name} ... `);
  try {
    const value = await evaluate(expr);
    if (!value || !value.ok) {
      console.log('FAILED', JSON.stringify(value));
      results.push({ name: target.name, id: target.id, file: target.file, ok: false, error: value?.error, detail: value });
      continue;
    }
    const out = path.join(outDir, safeName(target.name) + '.pdf');
    fs.writeFileSync(out, Buffer.from(value.base64, 'base64'));
    const meta = { ...value, base64: undefined };
    console.log('OK', value.bytes, 'bytes ->', out);
    results.push({ name: target.name, id: target.id, sourceFile: target.file, ok: true, out, ...meta });
  } catch (error) {
    console.log('ERROR', error.message);
    results.push({ name: target.name, id: target.id, file: target.file, ok: false, error: error.message });
  }
}

const report = path.join(outDir, 'fetch-report.json');
fs.writeFileSync(report, JSON.stringify(results, null, 2));
console.log('report', report);
console.log(JSON.stringify(results.map((r) => ({ name: r.name, ok: r.ok, bytes: r.bytes, error: r.error })), null, 2));
