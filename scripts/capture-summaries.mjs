// Pull the IFRAME_DONE resume summaries already captured in the live BOSS page.
// This is read-only: it calls the existing CDP bridge over localhost, never opens
// a candidate, navigates, refreshes, favorites anyone, or sends a message.
import fs from 'node:fs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const outFile = process.argv[2] || 'data/live-summaries.json';
const rawFile = process.argv[3] || 'data/live-summaries.raw.json';

const expression = `(() => {
  const msgs = Array.isArray(window.__dshResumeMessages) ? window.__dshResumeMessages : [];
  return msgs.map((m) => ({
    at: m.at || null,
    type: m.type || null,
    connectionId: m.connectionId == null ? null : m.connectionId,
    abstractData: (m.data && m.data.abstractData) || null,
  })).filter((m) => m.abstractData);
})()`;

const r = await fetch(base + '/eval', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ expression }),
});
const payload = await r.json();
if (!r.ok) throw new Error(payload.error || `bridge HTTP ${r.status}`);

const raw = Array.isArray(payload.value) ? payload.value : [];
const unique = [];
const seen = new Set();
for (const item of raw) {
  const a = item.abstractData || {};
  const b = a.geekBaseInfo || {};
  const key = b.encryptGeekId || [b.name, (a.geekWorkExpList || [])[0]?.company, (a.geekWorkExpList || [])[0]?.startYearMonStr].join('|');
  if (seen.has(key)) continue;
  seen.add(key);
  unique.push({ capturedAt: new Date().toISOString(), ...a });
}

fs.writeFileSync(outFile, JSON.stringify(unique, null, 2) + '\n', 'utf8');
fs.writeFileSync(rawFile, JSON.stringify(raw, null, 2) + '\n', 'utf8');
console.log(JSON.stringify({
  file: outFile,
  rawFile,
  count: unique.length,
  names: unique.map((a) => a.geekBaseInfo?.name || '(未命名)'),
}, null, 2));
