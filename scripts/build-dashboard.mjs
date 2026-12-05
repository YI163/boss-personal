import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('data/attachments');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.assessment.json')).sort() : [];
if (!files.length) {
  console.error('no *.assessment.json in data/attachments');
  process.exit(2);
}

const candidates = files.map((file) => {
  const a = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const rec = a.recommendation || {};
  return {
    name: a.candidate?.name || file.replace(/\.assessment\.json$/, ''),
    rec: rec.code || '',
    label: rec.label || '',
    reason: rec.reason || '',
    overall: a.overall,
    business: a.business?.score,
    hr: a.hr?.score,
    evidence: a.evidence,
    months: a.months || {},
    hard: a.hard || {},
    flags: a.flags || [],
    questions: a.verificationQuestions || [],
    work: a.workAudit || [],
    dims: a.business?.dims || {},
    hrDims: a.hr?.dims || {},
  };
});

const payload = JSON.stringify(candidates).replace(/</g, '\\u003c');
const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>BOSS 海外社媒筛选 · 候选人面板</title>
<style>
:root{--bg:#f6f7fb;--card:#fff;--ink:#1c2430;--muted:#667085;--line:#e4e7ec;--brand:#0f766e}
*{box-sizing:border-box}body{margin:0;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif;background:var(--bg);color:var(--ink)}
header{padding:26px 28px 18px;background:#0f172a;color:#fff}header h1{margin:0 0 6px;font-size:22px}header p{margin:0;color:#cbd5e1}
main{max-width:1180px;margin:0 auto;padding:20px 18px 60px}.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 16px}
button{border:1px solid var(--line);background:#fff;border-radius:999px;padding:7px 14px;cursor:pointer;color:var(--ink)}button.active{background:var(--brand);border-color:var(--brand);color:#fff}
.count{color:var(--muted);margin-left:auto}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:14px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;box-shadow:0 1px 2px rgba(16,24,40,.04)}
.head{display:flex;align-items:flex-start;gap:10px}.name{font-size:17px;font-weight:700;flex:1}.badge{border-radius:999px;padding:3px 9px;font-weight:700;font-size:12px}.A{background:#dcfce7;color:#166534}.B{background:#dbeafe;color:#1d4ed8}.C{background:#fef3c7;color:#92400e}.D{background:#fee2e2;color:#991b1b}
.score{font-size:28px;font-weight:800;margin:8px 0 0}.sub{color:var(--muted);font-size:12px}.reason{margin:9px 0 0;color:#344054}
.kv{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:12px}.kv div{background:#f8fafc;border:1px solid #eef2f7;border-radius:8px;padding:6px;text-align:center}.kv b{display:block;font-size:15px}.kv span{font-size:11px;color:var(--muted)}
details{margin-top:12px;border-top:1px solid var(--line);padding-top:10px}summary{cursor:pointer;color:var(--brand);font-weight:600}
ul{margin:8px 0 0;padding-left:18px}li{margin:3px 0}.muted{color:var(--muted)}
h3{font-size:14px;margin:14px 0 6px}.work{font-size:12px;border-collapse:collapse;width:100%}.work td,.work th{border-bottom:1px solid #eef2f7;padding:5px 4px;text-align:left}.work th{color:var(--muted);font-weight:600}
.dim{display:flex;justify-content:space-between;font-size:12px;border-bottom:1px dashed #eef2f7;padding:4px 0}.empty{padding:30px;text-align:center;color:var(--muted)}
</style>
</head>
<body>
<header><h1>BOSS 海外社媒筛选 · 候选人面板</h1><p>完整简历正文 · 18 个月门槛 · 业务 7 维 / HR 5 维 · A/B/C/D 首通建议</p></header>
<main>
<div class="bar"><button data-f="ALL" class="active">全部</button><button data-f="A">A 优先</button><button data-f="B">B 建议</button><button data-f="C">C 暂存</button><button data-f="D">D 不建议</button><span class="count" id="count"></span></div>
<div class="grid" id="grid"></div>
</main>
<script>
const DATA = ${payload};
const fmt = (v) => v === null || v === undefined || v === '' ? '—' : v;
const esc = (s) => String(fmt(s)).replace(/[&<>"]/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function card(c) {
  const m = c.months || {};
  const work = (c.work || []).map((w) => '<tr><td>' + esc(w.company) + '</td><td>' + esc(w.position) + '</td><td>' + esc(w.start) + '–' + esc(w.end) + '</td><td>' + esc(w.months) + '</td><td>' + esc(w.category) + '/' + esc(w.overseas) + '</td></tr>').join('');
  const dims = Object.entries(c.dims || {}).map(([k, v]) => '<div class="dim"><span>' + esc(k) + '</span><b>' + esc(v.score) + ' × ' + Math.round(v.weight * 100) + '%</b></div>').join('');
  const hr = Object.entries(c.hrDims || {}).map(([k, v]) => '<div class="dim"><span>' + esc(k) + '</span><b>' + esc(v.score) + '</b></div>').join('');
  const qs = (c.questions || []).map((q) => '<li>' + esc(q) + '</li>').join('');
  const flags = (c.flags || []).map((f) => '<li>' + esc(f) + '</li>').join('');
  return '<article class="card"><div class="head"><div class="name">' + esc(c.name) + '</div><span class="badge ' + esc(c.rec) + '">' + esc(c.rec) + ' ' + esc(c.label) + '</span></div>' +
    '<div class="score">' + esc(c.overall) + '<span class="sub"> / 10</span></div>' +
    '<div class="sub">业务 ' + esc(c.business) + ' · HR ' + esc(c.hr) + ' · 证据 ' + esc(c.evidence) + '</div>' +
    '<p class="reason">' + esc(c.reason) + '</p>' +
    '<div class="kv"><div><b>' + esc(m.overseas) + '</b><span>海外月</span></div><div><b>' + esc(m.directCommunity) + '</b><span>社区</span></div><div><b>' + esc(m.directSocial) + '</b><span>社媒</span></div><div><b>' + esc(m.kol) + '</b><span>KOL</span></div></div>' +
    '<details><summary>工作经历审计</summary><table class="work"><tr><th>公司</th><th>职位</th><th>时间</th><th>月</th><th>分类</th></tr>' + work + '</table></details>' +
    '<details><summary>业务评分明细</summary>' + dims + '</details>' +
    '<details><summary>HR 评分明细</summary>' + hr + '</details>' +
    (flags ? '<details><summary>风险标记</summary><ul>' + flags + '</ul></details>' : '') +
    '<details open><summary>首通前核实问题</summary><ul>' + qs + '</ul></details></article>';
}
let filter = 'ALL';
function render() {
  const rows = DATA.filter((c) => filter === 'ALL' || c.rec === filter);
  document.getElementById('grid').innerHTML = rows.length ? rows.map(card).join('') : '<div class="empty">此分类暂无候选人</div>';
  document.getElementById('count').textContent = rows.length + ' / ' + DATA.length + ' 人';
}
document.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
  filter = b.dataset.f;
  document.querySelectorAll('[data-f]').forEach((x) => x.classList.toggle('active', x === b));
  render();
}));
render();
</script>
</body>
</html>`;
const out = path.join(dir, 'dashboard.html');
fs.writeFileSync(out, html, 'utf8');
console.log(JSON.stringify({ out, candidates: candidates.map((c) => `${c.name}:${c.rec}:${c.overall}`) }, null, 2));
