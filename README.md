# boss-personal

BOSS 直聘招聘辅助工具集，包含两个独立部分：

1. **推荐流候选人筛选 / 评估**（仓库根目录）
   - Node.js + CDP 驱动已登录的 Edge/Chrome。
   - 读取推荐页候选人完整简历，按岗位规则做确定性预筛与人工审核。
   - 支持 KOL、项目经理等岗位的本地工作流；不绕过验证码，不自动发送消息。
2. **BOSS 浮窗评分扩展**（`score-extension/`）
   - Edge/Chrome Manifest V3 扩展。
   - 在 BOSS 简历浮窗右下角显示匹配度评分；调用用户自己配置的 OpenAI 兼容 API。
   - API Key 只保存在本机 `chrome.storage.local`。

## 目录

```
config/                岗位与关键词配置
lib/                   评估、存储等核心库
scripts/               CDP、抓取、审核、报告脚本
tests/                 单元测试
docs/                  使用说明、SOP、审核协议、历史文档
score-extension/       浮窗评分扩展
test-site/             本地合成数据测试页（无真实候选人）
references/            原项目参考文档
```

## 快速开始：候选人筛选

前置：

- Node.js 20+
- Edge/Chrome 已登录 BOSS 直聘，并开启本地调试端口
- Windows PowerShell

```powershell
npm install
node scripts/session.mjs
node scripts/bridge.mjs status
```

随后按 `docs/SOP-当前流程.md` 执行。脚本会从当前「推荐牛人」页读取，不跳转搜索页，不刷新浏览器。

测试：

```powershell
npm test
```

## 快速开始：评分扩展

1. 打开 Edge/Chrome 的扩展管理页，启用「开发人员模式」。
2. 选择「加载解压缩的扩展」，指向 `score-extension/`。
3. 打开扩展选项，填写：
   - OpenAI 兼容 API 地址
   - API Key
   - 模型名
   - 岗位 JD 与评分提示词
4. 打开 BOSS 候选人浮窗，点击右下角悬浮球展开评分面板。

默认配置使用 DeepSeek 的 OpenAI 兼容接口。也可以在选项里换成其他兼容服务。

## 数据与隐私

本仓库**不包含**：

- 候选人真实简历、姓名、联系方式、聊天记录、附件 PDF
- BOSS 登录 Cookie / 浏览器配置
- 任何 API Key
- `data/` 下的抓取结果、评估记录、截图

这些内容只应保存在本机，并在使用时遵守 BOSS 直聘平台规则及个人信息保护要求。

## 持续任务硬规则

如果用户已经明确要求“持续做、不叫停不停”，则：

- 不得因“没有新 A/B / 连续 C/D / 当前池看起来饱和 / 已收藏若干人”停止或标 blocked；
- 只有用户明确说“停”，或浏览器授权/页面完全不可用，才允许结束；
- 找到 A/B 后继续，不因一个结果收尾。

完整规则见 [`docs/CONTINUOUS-RUN-RULES.md`](docs/CONTINUOUS-RUN-RULES.md)。

## 红线

- 不自动向候选人发送消息。
- 不绕过验证码或平台安全限制。
- 不把候选人个人信息提交到公开仓库。
- 评分只作筛选辅助，最终判断由招聘顾问复核。
