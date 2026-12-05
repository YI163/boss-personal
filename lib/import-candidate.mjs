import fs from 'node:fs';
import path from 'node:path';
import { parseResumeText } from '../scripts/parse-resume.mjs';
import { assessResume, JOB } from './assess.mjs';

function safeName(name) {
  return String(name || '未命名')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || '未命名';
}

export function importResumeText({ name, text, dir = 'data/attachments', now = new Date() } = {}) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('简历文本为空');
  const displayName = String(name || '').trim() || '未命名';
  const parsed = parseResumeText(raw, `manual:${displayName}`);
  parsed.base = { ...(parsed.base || {}), name: displayName };
  parsed.importedAt = now.toISOString();
  parsed.sourceType = 'manual-text';

  const assessment = assessResume(parsed, { fullText: raw });
  assessment.candidate = { ...(assessment.candidate || {}), name: displayName };
  assessment.sourceType = 'manual-text';

  fs.mkdirSync(dir, { recursive: true });
  const stem = `manual-${safeName(displayName)}`;
  const parsedPath = path.join(dir, `${stem}.parsed.json`);
  const assessmentPath = path.join(dir, `${stem}.assessment.json`);
  fs.writeFileSync(parsedPath, JSON.stringify(parsed, null, 2) + '\n', 'utf8');
  fs.writeFileSync(assessmentPath, JSON.stringify(assessment, null, 2) + '\n', 'utf8');

  return {
    stem,
    parsed,
    assessment,
    parsedPath,
    assessmentPath,
    job: JOB.title,
    recommendation: assessment.recommendation,
    overall: assessment.overall,
    months: assessment.months,
  };
}
