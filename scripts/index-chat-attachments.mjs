import fs from 'node:fs';
import path from 'node:path';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const outDir = path.resolve('data/attachments');
fs.mkdirSync(outDir, { recursive: true });

async function evaluate(expression) {
  const response = await fetch(base + '/eval', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expression }),
    signal: AbortSignal.timeout(30000),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data.value;
}

const expression = `(() => {
  const clean = (s) => String(s || '').replace(/\\s+/g, ' ').trim();
  if (!location.pathname.startsWith('/web/chat/index')) {
    return { ok: false, error: 'wrong page: expected /web/chat/index', href: location.href };
  }
  const items = [...document.querySelectorAll('.geek-item[data-id]')].map((el) => ({
    id: el.getAttribute('data-id'),
    name: clean(el.querySelector('.geek-name')?.textContent || el.getAttribute('data-name') || ''),
    preview: clean(el.innerText).slice(0, 400),
  }));
  const lines = String(document.body.innerText || '').split(/\\n+/).map((line) => line.trim()).filter(Boolean);
  const files = lines
    .filter((line) => /\\.(pdf|docx)\\b/i.test(line))
    .map((line) => {
      const match = line.match(/[^\\s，。；;]+\\.(?:pdf|docx)\\b/i);
      return { fileName: match ? match[0] : line, line };
    });
  const chatsWithFile = items
    .filter((item) => /\\.(pdf|docx)\\b/i.test(item.preview))
    .map((item) => ({ id: item.id, name: item.name, fileName: (item.preview.match(/[^\\s，。；;]+\\.(?:pdf|docx)\\b/i) || [])[0] || '' }));
  return {
    ok: true,
    href: location.href,
    timeOrigin: performance.timeOrigin,
    chatCount: items.length,
    files,
    chatsWithFile,
  };
})()`;

const value = await evaluate(expression);
if (!value || !value.ok) {
  console.error(JSON.stringify(value, null, 2));
  process.exit(2);
}

const out = path.join(outDir, 'chat-attachment-index.json');
fs.writeFileSync(out, JSON.stringify(value, null, 2));
console.log(JSON.stringify({
  page: value.href,
  sameOrigin: value.timeOrigin,
  chats: value.chatCount,
  visibleFileLines: value.files.length,
  chatsWithFile: value.chatsWithFile,
  wrote: out,
}, null, 2));
