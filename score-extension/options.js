'use strict';

const $ = (id) => document.getElementById(id);
const status = $('status');
const { DEFAULT_PROMPT, DEFAULT_SETTINGS, mergeSettings } = self.BossScore;

function setStatus(text, cls = '') {
  status.className = cls;
  status.textContent = text || '';
}

function fill(settings) {
  const s = mergeSettings(settings);
  $('apiUrl').value = s.apiUrl;
  $('model').value = s.model;
  $('apiKey').value = s.apiKey;
  $('temperature').value = s.temperature;
  $('jsonMode').checked = s.jsonMode;
  $('autoScore').checked = s.autoScore;
  $('panelCollapsed').checked = s.panelCollapsed;
  $('panelSide').value = s.panelSide;
  $('panelOffset').value = s.panelOffset;
  $('jobDescription').value = s.jobDescription;
  $('prompt').value = s.prompt;
}

async function load() {
  const raw = await chrome.storage.local.get(null);
  fill(raw);
}

function readForm() {
  return mergeSettings({
    apiUrl: $('apiUrl').value,
    model: $('model').value,
    apiKey: $('apiKey').value,
    temperature: Number($('temperature').value),
    jsonMode: $('jsonMode').checked,
    autoScore: $('autoScore').checked,
    panelCollapsed: $('panelCollapsed').checked,
    panelSide: $('panelSide').value,
    panelOffset: Number($('panelOffset').value),
    jobDescription: $('jobDescription').value,
    prompt: $('prompt').value
  });
}

async function save() {
  const s = readForm();
  if (!s.apiUrl) return setStatus('请填写 API URL。', 'err');
  let origin;
  try {
    const u = new URL(s.apiUrl);
    if (!/^https?:$/.test(u.protocol)) throw new Error('协议必须是 http/https');
    origin = u.origin;
  } catch (e) {
    return setStatus('API URL 格式不正确：' + e.message, 'err');
  }
  if (!s.apiKey) return setStatus('请填写 API Key。', 'err');
  if (!s.model) return setStatus('请填写模型名。', 'err');

  // 必须在用户点击手势内发起权限请求；先同步调用，再 await。
  const permissionPromise = chrome.permissions.request({ origins: [origin + '/*'] });
  let granted = false;
  try {
    granted = await permissionPromise;
  } catch (e) {
    setStatus('请求 API 域名权限失败：' + e.message, 'err');
    return;
  }

  await chrome.storage.local.set(s);
  setStatus(granted
    ? '已保存；打开 BOSS 简历浮窗即可评分。'
    : '已保存，但未授权 API 域名访问；评分时会请求失败，请重新保存并允许。',
    granted ? 'ok' : 'warn');
}

$('save').addEventListener('click', save);
$('resetPrompt').addEventListener('click', () => {
  $('prompt').value = DEFAULT_PROMPT;
  setStatus('已恢复默认提示词，记得点“保存设置”。');
});
load().catch((e) => setStatus('读取设置失败：' + e.message, 'err'));
