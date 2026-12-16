import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext, runInContext } from 'node:vm';
import { installReader } from '../dsh/rendered-reader.mjs';

// Exercise the same self-contained function used inside the resume frame.
function fixture(url = 'https://www.zhipin.com/web/frame/c-resume/') {
  const listeners = [];
  const calls = [];
  const parent = {};
  const location = new URL(url);
  class Context {
    constructor(id) {
      this.canvas = { id, width: 400, height: 600, getBoundingClientRect: () => ({ width: 400, top: 0 }) };
    }
    measureText(text) { return { width: text.length * 10 }; }
    fillText(...args) { calls.push(['fill', ...args]); }
    clearRect(...args) { calls.push(['clear', ...args]); }
    drawImage(...args) { calls.push(['draw', ...args]); }
  }
  const original = Context.prototype.fillText;
  const context = createContext({
    CanvasRenderingContext2D: Context, location, parent,
    addEventListener(type, callback) { if (type === 'message') listeners.push(callback); },
    postMessage() { throw new Error('简历正文不得通过消息广播'); },
  });
  context.window = context;
  const read = runInContext('(' + installReader.toString() + ')()', context);
  function reset(origin = location.origin, source = parent) {
    for (const fn of listeners) fn({ origin, source, data: { type: 'SET_RESUME' } });
  }
  return { read, reset, calls, original, main: new Context('resume'), buffer: new Context('scratch') };
}

test('reader is inactive on other pages and lookalike hosts', () => {
  for (const url of ['https://www.zhipin.com/web/chat/recommend', 'https://www.zhipin.com.invalid/web/frame/c-resume/']) {
    const { read, main, original } = fixture(url);
    assert.equal(read, undefined);
    assert.equal(main.fillText, original);
  }
});

test('render order follows position, partial redraw clears only affected text', () => {
  const { main, read, calls } = fixture();
  main.fillText('教育经历', 10, 110);
  main.fillText('经历', 30, 30);
  main.fillText('工作', 10, 30);
  assert.equal(read().text, '工作经历\n教育经历');
  main.clearRect(0, 20, 300, 20);
  assert.equal(read().text, '教育经历');
  assert.deepEqual(calls.map(c => c[0]), ['fill', 'fill', 'fill', 'clear']);
});

test('only the drawn part of a separate canvas contributes to the resume', () => {
  const { main, buffer, read } = fixture();
  buffer.fillText('正文', 10, 20);
  buffer.fillText('区域外', 10, 150);
  assert.equal(read().text, '');
  main.drawImage(buffer.canvas, 0, 0, 200, 80, 0, 0, 200, 80);
  assert.equal(read().text, '正文');
});

test('collapsed content is flagged rather than treated as complete', () => {
  const { main, read } = fixture();
  main.fillText('工作经历', 10, 10);
  main.fillText('查看全部', 10, 40);
  assert.equal(read().collapsed, true);
  assert.equal(read().text, '工作经历');
  main.clearRect(0, 30, 240, 30);
  main.fillText('收起', 10, 40);
  assert.equal(read().collapsed, false);
  assert.equal(read().text, '工作经历');
});

test('a standalone platform analysis link is not a collapsed resume section', () => {
  for (const link of ['查看全部8项分析', '查看全部 12 项分析 ›', '查看全部 8 项 分析 >']) {
    const { main, read } = fixture();
    main.fillText('教育经历', 10, 10);
    main.fillText(link, 10, 40);
    assert.equal(read().collapsed, false, link);
    assert.equal(read().text, '教育经历');
  }
});

test('the analysis link cannot mask a separate or similar resume expansion', () => {
  for (const section of ['查看全部', '查看全部8项分析报告', '工作经历 查看全部8项分析', '查看全部8项经历']) {
    const { main, read } = fixture();
    main.fillText('工作经历', 10, 10);
    main.fillText(section, 10, 40);
    main.fillText('查看全部8项分析', 10, 80);
    assert.equal(read().collapsed, true, section);
    assert.equal(read().text, ['工作经历', section.replace('查看全部', '').trim()].filter(Boolean).join('\n'));
  }
});

test('only the same-origin parent can reset both the visible and buffered resume', () => {
  const { main, buffer, read, reset } = fixture();
  main.fillText('上一份', 10, 20);
  buffer.fillText('旧内容', 10, 40);
  reset('https://invalid.example');
  reset(undefined, {});
  assert.equal(read().text, '上一份');
  reset();
  main.drawImage(buffer.canvas, 0, 0);
  assert.equal(read().text, '');
  main.fillText('下一份', 10, 20);
  assert.equal(read().text, '下一份');
});
