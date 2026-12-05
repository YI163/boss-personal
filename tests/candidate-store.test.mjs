import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildStore,
  candidateKey,
  contactFromText,
  emptyStore,
  upsertCandidate,
} from '../lib/candidate-store.mjs';

const parsed = {
  source: 'a.txt',
  base: { name: '测试甲' },
  fullText: '测试甲 电话 13800138000 邮箱 test@example.com',
  work: [],
};
const assessment = { rec: 'B', overall: 6, evidence: 'B', months: {}, hard: {} };

test('extracts email/phone and builds a stable key', () => {
  assert.equal(contactFromText(parsed.fullText), 'test@example.com');
  assert.equal(candidateKey(parsed), 'test@example.com');
});

test('same resume hash increments seenCount without a new revision', () => {
  const store = emptyStore({ id: 'x' });
  upsertCandidate(store, parsed, assessment, '2026-01-01T00:00:00.000Z');
  upsertCandidate(store, parsed, assessment, '2026-01-02T00:00:00.000Z');
  const row = store.candidates['test@example.com'];
  assert.equal(row.seenCount, 2);
  assert.equal(row.revisions.length, 1);
});

test('changed full text keeps a new revision', () => {
  const store = emptyStore({ id: 'x' });
  upsertCandidate(store, parsed, assessment, '2026-01-01T00:00:00.000Z');
  upsertCandidate(store, { ...parsed, fullText: parsed.fullText + ' 新增职责' }, assessment, '2026-01-02T00:00:00.000Z');
  const row = store.candidates['test@example.com'];
  assert.equal(row.seenCount, 2);
  assert.equal(row.revisions.length, 2);
  assert.notEqual(row.revisions[0].resumeHash, row.revisions[1].resumeHash);
});

test('falls back to name when no contact is present', () => {
  const noContact = { source: 'b.txt', base: { name: '测试乙' }, fullText: '只有经历', work: [] };
  assert.equal(candidateKey(noContact), 'name:测试乙');
});

test('buildStore resets and collects entries', () => {
  const store = buildStore([
    { parsed, assessment },
    { parsed: { ...parsed, base: { name: '测试丙' }, fullText: '邮箱 c@example.com' }, assessment },
  ], { job: { id: 'y' }, reset: true });
  assert.equal(Object.keys(store.candidates).length, 2);
  assert.equal(store.job.id, 'y');
});
