import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { importResumeText } from '../lib/import-candidate.mjs';

const sample = `姓名：测试候选人
期望职位：海外社媒运营
工作经历
测试科技有限公司 海外社媒运营
2023.01-2025.01
独立运营 Facebook 群组和 Instagram 账号，搭建 Reddit 社区，策划 UGC 活动，社群从 0 到 5000 人，月均新增 300 人。
教育经历
测试大学 新闻学 本科 2015-2019
`;

test('manual text import writes parsed/assessment and returns a recommendation', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-import-'));
  try {
    const result = importResumeText({ name: '测试候选人', text: sample, dir });
    assert.equal(result.parsed.base.name, '测试候选人');
    assert.equal(result.parsed.source, 'manual:测试候选人');
    assert.ok(result.parsed.work.length >= 1);
    assert.ok(result.assessment.overall > 0);
    assert.match(result.assessment.recommendation.code, /^[ABCD]$/);
    assert.ok(fs.existsSync(result.parsedPath));
    assert.ok(fs.existsSync(result.assessmentPath));
    assert.match(result.stem, /^manual-/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('manual text import rejects empty text', () => {
  assert.throws(() => importResumeText({ name: '空', text: '   ' }), /简历文本为空/);
});
