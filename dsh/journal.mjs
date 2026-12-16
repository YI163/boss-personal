import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// No raw CV or candidate names in this ledger. Replaying it does not require a browser.
export function readLedger(file) {
  if (!existsSync(file)) return [];
  const raw = readFileSync(file, 'utf8');
  if (raw && !raw.endsWith('\n')) throw new Error('记录不完整，请检查上次写入');
  let previous = '';
  return raw.split('\n').filter(Boolean).map((line, i) => {
    const { hash, ...event } = JSON.parse(line);
    if (event.previous !== previous || digest(event) !== hash) throw new Error('审计记录断裂，行 ' + (i + 1));
    previous = hash;
    return { ...event, hash };
  });
}

export function journal(file, clock = Date.now) {
  const rows = readLedger(file);
  return {
    rows,
    record(data) {
      const event = { ...data, time: clock(), previous: rows.at(-1)?.hash ?? '' };
      const row = { ...event, hash: digest(event) };
      appendFileSync(file, JSON.stringify(row) + '\n', { mode: 0o600, flush: true });
      rows.push(row);
    }
  };
}

// A done flag is never accepted from the caller. Derive results from actual per-card events.
export function summarize(rows, task = null) {
  const cards = new Map();
  const grades = {};
  let completed = 0, verified = 0, added = 0, notes = 0, technical = 0, skipped = 0;
  for (const e of rows) {
    if (task && e.task !== task) continue;
    const last = cards.get(e.ticket);
    const requireStep = (...allowed) => {
      if (!last || last.card !== e.card || last.task !== e.task || !allowed.includes(last.type))
        throw new Error('卡片操作顺序错误 ' + e.type);
    };
    switch (e.type) {
      case 'card':
        if (last) throw new Error('重复卡片凭证');
        break;
      case 'read':
        requireStep('card');
        if (!e.content || !e.complete) throw new Error('缺少全文证据');
        break;
      case 'review':
        requireStep('read');
        if (!e.decision || e.content !== last.content) throw new Error('评估未绑定本次正文');
        break;
      case 'intent':
        requireStep('review');
        if (!last.authorized || !['A', 'B'].includes(last.grade)) throw new Error('未授权的收藏请求');
        break;
      case 'verified':
        requireStep('intent');
        if (e.label !== '已收藏') throw new Error('收藏状态不明确');
        verified++;
        if (e.clicked) added++;
        break;
      case 'note':
        requireStep('verified');
        notes++;
        break;
      case 'finish':
        if (e.result === '技术读取失败') { requireStep('card'); technical++; }
        else if (['打码', '初筛跳过'].includes(e.result)) { requireStep('card'); skipped++; }
        else {
          requireStep('review', 'verified', 'note');
          if (last.type === 'review' && last.authorized && ['A','B'].includes(last.grade))
            throw new Error('缺少收藏回执');
          if (last.grade !== e.result) throw new Error('档位不一致');
          grades[e.result] = (grades[e.result] ?? 0) + 1;
        }
        completed++;
        break;
      default: throw new Error('未知审计事件');
    }
    cards.set(e.ticket, e);
  }
  const unfinished = [...cards.values()].filter(e => e.type !== 'finish');
  return { completed, grades, skipped, technical, verified, added, notes, unfinished: unfinished.length,
    uncertainFavorites: unfinished.filter(e => e.type === 'intent').length };
}

export function writeNote(dir, card, review, task, ticket) {
  const clean = value => value.replace(/[\r\n]+/g, ' ').replace(/[\[\]<>!]/g, '').trim();
  const name = clean(card.name).replace(/[\\/:*?"|]/g, '_').slice(0, 40);
  const file = join(dir, 'BOSS-' + name + '-' + ticket.slice(0, 12) + '.md');
  const lines = ['# ' + name + '｜' + clean(task.role), '', '已收藏 · ' + review.grade + ' · ' + new Date().toISOString().slice(0, 10),
    '', clean(review.reason).slice(0, 400), '', ...review.checks.map(c =>
      '- ' + c.id + ' ' + clean(task.hard.find(h => h.id === c.id).rule) + ' · ' + c.status + ' · ' + clean(c.quote).slice(0, 120)),
    '', '首通问题', '', clean(review.question).slice(0, 180), ''];
  writeFileSync(file, lines.join('\n'), { flag: 'wx', mode: 0o600 });
  return file;
}
