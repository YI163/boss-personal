importScripts('shared.js');

const { DEFAULT_SETTINGS, mergeSettings, buildMessages, parseModelContent } = self.BossScore;

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'OPEN_OPTIONS') {
    chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return true;
  }
  if (!message || message.type !== 'SCORE_REQUEST') return;
  handleScore(message, sender).then(sendResponse).catch((error) => {
    sendResponse({ ok: false, code: 'INTERNAL', error: String(error && error.message || error) });
  });
  return true;
});

chrome.action.onClicked.addListener(() => {
  chrome.runtime.openOptionsPage();
});

async function getSettings() {
  const raw = await chrome.storage.local.get(DEFAULT_SETTINGS);
  return mergeSettings(raw);
}

async function readResume(message, sender) {
  if (!sender.tab || sender.frameId !== 0) throw new Error('请从 BOSS 页面发起评分');
  const tabId = sender.tab.id;
  const frames = await chrome.webNavigation.getAllFrames({ tabId });
  const eligible = (frames || []).filter((f) =>
    /^https:\/\/www\.zhipin\.com\/web\/frame\/c-resume\//.test(f.url || '')
  );
  if (!eligible.length) throw new Error('没有找到简历浮窗，请先打开候选人简历');
  const exact = message.url ? eligible.filter((f) => f.url === message.url) : [];
  const frame = exact[0] || eligible[eligible.length - 1];
  let result;
  try {
    result = await chrome.tabs.sendMessage(tabId, { type: 'BOSS_SCORE_FRAME_READ' }, { frameId: frame.frameId });
  } catch (e) {
    throw new Error('简历浮窗已关闭或尚未加载完成');
  }
  if (!result || !result.text) {
    throw new Error('没有读到简历正文。请确认简历已展开并滚动到底部后再评分。');
  }
  return { text: result.text, collapsed: !!result.collapsed, frameUrl: frame.url };
}

async function handleScore(message, sender) {
  const settings = await getSettings();
  const resume = await readResume(message, sender);
  if (!settings.apiKey) {
    return { ok: false, code: 'NO_KEY', error: '还没有填写 API Key，请先在扩展设置里配置。' };
  }
  let api;
  try { api = new URL(settings.apiUrl); } catch { return { ok: false, code: 'BAD_URL', error: 'API URL 格式不正确。' }; }
  if (!/^https?:$/.test(api.protocol)) return { ok: false, code: 'BAD_URL', error: 'API URL 必须是 http/https。' };

  const body = {
    model: settings.model,
    messages: buildMessages(settings, resume.text),
    temperature: settings.temperature,
    stream: false
  };
  if (settings.jsonMode) body.response_format = { type: 'json_object' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  let response;
  try {
    response = await fetch(settings.apiUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + settings.apiKey
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (e) {
    clearTimeout(timer);
    const msg = String(e && e.message || e);
    if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) {
      return {
        ok: false,
        code: 'PERMISSION',
        error: '无法请求 API。请确认 API 域名已被扩展授权，且网络/代理可访问该地址。'
      };
    }
    return { ok: false, code: 'NETWORK', error: msg };
  }
  clearTimeout(timer);

  const rawText = await response.text();
  if (!response.ok) {
    return {
      ok: false,
      code: 'HTTP_' + response.status,
      error: 'API 返回 HTTP ' + response.status + '：' + rawText.slice(0, 500)
    };
  }
  let data;
  try { data = JSON.parse(rawText); } catch {
    return { ok: false, code: 'BAD_RESPONSE', error: 'API 返回的不是 JSON：' + rawText.slice(0, 500) };
  }
  let content = data?.choices?.[0]?.message?.content;
  if (Array.isArray(content)) {
    content = content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  if (content && typeof content === 'object') content = JSON.stringify(content);
  if (!content) {
    return { ok: false, code: 'BAD_RESPONSE', error: 'API 响应里没有 choices[0].message.content。' };
  }
  return {
    ok: true,
    textLength: resume.text.length,
    collapsed: resume.collapsed,
    result: parseModelContent(content),
    model: settings.model,
    usage: data.usage || null
  };
}
