> **历史资料，仅供维护。** DSH 逐卡任务请回到[根目录操作说明](../SKILL.md)，只用 `node dsh.mjs`。不要执行下方旧入口或沿用旧岗位配置。

# 历史版 BOSS 推荐流筛选 SOP

> 适用：在 BOSS 直聘「推荐牛人」页，按指定岗位口径逐卡筛选，读取完整简历，命中才收藏；不做搜索、不刷新浏览器、不发消息。
>
> 固定工作目录：
> `C:\Users\18681\Documents\deepseek-harness\default-workspace\boss-chrome\boss-recruiting-scan-chrome`

---

## 0. 红线

1. 只用「推荐牛人」推荐流，**不用搜索框**，不切账号。
2. 不刷新浏览器：不按 F5、不 `location.reload()`、不重新导航、不重开标签。
3. 不进「消息」、不打开聊天、不碰附件。
4. 不用电脑鼠标/键盘操控 BOSS；只走后台 CDP。
5. 不自动发消息；只有确认合格才点「收藏」。
6. 页面列表刷新只点页面底部的「刷新」按钮（`.finished-wrap .btn-refresh`），不是浏览器刷新。
7. 同一时间只允许一个 `session.mjs`、一个扫描循环；禁止并行开多个。

---

## 1. 前置检查

- Edge 主窗口已登录 BOSS，停在「推荐牛人」页。
- 岗位已由用户在页面上选好，不要自己切岗位。
- 页面没有弹窗、没有验证页、没有打开简历详情。
- 关闭所有旧的 `session.mjs` / 扫描 loop，只留一个。

---

## 2. 启动常驻 CDP 桥

在固定工作目录执行（建议后台运行）：

```powershell
node scripts/session.mjs
```

首次启动 Edge 可能弹一次「是否允许远程调试」，只允许一次。之后所有命令都复用这条连接，不再反复弹。

检查：

```powershell
node scripts/bridge.mjs status
```

应返回：

```json
{
  "ready": true,
  "pageUrl": "https://www.zhipin.com/web/chat/recommend",
  "targetId": "...",
  "events": 0
}
```

桥的关键点：

- 单 WebSocket 常驻，`127.0.0.1:9333`。
- attach 后执行 `Emulation.setFocusEmulationEnabled({enabled:true})`。
- 不把 Edge 切前台；强制切前台会触发 BOSS 页面 client redirect，看起来像刷新。
- 如果 socket 断开，`session.mjs` 会退出；重新启动一次并允许一次，不要改成多连接。

---

## 3. 注入简历读取 hook

```powershell
node scripts/install-frame-poller.mjs
```

作用：在父页面每 40ms 找 `iframe[src*="c-resume"]`，把原扩展的 `capture-v3.js` 和 `__dshBossCopyRead()` 注入进去。

验证：打开一个候选人后，页面应出现 `__dshBossCopyRead` 可读；读不到时先重跑本命令，不要刷新页面。

---

## 4. 卡片预筛

先只读卡片，不点击。

### 4.1 项目经理岗（医疗/超声/脑机）

```powershell
node scripts/bridge.mjs eval-file scripts/expr-pm-work-cards-v3.js
```

规则：

- 先排除打码姓名。
- 只认工作行里的「公司 · 项目经理/项目管理」。
- **期望职位、最近关注、优势、自我评价里的“项目经理”不算**。
- 医疗词只用于标记，不决定是否点开。

### 4.2 只按医疗筛（旧口径，仅参考）

```powershell
node scripts/bridge.mjs eval-file scripts/expr-medical-cards.js
```

### 4.3 机械/结构岗

```powershell
node scripts/bridge.mjs eval-file scripts/scan-drive-cards.mjs
```

机械岗必须打开后读全，不能只看卡片。

---

## 5. 打开并读完整简历

### 5.1 自动循环（推荐）

```powershell
node scripts/auto-full-loop.mjs
```

流程：

1. 每 1.5 秒发一次真实滚轮（`Input.dispatchMouseEvent`，`mouseWheel`），让列表加载新卡。
2. 只取新增的医疗/PM 候选。
3. 对新增 index 调 `fav-keyword-scan.mjs`。
4. 打开简历后：
   - 滚父页面 `.resume-detail-wrap` / `.resume-item-detail`
   - 再滚 c-resume frame
   - 等待 canvas > 400×400 且 data > 10000
   - 读 `__dshBossCopyRead()` 全文
5. 命中并收藏成功才退出；否则继续。
6. 真到底（出现 `.finished-wrap .btn-refresh`）才点页面「刷新」，重置卡片计数。

### 5.2 手工单卡/指定 index

```powershell
$env:ONLY_INDEXES='12,13'
node scripts/fav-keyword-scan.mjs
```

或：

```powershell
$env:START_INDEX='0'
$env:MAX_CARDS='15'
node scripts/fav-keyword-scan.mjs
```

单卡读取/验证：

```powershell
node scripts/open-index-raw.mjs 12
node scripts/read-full.mjs
node scripts/close-current.mjs
```

---

## 6. 判断口径（项目经理岗）

### 6.1 硬门槛

- 必须是**实际工作经历**里的项目经理/项目管理，不是期望职位。
- 真实工作年限按工作经历起止月份并集计算，排除实习/兼职/重叠；不信卡片「X年」。
- 第一学历须全日制本科；大专/专科/高职、成教/自考/网络教育本科不接受。
- 打码姓名跳过。
- 临床项目经理跳过。
- 比亚迪、汽车电动座椅背景跳过。

### 6.2 技术背景

- 超声只认医学语境：超声医学/影像/诊断/治疗/探头/内窥镜/彩超/B超/介入/消融/超声新产品导入等。
- 超声焊接、超声打胶、超声清洗、公司名带“超声”但本人不做超声，都不算。
- 脑机只认真实脑机接口项目，内部 BCI 支持/数据库项目不算。
- 必须在同一段工作里同时具备：
  - 实际项目经理职责
  - 医学超声/脑机项目证据

### 6.3 收藏

- 只有确认合格才点「收藏」。
- 收藏前文字应为「收藏」，收藏后确认「已收藏」。
- B/C/D 一律不点。
- 不因为“可能有机会”先收藏。

---

## 7. 滚动与刷新

- 每轮滚一小段，等卡片数增加；不要直接冲到底。
- 卡片数增加就继续预筛；不要重复打开已看过的人。
- 只有 cards 不再增加且出现 `.finished-wrap .btn-refresh` 时，才点一次页面「刷新」。
- 每次刷新/打开/关闭都校验 `performance.timeOrigin` 不变；变化即中止。
- 页面「刷新」不是浏览器刷新；`timeOrigin` 正常不变。

---

## 8. 故障处理

| 现象 | 处理 |
|---|---|
| `read ECONNRESET` / CDP socket closed | 停掉旧 loop，重启 `node scripts/session.mjs`，允许一次；不要并行 |
| 没有 recommend iframe | 确认在 `/web/chat/recommend`；不要导航/刷新 |
| 没有 c-resume frame | 重跑 `install-frame-poller.mjs`；重新打开当前卡 |
| 读到 500–800 字摘要 | 只滚了 frame；必须滚父页面 `.resume-detail-wrap` / `.resume-item-detail` |
| canvas 300×150 空白 | 页面 hidden；确认 session 已启用 focus emulation，不要切前台 |
| `Tainted canvases may not be exported` | 记录 data 为 null，继续读；不要中断整轮 |
| 页面弹安全验证 | 停止，不绕过；等用户处理 |
| 页面列表突然重置 | 不再回头补旧卡；从当前 15 张重新开始 |

---

## 9. 输出与停止

- 合格收藏记录在：
  `data/project-manager/keyword-favorites.json`
- 单卡全文在：
  `data/drive-scan/` / `data/attachments/`（按脚本实际输出）
- 停止条件：
  - 找到并确认新的合格收藏；或
  - 用户明确叫停；或
  - 页面进入验证/异常，无法继续。
- 不得把 B/C 或摘要分冒充“已确认合格”。

---

## 10. 浮窗评分扩展（辅助，不是扫描流程）

目录：

`C:\Users\18681\Documents\boss-score-ext\boss-score-ext`

安装：

1. `edge://extensions/` → 开发人员模式。
2. 「加载解压缩的扩展」选上述目录。
3. 打开扩展设置：
   - API URL：如 `https://api.deepseek.com/chat/completions`
   - API Key
   - 模型：如 `deepseek-chat`
   - JD
   - 提示词（支持 `{{JOB}}` / `{{RESUME}}`）
4. 保存时允许 API 域名权限。

使用：

1. 打开 BOSS 候选人简历。
2. 点右侧「评」悬浮球展开面板。
3. 点「读取并评分」。
4. 看分数、结论、分项、风险、待核实问题。

当前版本：`0.2.4`。界面为“点悬浮球展开面板”，没有拖动、没有左键直接评分、没有右键菜单。

如果模型只返回分数/等级，面板会展开“模型原始返回”，不会空白。

---

## 11. 最短命令清单

```powershell
cd C:\Users\18681\Documents\deepseek-harness\default-workspace\boss-chrome\boss-recruiting-scan-chrome

node scripts/session.mjs
node scripts/bridge.mjs status
node scripts/install-frame-poller.mjs

node scripts/bridge.mjs eval-file scripts/expr-pm-work-cards-v3.js

node scripts/auto-full-loop.mjs
```

不要：

- 不要 `Page.navigate`
- 不要 `location.reload`
- 不要按 F5
- 不要用搜索
- 不要进消息/附件
- 不要点 B/C/D 的收藏
- 不要发消息
