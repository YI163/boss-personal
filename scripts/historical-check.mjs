import { assessResume } from '../lib/assess.mjs';
import { HISTORY_CASES, caseFullText } from '../tests/history-cases.data.mjs';

let pass = 0;
const rows = [];
for (const c of HISTORY_CASES) {
  const a = assessResume(c.input, { fullText: caseFullText(c) });
  const got = a.recommendation.code;
  rows.push({
    key: c.key,
    name: c.name,
    expected: c.expected,
    got,
    overall: a.overall,
    business: a.business.score,
    community: a.months.directCommunity,
    social: a.months.directSocial,
    hardware: a.business.dims.hardware.score,
    overseas: a.hard.overseas.status,
    overseasMonths: a.months.overseas,
    unknown: a.months.unknownOverseas,
  });
  if (got === c.expected) pass++;
}
console.log(JSON.stringify({ pass, total: HISTORY_CASES.length, rows }, null, 2));
