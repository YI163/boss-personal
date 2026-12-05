/* Shared scoring helpers. Loaded by worker via importScripts, by options page, and by Node tests. */
(function (root) {
  'use strict';

  const DEFAULT_PROMPT = `你是一名严谨的猎头顾问。请根据【目标岗位】和【候选人简历全文】做匹配评分。

【目标岗位】
{{JOB}}

【候选人简历全文】
{{RESUME}}

评分要求：
1. 总分 0-10 分，10 分表示非常匹配；不要因为候选人写了关键词就给高分，必须有具体工作证据。
2. 先判断硬性条件（年限、学历、地点、岗位级别、行业/产品背景），不符合要明确扣分。
3. 区分“本人负责/独立完成”与“团队参与/听说/了解”；无法判断时写“未证实”，不要编造。
4. 重点看与目标岗位核心职责的直接证据、可迁移能力和明显风险。
5. 输出必须是一个 JSON 对象，不要 Markdown，不要解释文字。

JSON 格式：
{
  "score": 0-10,
  "level": "高匹配|可沟通|待核实|不匹配",
  "summary": "一句话结论，说明最主要原因",
  "dimensions": [
    {"name": "维度名", "score": 0-10, "reason": "评分理由", "evidence": "简历中的短证据"}
  ],
  "strengths": ["优势1", "优势2"],
  "risks": ["风险/不匹配点1"],
  "questions": ["首通需要核实的问题1"]
}`;

  const DEFAULT_SETTINGS = {
    apiUrl: 'https://api.deepseek.com/chat/completions',
    apiKey: '',
    model: 'deepseek-chat',
    temperature: 0.2,
    jsonMode: false,
    autoScore: true,
    panelCollapsed: true,
    panelSide: 'right',
    panelOffset: 50,
    jobDescription: '',
    prompt: DEFAULT_PROMPT
  };

  const MAX_RESUME_CHARS = 24000;

  function mergeSettings(value) {
    const v = value && typeof value === 'object' ? value : {};
    return {
      ...DEFAULT_SETTINGS,
      ...v,
      apiUrl: String(v.apiUrl || DEFAULT_SETTINGS.apiUrl).trim(),
      apiKey: String(v.apiKey || '').trim(),
      model: String(v.model || DEFAULT_SETTINGS.model).trim(),
      temperature: Number.isFinite(Number(v.temperature)) ? Number(v.temperature) : DEFAULT_SETTINGS.temperature,
      jsonMode: !!v.jsonMode,
      autoScore: v.autoScore !== false,
      panelCollapsed: v.panelCollapsed !== false,
      panelSide: v.panelSide === 'left' ? 'left' : 'right',
      panelOffset: Math.max(20, Math.min(80, Number.isFinite(Number(v.panelOffset)) ? Number(v.panelOffset) : 50)),
      jobDescription: String(v.jobDescription || ''),
      prompt: String(v.prompt || DEFAULT_PROMPT)
    };
  }

  function scoreLevel(score) {
    const n = Number(score);
    if (!Number.isFinite(n)) return '未评分';
    if (n >= 8) return '高匹配';
    if (n >= 6.5) return '可沟通';
    if (n >= 5) return '待核实';
    return '不匹配';
  }

  function clampScore(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(10, Math.round(n * 10) / 10));
  }

  function truncate(text, max = MAX_RESUME_CHARS) {
    const s = String(text || '');
    if (s.length <= max) return s;
    return s.slice(0, max) + '\n\n[简历过长，已截断，仅保留前 ' + max + ' 字]';
  }

  function buildMessages(settings, resumeText) {
    const s = mergeSettings(settings);
    const job = s.jobDescription.trim() || '未单独提供 JD；请依据简历中的求职意向和岗位名称判断。';
    const resume = truncate(resumeText);
    const template = s.prompt || DEFAULT_PROMPT;
    const hasJob = template.includes('{{JOB}}');
    const hasResume = template.includes('{{RESUME}}');
    let user = template.split('{{JOB}}').join(job).split('{{RESUME}}').join(resume);
    if (!hasJob) user += '\n\n【目标岗位】\n' + job;
    if (!hasResume) user += '\n\n【候选人简历全文】\n' + resume;
    return [
      { role: 'system', content: '你只输出合法 JSON。评分必须有简历证据，不能编造。' },
      { role: 'user', content: user }
    ];
  }

  function asArray(value) {
    if (Array.isArray(value)) return value.map(String).map((x) => x.trim()).filter(Boolean);
    if (typeof value === 'string' && value.trim()) return [value.trim()];
    return [];
  }

  function normalizeDimension(d) {
    if (!d || typeof d !== 'object') return null;
    const name = String(d.name || d.dimension || d.title || '').trim();
    if (!name) return null;
    return {
      name,
      score: clampScore(d.score),
      reason: String(d.reason || d.comment || '').trim(),
      evidence: String(d.evidence || '').trim()
    };
  }

  function normalizeResult(obj) {
    if (!obj || typeof obj !== 'object') return null;
    const score = clampScore(
      obj.score ?? obj.overall_score ?? obj.overallScore ?? obj.total ??
      obj.matchScore ?? obj.match_score ?? obj.final_score
    );
    let dims = Array.isArray(obj.dimensions)
      ? obj.dimensions.map(normalizeDimension).filter(Boolean)
      : [];
    if (!dims.length && Array.isArray(obj.scores)) {
      dims = obj.scores.map(normalizeDimension).filter(Boolean);
    }
    // 兼容自定义提示词里的 structure / transmission / business / hr 分项。
    if (!dims.length) {
      const named = [['结构', 'structure'], ['传动', 'transmission'], ['业务', 'business'], ['HR', 'hr']];
      for (const [label, key] of named) {
        const raw = obj[key];
        if (!raw) continue;
        if (typeof raw === 'object') {
          const d = normalizeDimension({ name: raw.name || label, ...raw });
          if (d) dims.push(d);
        } else if (Number.isFinite(Number(raw))) {
          dims.push({ name: label, score: clampScore(raw), reason: '', evidence: '' });
        }
      }
    }
    const summary = String(
      obj.summary || obj.conclusion || obj.verdict || obj.comment ||
      obj.overall_comment || obj.reason || ''
    ).trim();
    return {
      score,
      level: String(obj.level || obj.recommendation || '').trim() || scoreLevel(score),
      summary,
      dimensions: dims,
      strengths: asArray(obj.strengths || obj.advantages || obj.pros),
      risks: asArray(obj.risks || obj.concerns || obj.weaknesses || obj.cons),
      questions: asArray(obj.questions || obj.verify || obj.followups)
    };
  }

  function parseModelContent(content) {
    const text = String(content || '').trim();
    if (!text) return { score: null, level: '未评分', summary: '', dimensions: [], strengths: [], risks: [], questions: [], raw: '' };
    let candidate = text;
    const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) candidate = fence[1].trim();
    const parse = (s) => {
      try { return JSON.parse(s); } catch { return null; }
    };
    let obj = parse(candidate);
    if (!obj) {
      const start = candidate.indexOf('{');
      const end = candidate.lastIndexOf('}');
      if (start >= 0 && end > start) obj = parse(candidate.slice(start, end + 1));
    }
    if (obj) {
      const normalized = normalizeResult(obj);
      if (normalized) return { ...normalized, raw: text };
    }
    return { score: null, level: '未解析', summary: text.slice(0, 2000), dimensions: [], strengths: [], risks: [], questions: [], raw: text };
  }

  root.BossScore = {
    DEFAULT_PROMPT,
    DEFAULT_SETTINGS,
    MAX_RESUME_CHARS,
    mergeSettings,
    buildMessages,
    parseModelContent,
    normalizeResult,
    normalizeDimension,
    scoreLevel,
    clampScore,
    truncate
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.BossScore;
})(typeof globalThis !== 'undefined' ? globalThis : this);
