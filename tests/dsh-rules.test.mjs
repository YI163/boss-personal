import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateTask, validateReview, validateSkip } from '../dsh/rules.mjs';

const example = JSON.parse(readFileSync(new URL('../dsh/example.json', import.meta.url), 'utf8'));
const task = {
  ...example, job: '海外内容运营 _ 虚构演示品牌 _ 深圳', hard: example.hard.slice(0, 2)
};

test('模板默认不允许启动，替换标签后才可运行，任务参数必须逐一明确', () => {
  assert.throws(() => validateTask(example), /占位/);
  assert.deepEqual([example.limit, example.favorite, example.refresh], [1, false, false]);
  assert.equal(validateTask(task), task);
  validateTask({ ...task, skip: [], limit: null, noteDir: process.cwd() });
  for (const key of Object.keys(task)) {
    const invalid = { ...task };
    delete invalid[key];
    assert.throws(() => validateTask(invalid), /字段/);
  }
  for (const patch of [
    { hard: [] }, { skip: false }, { role: 0 }, { rubric: ' ' }, { job: '<job>' },
    { hard: [task.hard[0], task.hard[0]] }, { skip: task.hard }, { favorite: 'false' },
    { refresh: 1 }, { limit: '1' }, { limit: 0 }, { limit: 1.1 }, { limit: -1 },
    { script: 'unused' }, { skip: [{ id: 'S1', rule: '待填' }] },
    { hard: [{ ...task.hard[0], extra: true }] }
  ]) assert.throws(() => validateTask({ ...task, ...patch }));
});

test('拒绝相对路径、路径回退、网络位置和设备路径', () => {
  for (const noteDir of [null, '', './notes', 'C:notes', 'file:///notes', '\\\\host\\notes', '//host/notes',
    '\\\\?\\C:\\notes', process.cwd() + '/../notes']) {
    assert.throws(() => validateTask({ ...task, noteDir }), /noteDir/);
  }
});

test('跳过必须命中配置规则并引用当前卡片职责，宽泛关键词和虚构证据无效', () => {
  const card = '负责国内广告投放与达人商务，主营店铺销售';
  const skip = { id: 'S2', quote: '负责国内广告投放与达人商务', reason: '仅负责广告和达人商务，未见内容运营信号' };
  assert.equal(validateSkip(task, skip, card), skip);
  for (const patch of [{ id: 'S9' }, { reason: '跳过' }, { batch: 15 }, { quote: '广告投放' },
    { quote: '达人' }, { quote: '店铺销售' }, { quote: '在国外做广告投放' }]) {
    assert.throws(() => validateSkip(task, { ...skip, ...patch }, card));
  }
  assert.throws(() => validateSkip({ ...task, skip: [] }, skip, card));
});

const resume = '三年海外运营\n最近一月负责  品牌官方账号';
const decision = {
  grade: 'A', reason: '海外经历和近期官号职责均有明确依据', question: '哪一次内容测试改变了你的选题？',
  checks: [{ id: 'H1', status: 'pass', quote: '三年海外运营' },
    { id: 'H2', status: 'pass', quote: '最近一月负责 品牌官方账号' }]
};

test('硬条件完整、编号唯一、证据来自正文，拒绝摘要拼接或额外指令', () => {
  assert.equal(validateReview(task, decision, resume), decision);
  const [one, two] = decision.checks;
  for (const patch of [
    { checks: [] }, { checks: [one, one] }, { question: '' }, { reason: ' ' }, { favorite: true },
    ...[{ id: 'H3' }, { status: 'ok' }, { quote: '' }, { quote: '一' }, { quote: '三年品牌官方账号' },
      { action: 'favorite' }, { status: 'unknown', quote: '另一个人的证据' }].map(p => ({ checks: [one, { ...two, ...p }] }))
  ]) assert.throws(() => validateReview(task, { ...decision, ...patch }, resume));
  assert.throws(() => validateReview(task, decision, '一份完全不同的正文'));
});

test('任何 fail 只能 D，存在未知且没有 fail 只能待核实，全通过只能 A/B/C', () => {
  for (const statuses of [['pass', 'pass'], ['unknown', 'pass'], ['fail', 'unknown'], ['pass', 'fail']]) {
    const checks = decision.checks.map((item, i) => ({
      ...item, status: statuses[i], quote: statuses[i] === 'unknown' ? '' : item.quote
    }));
    const allowed = statuses.includes('fail') ? ['D'] : statuses.includes('unknown') ? ['待核实'] : ['A', 'B', 'C'];
    for (const grade of ['A', 'B', 'C', 'D', '待核实', 'C+']) {
      const review = () => validateReview(task, { ...decision, checks, grade }, resume);
      if (allowed.includes(grade)) assert.doesNotThrow(review);
      else assert.throws(review, /档位/);
    }
  }
});
