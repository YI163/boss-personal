# BOSS 海外社媒筛选助手 2.0（P0 真实简历链路）

岗位：第贰曲线海外社媒及用户社区运营（深圳，消费硬件/咖啡机）
目标：从 BOSS 聊天附件读取**完整简历正文**，做确定性评估，输出业务分、HR 分、综合分、证据等级和 A/B/C/D 首通建议。

## 当前已跑通

聊天列表 → 附件简历 → PDF → 文本还原 → 结构化 → 评估 → 报告。

结果文件：

- `data/attachments/attachments-report.md`
- `data/attachments/batch-assessments.json`
- `data/attachments/candidates.json`（按手机/邮箱去重，含 resumeHash、首次/最近时间、修订记录）
- `data/attachments/dashboard.html`（本地候选人面板，可按 A/B/C/D 筛选）
- 每人一份 `*.parsed.json`、`*.assessment.json`

真实样本 5 份：陈涵、黄欣然、陈梓欣（Lesley）、陈家璐、张家欣。
当前结论：B 4 人（陈家璐、陈涵、张家欣、Lesley），C 1 人（黄欣然）；没有 A/D。原因见报告“分层说明”。

## 运行方式

```powershell
# 1. 常驻 CDP 桥（已有主 Edge 调试连接时）
node scripts/session.mjs

# 2. 索引聊天中可见的附件（只读，不点开聊天）
node scripts/index-chat-attachments.mjs

# 3. 下载索引到的附件（当前为 5 个会话）
node scripts/fetch-chat-attachments.mjs

# 4. 批量把 data/attachments/*.pdf 还原为 *.txt
node scripts/extract-all-attachments.mjs

# 5. 结构化 + 评估 + 报告
node scripts/assess-attachments.mjs
node scripts/report-attachments.mjs
```

也可以一键跑完整链路：

```powershell
# 已下载过附件、只重算时（不连 BOSS、不索引、不下载）
node scripts/run-attachments-pipeline.mjs --no-index --no-fetch

# 需要重新索引并下载时（要求 session.mjs 已 ready）
node scripts/run-attachments-pipeline.mjs
```

评估完成后建立/更新本地候选人库：

```powershell
node scripts/build-candidate-store.mjs --reset  # 从零重建
node scripts/build-candidate-store.mjs          # 增量：同哈希只增加 seenCount，改简历才增加 revision
```

生成可双击打开的本地面板：

```powershell
node scripts/build-dashboard.mjs
# 打开 data/attachments/dashboard.html
```

> `index-chat-attachments.mjs` 只读取聊天列表可见的文本行，不点击聊天、不打开附件、不导航；它只能发现列表预览里已经出现的文件名。若列表未加载完整或文件名被折叠，索引会少人，此时先手动把聊天列表滚到目标位置，再重跑索引。`fetch-chat-attachments.mjs` 只按索引里的会话 ID 下载，不按姓名猜人；它是本批附件的可复现脚本，不是任意岗位的通用扫描器。不要在 BOSS 页面按 F5 或调用 `location.reload`。

如果候选人的在线简历是空 iframe、你手里有全文，可以用本地导入页兜底（不会碰 BOSS）：

```powershell
node scripts/local-app.mjs
# 打开 http://127.0.0.1:9343/
# 粘贴姓名 + 简历全文，评估后自动更新候选人库、报告和面板
```

## 评分口径

- 海外门槛：**18 个月**，旧 24 个月规则已废弃。
- 月份：按起止月计算，重叠月份并集去重；未知/双轨月份不硬算成海外。
- 业务 7 维权重：社区 25%、官方社媒 20%、英文内容 15%、消费硬件/DTC 15%、转化 10%、数据 10%、KOL 5%。
- HR 5 维等权 20%。
- 综合 = 业务 × 80% + HR × 20%。
- 证据 A/B/C/D 独立于能力分；摘要只能到 C，完整正文有具体动作/结果才到 B。
- A 需强直接证据（社区≥12 或社媒≥18）+ 硬件≥5 + 业务≥6.8 + 综合≥6.5 + 主分类为社区≥12 + 证据 A/B。
- B 需有直接社媒/社区经验、海外 PASS，且社区≥6 个月或硬件≥5；B 不是“已确认匹配”，首通前仍要核实地点、薪资、到岗、个人贡献。
- C 是有可迁移/部分直接证据但核心证据不足，或年限处于 UNKNOWN；C 不是已淘汰。

## 测试

```powershell
node --test tests
```

当前 44 个测试全部通过：28 个规则/解析/存储/手动导入/真实样本测试 + 16 个历史校准案例（A/B/C/D 期望值）。历史案例是结构化重建，不是原始简历文件；用于防止规则回退，不代表真人准确率。

## 已知限制

- 推荐页的 `diagnoseV2` 详情弹窗是空 canvas，在线简历 iframe 也是空；不能把概览当全文。
- 当前只评估聊天附件中的 5 份；其他会话没有附件，不能生成同等质量的全文评估。
- PDF 中文依赖 `get_texttrace()` 还原；扫描版/图片型 PDF 需要另加 OCR 兜底。
- 不会自动发 BOSS 消息，不会自动收藏，不绕过验证码或平台安全限制。
- 正式自动化只走后台 CDP；桌面操控只用于调试或权限弹窗。
