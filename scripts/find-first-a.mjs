import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { PACING, between, sleep } from '../lib/pacing.mjs';

const root = process.cwd();
const outDir = path.join(root, 'data', 'recommend');
const pagesDir = path.join(outDir, 'pages');
fs.mkdirSync(pagesDir, { recursive: true });

const maxPages = Number(process.env.MAX_PAGES || PACING.maxPagesPerSession);
const maxOpen = Number(process.env.MAX_OPEN || PACING.maxOpenPerPage);
const node = process.execPath;

function run(script, env = {}) {
  execFileSync(node, [script], {
    cwd: root,
    stdio: 'ignore',
    env: { ...process.env, ...env },
    timeout: 240000,
  });
}

for (let page = 1; page <= maxPages; page++) {
  console.log(`PAGE ${page}: ensure recommend page`);
  try {
    run('scripts/nav-recommend.mjs');
  } catch (e) {
    console.error(`PAGE ${page}: navigation failed`, e.status || e.message);
    process.exit(6);
  }

  console.log(`PAGE ${page}: refresh`);
  try {
    run('scripts/refresh-recommend-list.mjs');
  } catch (e) {
    console.error(`PAGE ${page}: refresh failed`, e.status || e.message);
    process.exit(2);
  }

  console.log(`PAGE ${page}: card-first batch`);
  try {
    run('scripts/recommend-batch.mjs', { CARD_FIRST: '1', MAX_OPEN: String(maxOpen) });
  } catch (e) {
    console.error(`PAGE ${page}: batch failed`, e.status || e.message);
    process.exit(3);
  }

  const batchPath = path.join(outDir, 'batch.json');
  if (!fs.existsSync(batchPath)) {
    console.error(`PAGE ${page}: batch.json missing`);
    process.exit(4);
  }
  const data = JSON.parse(fs.readFileSync(batchPath, 'utf8'));
  const archive = path.join(pagesDir, `page-${String(page).padStart(2, '0')}.json`);
  fs.writeFileSync(archive, JSON.stringify(data, null, 2), 'utf8');

  const assessed = data.batch.filter(x => x.code);
  const a = assessed.find(x => x.code === 'A');
  const summary = assessed.map(x => `${x.index}:${x.name}:${x.code}:${x.overall}`).join(' | ');
  console.log(`PAGE ${page}: ${summary}`);
  if (a) {
    const favorited = a.favorite && a.favorite.favorited === true;
    fs.writeFileSync(path.join(outDir, 'first-a.json'), JSON.stringify({ page, candidate: a, favorited, archive }, null, 2), 'utf8');
    console.log(`FOUND_A page=${page} name=${a.name} overall=${a.overall} favorited=${favorited}`);
    process.exit(favorited ? 0 : 5);
  }

  const skipped = data.batch.filter(x => x.skipped).length;
  const errors = data.batch.filter(x => x.error).length;
  console.log(`PAGE ${page}: no A (skipped=${skipped}, unreadable=${errors})`);
  if (page < maxPages) await sleep(between(PACING.betweenPagesMs));
}

console.error(`NO_A after ${maxPages} pages`);
process.exit(1);
