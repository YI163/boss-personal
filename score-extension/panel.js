/* Floating score panel for BOSS resume windows. */
(() => {
  'use strict';
  if (window !== window.top) return;
  if (window.__bossScorePanelMounted) return;
  window.__bossScorePanelMounted = true;

  const BALL_SIZE = 46;
  const state = {
    settings: null,
    resumeUrl: '',
    lastFrame: null,
    autoScoredFrame: null,
    running: false,
    last: null,
    collapsed: true
  };

  const host = document.createElement('div');
  host.id = 'boss-score-panel-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483646;pointer-events:none;font:13px/1.5 "Microsoft YaHei",system-ui,sans-serif;';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
    <style>
      :host { all: initial; }
      .card { position: fixed; top: 50%; transform: translateY(-50%); width: 350px; max-height: 76vh; overflow: auto; background: #fff; color: #1f2937; border: 1px solid #e5e7eb; border-radius: 12px; box-shadow: 0 12px 34px rgba(0,0,0,.18); pointer-events: auto; }
      .card.collapsed { display: none; }
      .ball { position: fixed; width: 46px; height: 46px; border: 0; border-radius: 50%; background: #0f766e; color: #fff; font: 700 15px/1 "Microsoft YaHei",system-ui,sans-serif; cursor: pointer; box-shadow: 0 6px 20px rgba(15,118,110,.38); pointer-events: auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 1px; padding: 0; user-select: none; }
      .ball:hover { background: #115e59; }
      .ball .label { font-size: 13px; line-height: 1; }
      .ball .score { font-size: 11px; line-height: 1; opacity: .95; }
      .ball[data-tone="ok"] { background: #047857; }
      .ball[data-tone="mid"] { background: #b45309; }
      .ball[data-tone="low"] { background: #b91c1c; }
      .ball[data-tone="na"] { background: #4b5563; }
      .ball[data-loading="1"] { opacity: .75; cursor: wait; }
      .head { display:flex; align-items:center; gap:6px; padding:11px 12px; border-bottom:1px solid #f0f2f5; position:sticky; top:0; background:#fff; z-index:2; }
      .title { font-size:14px; font-weight:700; flex:1; white-space:nowrap; }
      .link { border:0; background:transparent; color:#0f766e; cursor:pointer; font-size:12px; padding:4px; white-space:nowrap; }
      .link:hover { text-decoration: underline; }
      .body { padding:12px 14px 14px; }
      .hint { color:#6b7280; font-size:12px; line-height:1.6; }
      .row { display:flex; align-items:center; gap:10px; }
      .score-big { font-size:40px; font-weight:800; line-height:1; letter-spacing:-1px; }
      .score-big small { font-size:13px; color:#9ca3af; font-weight:500; margin-left:2px; }
      .badge { display:inline-block; padding:3px 9px; border-radius:999px; font-size:12px; font-weight:700; background:#ecfdf5; color:#047857; }
      .badge.mid { background:#fffbeb; color:#b45309; }
      .badge.low { background:#fef2f2; color:#b91c1c; }
      .badge.na { background:#f3f4f6; color:#6b7280; }
      .summary { margin:10px 0 0; font-size:13px; line-height:1.65; }
      .meta { margin-top:8px; color:#9ca3af; font-size:11px; }
      button.primary { width:100%; border:0; border-radius:9px; background:#0f766e; color:#fff; padding:10px 12px; font-size:13px; font-weight:700; cursor:pointer; margin-top:10px; }
      button.primary:disabled { opacity:.55; cursor:default; }
      button.secondary { width:100%; border:1px solid #d1d5db; border-radius:9px; background:#fff; color:#374151; padding:9px 12px; font-size:12px; cursor:pointer; margin-top:8px; }
      .section { margin-top:12px; border-top:1px dashed #e5e7eb; padding-top:10px; }
      .section h4 { margin:0 0 6px; font-size:12px; color:#374151; }
      .dim { margin:8px 0; }
      .dim-top { display:flex; justify-content:space-between; gap:8px; font-size:12px; }
      .dim-name { color:#374151; }
      .dim-score { color:#0f766e; font-weight:700; white-space:nowrap; }
      .bar { height:5px; background:#f1f5f9; border-radius:999px; margin-top:4px; overflow:hidden; }
      .bar i { display:block; height:100%; background:#14b8a6; border-radius:999px; }
      .reason { color:#6b7280; font-size:11px; line-height:1.55; margin-top:3px; }
      ul { margin:4px 0 0 18px; padding:0; color:#4b5563; font-size:12px; line-height:1.6; }
      li { margin:2px 0; }
      .err { color:#b91c1c; background:#fef2f2; border:1px solid #fecaca; border-radius:8px; padding:8px; font-size:12px; line-height:1.55; }
      .ok { color:#065f46; }
      .raw { margin-top:10px; border-top:1px dashed #e5e7eb; padding-top:8px; }
      .raw summary { cursor:pointer; color:#0f766e; font-size:12px; }
      .raw pre { margin:6px 0 0; max-height:180px; overflow:auto; white-space:pre-wrap; word-break:break-word; background:#f9fafb; border-radius:6px; padding:8px; color:#4b5563; font:11px/1.5 Consolas,monospace; }
      .hidden { display:none !important; }
    </style>
    <button class="ball" id="ball" title="展开评分面板" aria-label="展开评分面板">
      <span class="label">评</span>
      <span class="score" id="ballScore"></span>
    </button>
    <div class="card collapsed" id="card">
      <div class="head">
        <div class="title">简历匹配评分</div>
        <button class="link" id="minimize" title="收起面板">收起</button>
        <button class="link" id="settings">设置</button>
      </div>
      <div class="body">
        <div id="idle" class="hint">打开候选人简历后，这里会自动按你的提示词评分。</div>
        <div id="status" class="hint" style="margin-top:6px"></div>
        <div id="result" class="hidden"></div>
        <button class="primary" id="run">读取并评分</button>
        <button class="secondary" id="rescore" style="display:none">重新评分</button>
      </div>
    </div>`;
  document.documentElement.appendChild(host);

  const $ = (id) => root.getElementById(id);
  const ball = $('ball');
  const card = $('card');

  const setStatus = (text, cls = '') => {
    const el = $('status');
    el.className = 'hint ' + cls;
    el.textContent = text || '';
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const levelClass = (level, score) => {
    if (score == null) return 'na';
    if (score >= 8) return '';
    if (score >= 6.5) return 'mid';
    return 'low';
  };
  const tone = (score) => {
    if (score == null) return 'na';
    if (score >= 8) return 'ok';
    if (score >= 6.5) return 'mid';
    return 'low';
  };
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

  function visibleResume() {
    const frames = [...document.querySelectorAll('iframe[src*="/web/frame/c-resume/"]')];
    return frames.filter((f) => {
      const r = f.getBoundingClientRect();
      const cs = getComputedStyle(f);
      return r.width > 40 && r.height > 40 && cs.display !== 'none' && cs.visibility !== 'hidden';
    }).at(-1) || null;
  }

  function frameUrl(frame) {
    try { return new URL(frame.src, location.href).href; } catch { return ''; }
  }

  async function scrollResumeToBottom() {
    const selectors = ['.resume-detail-wrap', '.resume-item-detail', '.resume-center-side', '.resume-middle-wrap', '.resume-layout-wrap'];
    const nodes = selectors.flatMap((s) => [...document.querySelectorAll(s)]);
    const scrollers = [...new Set(nodes)].filter((el) => el.scrollHeight > el.clientHeight + 4);
    if (!scrollers.length) return;
    for (let step = 1; step <= 10; step++) {
      for (const el of scrollers) {
        el.scrollTop = Math.min(el.scrollHeight, Math.round(el.clientHeight * 0.9 * step));
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    await new Promise((r) => setTimeout(r, 500));
  }

  function applyLayout(settings) {
    const s = settings || state.settings || {};
    const side = s.panelSide === 'left' ? 'left' : 'right';
    const offset = clamp(Number(s.panelOffset) || 50, 20, 80);
    const y = Math.round((window.innerHeight - BALL_SIZE) * offset / 100);
    ball.style.left = side === 'left' ? '16px' : 'auto';
    ball.style.right = side === 'left' ? 'auto' : '16px';
    ball.style.top = Math.max(8, y) + 'px';
    card.style.left = side === 'left' ? '16px' : 'auto';
    card.style.right = side === 'left' ? 'auto' : '16px';
  }

  function setCollapsed(value) {
    state.collapsed = !!value;
    card.classList.toggle('collapsed', state.collapsed);
    ball.title = state.collapsed ? '展开评分面板' : '收起评分面板';
    ball.setAttribute('aria-label', ball.title);
  }

  function setBallScore(score) {
    const el = $('ballScore');
    if (score == null) {
      el.textContent = '';
      ball.dataset.tone = 'na';
      return;
    }
    el.textContent = Number(score).toFixed(1);
    ball.dataset.tone = tone(score);
  }

  function setBallLoading(value) {
    ball.dataset.loading = value ? '1' : '0';
    if (value) $('ballScore').textContent = '…';
    else if (state.last?.score != null) setBallScore(state.last.score);
    else setBallScore(null);
  }

  async function loadSettings() {
    const raw = await chrome.storage.local.get(null);
    state.settings = self.BossScore.mergeSettings(raw);
    return state.settings;
  }

  function render(result, info) {
    state.last = result;
    $('idle').classList.add('hidden');
    $('run').textContent = '重新读取并评分';
    $('rescore').style.display = 'block';
    const box = $('result');
    box.classList.remove('hidden');
    const score = result?.score;
    const level = result?.level || (score == null ? '未评分' : '');
    const dimensions = Array.isArray(result?.dimensions) ? result.dimensions : [];
    setBallScore(score);
    const lists = [
      ['优势', result?.strengths],
      ['风险', result?.risks],
      ['首通核实', result?.questions]
    ];
    const dimHtml = dimensions.map((d) => {
      const s = d.score == null ? '—' : Number(d.score).toFixed(1);
      const w = d.score == null ? 0 : Math.max(0, Math.min(100, Number(d.score) * 10));
      return `<div class="dim">
        <div class="dim-top"><span class="dim-name">${esc(d.name)}</span><span class="dim-score">${s}</span></div>
        <div class="bar"><i style="width:${w}%"></i></div>
        ${d.reason ? `<div class="reason">${esc(d.reason)}</div>` : ''}
        ${d.evidence ? `<div class="reason">证据：${esc(d.evidence)}</div>` : ''}
      </div>`;
    }).join('');
    const listHtml = lists.map(([title, arr]) => {
      if (!Array.isArray(arr) || !arr.length) return '';
      return `<div class="section"><h4>${title}</h4><ul>${arr.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
    }).join('');
    const hasBody = !!result?.summary || dimensions.length > 0 || !!listHtml;
    const rawText = String(result?.raw || '').trim();
    const rawNote = rawText && !hasBody
      ? `<div class="raw"><details open><summary>模型只返回了分数/等级，原始返回如下</summary><pre>${esc(rawText)}</pre></details></div>`
      : '';
    box.innerHTML = `
      <div class="row">
        <div class="score-big">${score == null ? '—' : esc(Number(score).toFixed(1))}<small>/10</small></div>
        <span class="badge ${levelClass(level, score)}">${esc(level)}</span>
      </div>
      ${result?.summary ? `<div class="summary">${esc(result.summary).replace(/\n/g, '<br>')}</div>` : ''}
      <div class="meta">已读取 ${esc(info?.textLength || 0)} 字${info?.collapsed ? ' · 检测到未展开内容，评分可能不完整' : ''}</div>
      ${dimHtml ? `<div class="section"><h4>分项</h4>${dimHtml}</div>` : ''}
      ${listHtml}
      ${rawNote}`;
  }

  async function score() {
    if (state.running) return;
    const frame = visibleResume();
    if (!frame) {
      setStatus('请先打开一份 BOSS 候选人简历。', 'err');
      return;
    }
    const s = state.settings || await loadSettings();
    if (!s.apiKey) {
      setStatus('还没有配置 API Key。点“设置”填写后即可评分。', 'err');
      return;
    }
    const url = frameUrl(frame);
    state.running = true;
    setBallLoading(true);
    $('run').disabled = true;
    $('run').textContent = '读取中…';
    setStatus('正在读取简历正文并调用模型…');
    try {
      await scrollResumeToBottom();
      const resp = await chrome.runtime.sendMessage({ type: 'SCORE_REQUEST', url });
      if (!resp) throw new Error('扩展后台没有响应，请重新加载扩展。');
      if (!resp.ok) {
        const msg = resp.code === 'NO_KEY'
          ? '还没有配置 API Key。点“设置”填写后即可评分。'
          : (resp.error || '评分失败。');
        setStatus(msg, 'err');
        return;
      }
      render(resp.result, { textLength: resp.textLength, collapsed: resp.collapsed });
      setStatus('评分完成 · ' + (resp.model || '模型'));
    } catch (e) {
      setStatus(String(e && e.message || e), 'err');
    } finally {
      state.running = false;
      setBallLoading(false);
      $('run').disabled = false;
      $('run').textContent = '重新读取并评分';
    }
  }

  async function maybeAutoScore() {
    const frame = visibleResume();
    if (!frame) { state.lastFrame = null; return; }
    const isNewFrame = frame !== state.lastFrame;
    if (isNewFrame) {
      state.lastFrame = frame;
      state.resumeUrl = '';
      state.autoScoredFrame = null;
      setBallScore(null);
    }
    const url = frameUrl(frame);
    if (!isNewFrame && url === state.resumeUrl) return;
    state.resumeUrl = url;
    state.last = null;
    $('result').classList.add('hidden');
    $('idle').classList.remove('hidden');
    $('idle').textContent = '已检测到简历，准备评分…';
    const s = state.settings || await loadSettings();
    if (!s.apiKey) {
      setStatus('未配置 API Key。点击悬浮球展开面板 → 设置。');
      return;
    }
    if (!s.autoScore) {
      setStatus('已检测到简历。点击悬浮球展开面板，再点“读取并评分”。');
      return;
    }
    if (state.autoScoredFrame === frame) return;
    state.autoScoredFrame = frame;
    await score();
  }

  ball.addEventListener('click', () => {
    setCollapsed(!state.collapsed);
    if (!state.collapsed) maybeAutoScore();
  });

  $('minimize').addEventListener('click', () => setCollapsed(true));
  $('run').addEventListener('click', () => score());
  $('rescore').addEventListener('click', () => score());
  $('settings').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') setCollapsed(true);
  });
  window.addEventListener('resize', () => applyLayout(state.settings));
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.ballPos) return;
    loadSettings().then((s) => applyLayout(s));
  });

  loadSettings().then((s) => {
    applyLayout(s);
    setCollapsed(s.panelCollapsed !== false);
    setStatus(s.apiKey ? '点击悬浮球展开面板，再点“读取并评分”。' : '未配置 API Key，点击悬浮球展开面板 → 设置。');
    maybeAutoScore();
    setInterval(maybeAutoScore, 1200);
  }).catch(() => {
    applyLayout(null);
    setCollapsed(true);
    setStatus('扩展初始化失败，请重新加载扩展。', 'err');
  });
})();
