#!/usr/bin/env node
/**
 * Parse the plain text extracted from a BOSS PDF resume into the shape expected
 * by lib/assess.mjs. This is intentionally conservative: it only splits on
 * dated role headers and known section headings, and keeps the full text so
 * evidence grading can still see concrete actions.
 */
import fs from 'node:fs';
import path from 'node:path';

const SECTION_MAP = new Map([
  ['个人优势', '个人优势'],
  ['自我评价', '自我评价'],
  ['工作经历', '工作经历'],
  ['实习经历', '工作经历'],
  ['教育经历', '教育经历'],
  ['教育背景', '教育经历'],
  ['教育与能力', '教育经历'],
  ['教育经历与能力', '教育经历'],
  ['项目经历', '项目经历'],
  ['专业技能', '专业技能'],
  ['职业技能', '专业技能'],
  ['资格证书', '资格证书'],
  ['作品展示', '作品展示'],
  ['求职意向', '求职意向'],
]);
const SECTION = /^(个人优势|工作经历|实习经历|教育经历|教育背景|教育与能力|教育经历与能力|项目经历|专业技能|职业技能|资格证书|作品展示|自我评价|求职意向)\s*$/;
const DATE_ANY = /(20\d{2})[.\-/](\d{1,2})\s*[-–—至]\s*((20\d{2})[.\-/](\d{1,2})|至今)/;
const YEAR_ANY = /(20\d{2})\s*[-–—至]\s*(20\d{2}|至今)\s*年?/;
const BULLET = /^(?:\d+[.、)]\s*|[-•·]\s*)/;
const DEGREE = /博士|硕士|本科|学士|大专|专科/;
const TITLE_HINT = /海外市场|海外运营|海外营销|海外推广|海外社媒|社区运营|社群运营|新媒体|内容运营|用户运营|产品运营|市场营销|品牌|运营|推广|经理|主管|专员|负责人|leader|bd|kol|koc|seo|创意|设计|产品|公关|pr|老师|编辑|翻译/i;

function collapsePairedChars(s) {
  const chars = [...s];
  if (chars.length < 4) return s;
  const slots = Math.floor(chars.length / 2);
  let pairs = 0;
  for (let i = 0; i + 1 < chars.length; i += 2) {
    if (chars[i] === chars[i + 1]) pairs += 1;
  }
  if (slots < 3 || pairs / slots < 0.6) return s;
  const kept = chars.filter((_, index) => index % 2 === 0).join('');
  return chars.length % 2 === 0 ? kept : kept + chars[chars.length - 1];
}

function cleanLine(line) {
  let s = String(line || '').normalize('NFKC').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  s = collapsePairedChars(s);
  if (s.length >= 18) {
    const chars = [...s];
    let dup = 0;
    for (let i = 1; i < chars.length; i += 1) if (chars[i] === chars[i - 1]) dup += 1;
    if (dup / chars.length > 0.25) s = s.replace(/(.)\1+/g, '$1');
  }
  return s;
}

function dateParts(match) {
  return {
    startYearMonStr: `${match[1]}.${String(Number(match[2])).padStart(2, '0')}`,
    endYearMonStr: match[3] === '至今' ? '至今' : `${match[4]}.${String(Number(match[5])).padStart(2, '0')}`,
  };
}

function isCompany(text) {
  return /公司|集团|科技|有限|工作室|事务所|学院|大学|中心|银行|医院|Inc|Ltd|LLC|Corporation|Group/i.test(text || '');
}

function splitCompanyPosition(text) {
  let s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return { company: '', position: '' };
  const separators = ['——', '—', '|', '｜', '·', '  '];
  for (const sep of separators) {
    const index = s.indexOf(sep);
    if (index > 0) {
      const left = s.slice(0, index).trim();
      const right = s.slice(index + sep.length).trim();
      if (left && right) return { company: left, position: right };
    }
  }
  const hint = s.search(TITLE_HINT);
  if (hint > 0) return { company: s.slice(0, hint).trim(), position: s.slice(hint).trim() };
  return { company: s, position: '' };
}

function educationFromParts({ school, degreeText, prevLine, date }) {
  let degreeName = degreeText.match(DEGREE)?.[0] || '';
  let major = degreeText.replace(DEGREE, '').replace(/专业[:：]?/g, '').replace(/[|｜]/g, ' ').trim();
  if (!school && prevLine && isCompany(prevLine)) school = prevLine;
  if (!degreeName && prevLine) degreeName = prevLine.match(DEGREE)?.[0] || '';
  if (!school) school = prevLine || '';
  return {
    school,
    degreeName,
    major,
    ...date,
    description: [],
  };
}

function recoverLooseWork(lines, sectionAt, work) {
  const known = new Set(work.map((w) => `${w.startYearMonStr}|${w.endYearMonStr}|${w.company}`));
  const allowedSections = new Set(['header', '自我评价', '专业技能', '求职意向']);
  for (let i = 0; i < lines.length; i += 1) {
    if (!allowedSections.has(sectionAt[i])) continue;
    const line = lines[i];
    const dateMatch = line.match(DATE_ANY);
    if (!dateMatch) continue;
    const before = line.slice(0, dateMatch.index).trim();
    const after = line.slice(dateMatch.index + dateMatch[0].length).trim();
    if (!before && !after) continue;

    let company = '';
    let position = '';
    const prev = lines[i - 1] || '';
    if (before && isCompany(prev) && !isCompany(before)) {
      company = prev;
      position = before;
    } else {
      const split = splitCompanyPosition(after || before);
      company = split.company;
      position = split.position;
      if (!position && before && isCompany(prev)) {
        company = prev;
        position = before;
      }
    }
    if (!company || !position) continue;
    const date = dateParts(dateMatch);
    const key = `${date.startYearMonStr}|${date.endYearMonStr}|${company}`;
    if (known.has(key)) continue;
    const description = [];
    for (let j = i + 1; j < lines.length; j += 1) {
      if (SECTION.test(lines[j]) || DATE_ANY.test(lines[j])) break;
      description.push(lines[j].replace(BULLET, ''));
    }
    work.push({ company, position, ...date, description: description.join('\n') });
    known.add(key);
  }
}

export function parseResumeText(raw, source = '') {
  const lines = String(raw)
    .split(/\r?\n/)
    .map(cleanLine)
    .filter((line) => line && !/^--- page \d+ ---$/.test(line));

  const result = { source, base: {}, work: [], education: [], projects: [], fullText: lines.join('\n') };
  const sectionAt = [];
  let section = 'header';
  let current = null;
  let currentEducation = null;
  let pendingCompany = '';
  let pendingSchool = '';

  const flushCurrent = () => {
    if (!current) return;
    current.description = current.description.join('\n').trim();
    result.work.push(current);
    current = null;
  };
  const flushEducation = () => {
    if (!currentEducation) return;
    currentEducation.description = currentEducation.description.join('\n').trim();
    result.education.push(currentEducation);
    currentEducation = null;
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    sectionAt[i] = section;
    if (SECTION.test(line)) {
      flushCurrent();
      flushEducation();
      section = SECTION_MAP.get(line) || line;
      pendingCompany = '';
      continue;
    }

    if (section === 'header' && !result.base.name) {
      if (/^\d*基本信息\d*$/.test(line) || /基本信息/.test(line)) continue;
      // The rendered resume starts with an activity badge such as "今日活跃"
      // before the actual name; do not treat that as the candidate name.
      if (/今日活跃|刚刚活跃|本周活跃|在线|离线/.test(line)) continue;
      result.base.name = line;
      continue;
    }

    if (section === '教育经历') {
      const dateMatch = line.match(DATE_ANY);
      const yearMatch = line.match(YEAR_ANY);
      if (dateMatch || yearMatch) {
        flushEducation();
        const before = dateMatch ? line.slice(0, dateMatch.index).trim() : line.slice(0, yearMatch.index).trim();
        const after = dateMatch
          ? line.slice(dateMatch.index + dateMatch[0].length).trim()
          : line.slice(yearMatch.index + yearMatch[0].length).trim();
        const date = dateMatch
          ? dateParts(dateMatch)
          : { startYearMonStr: `${yearMatch[1]}.01`, endYearMonStr: yearMatch[2] === '至今' ? '至今' : `${yearMatch[2]}.12` };
        let school = '';
        let degreeText = '';
        if (after) {
          school = after.split(/[|｜]/)[0].replace(/专业[:：].*/, '').trim();
          degreeText = `${before} ${after}`;
        } else if (before) {
          const parts = before.split(/[|｜]/).map((x) => x.trim()).filter(Boolean);
          school = parts.find((x) => isCompany(x) && !DEGREE.test(x)) || (DEGREE.test(before) ? '' : parts[0]) || '';
          degreeText = before;
          if (!school && DEGREE.test(before) && lines[i - 1] && isCompany(lines[i - 1])) {
            school = lines[i - 1];
          }
          if (!school && lines[i + 1]) {
            school = lines[++i];
          }
        } else if (lines[i + 1]) {
          const prev = pendingSchool || lines[i - 1] || '';
          const next = lines[++i];
          if (/大学|学院|学校/.test(prev)) {
            school = prev;
            degreeText = next;
          } else {
            const parts = next.split(/\s+/).filter(Boolean);
            school = parts[0] || next;
            degreeText = next;
          }
        }
        if (!school && lines[i + 1]) school = lines[++i];
        currentEducation = educationFromParts({ school, degreeText, prevLine: lines[i - 1], date });
        pendingSchool = '';
        continue;
      }
      if (currentEducation) {
        const value = line.replace(BULLET, '');
        if (!currentEducation.major || /^全日制$/.test(currentEducation.major)) currentEducation.major = value;
        else currentEducation.description.push(value);
      } else if (/大学|学院|学校/.test(line)) {
        pendingSchool = line;
      } else if (isCompany(line)) currentEducation = educationFromParts({ school: line, degreeText: '', prevLine: '', date: {} });
      continue;
    }

    if (section === '工作经历') {
      const dateMatch = line.match(DATE_ANY);
      if (dateMatch) {
        const before = line.slice(0, dateMatch.index).trim();
        const after = line.slice(dateMatch.index + dateMatch[0].length).trim();
        let company = '';
        let position = '';
        if (before && after) {
          company = before;
          position = after;
        } else if (before) {
          const split = splitCompanyPosition(before);
          company = split.company;
          position = split.position;
          if (!position && isCompany(pendingCompany)) {
            company = pendingCompany;
            position = before;
          }
        } else if (after) {
          const split = splitCompanyPosition(after);
          company = split.company;
          position = split.position;
        } else if (lines[i + 1]) {
          const next = lines[i + 1];
          if (!SECTION.test(next) && !DATE_ANY.test(next) && (isCompany(next) || TITLE_HINT.test(next))) {
            const split = splitCompanyPosition(next);
            if (isCompany(pendingCompany)) {
              company = pendingCompany;
              position = next;
            } else {
              company = split.company;
              position = split.position;
            }
            i += 1;
          }
        }
        if (!company && pendingCompany) company = pendingCompany;
        if (!position && !company) {
          const split = splitCompanyPosition(after || before);
          company = split.company;
          position = split.position;
        }
        flushCurrent();
        if (!company && !position) continue;
        current = { company, position, ...dateParts(dateMatch), description: [] };
        pendingCompany = '';
        continue;
      }

      if (!current) {
        if (isCompany(line)) pendingCompany = line;
        continue;
      }
      if (isCompany(line) && lines[i + 1] && DATE_ANY.test(lines[i + 1])) {
        pendingCompany = line;
        continue;
      }
      current.description.push(line.replace(BULLET, ''));
      continue;
    }

    if (section === '项目经历') {
      result.projects.push(line.replace(BULLET, ''));
    }
  }
  flushCurrent();
  flushEducation();
  recoverLooseWork(lines, sectionAt, result.work);
  result.education = result.education.filter((e) => e.school && (e.startYearMonStr || e.degreeName));
  return result;
}

function main() {
  const [, , input, output] = process.argv;
  if (!input) {
    console.error('usage: node scripts/parse-resume.mjs <resume.txt> [resume.json]');
    process.exit(2);
  }
  const raw = fs.readFileSync(input, 'utf8');
  const parsed = parseResumeText(raw, path.basename(input));
  if (output) fs.writeFileSync(output, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
  console.log(JSON.stringify(parsed, null, 2));
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/scripts/parse-resume.mjs')) main();
