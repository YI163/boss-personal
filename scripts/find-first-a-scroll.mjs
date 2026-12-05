import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const node = process.execPath;
const outDir = path.join(root, 'data', 'recommend');
const chunksDir = path.join(outDir, 'chunks');
fs.mkdirSync(chunksDir, { recursive: true });

const maxChunks = Number(process.env.MAX_CHUNKS || 12);
const maxOpen = Number(process.env.MAX_OPEN || 3);

function runJson(script, env = {}) {
  const out = execFileSync(node, [script], {
    cwd: root,
    encoding: 'utf8',
    timeout: 240000,
    env: { ...process.env, ...env },
  });
  return JSON.parse(out.slice(out.indexOf('{')));
}

let start = Number(process.env.START_INDEX || 30);
let pageCount = 1;

for (let chunk = 1; chunk <= maxChunks; chunk++) {
  console.log(`CHUNK ${chunk}: start=${start}`);
  execFileSync(node, ['scripts/recommend-batch.mjs'], {
    cwd: root,
    stdio: 'ignore',
    timeout: 240000,
    env: { ...process.env, CARD_FIRST: '1', MAX_OPEN: String(maxOpen), START_INDEX: String(start), CHUNK_SIZE: '15' },
  });
  const batchPath = path.join(outDir, 'batch.json');
  const data = JSON.parse(fs.readFileSync(batchPath, 'utf8'));
  fs.writeFileSync(path.join(chunksDir, `chunk-${String(chunk).padStart(3, '0')}.json`), JSON.stringify(data, null, 2), 'utf8');

  const assessed = data.batch.filter(x => x.code);
  console.log(`CHUNK ${chunk}: ${assessed.map(x => `${x.index}:${x.name}:${x.code}:${x.overall}`).join(' | ') || 'none'}`);
  const a = assessed.find(x => x.code === 'A');
  if (a) {
    const favorited = a.favorite && a.favorite.favorited === true;
    fs.writeFileSync(path.join(outDir, 'first-a.json'), JSON.stringify({ page: pageCount, chunk, candidate: a, favorited }, null, 2), 'utf8');
    console.log(`FOUND_A name=${a.name} overall=${a.overall} favorited=${favorited}`);
    process.exit(favorited ? 0 : 5);
  }

  let scroll = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    scroll = runJson('scripts/scroll-recommend-next.mjs');
    console.log(`CHUNK ${chunk}: cards ${scroll.before.cards} -> ${scroll.after.cards}, atEnd=${scroll.atEnd} (try ${attempt})`);
    if (scroll.after.origin !== scroll.before.origin) {
      console.error('ABORT: page origin changed while scrolling');
      process.exit(3);
    }
    if (scroll.after.cards > scroll.before.cards || scroll.atEnd) break;
    await new Promise(r => setTimeout(r, 3000));
  }
  if (scroll.after.cards > scroll.before.cards) {
    start = scroll.before.cards;
    continue;
  }
  if (scroll.atEnd) {
    console.log(`CHUNK ${chunk}: at real bottom, page refresh allowed`);
    try {
      execFileSync(node, ['scripts/refresh-recommend-list.mjs'], { cwd: root, stdio: 'ignore', timeout: 240000 });
    } catch (e) {
      console.error('page refresh failed', e.status || e.message);
      process.exit(4);
    }
    pageCount++;
    start = 0;
    continue;
  }
  console.error('no new cards and no refresh button; stop');
  process.exit(6);
}

console.error(`NO_A after ${maxChunks} chunks`);
process.exit(1);
