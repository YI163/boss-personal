import { createRequire } from 'node:module';
import test from 'node:test';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const S = require('../shared.js');

test('default prompt contains placeholders and JSON schema', () => {
  assert.match(S.DEFAULT_PROMPT, /\{\{JOB\}\}/);
  assert.match(S.DEFAULT_PROMPT, /\{\{RESUME\}\}/);
  assert.match(S.DEFAULT_PROMPT, /"score"/);
  assert.match(S.DEFAULT_PROMPT, /"dimensions"/);
});

test('buildMessages replaces job and resume', () => {
  const messages = S.buildMessages(
    { jobDescription: '海外社媒经理', prompt: '岗位：{{JOB}}\n简历：{{RESUME}}' },
    '候选人有 5 年经验'
  );
  assert.equal(messages.length, 2);
  assert.match(messages[1].content, /海外社媒经理/);
  assert.match(messages[1].content, /候选人有 5 年经验/);
  assert.doesNotMatch(messages[1].content, /\{\{JOB\}\}|\{\{RESUME\}\}/);
});

test('missing placeholders are appended', () => {
  const messages = S.buildMessages({ prompt: '只按我的规则评分' }, '简历正文');
  assert.match(messages[1].content, /只按我的规则评分/);
  assert.match(messages[1].content, /简历正文/);
  assert.match(messages[1].content, /目标岗位/);
});

test('parses fenced JSON result', () => {
  const r = S.parseModelContent('```json\n{"score":"8.5","level":"高匹配","summary":"不错","dimensions":[{"name":"经验","score":9,"reason":"匹配"}],"strengths":["A"],"risks":["B"],"questions":["C"]}\n```');
  assert.equal(r.score, 8.5);
  assert.equal(r.level, '高匹配');
  assert.equal(r.dimensions[0].name, '经验');
  assert.equal(r.dimensions[0].score, 9);
  assert.deepEqual(r.strengths, ['A']);
  assert.deepEqual(r.questions, ['C']);
});

test('finds JSON inside surrounding prose', () => {
  const r = S.parseModelContent('下面是结果：\n{"score":6.2,"summary":"待核实"}\n以上。');
  assert.equal(r.score, 6.2);
  assert.equal(r.level, '待核实');
});

test('clamps scores and derives level', () => {
  assert.equal(S.clampScore(12), 10);
  assert.equal(S.clampScore(-1), 0);
  assert.equal(S.scoreLevel(8), '高匹配');
  assert.equal(S.scoreLevel(6.8), '可沟通');
  assert.equal(S.scoreLevel(5.2), '待核实');
  assert.equal(S.scoreLevel(4.9), '不匹配');
});

test('raw non-JSON is kept as summary', () => {
  const r = S.parseModelContent('模型直接说这个人很匹配，但没有给 JSON。');
  assert.equal(r.score, null);
  assert.equal(r.level, '未解析');
  assert.match(r.summary, /模型直接说/);
});

test('truncation keeps marker', () => {
  const out = S.truncate('a'.repeat(30), 10);
  assert.match(out, /^a{10}/);
  assert.match(out, /已截断/);
});

test('parses custom structure/transmission schema', () => {
  const r = S.parseModelContent(JSON.stringify({
    overall_score: 7.1,
    level: '可沟通',
    summary: '结构可迁移，传动证据不足',
    structure: { score: 7, reason: '有整机结构经验', evidence: '17 自由度机器人' },
    transmission: { score: 6.5, reason: '有齿轮传动', evidence: '齿轮/连杆' },
    strengths: ['ToC 经验'],
    risks: ['无椅类经验'],
    questions: ['齿轮传动是否独立设计']
  }));
  assert.equal(r.score, 7.1);
  assert.equal(r.level, '可沟通');
  assert.equal(r.dimensions.length, 2);
  assert.equal(r.dimensions[0].name, '结构');
  assert.equal(r.dimensions[0].score, 7);
  assert.match(r.raw, /overall_score/);
});

test('keeps raw output when model only returns score and level', () => {
  const r = S.parseModelContent('{"score":0,"level":"不匹配"}');
  assert.equal(r.score, 0);
  assert.equal(r.level, '不匹配');
  assert.equal(r.dimensions.length, 0);
  assert.match(r.raw, /"score":0/);
});

test('mergeSettings keeps defaults and coerces values', () => {
  const s = S.mergeSettings({ apiUrl: ' https://x.test/chat ', temperature: '0.7', autoScore: false });
  assert.equal(s.apiUrl, 'https://x.test/chat');
  assert.equal(s.temperature, 0.7);
  assert.equal(s.autoScore, false);
  assert.equal(s.model, S.DEFAULT_SETTINGS.model);
});

test('panel defaults to collapsed right ball and clamps offset', () => {
  const a = S.mergeSettings({});
  assert.equal(a.panelCollapsed, true);
  assert.equal(a.panelSide, 'right');
  assert.equal(a.panelOffset, 50);
  assert.equal(S.mergeSettings({ panelSide: 'left', panelOffset: 99 }).panelOffset, 80);
  assert.equal(S.mergeSettings({ panelSide: 'left', panelOffset: 10 }).panelOffset, 20);
  assert.equal(S.mergeSettings({ panelSide: 'left' }).panelSide, 'left');
});
