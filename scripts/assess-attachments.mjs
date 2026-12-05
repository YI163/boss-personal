import fs from 'node:fs';
import path from 'node:path';
import { parseResumeText } from './parse-resume.mjs';
import { assessResume, formatAssessment } from '../lib/assess.mjs';

const dir = path.resolve('data/attachments');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.txt'));
const results = [];
for (const file of files) {
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  const parsed = parseResumeText(raw, file);
  const base = file.replace(/\.txt$/, '');
  parsed.base = { ...(parsed.base || {}), name: parsed.base?.name || base };
  const assessment = assessResume(parsed, { fullText: parsed.fullText });
  fs.writeFileSync(path.join(dir, base + '.parsed.json'), JSON.stringify(parsed, null, 2));
  fs.writeFileSync(path.join(dir, base + '.assessment.json'), JSON.stringify(assessment, null, 2));
  results.push({ file, name: parsed.base?.name || base, work: parsed.work.length, education: parsed.education.length, rec: assessment.recommendation.code, overall: assessment.overall, business: assessment.business.businessScore, hr: assessment.hr.hrScore, months: assessment.months, hard: assessment.hard, evidence: assessment.evidence.grade, reasons: assessment.recommendation.reasons });
  console.log('\n===', file, '===');
  console.log(formatAssessment(assessment));
}
fs.writeFileSync(path.join(dir, 'batch-assessments.json'), JSON.stringify(results, null, 2));
console.log('\nSUMMARY');
console.log(JSON.stringify(results.map((r) => ({ file: r.file, name: r.name, work: r.work, rec: r.rec, overall: r.overall, months: r.months, evidence: r.evidence })), null, 2));
