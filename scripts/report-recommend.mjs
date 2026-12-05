import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('data', 'recommend');
const batchPath = path.join(dir, 'batch.json');
const batch = JSON.parse(fs.readFileSync(batchPath, 'utf8'));

const rows = [];
for (const item of batch.batch) {
  if (item.skipped) {
    rows.push({ ...item, assessment: null, cardSkipped: true });
    continue;
  }
  if (item.error) {
    rows.push({ ...item, assessment: null });
    continue;
  }
  const file = path.join(dir, `${String(item.index).padStart(2, '0')}-${item.name}.assessment.json`);
  let assessment = null;
  try { assessment = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  rows.push({ ...item, assessment });
}

const count = { A: 0, B: 0, C: 0, D: 0, cardSkipped: 0, unreadable: 0 };
for (const r of rows) {
  if (r.cardSkipped) count.cardSkipped++;
  else if (!r.assessment) count.unreadable++;
  else count[r.assessment.recommendation.code]++;
}

const lines = [];
lines.push('# BOSS 推荐页候选人筛选报告');
lines.push('');
lines.push(`- 生成时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`);
lines.push(`- 数据源：BOSS 推荐牛人页（只读）；未进聊天、未打开附件、未刷新、未收藏、未发消息`);
lines.push(`- 岗位：海外社媒及用户社区运营（咖啡机/消费硬件方向），海外经验门槛 18 个月`);
lines.push(`- 结果：A ${count.A} / B ${count.B} / C ${count.C} / D ${count.D}；卡片初筛跳过 ${count.cardSkipped}；打开后无法读取 ${count.unreadable}`);
lines.push(`- 评分：业务 80% + HR 20%；证据 A/B/C/D 独立；B 不等于已确认匹配，仍需核实`);
lines.push('');
lines.push('| # | 姓名 | 建议 | 综合 | 业务 | HR | 海外月 | 社区 | 社媒 | KOL | 海外硬条件 | 证据 |');
lines.push('|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|---|');
for (const r of rows) {
  if (r.cardSkipped) {
    lines.push(`| ${r.index} | ${r.name} | 卡片跳过 | - | - | - | - | - | - | - | - | - |`);
    continue;
  }
  if (!r.assessment) {
    lines.push(`| ${r.index} | ${r.name} | 无法读取 | - | - | - | - | - | - | - | - | - |`);
    continue;
  }
  const a = r.assessment;
  lines.push(`| ${r.index} | ${r.name} | ${a.recommendation.code} ${a.recommendation.label} | ${a.overall.toFixed(2)} | ${a.business.score.toFixed(2)} | ${a.hr.score.toFixed(2)} | ${a.months.overseas} | ${a.months.directCommunity} | ${a.months.directSocial} | ${a.months.kol} | ${a.hard.overseas.status} | ${a.evidence.grade} |`);
}
lines.push('');
lines.push('## 逐人结论');
for (const r of rows) {
  lines.push('');
  if (r.cardSkipped) {
    lines.push(`### ${r.index}. ${r.name}`);
    lines.push(`- 卡片初筛跳过：${r.reason || '不符合卡片初筛条件'}`);
    continue;
  }
  if (!r.assessment) {
    lines.push(`### ${r.index}. ${r.name}`);
    lines.push('- 无法读取：点击卡片后没有出现可读的 c-resume 画布；未刷新、未重试。');
    continue;
  }
  const a = r.assessment;
  lines.push(`### ${r.index}. ${r.name} — ${a.recommendation.code} ${a.recommendation.label}（${a.overall.toFixed(2)}）`);
  lines.push(`- 业务 ${a.business.score.toFixed(2)} / HR ${a.hr.score.toFixed(2)}；证据 ${a.evidence.grade}`);
  lines.push(`- 海外 ${a.months.overseas} 个月；直接社区 ${a.months.directCommunity}；直接社媒 ${a.months.directSocial}；KOL ${a.months.kol}；未知 ${a.months.unknownOverseas}`);
  lines.push(`- 硬条件：海外 ${a.hard.overseas.status}；地点 ${a.hard.location.status}；学历 ${a.hard.education.status}；薪资 ${a.hard.salary.status}；到岗 ${a.hard.availability.status}`);
  lines.push(`- 理由：${a.recommendation.reason}`);
  if (Array.isArray(a.verificationQuestions) && a.verificationQuestions.length) {
    lines.push(`- 首通核实：${a.verificationQuestions.slice(0, 5).join('；')}`);
  }
}
lines.push('');
lines.push('## 方法与限制');
lines.push('- 完整正文来自推荐页 c-resume 画布：`Emulation.setFocusEmulationEnabled` 让页面在后台保持可见/绘制，父页面轮询注入原扩展 `capture-v3.js`，滚动 `.resume-detail-wrap` 到最底部后读取，未使用 OCR。');
lines.push('- 全程没有刷新、没有重开标签、没有进消息/附件、没有收藏/发消息；每次读取和关闭都校验 `performance.timeOrigin` 不变。');
lines.push('- 当前只处理屏幕上的 15 张推荐卡；没有做公司背调、历史 16 例回归、跨岗位通用化。');
lines.push('- 地点/薪资/到岗多来自简历正文，缺失时为 UNKNOWN；不要用 UNKNOWN 代替 PASS。');

const out = path.join(dir, 'recommend-report.md');
fs.writeFileSync(out, lines.join('\n'), 'utf8');
console.log(JSON.stringify({ file: out, rows: rows.length, count }, null, 2));
