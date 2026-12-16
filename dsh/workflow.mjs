import { randomUUID } from 'node:crypto';
import { statSync, accessSync, constants } from 'node:fs';
import { digest, journal, summarize, writeNote } from './journal.mjs';
import { validateTask, validateSkip, validateReview, mustOpen } from './rules.mjs';

const normal = s => s.trim().replace(/\s+/g, ' ');
const day = ms => new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
const canonical = v => Array.isArray(v) ? v.map(canonical) :
  v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])])) : v;

export async function workflow(page, file, now = Date.now) {
  const log = journal(file, now);
  summarize(log.rows);
  const snapshot = await page.inspect();
  if (snapshot.dialog || !snapshot.job || !snapshot.jobId) throw new Error('请核对岗位并先关闭已有弹窗');
  const started = now();
  const offset = log.rows.length;
  let key, task, current, fault, busy = false, count = 0, due = 0, failures = 0;
  const seen = new Set();
  const record = (type, data = {}) => log.record({
    type, task: key, card: current.card.id, ticket: current.ticket, ...data
  });
  const view = () => ({
    job: snapshot.job, task, taskId: key, processedThisRun: count, paused: fault,
    phase: fault ? 'PAUSED' : !task ? 'NEED_TASK' : current?.phase ??
      (task.limit && count >= task.limit ? 'LIMIT' : 'READY'),
    ...(current && !fault ? { token: current.token, name: current.card.name,
      text: current.resume?.text ?? current.card.text,
      actions: current.resume ? ['review'] : ['open', ...(task.skip.length && !mustOpen(task, current.card.text) ? ['skip'] : [])] } : {})
  });
  async function guard(dialog) {
    const state = await page.inspect();
    if (['url','job','jobId','timeOrigin','frameOrigin'].some(k => state[k] !== snapshot[k]) || state.dialog !== dialog)
      throw new Error('页面、岗位或弹窗与本轮不一致');
  }
  function finish(result, proof = {}) {
    record('finish', { result, ...proof });
    seen.add(current.card.id);
    current = null;
    count++;
    return { result, ...view() };
  }
  function start(input) {
    if (task) throw new Error('岗位和权限已锁定，不能覆盖运行中的任务');
    const candidate = validateTask(structuredClone(input));
    if (normal(candidate.job) !== snapshot.job) throw new Error('当前岗位与任务不一致，不切换岗位');
    if (candidate.noteDir) {
      if (!statSync(candidate.noteDir).isDirectory()) throw new Error('笔记目录不存在');
      accessSync(candidate.noteDir, constants.W_OK);
    }
    task = candidate;
    key = digest([snapshot.jobId, canonical(task)]);
    for (const e of log.rows) {
      // Never replay a possibly successful click, even after a task change.
      if (e.type === 'intent') {
        seen.add(e.card);
        due = Math.max(due, e.time + 12500);
      }
      if (e.task === key && e.type === 'finish' && e.result !== '技术读取失败') seen.add(e.card);
    }
    return { ...view(), history: summarize(log.rows, key) };
  }
  async function next() {
    if (current || (task.limit && count >= task.limit)) return view();
    if (now() < due) return { ...view(), retryAfterMs: due - now() };
    await guard(false);
    const card = await page.next(snapshot, [...seen], task.refresh);
    due = now() + 15000;
    if (!card) return { ...view(), phase: 'WAIT_LIST', retryAfterMs: 15000 };
    if (!card.name?.trim() || !card.text?.trim() || !card.id || seen.has(card.id)) throw new Error('卡片缺失或重复');
    current = { card, phase: 'CARD', ticket: randomUUID(), token: randomUUID() };
    record('card', { summary: digest(card.text) });
    return /[*＊]/.test(card.name) ? finish('打码') : view();
  }
  async function open() {
    await guard(false);
    const r = await page.open(snapshot, current.card);
    await guard(true);
    if (r.complete !== true || !r.matched || r.collapsed !== false || !r.atBottom || !r.stable ||
        typeof r.text !== 'string' || r.text.trim().length < 200) {
      const reasons = [
        !r.matched && '姓名未匹配', r.collapsed && '正文仍折叠', !r.atBottom && '未读到底',
        !r.stable && '正文尚未稳定', r.rendered === false && '简历未渲染',
        (typeof r.text !== 'string' || r.text.replace(/\s/g, '').length < 200) && '正文长度不足',
        r.hasSections === false && '经历段落不完整',
      ].filter(Boolean);
      const reason = reasons.join('、') || '完整性校验未通过';
      try {
        await page.close(snapshot, current.card);
        await guard(false);
      } catch (error) {
        throw new Error('技术读取失败（' + reason + '），关闭简历时出错（' + error.message + '）', { cause: error });
      }
      const details = { matched: !!r.matched, collapsed: !!r.collapsed, stable: !!r.stable, atBottom: !!r.atBottom };
      if (++failures >= 3) fault = '连续三次正文不完整，请核查页面，禁止用摘要代替';
      return { ...finish('技术读取失败', details), details, reason };
    }
    failures = 0;
    current.resume = r;
    current.phase = 'RESUME';
    current.token = randomUUID();
    record('read', { content: digest(r.text), complete: true, length: r.text.length });
    return view();
  }
  async function review(decision) {
    await guard(true);
    const { card, resume, ticket } = current;
    const grade = decision.grade;
    const proof = { grade, authorized: task.favorite, decision: digest(decision),
      content: digest(resume.text), checks: decision.checks.map(c => ({ id: c.id, status: c.status, quote: digest(c.quote) })) };
    record('review', proof);
    let favorite = false, note;
    if (task.favorite && ['A', 'B'].includes(grade)) {
      const attempts = log.rows.filter(e => e.type === 'intent');
      if (attempts.filter(e => day(e.time) === day(now())).length >= 60) throw new Error('达到当日收藏上限');
      if (attempts.length && now() - attempts.at(-1).time < 12500) throw new Error('收藏间隔不足，暂停核对');
      record('intent', { grade });
      const { label, clicked } = await page.favorite(snapshot, card, resume);
      if (label !== '已收藏') throw new Error('收藏未核验，禁止重试，请人工核对');
      await guard(true);
      record('verified', { grade, label, clicked });
      due = Math.max(due, now() + 12500);
      favorite = clicked ? '新增已核验' : '原已收藏';
      if (task.noteDir) {
        note = writeNote(task.noteDir, card, decision, task, ticket);
        record('note', { grade, file: digest(note) });
      }
    }
    await page.close(snapshot, card);
    await guard(false);
    return { ...finish(grade), favorite, note };
  }
  async function dispatch({ action, token, data }) {
    if (action === 'audit') return summarize(log.rows, key);
    if (action === 'status') return { ...view(), thisRun: summarize(log.rows.slice(offset)) };
    if (fault) throw new Error('任务已暂停，请核查 ' + fault);
    if (action === 'start') return start(data);
    if (!task) throw new Error('请先提交本次岗位任务');
    if (action !== 'next') {
      if (!current || !token || token !== current.token) throw new Error('当前卡片凭证失效，请读 status');
      if (current.phase === 'CARD' && action === 'skip') validateSkip(task, data, current.card.text);
      else if (current.phase === 'RESUME' && action === 'review') validateReview(task, data, current.resume.text);
      else if (current.phase !== 'CARD' || action !== 'open') throw new Error('当前阶段不允许该操作');
    }
    try {
      if (now() - started >= 180 * 60000) throw new Error('已达单次连接时长上限，请保留进度');
      if (action === 'next') return await next();
      if (action === 'open') return await open();
      if (action === 'skip') {
        await guard(false);
        return finish('初筛跳过', { rule: data.id, evidence: digest(data.quote), reason: digest(data.reason) });
      }
      return await review(data);
    } catch (err) {
      fault = err.message || '页面操作未完成';
      throw err;
    }
  }
  return async request => {
    if (busy) throw new Error('上一操作仍在执行，禁止并行');
    busy = true;
    try { return await dispatch(request); } finally { busy = false; }
  };
}
