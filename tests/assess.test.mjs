import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JOB,
  parseMonth,
  mergeIntervals,
  unionMonths,
  overlapMonths,
  classifyWork,
  assessResume,
  formatAssessment,
} from '../lib/assess.mjs';

const NOW = 2026 * 12 + 11; // 2026.11, fixed so tests never depend on today's date.

function job(company, position, start, end = '至今') {
  return { company, position, startYearMonStr: start, endYearMonStr: end };
}

function run(works, { fullText = '', city = '深圳', source } = {}, options = {}) {
  return assessResume({
    base: { name: '测试候选人', city },
    work: works,
    education: [{ school: '测试大学', major: '新闻学', degreeName: '本科' }],
    fullText,
  }, { now: NOW, fullText, ...(source ? { source } : {}), ...options });
}

test('job threshold is 18 months, not the old 24', () => {
  assert.equal(JOB.minOverseasMonths, 18);
});

test('parseMonth handles BOSS formats and 至今', () => {
  assert.equal(parseMonth('2024.10', NOW), 2024 * 12 + 10);
  assert.equal(parseMonth('2024-10', NOW), 2024 * 12 + 10);
  assert.equal(parseMonth('2024', NOW), 2024 * 12 + 1);
  assert.equal(parseMonth('至今', NOW), NOW);
  assert.equal(parseMonth('', NOW), null);
  assert.equal(parseMonth('不是日期', NOW), null);
});

test('mergeIntervals and unionMonths deduplicate overlapping months', () => {
  assert.deepEqual(mergeIntervals([[1, 4], [3, 6], [8, 9]]), [[1, 6], [8, 9]]);
  assert.equal(unionMonths([[1, 4], [3, 6], [8, 9]]), 6);
  assert.equal(overlapMonths([[1, 4], [3, 6]]), 1);
});

test('exactly 18 months passes the hard condition', () => {
  const a = run([job('Acme', '海外社媒运营', '2024.01', '2025.07')]);
  assert.equal(a.months.overseas, 18);
  assert.equal(a.hard.overseas.status, 'PASS');
  // 18 个月只解决硬门槛；没有社区/消费硬件证据时不应直接给 B。
  assert.equal(a.recommendation.code, 'C');
});

test('17 confirmed months fails; old 24-month rule must not appear', () => {
  const a = run([job('Acme', '海外社媒运营', '2024.01', '2025.06')]);
  assert.equal(a.months.overseas, 17);
  assert.equal(a.hard.overseas.status, 'FAIL');
  assert.equal(a.recommendation.code, 'D');
  assert.match(a.recommendation.reason, /18/);
});

test('15 confirmed + 3 unknown months becomes UNKNOWN, not PASS', () => {
  const a = run([
    job('Acme', '海外社媒运营', '2024.01', '2025.04'), // 15
    job('某公司', '运营', '2025.05', '2025.08'), // 3 unknown
  ]);
  assert.equal(a.months.overseas, 15);
  assert.equal(a.months.unknownOverseas, 3);
  assert.equal(a.hard.overseas.status, 'UNKNOWN');
  assert.equal(a.recommendation.code, 'C');
});

test('overlapping overseas roles are counted once', () => {
  const a = run([
    job('A', '海外社媒运营', '2024.01', '2025.01'), // 12
    job('B', '海外社区运营', '2024.07', '2025.07'), // 12, overlaps 6
  ]);
  assert.equal(a.months.overseas, 18);
  assert.equal(a.months.overlapOverseas, 6);
  assert.equal(a.hard.overseas.status, 'PASS');
  assert.ok(a.flags.some((x) => x.includes('重叠')));
});

test('domestic-only experience is excluded from overseas months', () => {
  const a = run([job('某电商', '国内电商运营', '2024.01', '2025.01')]);
  assert.equal(a.workAudit[0].category, 'domestic');
  assert.equal(a.workAudit[0].overseas, false);
  assert.equal(a.months.overseas, 0);
  assert.equal(a.hard.overseas.status, 'FAIL');
});

test('"国际" in a domestic company name is not overseas evidence', () => {
  const a = run([job('广西国际博览集团文化公司', '运营助理/专员', '2022.07', '2022.09')]);
  assert.equal(a.months.overseas, 0);
  assert.equal(a.months.unknownOverseas, 2);
});

test('overseas sales is counted as other overseas, not mixed', () => {
  const a = run([job('某公司', '海外销售', '2024.01', '2025.01')]);
  assert.equal(a.workAudit[0].category, 'other');
  assert.equal(a.workAudit[0].overseas, true);
  assert.equal(a.months.otherOverseas, 12);
  assert.equal(a.recommendation.code, 'D');
});

test('classifies direct community, official social, KOL and other distinctly', () => {
  assert.equal(classifyWork(job('A', '海外社区运营', '2024.01', '2025.01'), NOW).category, 'community');
  assert.equal(classifyWork(job('A', '海外社媒运营', '2024.01', '2025.01'), NOW).category, 'social');
  assert.equal(classifyWork(job('A', 'TikTok Affiliate 达人BD', '2024.01', '2025.01'), NOW).category, 'kol');
  assert.equal(classifyWork(job('A', 'Facebook Group 运营', '2024.01', '2025.01'), NOW).category, 'community');
  assert.equal(classifyWork(job('A', '海外市场', '2024.01', '2025.01'), NOW).category, 'other');
  assert.equal(classifyWork(job('A', '国内新媒体运营', '2024.01', '2025.01'), NOW).category, 'domestic');
});

test('summary-only evidence is C and caps scores at 6', () => {
  const a = run([job('Acme', '海外社媒运营', '2024.01', '2026.01')]);
  assert.equal(a.evidence.grade, 'C');
  assert.equal(a.business.dims.social.evidenceGrade, 'C');
  assert.ok(a.business.dims.social.score <= 6);
  // 摘要证据 C 只能支撑“待核实”，不能直接首通。
  assert.equal(a.recommendation.code, 'C');
});

test('full text with concrete actions raises evidence and a strong profile reaches A', () => {
  const strong = job('Acme', '海外社区负责人', '2024.01', '2026.01');
  strong.extraCategories = ['social', 'kol'];
  const a = run(
    [strong],
    { fullText: '负责海外社区从0到1搭建，独立运营Instagram、Facebook、YouTube官方账号，3个月粉丝增长50%，预售转化率提升20%，签约KOL 100位，服务消费电子DTC品牌，按周复盘数据并做归因。' },
  );
  assert.equal(a.evidence.grade, 'B');
  assert.equal(a.hard.overseas.status, 'PASS');
  assert.equal(a.recommendation.code, 'A');
  assert.ok(a.business.dims.community.score >= 7);
});

test('6-11 months of direct social with 18+ total is C; >=12 is B; 0 is D', () => {
  const c = run([
    job('Acme', '海外社媒运营', '2024.01', '2024.07'), // 6 direct social
    job('Other', '海外市场', '2024.07', '2026.01'), // 18 other
  ]);
  assert.equal(c.months.directSocial, 6);
  assert.equal(c.months.overseas, 24);
  assert.equal(c.hard.overseas.status, 'PASS');
  assert.equal(c.recommendation.code, 'C');

  const bJob = job('Acme', '海外社媒运营', '2024.01', '2026.01'); // 24 social + community
  bJob.extraCategories = ['community'];
  const b = run([bJob]);
  assert.equal(b.months.directSocial, 24);
  assert.equal(b.recommendation.code, 'B');

  const d = run([job('Acme', '海外市场', '2024.01', '2026.01')]); // 24 other
  assert.equal(d.months.directSocial, 0);
  assert.equal(d.recommendation.code, 'D');
});

test('formatAssessment exposes all required sections', () => {
  const a = run([job('Acme', '海外社媒运营', '2024.01', '2026.01')]);
  const out = formatAssessment(a);
  assert.match(out, /综合/);
  assert.match(out, /业务/);
  assert.match(out, /HR/);
  assert.match(out, /硬条件/);
  assert.match(out, /证据/);
});
