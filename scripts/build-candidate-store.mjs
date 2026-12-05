import fs from 'node:fs';
import path from 'node:path';
import { buildStore, emptyStore } from '../lib/candidate-store.mjs';

const dir = path.resolve('data/attachments');
const out = path.join(dir, 'candidates.json');
const reset = process.argv.includes('--reset');
const job = {
  id: 'overseas-community-2026',
  title: '海外社媒及用户社区运营',
  city: '深圳',
  thresholdMonths: 18,
};

const files = fs.existsSync(dir)
  ? fs.readdirSync(dir).filter((name) => name.endsWith('.parsed.json')).sort()
  : [];
if (!files.length) {
  console.error('no *.parsed.json in data/attachments');
  process.exit(2);
}

const entries = [];
for (const file of files) {
  const parsed = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const assessmentFile = path.join(dir, file.replace(/\.parsed\.json$/, '.assessment.json'));
  if (!fs.existsSync(assessmentFile)) {
    console.error('missing assessment:', path.basename(assessmentFile));
    continue;
  }
  const assessment = JSON.parse(fs.readFileSync(assessmentFile, 'utf8'));
  entries.push({ parsed, assessment });
}

const previous = reset || !fs.existsSync(out)
  ? emptyStore(job)
  : JSON.parse(fs.readFileSync(out, 'utf8'));
const store = buildStore(entries, { job, reset, previous });
fs.writeFileSync(out, JSON.stringify(store, null, 2) + '\n', 'utf8');

const rows = Object.values(store.candidates).map((c) => ({
  name: c.name,
  key: c.key,
  rec: c.latest.rec,
  overall: c.latest.overall,
  seenCount: c.seenCount,
  revisions: c.revisions.length,
}));
console.log(JSON.stringify({ out, count: rows.length, reset, rows }, null, 2));
