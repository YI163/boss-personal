import { spawnSync } from 'node:child_process';
import path from 'node:path';

const args = new Set(process.argv.slice(2));
const steps = [];
if (!args.has('--no-index')) steps.push('scripts/index-chat-attachments.mjs');
if (!args.has('--no-fetch')) steps.push('scripts/fetch-chat-attachments.mjs');
steps.push('scripts/extract-all-attachments.mjs');
steps.push('scripts/assess-attachments.mjs');
steps.push('scripts/report-attachments.mjs');

for (const step of steps) {
  console.log(`\n==> ${step}`);
  const result = spawnSync(process.execPath, [path.resolve(step)], { stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`pipeline stopped: ${step} exited ${result.status}`);
    process.exit(result.status || 1);
  }
}

console.log('\npipeline complete: data/attachments/attachments-report.md');
