// Assess the structured resume summaries captured from the live BOSS page.
// Input: data/live-summaries.json (array of IFRAME_DONE abstractData objects)
// Output: data/live-assessments.json + a readable console table.
import fs from 'node:fs';
import { assessResume, formatAssessment } from '../lib/assess.mjs';

const inputFile = process.argv[2] || 'data/live-summaries.json';
const outputFile = process.argv[3] || 'data/live-assessments.json';
const raw = JSON.parse(fs.readFileSync(inputFile, 'utf8'));
if (!Array.isArray(raw)) throw new Error('input must be an array');

const results = raw.map((item) => {
  const base = item.geekBaseInfo || {};
  return assessResume({
    name: base.name,
    encryptGeekId: base.encryptGeekId,
    work: item.geekWorkExpList || [],
    projects: item.geekProjExpList || [],
    education: item.geekEduExpList || [],
    base,
    source: 'summary',
  });
});

fs.writeFileSync(outputFile, JSON.stringify(results, null, 2) + '\n', 'utf8');

console.log(`已评估 ${results.length} 人，明细写入 ${outputFile}\n`);
for (const a of results) {
  console.log(formatAssessment(a));
  console.log('业务维度：' + Object.entries(a.business.dims)
    .map(([k, v]) => `${k}=${v.score}`).join(' '));
  if (a.verificationQuestions.length) {
    console.log('待核实：' + a.verificationQuestions.slice(0, 3).join(' / '));
  }
  console.log('');
}

const counts = results.reduce((m, a) => {
  m[a.recommendation.code] = (m[a.recommendation.code] || 0) + 1;
  return m;
}, {});
console.log('汇总：' + ['A', 'B', 'C', 'D'].map((k) => `${k}=${counts[k] || 0}`).join(' '));
