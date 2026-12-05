// Persistent, visible scan loop: real wheel + open only newly loaded medical cards + favorite on match.
// No browser navigation, no search, no messages.
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
const favFile = 'data/project-manager/keyword-favorites.json';
const medicalSrc = fs.readFileSync('scripts/expr-pm-work-cards-v3.js', 'utf8');
const maxCycles = Number(process.env.MAX_CYCLES || 400);
const wheel = { type: 'mouseWheel', x: 700, y: 500, deltaX: 0, deltaY: 700 };

async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}
const ev = async (expression) => (await post('/eval', { expression })).value;

const stateExpr = `(() => {
  const f=[...document.querySelectorAll('iframe[src*="recommend"]')].find(x=>(x.src||'').includes('/web/frame/recommend'));
  const d=f && f.contentDocument;
  if (!d) return { cards:0, footer:false };
  return { cards:d.querySelectorAll('.candidate-card-wrap').length, footer:!!d.querySelector('.finished-wrap .btn-refresh') };
})()`;
const refreshExpr = `(() => {
  const f=[...document.querySelectorAll('iframe[src*="recommend"]')].find(x=>(x.src||'').includes('/web/frame/recommend'));
  const b=f && f.contentDocument.querySelector('.finished-wrap .btn-refresh');
  if (!b) return false; b.click(); return true;
})()`;

function favorites() {
  try {
    const j = JSON.parse(fs.readFileSync(favFile, 'utf8'));
    const a = Array.isArray(j) ? j : (j.favorites || j.items || []);
    return a.filter(x => x && (x.favorited === true || (x.favorite && x.favorite.favorited)));
  } catch { return []; }
}
const favBefore = favorites().length;
console.log(JSON.stringify({ start: true, cards: (await ev(stateExpr)).cards, favBefore }));

let lastCount = (await ev(stateExpr)).cards;
for (let cycle = 1; cycle <= maxCycles; cycle++) {
  try {
    await post('/cdp', { method: 'Input.dispatchMouseEvent', params: wheel });
    await sleep(1500);
    const s = await ev(stateExpr);
    if (s.cards > lastCount) {
      const m = await ev(medicalSrc);
      const fresh = (m.matches || []).filter(x => x.index >= lastCount && !/[*＊]/.test(x.name || ''));
      console.log(JSON.stringify({ cycle, cards: s.cards, newMedical: fresh.map(x => x.index) }));
      if (fresh.length) {
        const env = {
          ...process.env,
          ONLY_INDEXES: fresh.map(x => x.index).join(','),
          MIN_DELAY_MS: '700',
          MAX_DELAY_MS: '1000',
        };
        spawnSync(process.execPath, ['scripts/fav-keyword-scan.mjs'], { stdio: 'inherit', env });
        const now = favorites();
        if (now.length > favBefore) {
          console.log(JSON.stringify({ DONE: true, cycle, favorites: now.length, favFile }));
          process.exit(0);
        }
      }
      lastCount = s.cards;
    }
    if (s.footer) {
      console.log(JSON.stringify({ cycle, cards: s.cards, action: 'page-refresh' }));
      const clicked = await ev(refreshExpr);
      console.log(JSON.stringify({ cycle, refreshClicked: clicked }));
      await sleep(2500);
      lastCount = (await ev(stateExpr)).cards;
    }
  } catch (e) {
    console.error(JSON.stringify({ cycle, error: String(e && e.message || e) }));
    await sleep(2500);
  }
}
console.log(JSON.stringify({ done: true, cycles: maxCycles, favorites: favorites().length }));
