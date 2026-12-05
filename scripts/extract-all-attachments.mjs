import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const dir = path.resolve('data/attachments');
const python = process.env.PYTHON
  || 'C:\\Users\\18681\\.dsh\\dsh-runtimes\\dsh-primary-runtime\\dependencies\\python\\python.exe';
const script = path.resolve('scripts/extract-pdf-text.py');

if (!fs.existsSync(dir)) {
  console.error('missing data/attachments; run fetch-chat-attachments.mjs first');
  process.exit(2);
}
if (!fs.existsSync(python)) {
  console.error('python not found:', python);
  process.exit(2);
}

const pdfs = fs.readdirSync(dir).filter((name) => name.toLowerCase().endsWith('.pdf')).sort();
if (!pdfs.length) {
  console.error('no PDFs in data/attachments');
  process.exit(2);
}

const results = [];
for (const pdf of pdfs) {
  const input = path.join(dir, pdf);
  const output = path.join(dir, pdf.replace(/\.pdf$/i, '.txt'));
  try {
    execFileSync(python, [script, input, '-o', output], {
      stdio: 'inherit',
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    const text = fs.readFileSync(output, 'utf8');
    results.push({ pdf, txt: path.basename(output), chars: text.length });
  } catch (error) {
    results.push({ pdf, error: error.message });
  }
}

const report = path.join(dir, 'extract-report.json');
fs.writeFileSync(report, JSON.stringify(results, null, 2));
console.log(JSON.stringify({ report, results }, null, 2));
if (results.some((r) => r.error)) process.exit(1);
