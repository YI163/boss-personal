import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assessResume, formatAssessment } from '../lib/assess.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const siteDir = path.join(root, 'test-site');
const dataDir = path.join(root, 'data');
fs.mkdirSync(dataDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { body += chunk; if (body.length > 2_000_000) reject(new Error('body too large')); });
    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

function json(res, status, payload) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(payload));
}

function writeRun(payload) {
  fs.writeFileSync(path.join(dataDir, 'mock-run.json'), JSON.stringify(payload, null, 2), 'utf8');
  const assessments = payload.results.map((r) => r.assessment);
  const counts = assessments.reduce((acc, a) => {
    acc[a.recommendation.code] = (acc[a.recommendation.code] || 0) + 1;
    return acc;
  }, { A: 0, B: 0, C: 0, D: 0 });
  const lines = [
    '# 模拟测试报告',
    '',
    `- 运行时间：${payload.startedAt}`,
    `- 候选人数：${assessments.length}`,
    `- 页面重载：${payload.reloadDetected ? '是（测试失败）' : '否'}`,
    `- 建议分布：A ${counts.A} / B ${counts.B} / C ${counts.C} / D ${counts.D}`,
    '',
    '> 这是合成测试数据，只验证流程和评估器行为，不代表真实候选人。',
    '',
  ];
  for (const a of assessments) {
    lines.push('## ' + (a.candidate.name || '(未命名)'));
    lines.push('```text');
    lines.push(formatAssessment(a));
    lines.push('```');
    lines.push('');
  }
  fs.writeFileSync(path.join(dataDir, 'mock-report.md'), lines.join('\n'), 'utf8');
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'GET' && url.pathname === '/api/health') {
      return json(res, 200, { ok: true, service: 'mock-boss', time: new Date().toISOString() });
    }

    if (req.method === 'POST' && url.pathname === '/api/assess') {
      const body = JSON.parse(await readBody(req));
      const candidate = body.candidate || {};
      const assessment = assessResume(candidate, { fullText: candidate.fullText });
      return json(res, 200, { assessment, formatted: formatAssessment(assessment) });
    }

    if (req.method === 'POST' && url.pathname === '/api/run') {
      const body = JSON.parse(await readBody(req));
      writeRun(body);
      return json(res, 200, { ok: true, saved: ['data/mock-run.json', 'data/mock-report.md'] });
    }

    if (req.method === 'GET') {
      const relative = url.pathname === '/' ? '/mock-boss.html' : url.pathname;
      const full = path.resolve(siteDir, '.' + relative);
      if (!full.startsWith(siteDir + path.sep) && full !== siteDir) return json(res, 403, { error: 'forbidden' });
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' });
        return fs.createReadStream(full).pipe(res);
      }
    }

    return json(res, 404, { error: 'not found' });
  } catch (error) {
    return json(res, 500, { error: error.message });
  }
});

const port = Number(process.env.PORT || 9342);
server.listen(port, '127.0.0.1', () => {
  console.log(`MOCK_BOSS http://127.0.0.1:${port}/mock-boss.html?autorun=1`);
});
