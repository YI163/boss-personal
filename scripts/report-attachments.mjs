import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('data/attachments');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.assessment.json')).sort();
const rows = [];

function pct(value) {
  return `${Math.round(value * 100)}%`;
}

for (const file of files) {
  const assessment = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const stem = file.replace(/\.assessment\.json$/, '');
  const parsedPath = path.join(dir, stem + '.parsed.json');
  const parsed = fs.existsSync(parsedPath) ? JSON.parse(fs.readFileSync(parsedPath, 'utf8')) : {};
  rows.push({ file, stem, assessment, parsed });
}

rows.sort((a, b) => b.assessment.overall - a.assessment.overall);

const lines = [];
lines.push('# BOSS 海外社媒筛选助手 2.0 — 真实简历评估报告');
lines.push('');
lines.push(`生成时间：${new Date().toLocaleString('zh-CN', { hour12: false })}`);
lines.push('');
lines.push('岗位：第贰曲线海外社媒及用户社区运营（深圳，咖啡机/消费硬件）');
lines.push('');
lines.push('## 一、总览');
lines.push('');
lines.push('| 候选人 | 建议 | 综合 | 业务 | HR | 海外月 | 社区 | 社媒 | KOL | 其他 | 未知 | 硬条件 | 证据 |');
lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|');
for (const { assessment: a, parsed } of rows) {
  const name = a.candidate?.name || parsed.base?.name || '(未命名)';
  const hard = `海外${a.hard.overseas.status}/地点${a.hard.location.status}/学历${a.hard.education.status}`;
  lines.push(`| ${name} | ${a.recommendation.code} ${a.recommendation.label} | ${a.overall} | ${a.business.score} | ${a.hr.score} | ${a.months.overseas} | ${a.months.directCommunity} | ${a.months.directSocial} | ${a.months.kol} | ${a.months.otherOverseas} | ${a.months.unknownOverseas} | ${hard} | ${a.evidence.grade} |`);
}
lines.push('');
lines.push('### 分层说明');
lines.push('');
const counts = { A: 0, B: 0, C: 0, D: 0 };
for (const { assessment } of rows) counts[assessment.recommendation.code] = (counts[assessment.recommendation.code] || 0) + 1;
const highestOverall = rows.reduce((best, row) => (row.assessment.overall > (best?.assessment.overall ?? -1) ? row : best), null);
const highestBusiness = rows.reduce((best, row) => (row.assessment.business.score > (best?.assessment.business.score ?? -1) ? row : best), null);
const nameOf = ({ assessment, parsed }) => assessment.candidate?.name || parsed.base?.name || '(未命名)';

lines.push(`- 本批 ${rows.length} 人：A ${counts.A || 0}、B ${counts.B || 0}、C ${counts.C || 0}、D ${counts.D || 0}。`);
if (!counts.A) {
  lines.push(`- 没有 A：A 需要“社区≥12 或社媒≥18 的强直接证据 + 消费硬件≥5 + 业务≥6.8 + 综合≥6.5 + 主社区≥12 + 证据 A/B”。本批最高综合 ${highestOverall?.assessment.overall}（${nameOf(highestOverall)}），最高业务 ${highestBusiness?.assessment.business.score}（${nameOf(highestBusiness)}），均未同时过线。`);
}
lines.push('- B 的含义是“值得首通”，不是“已确认匹配”；C 的含义是“暂存核实”，不是“已淘汰”；每人的地点、薪资、到岗、个人贡献与成果仍需首通时核实。');
lines.push('- 这不是整页 15 人或全部 41 个聊天的结论：聊天中只有 5 人有附件简历；其余在线简历是空 iframe，不能用摘要冒充全文。');
lines.push('');
lines.push('## 二、逐人评估');
for (const { stem, assessment: a, parsed } of rows) {
  const name = a.candidate?.name || parsed.base?.name || '(未命名)';
  lines.push('');
  lines.push(`### ${name} — ${a.recommendation.code} ${a.recommendation.label}（${a.overall}/10）`);
  lines.push('');
  const isManual = String(parsed.source || '').startsWith('manual:');
  lines.push(`- 来源：${isManual ? `手动粘贴导入（${stem}）` : `\`data/attachments/${stem}.pdf\`（由聊天附件下载）`}`);
  lines.push(`- 硬条件：海外 ${a.hard.overseas.status}（${a.hard.overseas.months} 个月）；地点 ${a.hard.location.status}；学历 ${a.hard.education.status}；薪资 ${a.hard.salary.status}；到岗 ${a.hard.availability.status}`);
  lines.push(`- 海外月数：总 ${a.months.overseas}；直接社区 ${a.months.directCommunity}；直接社媒 ${a.months.directSocial}；KOL ${a.months.kol}；其他海外 ${a.months.otherOverseas}；待核实 ${a.months.unknownOverseas}；重叠 ${a.months.overlapOverseas}`);
  lines.push(`- 证据：${a.evidence.grade} — ${a.evidence.note}`);
  lines.push(`- 首通理由：${a.recommendation.reason}`);
  lines.push('');
  lines.push('**业务评分**');
  lines.push('');
  lines.push('| 维度 | 分数 | 权重 | 依据 |');
  lines.push('|---|---:|---:|---|');
  for (const [key, dim] of Object.entries(a.business.dims || {})) {
    lines.push(`| ${key} | ${dim.score} | ${pct(dim.weight)} | ${String(dim.reason || '').replace(/\|/g, '/')} |`);
  }
  lines.push(`| **合计** | **${a.business.score}** | **100%** | 业务评分 × 80% |`);
  lines.push('');
  lines.push('**HR 评分**');
  lines.push('');
  lines.push('| 维度 | 分数 | 权重 | 依据 |');
  lines.push('|---|---:|---:|---|');
  for (const [key, dim] of Object.entries(a.hr.dims || {})) {
    lines.push(`| ${key} | ${dim.score} | ${pct(dim.weight)} | ${String(dim.reason || '').replace(/\|/g, '/')} |`);
  }
  lines.push(`| **合计** | **${a.hr.score}** | **100%** | HR 评分 × 20% |`);
  lines.push('');
  lines.push('**首通前必须核实**');
  lines.push('');
  if (!a.verificationQuestions?.length) lines.push('- 暂无自动生成的问题，需人工补充。');
  else for (const q of a.verificationQuestions) lines.push(`- ${q}`);
  lines.push('');
  lines.push('**工作经历审计**');
  lines.push('');
  lines.push('| 公司 | 职位 | 起止 | 月数 | 分类 | 海外 |');
  lines.push('|---|---|---|---:|---|---|');
  for (const w of a.workAudit || []) {
    lines.push(`| ${w.company || ''} | ${w.position || ''} | ${w.start || ''}–${w.end || ''} | ${w.months ?? ''} | ${w.category || ''} | ${w.overseas ?? ''} |`);
  }
}

lines.push('');
lines.push('## 三、方法与限制');
lines.push('');
lines.push('- 流程：聊天附件 → PDF → `get_texttrace()` 逐字还原 → 文本清洗 → 结构化 → 规则评分。');
lines.push('- 评分是确定性规则，不依赖大模型自由估算；每个维度保留依据和证据等级。');
lines.push('- 当前只评估了聊天中有附件的 5 人；其余聊天没有附件，在线简历 iframe 为空，不能冒充全文。');
lines.push('- 工作月份按起止月计算，重叠月份并集去重；同一岗位跨渠道能力可能同时计入多个能力维度，但不重复计入海外总月数。');
lines.push('- 地点、薪资、到岗、是否接受深圳等未知项保留 UNKNOWN，不自动编造。');
lines.push('- 不自动发送 BOSS 消息，不自动收藏，不绕过平台限制。');

const out = path.join(dir, 'attachments-report.md');
fs.writeFileSync(out, lines.join('\n') + '\n', 'utf8');
console.log('wrote', out);
