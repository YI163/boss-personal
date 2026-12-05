// Scan current BOSS recommend list, open each candidate, read full resume text,
// and favorite only candidates whose resume mentions 超声 / 脑机.
// Usage: node scripts/fav-keyword-scan.mjs
// Env: START_INDEX, MAX_CARDS, KEYWORDS (regex source, default 超声|脑机)
import fs from 'node:fs';
import { parseResumeText } from './parse-resume.mjs';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const startIndex = Number(process.env.START_INDEX || 0);
const maxCards = Number(process.env.MAX_CARDS || 1000);
const keywordSrc = process.env.KEYWORDS || '脑机(?:接口)?|彩超|B超|超声(?!\\s*[\\/、]?\\s*(?:焊接|打胶|焊|清洗|切割|塑料|金属))(?:医学|影像|诊断|治疗|刀|探头|内窥镜|内镜|设备|介入|消融|炮|碎石|乳化|吸引|手术|引导|监测|新产品|产品导入|$|[\\s、,，。;；])';
const outFile = 'data/project-manager/keyword-favorites.json';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => Math.round(a + Math.random() * (b - a));

async function post(path, body) {
  const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
async function ev(expression) {
  const d = await post('/eval', { expression });
  return d.value;
}
const frameExpr = `([...document.querySelectorAll('iframe[src*="c-resume"]')].pop())`;

async function closePopup() {
  return ev(`(() => {
    const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
    const p = pops.at(-1);
    if (!p) return { closed: false };
    const btn = [...p.querySelectorAll('.close-btn')].filter(b => b.getBoundingClientRect().width > 0)
      .sort((a,b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
    if (btn) btn.click();
    return { closed: !!btn };
  })()`);
}

const origin0 = await ev('performance.timeOrigin');
const cards = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe[src*="recommend"]')].find(x => (x.src||'').includes('/web/frame/recommend'));
  if (!f) return { error: 'no recommend frame' };
  const d = f.contentWindow.document;
  return [...d.querySelectorAll('.candidate-card-wrap')].map((c, i) => ({
    i,
    name: (c.querySelector('.name')?.innerText || c.querySelector('.row.name-wrap')?.innerText || '').trim().split('\\n')[0]
  }));
})()`);
if (!Array.isArray(cards)) { console.error('cannot read cards', JSON.stringify(cards)); process.exit(2); }
const end = Math.min(cards.length, startIndex + maxCards);
const onlyIndexes = (process.env.ONLY_INDEXES || '')
  .split(',')
  .map(s => Number(s.trim()))
  .filter(n => Number.isInteger(n) && n >= 0);
const indexes = onlyIndexes.length ? onlyIndexes : Array.from({ length: end - startIndex }, (_, k) => startIndex + k);
console.log('start', JSON.stringify({ cards: cards.length, startIndex, end, onlyIndexes, origin0 }));

const favorites = [];
for (const i of indexes) {
  const name = cards[i].name;
  const cardInfo = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe[src*="recommend"]')].find(x => (x.src||'').includes('/web/frame/recommend'));
    const d = f.contentWindow.document;
    const c = d.querySelectorAll('.candidate-card-wrap')[${i}];
    if (!c) return { error: 'no card' };
    c.scrollIntoView({ block: 'center' });
    const t = (c.innerText || '').trim();
    return { clicked: false, text: t.slice(0, 300) };
  })()`);
  if (cardInfo.error) { console.error('card missing', i); break; }
  await sleep(rand(800, 1600));

  // Hard skips before opening: masked names and no project-manager history.
  if (/[*＊]/.test(name)) {
    console.log('skip', JSON.stringify({ i, name, reason: 'masked-name' }));
    continue;
  }
  if (!process.env.SKIP_CARD_PM_FILTER && !/项目经理/.test(cardInfo.text || '')) {
    console.log('skip', JSON.stringify({ i, name, reason: 'no-project-manager-history' }));
    continue;
  }

  const click = await ev(`(() => {
    const f = [...document.querySelectorAll('iframe[src*="recommend"]')].find(x => (x.src||'').includes('/web/frame/recommend'));
    const d = f.contentWindow.document;
    const c = d.querySelectorAll('.candidate-card-wrap')[${i}];
    if (!c) return { clicked: false, error: 'no card' };
    const el = c.querySelector('.row.name-wrap') || c.querySelector('.name') || c;
    el.click();
    return { clicked: true, name: (c.querySelector('.name')?.innerText || '').trim().split('\\n')[0] };
  })()`);
  if (!click.clicked) { console.error('click failed', i); break; }
  await sleep(rand(600, 1200));

  let frame = null;
  for (let t = 0; t < 40; t++) {
    await sleep(rand(180, 360));
    frame = await ev(`(() => {
      const f = ${frameExpr};
      if (!f) return null;
      const w = f.contentWindow;
      const c = w.document?.querySelector('canvas');
      let dataLen = null;
      if (c) { try { dataLen = c.toDataURL().length; } catch { dataLen = null; } }
      return { hasRead: typeof w.__dshBossCopyRead === 'function', canvas: c ? { w: c.width, h: c.height, data: dataLen } : null, visibility: w.document?.visibilityState };
    })()`);
    if (frame?.hasRead && frame.canvas && frame.canvas.w > 400 && frame.canvas.h > 400 && (frame.canvas.data === null || frame.canvas.data > 10000)) break;
  }
  if (!frame?.hasRead) {
    console.error('no readable frame; skip', JSON.stringify({ i, name, frame }));
    await closePopup(); await sleep(500);
    continue;
  }

  const read = await ev(`(async () => {
    const f = ${frameExpr};
    const w = f.contentWindow;
    const smooth = async (ms) => {
      for (const el of [...document.querySelectorAll('.resume-detail-wrap, .resume-item-detail')]) {
        if (el.scrollHeight > el.clientHeight) {
          try { el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }); } catch { el.scrollTop = el.scrollHeight; }
          el.dispatchEvent(new Event('scroll', { bubbles: true }));
        }
      }
      await new Promise(r => setTimeout(r, ms));
    };
    await smooth(700 + Math.random() * 500);
    const first = await w.__dshBossCopyRead(2500);
    await smooth(450 + Math.random() * 450);
    const second = await w.__dshBossCopyRead(2000);
    return { first, second, timeOrigin: performance.timeOrigin, visibility: document.visibilityState };
  })()`, true);
  if (read.timeOrigin !== origin0) { console.error('ABORT origin changed', JSON.stringify({ i, name, origin0, now: read.timeOrigin })); process.exit(3); }
  const text = (read.second?.text || read.first?.text || '').trim();
  const re = new RegExp(keywordSrc, 'i');

  // Strict work-history filter: a 项目经理 role must appear on an actual
  // dated role line. A passing mention in a project description is not enough.
  let workBlock = '';
  let hasPmRole = false;
  let pmEvidence = [];
  let parsedWork = [];
  if (process.env.PM_ONLY !== '0') {
    const marker = '工作经历';
    const at = text.indexOf(marker);
    if (at >= 0) {
      const after = text.slice(at + marker.length);
      workBlock = after.split(/教育经历|项目经验|项目经历|资格证书/)[0] || '';
    }
    try {
      const parsed = parseResumeText(text, `${name}.txt`);
      parsedWork = parsed.work || [];
      pmEvidence = (parsed.work || [])
        .filter(w => {
          const role = `${w.company || ''} ${w.position || ''}`;
          const dated = (w.start != null || w.end != null || w.months != null);
          const clinicalPm = /临床/.test(role) && /(项目经理|项目主管)/.test(role);
          return dated && !/项目经验/.test(role) && !clinicalPm && /项目经理/.test(role);
        })
        .map(w => `${w.company || ''} | ${w.position || ''} | ${w.start ?? ''}-${w.end ?? ''}`.trim());
    } catch {}
    if (!pmEvidence.length) {
      pmEvidence = workBlock.split('\n')
        .filter(line => /项目经理/.test(line) && /(?:19|20)\d{2}[.\-/年]/.test(line) && !(/临床/.test(line) && /(项目经理|项目主管)/.test(line)))
        .slice(0, 5);
    }
    hasPmRole = pmEvidence.length > 0;
    if (!hasPmRole) {
      console.log('skip', JSON.stringify({
        i, name, reason: 'no-project-manager-role-in-history',
        workSample: workBlock.slice(0, 180)
      }));
      await closePopup(); await sleep(rand(500, 1100));
      continue;
    }
  }

  const latest = parsedWork[0];
  const latestText = latest ? [latest.company, latest.position, latest.description].filter(Boolean).join(' ') : '';
  const latestIsPm = !!latest && /项目经理/.test(latest.position || '');
  const sameRoleMatched = !!(latestIsPm && re.test(latestText));
  const matched = re.test(text) && (process.env.SAME_ROLE_ONLY === '0' || sameRoleMatched);
  const matchHits = [];
  if (matched) {
    const g = new RegExp(keywordSrc, 'gi');
    for (const m of text.matchAll(g)) {
      const at = m.index ?? 0;
      matchHits.push(text.slice(Math.max(0, at - 35), Math.min(text.length, at + m[0].length + 45)).replace(/\s+/g, ' '));
      if (matchHits.length >= 3) break;
    }
  }
  console.log('read', JSON.stringify({ i, name, len: text.length, matched, sameRoleMatched, latestRole: latest?.position || '', matchHits, hasPmRole, pmEvidence: pmEvidence.slice(0, 3), collapsed: !!read.second?.collapsed }));

  if (matched) {
    const favorite = await ev(`(async () => {
      const pops = [...document.querySelectorAll('.boss-popup__wrapper')].filter(p => p.getBoundingClientRect().width > 50);
      const p = pops.at(-1);
      if (!p) return { found: false, reason: 'no-popup' };
      const el = [...p.querySelectorAll('.like-icon-and-text')].find(e => /^收藏$/.test((e.innerText || '').trim()) || /^已收藏$/.test((e.innerText || '').trim()));
      if (!el) return { found: false, reason: 'no-favorite-control' };
      const before = (el.innerText || '').trim();
      if (/已收藏/.test(before)) return { found: true, before, after: before, favorited: true, already: true };
      el.click();
      await new Promise(r => setTimeout(r, 800 + Math.random() * 500));
      const after = (el.innerText || '').trim();
      return { found: true, before, after, favorited: /已收藏/.test(after) };
    })()`);
    favorites.push({ index: i, name, matched, favorite });
    console.log('favorite', JSON.stringify({ index: i, name, favorite }));
    fs.mkdirSync('data/project-manager', { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify({ generatedAt: new Date().toISOString(), keywordSrc, origin0, favorites }, null, 2), 'utf8');
  }

  await closePopup();
  await sleep(rand(700, 1500));
}
console.log('done', JSON.stringify({ favorites, outFile }));
