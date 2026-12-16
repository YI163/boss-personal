// Build a small self-contained DSH handoff. Do not copy the working tree or local data.
import { copyFileSync, mkdirSync, constants } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = [
  'README.md', 'AGENTS.md', 'SKILL.md', 'dsh.mjs',
  'dsh/edge.mjs', 'dsh/ipc.mjs', 'dsh/journal.mjs', 'dsh/page.mjs',
  'dsh/rules.mjs', 'dsh/workflow.mjs', 'dsh/example.json',
  'score-extension/capture-v3.js',
  'tests/dsh-edge.test.mjs', 'tests/dsh-page.test.mjs', 'tests/dsh-rules.test.mjs',
  'tests/dsh-workflow.test.mjs'
];
const out = join(root, 'dist', 'boss-personal-dsh');
mkdirSync(dirname(out), { recursive: true });
mkdirSync(out);
for (const file of files) {
  const dest = join(out, file);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(join(root, file), dest, constants.COPYFILE_EXCL);
}
console.log(out);
