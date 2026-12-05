import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseResumeText } from './parse-resume.mjs';
import { assessResume } from '../lib/assess.mjs';
import { PACING, between } from '../lib/pacing.mjs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const limit = Number(process.env.LIMIT || 15);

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
async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

await post('/cdp', { method: 'Emulation.setFocusEmulationEnabled', params: { enabled: true } });
execFileSync(process.execPath, ['scripts/install-frame-poller.mjs'], { cwd: process.cwd(), stdio: 'ignore' });

const before = await ev(`(() => ({
  timeOrigin: performance.timeOrigin,
  visibility: document.visibilityState,
  hasFocus: document.hasFocus()
}))()`);
console.log('start', JSON.stringify(before));

const names = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  return d ? [...d.querySelectorAll('.candidate-card-wrap .name')].map(x => (x.innerText || '').trim()) : [];
})()`);
console.log('cards', names.length, JSON.stringify(names.slice(0, limit)));

const cardFirst = process.env.CARD_FIRST !== '0';
const maxOpen = Number(process.env.MAX_OPEN || PACING.maxOpenPerPage);
const startIndex = Number(process.env.START_INDEX || 0);
const chunkSize = Number(process.env.CHUNK_SIZE || 15);
const batch = [];
let triage = null;
let openIndexes = [];
if (cardFirst) {
  triage = await ev(fs.readFileSync('scripts/expr-card-triage.js', 'utf8'));
  if (triage?.rows) {
    const chunkRows = triage.rows.filter(r => r.i >= startIndex && r.i < startIndex + chunkSize);
    const score = (r) => (r.community ? 3 : 0) + (r.social ? 2 : 0) + (r.hardware ? 2 : 0) - (r.seo ? 1 : 0);
    const priority = chunkRows.filter(r => r.action === '优先细看');
    const review = chunkRows.filter(r => r.action === '细看').sort((a, b) => score(b) - score(a));
    const priorityOnly = process.env.PRIORITY_ONLY === '1';
    openIndexes = (priorityOnly ? priority : [...priority, ...review]).map(r => r.i).slice(0, maxOpen);
    const opened = new Set(openIndexes);
    for (const r of chunkRows) {
      if (!opened.has(r.i)) {
        batch.push({ index: r.i + 1, name: r.name, skipped: 'card-triage', reason: r.reason });
      }
    }
    console.log('card-first', JSON.stringify({ counts: triage.counts, chunk: [startIndex, startIndex + chunkSize], openIndexes, maxOpen }));
  } else {
    console.error('card triage failed; fallback to all');
    openIndexes = names.map((_, i) => i).slice(startIndex, startIndex + chunkSize);
  }
} else {
  openIndexes = names.map((_, i) => i).slice(startIndex, startIndex + chunkSize);
}

const outDir = path.resolve('data', 'recommend');
fs.mkdirSync(outDir, { recursive: true });

let opened = 0;
for (const i of openIndexes) {
  if (opened > 0) await sleep(between(PACING.betweenCandidatesMs));
  opened++;
  const rawName = (names[i] || '').trim();
  if (!rawName || /[*＊]/.test(rawName)) {
    batch.push({ index: i + 1, name: rawName, skipped: 'masked-name' });
    console.log('skip masked', JSON.stringify({ i, name: rawName }));
    continue;
  }
  const name = rawName.replace(/[\\/:*?"<>|]/g, '_').trim();
  const beforeClick = await ev(`(() => ({
    popups: [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50).length,
    resumes: document.querySelectorAll('iframe[src*="c-resume"]').length,
    timeOrigin: performance.timeOrigin
  }))()`);
  if (beforeClick.popups > 0) {
    await ev(`(() => {
      const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
      const p = pops.at(-1);
      const btn = [...p.querySelectorAll('.close-btn')].filter(b => b.getBoundingClientRect().width > 0)
        .sort((a,b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
      if (btn) btn.click();
      return true;
    })()`);
    await sleep(500);
  }
  const origin0 = (await ev(`performance.timeOrigin`));
  const click = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
    const d = f && f.contentDocument;
    const cards = d ? [...d.querySelectorAll('.candidate-card-wrap')] : [];
    const c = cards[${i}];
    if (!c) return { clicked: false, count: cards.length };
    (c.querySelector('.row.name-wrap') || c).click();
    return { clicked: true, count: cards.length };
  })()`);
  let frame = null;
  for (let w = 0; w < 24; w++) {
    await sleep(300);
    const origin = await ev(`performance.timeOrigin`);
    if (origin !== origin0) {
      console.error('ABORT: timeOrigin changed after click', JSON.stringify({ i, name, origin0, origin }));
      fs.writeFileSync(path.join(outDir, 'batch-abort.json'), JSON.stringify({ i, name, origin0, origin, batch }, null, 2));
      process.exit(2);
    }
    frame = await ev(`(() => {
      const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
      if (!f) return null;
      const w = f.contentWindow;
      return {
        hasRead: typeof w.__dshBossCopyRead === 'function',
        marker: !!w.__bossCopyExactInstalled,
        visibility: w.document?.visibilityState,
        canvas: (() => { const c = w.document?.querySelector('canvas'); return c ? { w: c.width, h: c.height, data: c.toDataURL().length } : null; })()
      };
    })()`);
    if (frame && frame.hasRead && frame.canvas && frame.canvas.w > 400 && frame.canvas.h > 400 && frame.canvas.data > 10000) break;
  }
  if (!frame || !frame.hasRead) {
    console.error('no resume frame; skip', JSON.stringify({ i, name, click, frame }));
    await ev(`(() => {
      const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
      const p = pops.at(-1);
      if (p) {
        const btn = [...p.querySelectorAll('.close-btn')].filter(b => b.getBoundingClientRect().width > 0)
          .sort((a,b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
        if (btn) btn.click();
      }
      return true;
    })()`);
    await sleep(500);
    batch.push({ index: i + 1, name, error: 'no-resume-frame', click, frame });
    await sleep(between(PACING.afterCloseMs));
    continue;
  }
  const captured = await ev(`(async () => {
    const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
    const w = f.contentWindow;
    for (const el of [...document.querySelectorAll('.resume-detail-wrap, .resume-item-detail')]) {
      if (el.scrollHeight > el.clientHeight) {
        el.scrollTop = el.scrollHeight;
        el.dispatchEvent(new Event('scroll', { bubbles: true }));
      }
    }
    await new Promise(r => setTimeout(r, 900));
    const first = await w.__dshBossCopyRead(2500);
    for (const el of [...document.querySelectorAll('.resume-detail-wrap, .resume-item-detail')]) {
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
    await new Promise(r => setTimeout(r, 500));
    const second = await w.__dshBossCopyRead(2000);
    return { first, second, timeOrigin: performance.timeOrigin, visibility: document.visibilityState };
  })()`);
  if (captured.timeOrigin !== origin0) {
    console.error('ABORT: timeOrigin changed during read', JSON.stringify({ i, name, origin0, after: captured.timeOrigin }));
    process.exit(2);
  }
  const text = (captured.second?.text || captured.first?.text || '').trim();
  if (!text) {
    console.error('empty text; skip', JSON.stringify({ i, name, frame }));
    await ev(`(() => {
      const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
      const p = pops.at(-1);
      if (p) {
        const btn = [...p.querySelectorAll('.close-btn')].filter(b => b.getBoundingClientRect().width > 0)
          .sort((a,b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
        if (btn) btn.click();
      }
      return true;
    })()`);
    await sleep(500);
    batch.push({ index: i + 1, name, error: 'empty-resume-text', frame });
    await sleep(between(PACING.afterCloseMs));
    continue;
  }
  const txtPath = path.join(outDir, `${String(i + 1).padStart(2, '0')}-${name}.txt`);
  fs.writeFileSync(txtPath, text, 'utf8');
  const parsed = parseResumeText(text, txtPath);
  parsed.base = parsed.base || {};
  parsed.base.name = name;
  const assessment = assessResume(parsed, { fullText: text });
  fs.writeFileSync(txtPath.replace(/\.txt$/, '.parsed.json'), JSON.stringify(parsed, null, 2), 'utf8');
  fs.writeFileSync(txtPath.replace(/\.txt$/, '.assessment.json'), JSON.stringify(assessment, null, 2), 'utf8');

  // Only an A is allowed to be favorited. Never touch B/C/D candidates.
  let favorite = null;
  if (assessment.recommendation?.code === 'A') {
    favorite = await ev(`(async () => {
      const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
      const p = pops.at(-1);
      if (!p) return { found: false, reason: 'no-popup' };
      const el = [...p.querySelectorAll('.like-icon-and-text')]
        .find(e => /^收藏$/.test((e.innerText || '').trim()));
      if (!el) return { found: false, reason: 'no-favorite-control' };
      const before = (el.innerText || '').trim();
      el.click();
      await new Promise(r => setTimeout(r, 900));
      const after = (el.innerText || '').trim();
      return { found: true, before, after, favorited: /已收藏/.test(after) };
    })()`);
    console.log('favorite', JSON.stringify({ name, favorite }));
  }

  batch.push({
    index: i + 1,
    name,
    textLength: text.length,
    work: parsed.work?.length || 0,
    code: assessment.recommendation?.code,
    label: assessment.recommendation?.label,
    overall: assessment.overall,
    business: assessment.business?.businessScore,
    hr: assessment.hr?.hrScore,
    months: assessment.months,
    hard: assessment.hard,
    evidence: assessment.evidenceGrade,
    collapsed: !!captured.second?.collapsed,
    favorite,
  });
  console.log('captured', JSON.stringify(batch.at(-1)));

  await ev(`(() => {
    const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
    const p = pops.at(-1);
    if (!p) return false;
    const btn = [...p.querySelectorAll('.close-btn')].filter(b => b.getBoundingClientRect().width > 0)
      .sort((a,b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    if (btn) btn.click();
    return true;
  })()`);
  await sleep(600);
  const afterClose = await ev(`(() => ({
    timeOrigin: performance.timeOrigin,
    popups: [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50).length
  }))()`);
  if (afterClose.timeOrigin !== origin0) {
    console.error('ABORT: timeOrigin changed after close', JSON.stringify({ i, name, origin0, after: afterClose.timeOrigin }));
    fs.writeFileSync(path.join(outDir, 'batch-abort.json'), JSON.stringify({ i, name, origin0, after: afterClose.timeOrigin, batch }, null, 2));
    process.exit(2);
  }
  await sleep(between(PACING.afterCloseMs));
}

fs.writeFileSync(path.join(outDir, 'batch.json'), JSON.stringify({ job: '海外社媒运营', generatedAt: new Date().toISOString(), start: before, batch }, null, 2), 'utf8');
console.log('done', JSON.stringify({ count: batch.length, path: path.join(outDir, 'batch.json') }));
