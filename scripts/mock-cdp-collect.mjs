import fs from 'node:fs';
import path from 'node:path';
import { formatAssessment } from '../lib/assess.mjs';

const CDP_PORT = process.env.CDP_PORT || 9337;
const MOCK_URL = 'http://127.0.0.1:9342/mock-boss.html';
const OUT_JSON = 'data/mock-cdp-run.json';
const OUT_MD = 'data/mock-cdp-report.md';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const info = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`).then((r) => r.json());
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
    setTimeout(() => { if (pending.delete(id)) reject(new Error('timeout ' + method)); }, 15000);
  });
}

const { targetInfos } = await send('Target.getTargets');
const page = targetInfos.find((t) => t.type === 'page' && t.url.includes('mock-boss.html'));
if (!page) throw new Error('mock page target not found');
const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId);
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result?.value;
}

const startOrigin = await evaluate('performance.timeOrigin');
const cards = await evaluate(`[...document.querySelectorAll('.candidate-card')].map((c) => ({ id: c.dataset.id, name: c.querySelector('.name')?.textContent.trim() || '' }))`);
if (!Array.isArray(cards) || cards.length !== 15) throw new Error('unexpected card count: ' + JSON.stringify(cards));

const EXTRACT = `(() => {
  const body = document.querySelector('#detail-body');
  const periodParts = (text) => String(text || '').split(/\\s*-\\s*/);
  const work = [...body.querySelectorAll('.work-item')].map((item) => {
    const parts = periodParts(item.querySelector('.work-period')?.textContent.trim() || '');
    return {
      company: item.querySelector('.work-company')?.textContent.trim() || '',
      position: item.querySelector('.work-position')?.textContent.trim() || '',
      start: parts[0] || '', end: parts[1] || '',
      desc: [...item.querySelectorAll('li')].map((li) => li.textContent.trim()),
    };
  });
  const projects = [...body.querySelectorAll('.project-item')].map((item) => {
    const parts = periodParts(item.querySelector('.project-period')?.textContent.trim() || '');
    return {
      name: item.querySelector('.project-name')?.textContent.trim() || '',
      roleName: item.querySelector('.project-role')?.textContent.trim() || '',
      startDate: parts[0] || '', endDate: parts[1] || '',
    };
  });
  const education = [...body.querySelectorAll('.edu-item')].map((item) => ({
    school: item.querySelector('.edu-school')?.textContent.trim() || '',
    major: item.querySelector('.edu-major')?.textContent.trim() || '',
    degreeName: (item.querySelector('.edu-major')?.textContent || '').split('·').pop().trim(),
  }));
  const meta = body.querySelector('.detail-meta')?.textContent || '';
  const cityLine = body.querySelector('.detail-city')?.textContent || '';
  return {
    name: body.querySelector('.detail-name')?.childNodes[0]?.textContent.trim() || '',
    city: (cityLine.match(/期望职位：([^|]+)/) || [])[1]?.trim() || '',
    salary: (cityLine.match(/\\|\\s*([0-9Kk\\-]+)\\s*$/) || [])[1]?.trim() || '',
    availability: meta.split('|').pop().trim(),
    work, projects, education,
    fullText: body.innerText,
  };
})()`;

const results = [];
for (const card of cards) {
  await evaluate(`document.querySelector('.candidate-card[data-id="${card.id}"]').click(); true`);
  let open = false;
  for (let i = 0; i < 20; i++) {
    open = await evaluate(`document.querySelector('#detail-overlay').classList.contains('show')`);
    if (open) break;
    await sleep(25);
  }
  if (!open) throw new Error('detail did not open for ' + card.name);
  const candidate = await evaluate(EXTRACT);
  candidate.name = card.name;
  candidate.base = { name: card.name, city: candidate.city };
  const response = await fetch('http://127.0.0.1:9342/api/assess', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ candidate }),
  });
  if (!response.ok) throw new Error('assess HTTP ' + response.status);
  const data = await response.json();
  results.push(data.assessment);
  await evaluate(`document.querySelector('#close-detail').click(); true`);
  await sleep(60);
  const originNow = await evaluate('performance.timeOrigin');
  if (originNow !== startOrigin) throw new Error('PAGE RELOADED at ' + card.name);
  console.log(`[${results.length}/${cards.length}] ${card.name} -> ${data.assessment.recommendation.code}`);
}

const endOrigin = await evaluate('performance.timeOrigin');
const counts = results.reduce((acc, a) => { acc[a.recommendation.code] = (acc[a.recommendation.code] || 0) + 1; return acc; }, { A: 0, B: 0, C: 0, D: 0 });
const payload = {
  startedAt: new Date().toISOString(),
  source: 'cdp',
  pageUrl: page.url,
  timeOriginStart: startOrigin,
  timeOriginEnd: endOrigin,
  reloadDetected: endOrigin !== startOrigin,
  counts,
  results: results.map((assessment) => ({ assessment })),
};
fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify(payload, null, 2), 'utf8');
const lines = [
  '# 模拟测试报告（CDP 采集）',
  '',
  `- 页面：${page.url}`,
  `- 候选人数：${results.length}`,
  `- 页面重载：${payload.reloadDetected ? '是（失败）' : '否'}`,
  `- 建议分布：A ${counts.A} / B ${counts.B} / C ${counts.C} / D ${counts.D}`,
  '',
  '> 合成数据；本报告验证 CDP 点击、读取、评估链路，不涉及 BOSS。',
  '',
];
for (const a of results) {
  lines.push('## ' + a.candidate.name, '```text', formatAssessment(a), '```', '');
}
fs.writeFileSync(OUT_MD, lines.join('\n'), 'utf8');
console.log(JSON.stringify({ count: results.length, reloadDetected: payload.reloadDetected, counts, saved: [OUT_JSON, OUT_MD] }, null, 2));
ws.close();
