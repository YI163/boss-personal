import fs from 'node:fs';
import path from 'node:path';
import { parseResumeText } from './parse-resume.mjs';
import { assessResume } from '../lib/assess.mjs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';

async function post(p, body) {
  const r = await fetch(base + p, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await r.json();
}
async function ev(expression, awaitPromise = true) {
  const d = await post('/eval', { expression, awaitPromise });
  if (d.error) throw new Error(d.error);
  return d.value;
}

const result = await ev(`(async () => {
  const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
  if (!f) return { found: false, timeOrigin: performance.timeOrigin };
  const w = f.contentWindow;
  const d = f.contentDocument;
  const before = { timeOrigin: performance.timeOrigin, visibility: document.visibilityState, frameVisibility: w.document?.visibilityState };
  const scrollables = [...document.querySelectorAll('.resume-detail-wrap, .resume-item-detail')];
  for (const el of scrollables) {
    if (el.scrollHeight > el.clientHeight) {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
  }
  await new Promise(r => setTimeout(r, 800));
  let read = null;
  if (typeof w.__dshBossCopyRead === 'function') read = await w.__dshBossCopyRead(2500);
  return {
    found: true,
    before,
    after: { timeOrigin: performance.timeOrigin, visibility: document.visibilityState, frameVisibility: w.document?.visibilityState },
    name: (document.querySelector('.boss-popup__wrapper .name')?.innerText || '').trim(),
    read
  };
})()`);

if (!result.found || !result.read || !result.read.text) {
  console.error(JSON.stringify(result, null, 2));
  process.exit(1);
}
const name = (result.name || 'unknown').replace(/[\\/:*?"<>|]/g, '_').trim() || 'unknown';
const dir = path.resolve('data', 'recommend');
fs.mkdirSync(dir, { recursive: true });
const txtPath = path.join(dir, `${name}.txt`);
fs.writeFileSync(txtPath, result.read.text, 'utf8');

const parsed = parseResumeText(result.read.text, txtPath);
parsed.base = parsed.base || {};
parsed.base.name = name;
const assessment = assessResume(parsed, { fullText: result.read.text });

const parsedPath = path.join(dir, `${name}.parsed.json`);
const assessmentPath = path.join(dir, `${name}.assessment.json`);
fs.writeFileSync(parsedPath, JSON.stringify(parsed, null, 2), 'utf8');
fs.writeFileSync(assessmentPath, JSON.stringify(assessment, null, 2), 'utf8');
console.log(JSON.stringify({
  name,
  textLength: result.read.text.length,
  before: result.before,
  after: result.after,
  work: parsed.work?.length || 0,
  recommendation: assessment.recommendation,
  overall: assessment.overall,
  business: assessment.business?.businessScore,
  hr: assessment.hr?.hrScore,
  months: assessment.months,
  hard: assessment.hard,
  evidence: assessment.evidenceGrade
}, null, 2));
