import path from 'node:path';

// 只验证本次任务和当前卡片，不从历史岗位或环境变量补默认值。
function requireThat(ok, message) {
  if (!ok) throw new Error(message);
}

function fields(obj, names, label, optional = []) {
  requireThat(obj && typeof obj === 'object' && !Array.isArray(obj), label + ' 必须是对象');
  requireThat(names.every(k => Object.hasOwn(obj, k)) &&
    Object.keys(obj).every(k => names.includes(k) || optional.includes(k)),
    label + ' 字段缺失或含未定义字段，必填项为 ' + names.join('、'));
}

function nonempty(value, label) {
  requireThat(typeof value === 'string' && value.trim() && !value.includes('\0'),
    label + ' 必须是非空文本');
}

function content(value, label) {
  nonempty(value, label);
  requireThat(!/^(?:TODO|TBD|N\/A|示例|样例|待定|待填|待替换|占位符?|请填写.*|请替换.*|[.…。*＊xX]+)$|<[^<>]+>|\{\{.+?\}\}|【[^】]*(?:请填|请替换|占位)[^】]*】/iu.test(value.trim()),
    label + ' 仍有占位内容');
}

function localDirectory(dir) {
  content(dir, 'noteDir');
  const windows = process.platform === 'win32';
  const rooted = windows ? /^[a-z]:[\\/]/i.test(dir) : /^\/(?!\/)/.test(dir);
  requireThat(rooted && path.isAbsolute(dir) && dir === dir.trim() &&
    !dir.split(/[\\/]/).includes('..') && !/[\r\n]/.test(dir) &&
    (!windows || !/[<>:"|?*]/.test(dir.slice(2))), 'noteDir 必须是本机绝对目录，禁止网络路径和上级跳转');
}

export function validateTask(task) {
  fields(task, ['job', 'role', 'rubric', 'hard', 'skip', 'openSignals', 'favorite', 'refresh', 'limit'], '任务卡', ['noteDir']);
  requireThat(Array.isArray(task.openSignals), 'openSignals 必须是数组');
  for (const signal of task.openSignals) content(signal, '优先打开信号');
  for (const key of ['job', 'role', 'rubric']) content(task[key], key);
  for (const [key, pattern] of [['hard', /^H[1-9]\d*$/], ['skip', /^S[1-9]\d*$/]]) {
    const rules = task[key];
    requireThat(Array.isArray(rules) && (key === 'skip' || rules.length), key + ' 必须是数组，hard 至少一条');
    const ids = new Set();
    for (const item of rules) {
      fields(item, ['id', 'rule'], key);
      requireThat(typeof item.id === 'string' && pattern.test(item.id) && !ids.has(item.id),
        key + ' 的规则编号格式错误或重复');
      ids.add(item.id);
      content(item.rule, item.id);
    }
  }
  requireThat(typeof task.favorite === 'boolean' && typeof task.refresh === 'boolean',
    'favorite 和 refresh 必须明确填写 true 或 false');
  requireThat(task.limit === null || (Number.isSafeInteger(task.limit) && task.limit > 0),
    'limit 必须为正整数或 null');
  if (Object.hasOwn(task, 'noteDir')) localDirectory(task.noteDir);
  return task;
}

const normalize = s => s.trim().replace(/\s+/gu, ' ');

export function mustOpen(task, text) {
  const compact = s => s.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
  const source = compact(text);
  return task.openSignals.some(signal => source.includes(compact(signal)));
}

function evidence(quote, source, id) {
  requireThat(typeof quote === 'string' && quote.replace(/[^\p{L}\p{N}]/gu, '').length >= 2 && source.includes(normalize(quote)),
    id + ' 的证据必须是当前材料内连续的原文');
}

// 调用方已锁定经 validateTask 验证的任务。文字引用可机械核实，语义仍需逐项判断。
export function validateSkip(task, decision, text) {
  fields(decision, ['id', 'quote', 'reason'], '初筛');
  requireThat(task.skip.some(rule => rule.id === decision.id), '未配置这条初筛跳过规则');
  nonempty(text, '当前卡片');
  requireThat(!mustOpen(task, text), '存在本岗位优先打开信号，禁止按摘要淘汰');
  evidence(decision.quote, normalize(text), decision.id);
  content(decision.reason, '跳过原因');
  const excerpt = decision.quote.replace(/[^\p{L}\p{N}]/gu, '');
  requireThat(excerpt.length >= 4 && !/^(?:达人|广告|投放|销售|店铺|国内|实习|电商|营销|KOL|BD|SEO|TikTok|Shop|Amazon|亚马逊|独立站)+$/iu.test(excerpt),
    '不能凭单个宽泛词或词表跳过，请引用能说明实际职责的原句，证据不足时打开详情');
  requireThat(normalize(decision.reason) !== normalize(decision.quote) && decision.reason.trim().length >= 6,
    '请说明为何符合跳过规则，并核实没有兼岗信号');
  return decision;
}

export function validateReview(task, decision, text) {
  fields(decision, ['grade', 'checks', 'reason', 'question'], '评估');
  nonempty(text, '正文');
  content(decision.reason, '评级依据');
  content(decision.question, '首通问题');
  const source = normalize(text);
  const remaining = new Set(task.hard.map(rule => rule.id));
  requireThat(Array.isArray(decision.checks) && decision.checks.length === remaining.size,
    '每条硬条件必须且只能审核一次');
  const statuses = new Set();
  for (const check of decision.checks) {
    fields(check, ['id', 'status', 'quote'], '硬条件评估');
    requireThat(remaining.delete(check.id), '硬条件编号重复或超出本任务');
    requireThat(['pass', 'fail', 'unknown'].includes(check.status), '硬条件状态无效');
    if (check.status !== 'unknown' || check.quote !== '') evidence(check.quote, source, check.id);
    statuses.add(check.status);
  }
  const allowed = statuses.has('fail') ? ['D'] : statuses.has('unknown') ? ['待核实'] : ['A', 'B', 'C'];
  requireThat(allowed.includes(decision.grade), '档位与硬条件不符，允许 ' + allowed.join('、'));
  return decision;
}
