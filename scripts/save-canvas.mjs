import fs from 'node:fs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const expression = `(() => {
  const f = [...document.querySelectorAll('iframe[src*="/web/frame/c-resume/"]')].find(x => x.getClientRects().length);
  if (!f) return { error: 'no frame' };
  const c = f.contentWindow.document.querySelector('canvas#resume');
  if (!c) return { error: 'no canvas' };
  const data = c.toDataURL('image/png');
  return { width: c.width, height: c.height, len: data.length, data };
})()`;
const r = await fetch(base + '/eval', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ expression }),
});
const data = await r.json();
const v = data.value;
if (!v || !v.data) { console.log(JSON.stringify(v ?? data, null, 2)); process.exit(0); }
const buf = Buffer.from(v.data.split(',')[1], 'base64');
fs.writeFileSync(new URL('../data/canvas-current.png', import.meta.url), buf);
console.log(JSON.stringify({ width: v.width, height: v.height, chars: v.len, bytes: buf.length, file: 'data/canvas-current.png' }, null, 2));
