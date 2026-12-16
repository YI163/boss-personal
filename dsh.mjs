import { readFileSync, mkdirSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { connectEdge } from './dsh/edge.mjs';
import { createPage } from './dsh/page.mjs';
import { validateTask } from './dsh/rules.mjs';
import { digest, readLedger, summarize } from './dsh/journal.mjs';
import { workflow } from './dsh/workflow.mjs';
import { listen, send } from './dsh/ipc.mjs';

const dir = join(homedir(), '.boss-personal');
const file = join(dir, 'screening-v1.jsonl');
const endpoint = process.platform === 'win32' ? '\\\\.\\pipe\\boss-personal-' + digest(dir).slice(0, 20) : join(dir, 'screen.sock');
const json = filename => JSON.parse(readFileSync(filename === '-' ? 0 : filename, 'utf8').replace(/^\uFEFF/, ''));
const help = 'node dsh.mjs check | validate TASK.json | serve | status | start TASK.json | next | open TOKEN | skip TOKEN FILE.json | review TOKEN FILE.json | audit | stop';
const print = value => console.log(JSON.stringify(value));

async function main([action = 'help', ...args]) {
  const arity = new Map(Object.entries({ help: 0, check: 0, validate: 1, serve: 0, status: 0, start: 1,
    next: 0, open: 1, skip: 2, review: 2, audit: 0, stop: 0 }));
  if (arity.get(action) !== args.length) throw new Error(help);
  if (action === 'help') return console.log(help);
  if (action === 'check') {
    const root = fileURLToPath(new URL('.', import.meta.url));
    const tests = readdirSync(join(root, 'tests')).filter(f => /^dsh-[\w-]+\.test\.mjs$/.test(f));
    if (!tests.length) throw new Error('缺少离线测试');
    const result = spawnSync(process.execPath, ['--test', ...tests.map(f => join('tests', f))], { cwd: root, stdio: 'inherit' });
    process.exitCode = result.status ?? 1;
    return;
  }
  if (action === 'validate') return print({ valid: true, job: validateTask(json(args[0])).job });
  if (action === 'audit') return print({ scope: 'all', ...summarize(readLedger(file)) });
  if (action === 'serve') {
    if (process.platform !== 'win32') throw new Error('实时操作仅支持 Windows Edge');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    summarize(readLedger(file));
    await listen(endpoint, async () => {
      const edge = await connectEdge();
      try {
        const run = await workflow(createPage(edge), file);
        print(await run({ action: 'status' }));
        return { run, close: edge.close };
      } catch (err) { edge.close(); throw err; }
    });
    return;
  }
  const request = { action };
  if (action === 'start') request.data = validateTask(json(args[0]));
  if (['open','review','skip'].includes(action)) request.token = args[0];
  if (args.length === 2) request.data = json(args[1]);
  print(await send(endpoint, request));
}

main(process.argv.slice(2)).catch(error => {
  console.error(JSON.stringify({ error: error.message, recovery: '保留现场，核对 status 和 audit，禁止改脚本、重启浏览器或换入口' }));
  process.exitCode = 1;
});
