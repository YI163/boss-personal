# BOSS 简历匹配评分（Edge / Chrome 扩展）

打开 BOSS 候选人简历浮窗后，在页面侧边显示“评”悬浮球；点击悬浮球展开评分面板，再点“读取并评分”。分数由你自己配置的模型 API 和提示词生成。

## 功能

- 监听 BOSS `c-resume` 浮窗，自动读取已绘制的简历正文
- 自动滚到简历底部，尽量读全（只读，不刷新页面）
- 调用 OpenAI 兼容的 `chat/completions` API
- 显示 0–10 分、等级、结论、分项评分、优势/风险/待核实问题
- 提示词、目标岗位 JD、API URL、模型、Key、temperature 都可改
- 打开简历自动评分，或手动点“读取并评分”
- **侧边悬浮球，点击展开评分面板**；可在设置里调整左右侧和垂直位置
- 面板内可“收起”，Esc 也可收起；不挡推荐列表、筛选和翻页按钮
- 不自动发 BOSS 消息、不自动收藏

## 安装

1. Edge 打开 `edge://extensions/`，打开“开发人员模式”
2. 点“加载解压缩的扩展”，选择本目录 `boss-score-ext`
3. 点扩展图标 → 打开设置（或扩展详情里的“扩展选项”）

## 配置

在设置页填写：

- **API URL**：完整的 chat/completions 地址，例如
  - DeepSeek：`https://api.deepseek.com/chat/completions`
  - OpenAI：`https://api.openai.com/v1/chat/completions`
  - 其他 OpenAI 兼容网关：按服务商给的完整地址
- **API Key**：只保存在本机 `chrome.storage.local`
- **模型**：如 `deepseek-chat`、`gpt-4o-mini`
- **目标岗位 / JD**：建议粘贴完整 JD
- **评分提示词**：支持 `{{JOB}}` 和 `{{RESUME}}` 占位符；默认提示词会要求模型输出固定 JSON
- **JSON 模式**：接口支持 `response_format: json_object` 时打开；不支持就关闭

保存时会请求该 API 域名的访问权限，必须点“允许”。如果不允许，扩展无法调用模型。

## 使用

1. 打开 BOSS 推荐牛人页面，点开一份候选人简历
2. 页面侧边出现小型“评”悬浮球
3. **点击悬浮球展开评分面板**，再点“读取并评分”
4. 评分完成后小球和面板显示分数；面板内可“收起”或按 Esc
5. 已配置 API 且开启自动评分时，打开简历会自动评分；否则手动点评分
6. 换下一份简历会自动重新评分

## 重要限制

- BOSS 简历是 canvas 绘制，扩展只能读取**已经实际绘制过**的文字；如果某段没有展开/没有滚动到，可能读不到。
- 面板会在评分前尝试把简历容器滚到底，但 BOSS 页面结构变化时需要调整选择器。
- 读取失败时不会用右侧“经历概览”冒充完整简历。
- 模型评分只作为辅助，不替代人工判断；提示词和 JD 会明显影响结果。
- API Key 存在本机扩展存储中；不要在共享电脑上保存。
- 扩展只匹配 `https://www.zhipin.com/*`，不会读取其他网站。

## 文件

| 文件 | 作用 |
|---|---|
| `manifest.json` | MV3 配置 |
| `capture-v3.js` | 在 c-resume iframe 的 MAIN world hook canvas，还原简历文字 |
| `bridge.js` | 把后台读取请求转给 capture-v3 |
| `worker.js` | 找 frame、读正文、调用模型 API、解析 JSON |
| `panel.js` | 页面侧边悬浮球与评分面板 |
| `shared.js` | 默认提示词、消息构造、JSON 解析、设置合并 |
| `options.html/js` | 设置页 |

## 测试

```powershell
cd boss-score-ext
node --test test\shared.test.mjs
node --check worker.js
node --check panel.js
node --check bridge.js
node --check options.js
```

当前测试覆盖：默认提示词占位符、消息替换、缺失占位符追加、JSON/围栏/夹杂文本解析、分数截断、非 JSON 原文保留、设置合并。
