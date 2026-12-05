import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { importResumeText } from '../lib/import-candidate.mjs';

const PORT = Number(process.env.PORT || 9343);
const ROOT = process.cwd();
const DIR = path.join(ROOT, 'data', 'attachments');
const DASHBOARD = path.join(DIR, 'dashboard.html');

function run(script) {
  try {
    return execFileSync(process.execPath, [script], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    return `WARN ${script}: ${error.message}`;
  }
}

function rebuild() {
  return {
    store: run('scripts/build-candidate-store.mjs'),
    report: run('scripts/report-attachments.mjs'),
    dashboard: run('scripts/build-dashboard.mjs'),
  };
}

function json(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw new Error('文本超过 2MB');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const page = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>手动导入简历 · BOSS 海外社媒筛选 2.0</title>
<style>
:root{--bg:#f6f7fb;--card:#fff;--ink:#1c2430;--muted:#667085;--line:#e4e7ec;--brand:#0f766e}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}
header{padding:24px 28px;background:#0f172a;color:#fff}header h1{margin:0 0 6px;font-size:21px}header p{margin:0;color:#cbd5e1}
main{max-width:900px;margin:0 auto;padding:22px 18px 60px}.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:18px}
label{display:block;font-weight:700;margin:12px 0 6px}input,textarea{width:100%;border:1px solid var(--line);border-radius:10px;padding:10px;font:inherit;background:#fff}
textarea{min-height:300px;resize:vertical}button{margin-top:14px;border:0;border-radius:10px;background:var(--brand);color:#fff;padding:10px 18px;font-weight:700;cursor:pointer}button:disabled{opacity:.55;cursor:default}
.hint{color:var(--muted);font-size:12px;margin-top:6px}.result{margin-top:18px;padding:14px;border-radius:10px;background:#f0fdfa;border:1px solid #99f6e4;display:none}
.result b{font-size:18px}.err{background:#fef2f2;border-color:#fecaca;color:#991b1b}a{color:var(--brand)}
</style></head><body>
<header><h1>手动导入简历</h1><p>用于 BOSS 在线简历为空 iframe、但你能复制到全文的候选人。不刷新、不联系、不收藏。</p></header>
<main><div class="card">
<label for="name">候选人姓名</label><input id="name" placeholder="例如：张三" autocomplete="off">
<label for="text">简历全文</label><textarea id="text" placeholder="把 BOSS 简历正文粘贴到这里；至少包含工作经历和日期。"></textarea>
<div class="hint">系统会按 18 个月海外经验、月份去重、职责分类、业务/HR 评分和 A/B/C/D 规则评估。</div>
<button id="go">评估并加入候选人库</button>
<div id="result" class="result"></div>
<p class="hint">已有附件简历的候选人不需要走这里。查看已有面板：<a href="/dashboard">dashboard.html</a></p>
</div></main>
<script>
const $ = (id) => document.getElementById(id);
$('go').addEventListener('click', async () => {
  const name = $('name').value.trim();
  const text = $('text').value.trim();
  const box = $('result');
  box.style.display = 'block'; box.className = 'result'; box.textContent = '评估中…';
  $('go').disabled = true;
  try {
    const res = await fetch('/api/import', {method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({name, text})});
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || '评估失败');
    const a = data.result;
    box.innerHTML = '';
    const h = document.createElement('div');
    h.innerHTML = '<b>' + a.recommendation.code + ' ' + a.recommendation.label + '</b> · 综合 ' + a.overall + ' / 10 · 业务 ' + a.assessment.business.score + ' · HR ' + a.assessment.hr.score;
    box.appendChild(h);
    const p = document.createElement('div');
    p.textContent = '海外 ' + a.months.overseas + ' 个月；社区 ' + a.months.directCommunity + '；社媒 ' + a.months.directSocial + '；KOL ' + a.months.kol + '；待核实 ' + a.months.unknownOverseas;
    box.appendChild(p);
    const link = document.createElement('a');
    link.href = '/dashboard'; link.textContent = '打开候选人面板';
    box.appendChild(document.createElement('br')); box.appendChild(link);
    $('text').value = '';
  } catch (e) {
    box.className = 'result err'; box.textContent = e.message;
  } finally { $('go').disabled = false; }
});
</script></body></html>`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/import')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(page);
      return;
    }
    if (req.method === 'GET' && (url.pathname === '/dashboard' || url.pathname === '/dashboard.html')) {
      if (!fs.existsSync(DASHBOARD)) { json(res, 404, { error: 'dashboard 尚未生成' }); return; }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(fs.readFileSync(DASHBOARD));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/health') { json(res, 200, { ok: true, port: PORT }); return; }
    if (req.method === 'POST' && url.pathname === '/api/import') {
      const body = JSON.parse(await readBody(req));
      const result = importResumeText({ name: body.name, text: body.text, dir: DIR });
      const rebuilt = rebuild();
      json(res, 200, { ok: true, result, rebuilt: Object.fromEntries(Object.entries(rebuilt).map(([k, v]) => [k, String(v).slice(0, 400)])) });
      return;
    }
    json(res, 404, { error: 'not found' });
  } catch (error) {
    json(res, 500, { error: error.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`READY http://127.0.0.1:${PORT}/  (import)`);
  console.log(`DASHBOARD http://127.0.0.1:${PORT}/dashboard`);
  console.log('只在本机监听；不会刷新 BOSS，不会发消息/收藏。');
});
