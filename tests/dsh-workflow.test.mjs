import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { listen, send } from '../dsh/ipc.mjs';
import { workflow } from '../dsh/workflow.mjs';
import { readLedger, summarize } from '../dsh/journal.mjs';

const task = { job: '模拟岗位 · 模拟公司', role: '海外社媒', rubric: '审核兼岗，核查实际账号职责',
  skip: [{ id: 'S1', rule: '纯销售' }], hard: [{ id: 'H1', rule: '有官号经验' }],
  openSignals: ['品牌官号'], limit: null, favorite: true, refresh: false };
const cv = '模拟一号\n工作经历\n本人独立运营品牌官号\n' + '策划内容、跟进达人合作和广告审核。'.repeat(20) + '\n教育经历\n本科';
const decision = { grade: 'B', checks: [{ id: 'H1', status: 'pass', quote: '本人独立运营品牌官号' }],
  reason: '有品牌账号独立管理证据', question: '请介绍你负责的账号' };

async function setup(t, custom = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'audit.jsonl');
  const calls = [];
  const cards = [{ id: 'first', name: '模拟一号', text: '广告投放兼海外品牌官号' },
    { id: 'second', name: '模拟二号', text: '仅从事国内销售工作' }];
  const snap = { job: task.job, jobId: '0001', timeOrigin: 1, frameOrigin: 2, url: 'mock', dialog: false };
  const page = {
    async inspect() { return { ...snap }; },
    async next(s, seen, canRefresh) {
      calls.push('next');
      assert.equal(canRefresh, false);
      return cards.find(c => !seen.includes(c.id)) ?? null;
    },
    async open() {
      calls.push('open');
      snap.dialog = true;
      return { text: cv, matched: true, complete: true, collapsed: false, atBottom: true, stable: true };
    },
    async favorite() { calls.push('favorite'); return { label: '已收藏', clicked: true }; },
    async close() { calls.push('close'); snap.dialog = false; },
    ...custom
  };
  let now = Date.now();
  const create = () => workflow(page, file, () => now);
  const run = await create();
  return { dir, file, snap, page, calls, cards, create, run, advance(ms = 15001) { now += ms; } };
}
async function open(ctx, config = task) {
  await ctx.run({ action: 'start', data: config });
  const card = await ctx.run({ action: 'next' });
  return ctx.run({ action: 'open', token: card.token });
}

test('固定任务，只读卡片后不能直接评分，不能凭宽词淘汰，状态可恢复', async t => {
  const ctx = await setup(t);
  const { run } = ctx;
  await assert.rejects(run({ action: 'start', data: { ...task, job: '其他岗位' } }), /岗位/);
  await run({ action: 'start', data: task });
  await assert.rejects(run({ action: 'start', data: task }), /锁定/);
  const card = await run({ action: 'next' });
  assert.deepEqual(await run({ action: 'next' }), card);
  assert.deepEqual(card.actions, ['open']);
  await assert.rejects(run({ action: 'skip', token: card.token, data: { id: 'S1', quote: card.text, reason: '有广告投放就直接跳过' } }), /优先打开/);
  await assert.rejects(run({ action: 'skip', token: card.token, data: { id: 'S1', quote: '广告投放', reason: '仅凭单个词直接跳过' } }));
  await assert.rejects(run({ action: 'review', token: card.token, data: decision }), /不允许/);
  await assert.rejects(run({ action: 'done', token: card.token }), /不允许/);
  const resume = await run({ action: 'open', token: card.token });
  await assert.rejects(run({ action: 'review', token: card.token, data: decision }), /失效/);
  await assert.rejects(run({ action: 'review', token: resume.token, data: { ...decision, checks: [] } }));
  assert.equal((await run({ action: 'status' })).text, cv);
  assert.deepEqual(ctx.calls, ['next', 'open']);
});

test('核验收藏后才写笔记，重放无效，重启后跳过已处理候选人', async t => {
  const ctx = await setup(t);
  const cfg = { ...task, noteDir: ctx.dir };
  const { token } = await open(ctx, cfg);
  const request = { action: 'review', token, data: decision };
  const r = await ctx.run(request);
  assert.ok(r.favorite && readFileSync(r.note, 'utf8').includes(decision.reason));
  assert.equal((await ctx.run({ action: 'next' })).retryAfterMs, 15000);
  await assert.rejects(ctx.run(request));
  assert.deepEqual(ctx.calls, ['next','open','favorite','close']);
  assert.ok(!readFileSync(ctx.file, 'utf8').includes('模拟一号'));
  const audit = summarize(readLedger(ctx.file));
  assert.equal(audit.completed, 1);
  assert.equal(audit.verified, 1);
  assert.equal(audit.notes, 1);
  assert.equal(audit.unfinished, 0);
  ctx.advance();
  const restarted = await ctx.create();
  await restarted({ action: 'start', data: cfg });
  const card = await restarted({ action: 'next' });
  assert.equal(card.name, '模拟二号');
  await restarted({ action: 'skip', token: card.token,
    data: { id: 'S1', quote: '仅从事国内销售工作', reason: '职责明确限于国内销售，无海外运营信号' } });
  assert.equal((await restarted({ action: 'audit' })).skipped, 1);
});

test('姓名打码自动跳过，空列表进入等待，不伪报完成', async t => {
  const ctx = await setup(t);
  ctx.cards[0].name = '样＊';
  ctx.cards[1].name = 'A**';
  await ctx.run({ action: 'start', data: task });
  for (let n = 0; n < 2; n++) {
    assert.equal((await ctx.run({ action: 'next' })).result, '打码');
    ctx.advance();
  }
  assert.equal((await ctx.run({ action: 'next' })).phase, 'WAIT_LIST');
  assert.deepEqual(ctx.calls, ['next','next','next']);
});

test('正文不完整只能记录技术失败，不打分、不收藏', async t => {
  const ctx = await setup(t);
  const original = ctx.page.open;
  ctx.page.open = async () => ({ ...await original(), collapsed: true });
  const r = await open(ctx);
  assert.equal(r.result, '技术读取失败');
  assert.equal(r.reason, '正文仍折叠');
  assert.deepEqual(ctx.calls, ['next', 'open', 'close']);
  assert.equal((await ctx.run({ action: 'audit' })).technical, 1);
  ctx.advance();
  assert.equal((await ctx.run({ action: 'next' })).name, '模拟二号');
});

test('正文读取和关闭同时失败时保留两项原因，停止且不泄漏正文', async t => {
  const ctx = await setup(t);
  const original = ctx.page.open;
  ctx.page.open = async () => ({ ...await original(), complete: false, collapsed: true });
  ctx.page.close = async () => { ctx.calls.push('close'); throw new Error('无法唯一确定关闭按钮（找到 0 个）'); };
  await assert.rejects(open(ctx), /正文仍折叠.*关闭按钮.*0/);
  const status = await ctx.run({ action: 'status' });
  assert.equal(status.phase, 'PAUSED');
  assert.match(status.paused, /正文仍折叠.*关闭按钮.*0/);
  assert.doesNotMatch(JSON.stringify(status), /模拟一号|本人独立运营品牌官号/);
  assert.equal(status.thisRun.unfinished, 1);
  assert.equal(status.thisRun.completed, 0);
  await assert.rejects(ctx.run({ action: 'next' }), /任务已暂停/);
  assert.deepEqual(ctx.calls, ['next', 'open', 'close']);
});

test('只读模式即使 B 也不收藏，有授权时 C 也不收藏，limit 生效', async t => {
  for (const [favorite, grade] of [[false, 'B'], [true, 'C']]) {
    const ctx = await setup(t);
    const { token } = await open(ctx, { ...task, limit: 1, favorite });
    const reply = await ctx.run({ action: 'review', token, data: { ...decision, grade } });
    assert.equal(reply.favorite, false);
    assert.equal(reply.phase, 'LIMIT');
    ctx.advance();
    assert.equal((await ctx.run({ action: 'next' })).phase, 'LIMIT');
    assert.deepEqual(ctx.calls, ['next','open','close']);
  }
});

test('收藏状态不明时暂停，不补点、不写笔记，不跨任务重试', async t => {
  const ctx = await setup(t, { async favorite() { return { label: '收藏', clicked: true }; } });
  const { token } = await open(ctx, { ...task, noteDir: ctx.dir });
  const request = { action: 'review', token, data: decision };
  await assert.rejects(ctx.run(request), /未核验/);
  await assert.rejects(ctx.run(request), /暂停/);
  assert.equal((await ctx.run({ action: 'audit' })).uncertainFavorites, 1);
  assert.equal(readdirSync(ctx.dir).length, 1);
  ctx.snap.dialog = false;
  const restarted = await ctx.create();
  await restarted({ action: 'start', data: task });
  assert.equal((await restarted({ action: 'next' })).retryAfterMs, 12500);
  ctx.advance();
  assert.equal((await restarted({ action: 'next' })).name, '模拟二号');
});

test('岗位、页面改变或意外关闭弹窗，不再操作页面', async t => {
  for (const edit of [{ jobId:'changed' }, { frameOrigin: 3 }, { timeOrigin: 5 }, { dialog:false }]) {
    const ctx = await setup(t);
    const { token } = await open(ctx);
    Object.assign(ctx.snap, edit);
    await assert.rejects(ctx.run({ action: 'review', token, data: decision }), /不一致/);
    assert.equal((await ctx.run({ action: 'status' })).phase, 'PAUSED');
    assert.deepEqual(ctx.calls, ['next', 'open']);
  }
});

test('损坏审计记录、伪造已完成标志均不算通过', async t => {
  const ctx = await setup(t);
  await open(ctx);
  const rows = readLedger(ctx.file);
  assert.throws(() => summarize([...rows, { ...rows.at(-1), type: 'finish', result: 'A' }]));
  writeFileSync(ctx.file, readFileSync(ctx.file, 'utf8').replace('"read"', '"done"'));
  assert.throws(() => readLedger(ctx.file), /断裂/);
});

test('本机 IPC 模拟全程，禁止并行、任意命令及第二实例', async t => {
  const ctx = await setup(t);
  const endpoint = process.platform === 'win32' ? '\\\\.\\pipe\\dsh-test-' + randomUUID() : join(ctx.dir, 'test.sock');
  const server = await listen(endpoint, async () => ({ run: ctx.run, close() {} }));
  t.after(() => { if (server.listening) server.close(); });
  await assert.rejects(listen(endpoint, async () => ({})), /常驻/);
  const cmd = (action, token, data) => send(endpoint, { action, token, data });
  await cmd('start', null, task);
  await assert.rejects(cmd('eval', null, 'Page.navigate'));
  const { token } = await cmd('next');
  const a = ctx.run({ action: 'open', token });
  await assert.rejects(ctx.run({ action: 'open', token }), /并行/);
  const resume = await a;
  const result = await cmd('review', resume.token, decision);
  assert.equal(result.favorite, '新增已核验');
  assert.equal((await cmd('stop')).phase, 'STOPPED');
});
