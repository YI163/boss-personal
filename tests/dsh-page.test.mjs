import test from 'node:test';
import assert from 'node:assert/strict';
import { createContext, runInContext } from 'node:vm';
import { createPage } from '../dsh/page.mjs';

// Execute the actual page functions against a synthetic, same-origin recommendation frame.
function el(innerText = '', children = {}) {
  return {
    innerText, textContent: innerText, children, isConnected: true,
    closest: () => null,
    querySelectorAll(selector) {
      return selector.split(/,\s*/).flatMap(key => children[key] ?? []);
    },
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; },
    getBoundingClientRect: () => ({ x: 10, y: 10, top: 10, bottom: 100, left: 10, right: 300, width: 290, height: 90 }),
  };
}

function fixture() {
  const events = [];
  const cards = [];
  function add(id, name) {
    const inner = { getAttribute: () => id, dataset: { geekid: id } };
    const card = el(name + ' 海外官号运营兼达人合作与广告', {
      '.name': el(name), '.card-inner[data-geekid]': inner,
    });
    card.scrollIntoView = () => events.push('scroll:' + id);
    card.click = () => events.push('click:' + id);
    card.children['.row.name-wrap'] = card;
    cards.push(card);
    return card;
  }
  const job = el('海外社媒运营 _ 合成公司 _ 深圳');
  const frameDoc = el('', {
    '.job-selecter-wrap .ui-dropmenu-label': job,
    '.candidate-card-wrap': cards,
  });
  frameDoc.body = el();
  frameDoc.scrollingElement = { scrollTop: 0, clientHeight: 800, scrollHeight: 800 };
  const frame = el();
  frame.src = 'https://www.zhipin.com/web/frame/recommend/?jobid=job1';
  frame.contentDocument = frameDoc;
  frame.contentWindow = {
    location: new URL(frame.src), performance: { timeOrigin: 20 }, document: frameDoc, innerHeight: 800,
  };
  const document = el('', { 'iframe[src*="/web/frame/recommend"]': frame });
  document.body = el();
  const context = createContext({
    document, performance: { timeOrigin: 10 }, location: new URL('https://www.zhipin.com/web/chat/recommend'),
    URL, setTimeout: fn => setTimeout(fn, 0), clearTimeout, crypto: globalThis.crypto, TextEncoder,
  });
  context.window = context;
  const page = createPage({ evaluate: expr => runInContext(expr, context) });
  return { page, add, cards, events, document, frameDoc, frame, job, context };
}

test('inspection does not act, and next yields just one stable card without pre-scrolling', async () => {
  const { page, add, events } = fixture();
  add('a', '示例甲'); add('b', '示例乙');
  const snap = await page.inspect();
  assert.equal(snap.jobId, 'job1');
  assert.equal(snap.job, '海外社媒运营 _ 合成公司 _ 深圳');
  assert.equal(snap.dialog, false);
  assert.deepEqual(events, []);
  const one = await page.next(snap, [], false);
  assert.equal(one.name, '示例甲');
  assert.match(one.text, /海外官号运营兼达人合作与广告/);
  assert.deepEqual(events, ['scroll:a']);
  const two = await page.next(snap, [one.id], false);
  assert.equal(two.name, '示例乙');
  assert.notEqual(one.id, two.id);
  assert.deepEqual(events, ['scroll:a', 'scroll:b']);
});

test('a different job or document invalidates a snapshot before any action', async () => {
  for (const mutate of [
    f => { f.job.innerText = '其他岗位'; },
    f => { f.context.performance.timeOrigin++; },
    f => { f.frame.contentWindow.performance.timeOrigin++; },
    f => { f.context.location.pathname = '/web/chat/index'; },
  ]) {
    const f = fixture();
    f.add('a', '示例甲');
    const snap = await f.page.inspect();
    mutate(f);
    await assert.rejects(f.page.next(snap, [], true));
    assert.deepEqual(f.events, []);
  }
});

test('inspection rejects validation pages, lookalike domains and ambiguous job selectors', async () => {
  for (const mutate of [
    f => { f.context.location.hostname = 'www.zhipin.com.invalid'; },
    f => { f.frameDoc.children['.job-selecter-wrap .ui-dropmenu-label'] = [f.job, el('其他岗位')]; },
    f => { f.frameDoc.children['.dialog-title'] = el('请完成安全验证'); },
    f => { f.frameDoc.body.innerText = '请完成安全验证'; },
    f => { f.document.children['.geetest_panel'] = el(); },
  ]) {
    const f = fixture();
    mutate(f);
    await assert.rejects(f.page.inspect());
    assert.deepEqual(f.events, []);
  }
});

// Model the extension's message boundary. No contact with a real browser or account.
function addResume(f, name = '示例甲') {
  const button = el('收藏');
  const close = el('关闭');
  const wrap = Object.assign(el(), { scrollTop: 0, clientHeight: 500, scrollHeight: 1100 });
  const popup = el('', {
    '.name': el(name), '.like-icon-and-text': button, '.close-btn': close, '.resume-detail-wrap': wrap,
  });
  const frame = el();
  const cv = {
    text: name + '\n工作经历\n2023.01-2026.05 合成公司\n工作内容：负责' +
      '海外品牌内容运营。'.repeat(38) + '\n教育经历\n本科',
    collapsed: false,
  };
  const doc = el('', { 'canvas#resume': { width: 800, height: 950 } });
  doc.scrollingElement = { scrollTop: 0, clientHeight: 500, scrollHeight: 800 };
  const listener = new Set();
  const win = frame.contentWindow = {
    document: doc, location: new URL('https://www.zhipin.com/web/frame/c-resume/'),
    addEventListener: (_, fn) => listener.add(fn),
    removeEventListener: (_, fn) => listener.delete(fn),
    eval(code) {
      if (code.includes('CanvasRenderingContext2D')) { f.events.push('reader'); return; }
      const id = JSON.parse(code.match(/,id:("[^"]+")/)[1]);
      for (const fn of listener) fn({ source: win, origin: win.location.origin, data: { type: 'BOSS_COPY_RENDERED_RESULT', id, ...cv } });
    },
  };
  frame.closest = () => popup;
  popup.contains = wrap.contains = e => e === frame;
  f.add('a', name).click = () => {
    f.events.push('open');
    f.document.children['iframe[src*="c-resume"]'] = frame;
    f.document.children['.boss-popup__wrapper'] = popup;
  };
  button.click = () => { f.events.push('favorite'); button.innerText = '已收藏'; };
  close.click = () => {
    f.events.push('close');
    delete f.document.children['iframe[src*="c-resume"]'];
    delete f.document.children['.boss-popup__wrapper'];
  };
  return { cv, button, win, popup };
}

test('read to the end, verify unchanged resume, favorite once, then close only the bound popup', async () => {
  const f = fixture();
  const { cv } = addResume(f);
  const snap = await f.page.inspect();
  const card = await f.page.next(snap, [], false);
  await assert.rejects(f.page.favorite(snap, card, { complete: true, text: cv.text }));
  const read = await f.page.open(snap, card);
  assert.ok(read.complete && read.matched && read.stable && read.atBottom);
  assert.equal(read.text, cv.text);
  assert.deepEqual(await f.page.favorite(snap, card, read), { label: '已收藏', clicked: true });
  assert.deepEqual(await f.page.favorite(snap, card, read), { label: '已收藏', clicked: false });
  await f.page.close(snap, card);
  assert.equal((await f.page.inspect()).dialog, false);
  assert.deepEqual(f.events, ['scroll:a', 'open', 'reader', 'favorite', 'close']);
});

test('do not save truncated, collapsed, changed, ambiguous or unbound resume dialogs', async () => {
  for (const scenario of ['truncated', 'collapsed', 'changed', 'ambiguous', 'replaced']) {
    const f = fixture();
    const { cv, popup, win, button } = addResume(f);
    cv.collapsed = scenario === 'collapsed';
    if (scenario === 'truncated') cv.text = cv.text.split('教育经历')[0];
    const snap = await f.page.inspect();
    const card = await f.page.next(snap, [], false);
    const read = await f.page.open(snap, card);
    assert.equal(read.complete, !cv.collapsed && scenario !== 'truncated', scenario);
    if (scenario === 'changed') cv.text += '其他内容';
    if (scenario === 'ambiguous') popup.children['.like-icon-and-text'] = [button, el('收藏')];
    if (scenario === 'replaced') delete win.__dshBoundResume;
    await assert.rejects(f.page.favorite(snap, card, read));
    assert.ok(!f.events.includes('favorite'));
  }
});

test('a list refresh requires permission, a stable bottom, and a visible refresh button', async () => {
  const { page, add, frameDoc, events } = fixture();
  add('a', '示例甲');
  const snap = await page.inspect();
  const one = await page.next(snap, [], false);
  const refresh = el('刷新');
  refresh.click = () => { events.push('refresh'); add('b', '示例乙'); };
  frameDoc.children['.finished-wrap .btn-refresh'] = refresh;
  assert.equal(await page.next(snap, [one.id], false), null);
  assert.ok(!events.includes('refresh'));
  refresh.closest = () => el('unsafe link');
  await assert.rejects(page.next(snap, [one.id], true), /刷新控件/);
  assert.ok(!events.includes('refresh'));
  refresh.closest = () => null;
  await page.next(snap, [one.id], true);
  assert.equal(events.filter(s => s === 'refresh').length, 1);
});

test('cards added automatically at the bottom take precedence over a stale refresh button', async () => {
  const { page, add, frameDoc, events } = fixture();
  add('a', '示例甲');
  const snap = await page.inspect();
  const one = await page.next(snap, [], true);
  const refresh = el('刷新');
  refresh.click = () => events.push('refresh');
  frameDoc.children['.finished-wrap .btn-refresh'] = refresh;
  Object.defineProperty(frameDoc.scrollingElement, 'scrollTop', {
    set() { add('b', '示例乙'); }, get() { return 0; },
  });
  assert.equal(await page.next(snap, [one.id], true), null);
  assert.equal((await page.next(snap, [one.id], true)).name, '示例乙');
  assert.deepEqual(events, ['scroll:a', 'scroll:b']);
});

test('never improvise a missing button or retry a confirmed list click while waiting for new cards', async () => {
  const { page, add, frameDoc, events } = fixture();
  add('a', '示例甲');
  const snap = await page.inspect();
  const one = await page.next(snap, [], true);
  const refresh = el('刷新');
  refresh.click = () => events.push('refresh');
  frameDoc.children['.btn-refresh'] = refresh;
  const poll = () => page.next(snap, [one.id], true);
  await poll(); await poll();
  assert.deepEqual(events, ['scroll:a']);
  frameDoc.children['.finished-wrap .btn-refresh'] = refresh;
  await poll(); await poll();
  assert.deepEqual(events, ['scroll:a', 'refresh']);
});

test('open rejects masked names and replaced candidates even at the same position', async () => {
  for (const name of ['例**', '例＊＊', '示例甲']) {
    const { page, add, cards, events } = fixture();
    add('a', name);
    const snap = await page.inspect();
    const card = await page.next(snap, [], false);
    if (name === '示例甲') {
      cards.length = 0;
      add('replacement', name);
    }
    await assert.rejects(page.open(snap, card));
    assert.deepEqual(events, ['scroll:a']);
  }
});
