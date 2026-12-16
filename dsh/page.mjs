import { createHash, randomUUID } from 'node:crypto';
import { installReader } from './rendered-reader.mjs';

const readerSource = '(' + installReader.toString() + ')()';
const hash = value => createHash('sha256').update(value).digest('hex');

// This function runs inside the recommendation tab. Arguments are serialized
// as data. No expression, selector or URL is accepted from the reviewer.
async function onPage(op, expected, arg) {
  const fail = message => { throw new Error(message); };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const all = (root, selector) => [...root.querySelectorAll(selector)];
  const visible = el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !el.hidden;
  };
  const text = el => (el?.innerText || '').replace(/\s+/g, ' ').trim();
  const one = (nodes, reason) => nodes.length === 1 ? nodes[0] : fail(reason);
  const checkRisk = doc => {
    const warnings = '[id="captcha"], .geetest_panel, .geetest_holder, .verify-dialog, .security-check, iframe[src*="captcha"], iframe[src*="verify"]';
    const plainCheck = !doc.querySelector('.candidate-card-wrap, iframe, canvas') &&
      /安全验证|请完成验证|操作频繁|访问受限|登录失效/.test(text(doc.body));
    if (plainCheck || all(doc, warnings).some(visible) || all(doc, '.dialog-title, [role="alert"], .toast, .tips-error')
      .some(el => visible(el) && /验证码|安全验证|完成验证|访问受限|频繁|操作异常|请登录|登录失效/.test(text(el)))) {
      fail('遇到验证或访问限制，请人工检查');
    }
  };
  function inspect() {
    if (location.origin !== 'https://www.zhipin.com' || !/^\/web\/chat\/recommend\/?$/.test(location.pathname)) {
      fail('请停留在推荐牛人页');
    }
    checkRisk(document);
    const frame = one(all(document, 'iframe[src*="/web/frame/recommend"]').filter(visible), '推荐列表不存在或不唯一');
    const doc = frame.contentDocument;
    if (!doc?.body) fail('推荐列表未就绪');
    const url = new URL(frame.contentWindow.location.href);
    if (url.origin !== location.origin || !/^\/web\/frame\/recommend\/?$/.test(url.pathname)) fail('推荐列表地址异常');
    checkRisk(doc);
    const job = text(one(all(doc, '.job-selecter-wrap .ui-dropmenu-label').filter(visible), '无法确定当前岗位'));
    const jobId = url.searchParams.get('jobid') || url.searchParams.get('jobId');
    if (!job || !jobId?.trim() || /^(?:null|undefined|0)$/i.test(jobId)) fail('岗位标识无效');
    const meta = { job, jobId, url: location.href, timeOrigin: performance.timeOrigin, frameOrigin: frame.contentWindow.performance.timeOrigin };
    if (!Number.isFinite(meta.frameOrigin) || !Number.isFinite(meta.timeOrigin)) fail('缺少页面时间标记');
    if (expected && Object.keys(meta).some(k => meta[k] !== expected[k])) fail('页面或岗位已变化');
    const resumes = all(document, 'iframe[src*="c-resume"]').filter(visible);
    const dialogs = all(document, '.boss-popup__wrapper, .dialog-lib-resume, [role="dialog"]').filter(visible);
    if (resumes.length > 1 || dialogs.some(el => !el.contains(resumes[0] ?? null))) fail('请先人工检查其他弹窗');
    return { doc, meta: { ...meta, dialog: resumes.length === 1 }, resume: resumes[0] };
  }
  const { doc, meta, resume } = inspect();
  if (op === 'inspect') return meta;
  const nameOf = node => text(node.querySelector('.name'));
  const key = node => {
    const id = node.querySelector('.card-inner[data-geekid]')?.getAttribute('data-geekid');
    if (id && !/^(?:null|undefined|0)$/.test(id)) return id;
    // Anonymous promotions are never opened. They may lack data-geekid.
    if (/[*＊]/.test(nameOf(node))) return 'masked:' + text(node);
    fail('卡片缺少稳定标识');
  };
  const cards = () => all(doc, '.candidate-card-wrap').filter(visible);
  if (['ids', 'focus', 'open', 'bottom', 'refresh'].includes(op) && resume) fail('已有简历弹窗');
  if (op === 'ids') return cards().map(key);
  if (op === 'bottom' || op === 'refresh') {
    const sc = doc.scrollingElement;
    const ids = cards().map(key);
    if (!sc || !ids.length || JSON.stringify(ids) !== JSON.stringify(arg.ids)) return false;
    if (op === 'bottom') {
      // At this point every loaded card has a recorded disposition.
      sc.scrollTop = sc.scrollHeight;
      await wait(2200);
      return true;
    }
    if (sc.clientHeight <= 0 || sc.scrollTop + sc.clientHeight < sc.scrollHeight - 4) return false;
    const buttons = all(doc, '.finished-wrap .btn-refresh').filter(visible);
    if (!buttons.length) return false;
    const button = one(buttons, '列表刷新控件不唯一');
    if (text(button) !== '刷新' || button.disabled || button.closest('a[href]')) fail('无法确认列表刷新控件');
    button.click();
    await wait(2300);
    inspect();
    return true;
  }
  const findCard = () => {
    const node = one(cards().filter(c => key(c) === arg.id), '候选人已消失或标识重复');
    const name = nameOf(node);
    if (!name || (arg.name && name !== arg.name)) fail('候选人姓名已变化或为空');
    if (op !== 'focus' && /[*＊]/.test(name)) fail('打码卡禁止打开');
    return node;
  };
  const history = node => all(node, '.work-exps .timeline-item, .edu-exps .timeline-item').map(text).join('\n');
  if (op === 'focus') {
    findCard().scrollIntoView({ block: 'nearest' });
    await wait(400);
    if (inspect().resume) fail('出现其他简历');
    const node = findCard();
    return { name: nameOf(node), text: text(node), history: history(node) };
  }
  if (op === 'open') {
    const node = findCard();
    if (history(node) !== arg.history) fail('卡片工作或教育经历已变化');
    const target = node.querySelector('.row.name-wrap') || node.querySelector('.name');
    if (!target || !visible(target) || target.closest('a[href], button')) fail('卡片入口不明确');
    target.click();
    // Install the repository's rendered-text reader as the new frame mounts.
    for (let i = 0; i < 150; i++) {
      await wait(40);
      const frames = all(document, 'iframe[src*="c-resume"]');
      if (frames.length > 1) fail('多个简历框');
      const win = frames[0]?.contentWindow;
      if (!win || win.location.origin !== location.origin || !/^\/web\/frame\/c-resume\//.test(win.location.pathname)) continue;
      if (win.__dshBoundResume) fail('简历框被复用');
      const read = win.eval(arg.readerSource);
      if (typeof read !== 'function') fail('无法在当前简历框读取正文');
      win.__dshBoundResume = Object.freeze({ token: arg.token, read });
      await wait(1300);
      if (inspect().resume !== frames[0]) fail('简历框未就绪');
      return true;
    }
    fail('没有找到当前候选人的简历框');
  }
  if (op === 'close' && !resume) return true;
  const win = resume?.contentWindow;
  function boundPopup() {
    if (!win || !arg.token || win.__dshBoundResume?.token !== arg.token || inspect().resume !== resume) fail('简历弹窗已变化');
    checkRisk(win.document);
    const popup = resume.closest('.boss-popup__wrapper') || resume.closest('.dialog-lib-resume');
    if (!popup || !visible(popup)) fail('简历弹窗无法定位');
    const label = text(popup.querySelector('.name'));
    if (label && label !== arg.name) fail('弹窗姓名不符');
    return popup;
  }
  const popup = boundPopup();
  if (op === 'close') {
    // The diagnosis banner has a separate .close icon. Only the panel's own
    // close button belongs to the resume, even when the banner is off screen.
    const panel = resume.closest('.lib-standard-resume') || popup;
    if (!popup.contains(panel) || !visible(panel)) fail('简历关闭按钮所属面板不符');
    const buttons = all(panel, '.close-btn').filter(el => el.parentElement === panel && visible(el));
    const button = one(buttons, '无法唯一确定简历关闭按钮（找到 ' + buttons.length + ' 个）');
    const bounds = panel.getBoundingClientRect();
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const style = getComputedStyle(button);
    if (x < bounds.right - bounds.width * 0.1 || x > bounds.right ||
        y < bounds.top || y > bounds.top + bounds.height * 0.15 ||
        style.visibility !== 'visible' || Number(style.opacity) === 0 ||
        button.closest('a[href], :disabled, [aria-disabled="true"], [inert]') ||
        !button.contains(document.elementFromPoint(x, y))) {
      fail('简历关闭按钮位置异常、被遮挡或不可用');
    }
    button.click();
    await wait(1000);
    if (inspect().resume) fail('简历弹窗仍未关闭');
    return true;
  }
  function read() {
    boundPopup();
    return win.__dshBoundResume.read();
  }
  const parents = all(popup, '.resume-detail-wrap, .resume-item-detail').filter(el => visible(el) && el.contains(resume));
  const scrolls = [...parents, win.document.scrollingElement].filter(Boolean);
  const bottom = el => el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
  if (!parents.length || !win.document.scrollingElement) fail('未定位到简历滚动容器');
  const canvas = () => win.document.querySelector('canvas#resume');
  const rendered = () => canvas()?.width > 400 && canvas()?.height > 400;
  if (op === 'read') {
    const next = scrolls.find(el => !bottom(el));
    if (next) next.scrollTop += Math.max(1, next.clientHeight * 0.85);
    await wait(530);
    const result = read();
    return { ...result, atBottom: scrolls.every(bottom), rendered: rendered() };
  }
  if (op === 'favorite' || op === 'verify') {
    const current = read();
    findCard();
    if (!current.text || current.text !== arg.text || current.collapsed || !rendered() ||
      !scrolls.every(el => el.isConnected !== false && bottom(el))) fail('简历正文变化，无法确认收藏');
    const primary = all(popup, '.like-icon-and-text').filter(visible);
    const alternatives = primary.length ? primary : all(popup, 'button, div[class*="btn"]').filter(visible);
    const btn = one(alternatives.filter(el => /^(?:收藏|已收藏)$/.test(text(el))), '收藏控件不明确');
    if (text(btn) === '已收藏') return '已收藏';
    if (op === 'verify' || btn.disabled || btn.closest('a[href]')) fail('收藏未核验，请人工检查');
    btn.click();
    await wait(1500);
    return 'clicked';
  }
  fail('不支持的操作');
}

export function createPage(cdp) {
  const call = (op, snapshot = null, data = {}) => cdp.evaluate(
    `(${onPage.toString()})(${JSON.stringify(op)},${JSON.stringify(snapshot)},${JSON.stringify(data)})`
  );
  let current, refreshed = false;
  function identity(card) {
    if (!current || current.card.id !== card.id || current.card.name !== card.name) throw new Error('候选人与当前卡不符');
    return { id: current.id, name: card.name, token: current.token };
  }
  return {
    inspect: () => call('inspect'),
    async next(snapshot, seenArray, allowRefresh) {
      const seen = new Set(seenArray);
      const ids = await call('ids', snapshot);
      const id = ids.find(x => !seen.has(hash(x)));
      if (id === undefined) {
        if (ids.length && await call('bottom', snapshot, { ids })) {
          if (allowRefresh === true && !refreshed) refreshed = await call('refresh', snapshot, { ids });
          await call('inspect', snapshot);
        }
        return null;
      }
      const { name, text, history } = await call('focus', snapshot, { id });
      const card = { id: hash(id), name, text };
      current = { id, card: { ...card }, history };
      refreshed = false;
      return card;
    },
    async open(snapshot, card) {
      const arg = identity(card);
      if (/[*＊]/.test(card.name)) throw new Error('打码卡禁止打开');
      arg.token = current.token = randomUUID();
      current.verifiedText = null;
      await call('open', snapshot, { ...arg, readerSource, history: current.history });
      let previous = '', same = 0, result;
      for (let i = 0; i < 32; i++) {
        result = await call('read', snapshot, arg);
        same = result.atBottom && result.rendered && result.text && result.text === previous ? same + 1 : 0;
        if (same >= 2) break;
        previous = result.text;
      }
      const { text, collapsed, atBottom } = result;
      const stable = same >= 2;
      const matched = text.slice(0, 180).replace(/\s/g, '').includes(card.name.replace(/\s/g, ''));
      // Do not count a long bio or a stable but truncated overview as the full CV.
      const compact = text.replace(/\s/g, '');
      const hasSections = /(?:工作经历|实习经历|工作经验).{80,}(?:教育经历与能力|教育经历|教育背景|教育与能力|资格证书|作品展示|简历到此结束|以上为简历全部内容).{2,}/u.test(compact);
      const complete = !!(stable && matched && atBottom && !collapsed && compact.length >= 200 && hasSections);
      if (complete) current.verifiedText = text;
      return { text, complete, matched, collapsed, atBottom, stable, rendered: result.rendered, hasSections };
    },
    async favorite(snapshot, card, resume) {
      const arg = identity(card);
      if (!current.verifiedText || current.verifiedText !== resume?.text || !resume.complete) throw new Error('未核实完整简历');
      arg.text = current.verifiedText;
      const before = await call('favorite', snapshot, arg);
      return before === '已收藏' ? { label: before, clicked: false } :
        { label: await call('verify', snapshot, arg), clicked: true };
    },
    async close(snapshot, card) {
      return call('close', snapshot, identity(card));
    },
  };
}
