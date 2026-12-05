import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const node = process.execPath;
const outDir = path.join(root, 'data', 'recommend');
const chunksDir = path.join(outDir, 'chunks');
fs.mkdirSync(chunksDir, { recursive: true });
const maxOpen = Number(process.env.MAX_OPEN || 3);
let start = Number(process.env.START_INDEX || 0);
const maxChunks = Number(process.env.MAX_CHUNKS || 10);

function currentCards() {
  const out = execFileSync(node, ['scripts/bridge.mjs', 'eval-file', 'scripts/expr-state.js'], {
    cwd: root, encoding: 'utf8', timeout: 20000,
  });
  return JSON.parse(out).cards?.n || 0;
}

for (let chunk = 1; chunk <= maxChunks; chunk++) {
  const cards = currentCards();
  if (start + 15 > cards) {
    console.log(`STOP start=${start}, cards=${cards}: need scroll`);
    break;
  }
  console.log(`CHUNK start=${start}, cards=${cards}`);
  execFileSync(node, ['scripts/recommend-batch.mjs'], {
    cwd: root, stdio: 'ignore', timeout: 240000,
    env: { ...process.env, CARD_FIRST: '1', MAX_OPEN: String(maxOpen), START_INDEX: String(start), CHUNK_SIZE: '15' },
  });
  const data = JSON.parse(fs.readFileSync(path.join(outDir, 'batch.json'), 'utf8'));
  fs.writeFileSync(path.join(chunksDir, `loaded-${String(start).padStart(3, '0')}.json`), JSON.stringify(data, null, 2), 'utf8');
  const assessed = data.batch.filter(x => x.code);
  console.log(`CHUNK start=${start}: ${assessed.map(x => `${x.index}:${x.name}:${x.code}:${x.overall}`).join(' | ') || 'none'}`);
  const a = assessed.find(x => x.code === 'A');
  if (a) {
    const favorited = a.favorite && a.favorite.favorited === true;
    fs.writeFileSync(path.join(outDir, 'first-a.json'), JSON.stringify({ start, candidate: a, favorited }, null, 2), 'utf8');
    console.log(`FOUND_A name=${a.name} overall=${a.overall} favorited=${favorited}`);
    process.exit(favorited ? 0 : 5);
  }
  start += 15;
}
process.exit(1);
