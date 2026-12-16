import fs from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';

// This module is private to the worker. No HTTP listener or public CDP commands.
let inUse = false;

async function checkLegacyBridge() {
  await new Promise((resolve, reject) => {
    const probe = net.connect({ host: '127.0.0.1', port: 9333 });
    const stop = message => { probe.destroy(); reject(new Error(message)); };
    probe.once('connect', () => stop('9333 端口已占用，可能有旧版连接运行。请先检查，禁止并行启动。'));
    probe.once('error', err => err.code === 'ECONNREFUSED' ? resolve() : stop('无法确认 9333 端口是否空闲'));
    probe.setTimeout(2000, () => stop('检查 9333 端口超时'));
  });
}

async function edgeEndpoint() {
  const root = process.env.LOCALAPPDATA;
  if (!root || !path.isAbsolute(root)) throw new Error('未找到 Windows LOCALAPPDATA');
  const file = path.join(root, 'Microsoft', 'Edge', 'User Data', 'DevToolsActivePort');
  const data = await fs.readFile(file, 'utf8').catch(() => {
    throw new Error('无法读取 Edge DevToolsActivePort，请检查现有 Edge 的调试授权');
  });
  const match = /^(\d{1,5})\r?\n(\/devtools\/browser\/[a-zA-Z0-9-]+)$/.exec(data.trim());
  if (!match || !+match[1] || +match[1] > 65535) throw new Error('Edge DevToolsActivePort 格式错误');
  return `ws://127.0.0.1:${match[1]}${match[2]}`;
}

function isRecommend(url) {
  try {
    const u = new URL(url);
    return u.origin === 'https://www.zhipin.com' && !u.username && !u.password &&
      u.pathname === '/web/chat/recommend';
  } catch { return false; }
}

export async function connectEdge() {
  if (inUse) throw new Error('已有 Edge 连接或正在等待授权');
  inUse = true;
  let socket, sessionId, topFrameId, failure, pending, seq = 0;
  function stop(message) {
    if (failure) return;
    failure = new Error(message);
    if (pending) pending.finish(failure);
    // Release only our socket. Never close, reopen, or navigate a tab or browser.
    inUse = false;
    socket?.close();
  }
  function send(method, params = {}) {
    if (failure) throw failure;
    if (pending) throw new Error('一次只允许一个页面操作');
    const id = ++seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => stop('Edge 请求超时，已断开本次连接'), 30_000);
      pending = { id, finish(error, value) {
        clearTimeout(timer);
        pending = null;
        if (error) reject(error);
        else resolve(value);
      } };
      try { socket.send(JSON.stringify({ id, method, params, sessionId })); }
      catch { stop('Edge 连接已断开'); }
    });
  }
  function receive(event) {
    if (failure) return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return stop('Edge 返回了无效消息'); }
    if (pending?.id && msg?.id === pending.id) {
      if (msg.error) return stop('Edge 调试请求失败：' + msg.error.message);
      return pending.finish(null, msg.result);
    }
    if (!sessionId || !msg) return;
    const { method, params } = msg;
    if (method === 'Target.detachedFromTarget' && params?.sessionId === sessionId) return stop('推荐页已断开');
    if (msg.sessionId !== sessionId) return;
    if (method === 'Inspector.detached' || method === 'Inspector.targetCrashed') return stop('推荐页已断开或崩溃');
    if (method === 'Page.frameNavigated' && !params.frame.parentId) return stop('推荐页已重载或跳转');
    if (method === 'Page.navigatedWithinDocument' && params.frameId === topFrameId && !isRecommend(params.url)) {
      stop('已离开推荐页，请检查登录或安全验证');
    }
  }
  try {
    await checkLegacyBridge();
    socket = new WebSocket(await edgeEndpoint());
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => stop('等待 Edge 授权超时'), 180_000);
      pending = { finish(error) {
        clearTimeout(timer);
        pending = null;
        if (error) reject(error);
        else resolve();
      } };
      socket.onopen = () => { if (!failure) pending.finish(); };
      socket.onerror = () => stop('Edge 连接失败，请检查现有调试授权');
      socket.onclose = () => stop('Edge 连接已断开');
      socket.onmessage = receive;
    });
    const { targetInfos } = await send('Target.getTargets');
    const pages = targetInfos.filter(t => t.type === 'page' && isRecommend(t.url));
    if (pages.length !== 1 || !pages[0].targetId) throw new Error('需要唯一的 BOSS 推荐牛人页，请检查标签页及登录状态');
    const targetId = pages[0].targetId;
    ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
    if (!sessionId) throw new Error('未能连接到 BOSS 推荐页');
    await send('Page.enable');
    const { frameTree } = await send('Page.getFrameTree');
    if (!isRecommend(frameTree.frame.url)) throw new Error('已离开推荐页，请检查登录或安全验证');
    topFrameId = frameTree.frame.id;
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    return Object.freeze({
      targetId,
      async evaluate(expression) {
        const reply = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
        const ex = reply.exceptionDetails;
        if (ex) throw new Error((ex.exception?.description || ex.text || '页面操作失败').split('\n')[0].slice(0, 160));
        if (failure) throw failure;
        return reply.result.value;
      },
      close() { stop('连接已关闭'); },
    });
  } catch (error) {
    stop(error.message);
    throw error;
  }
}
