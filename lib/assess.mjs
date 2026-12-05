// Deterministic resume assessment for BOSS overseas social/community role.
// Input is the structured summary BOSS exposes via IFRAME_DONE (company, title,
// start/end months, education, project names). Full resume text is optional and
// only used to raise the evidence grade; missing text never becomes a fabricated fact.

export const JOB = {
  id: 'overseas-social-community',
  title: '海外社媒及用户社区运营',
  company: '第贰曲线',
  product: '咖啡机',
  location: '深圳',
  minOverseasMonths: 18,
  weights: {
    community: 0.25,
    social: 0.20,
    english: 0.15,
    hardware: 0.15,
    conversion: 0.10,
    analytics: 0.10,
    kol: 0.05,
  },
  hrWeights: {
    stability: 0.25,
    motivation: 0.15,
    level: 0.20,
    salaryLocation: 0.20,
    onboarding: 0.20,
  },
};

const RE = {
  overseas: /海外|出海|跨境|国际业务|国际市场|国际营销|国际站|全球|欧美|北美|欧洲|美国|英国|德国|法国|日本|韩国|东南亚|印尼|越南|泰国|中东|拉美|澳洲|俄罗斯|英语市场|独立站|amazon|亚马逊|tiktok|instagram|facebook|reddit|youtube|shopify|dtc/i,
  domestic: /国内|中国|小红书|抖音|公众号|微信|微博|淘宝|天猫|京东|拼多多|得物|视频号|国内市场|国内电商|教师|老师|助教/i,
  community: /社区|社群|community|forum|reddit|facebook\s*group|用户社区|种子用户|ugc/i,
  social: /社媒|社交媒体|social\s*media|instagram|facebook|tiktok|youtube|twitter|x\.com|新媒体|账号运营|内容运营/i,
  kol: /kol|koc|达人|红人|网红|博主|创作者|creator|influencer|affiliate|联盟/i,
  other: /海外市场|海外营销|海外推广|海外渠道|海外品牌|海外运营|海外业务|海外增长|海外用户|gtm|pr|公关|市场|营销|渠道|推广|品牌|增长|用户研究|产品营销|电商|跨境|亚马逊|amazon|独立站|shopify|dtc|seo|edm|销售/i,
  hardware: /硬件|3c|消费电子|家电|厨电|机器人|咖啡|洗碗|清洁电器|智能硬件|摄影|相机|镜头|灯光|储能|电源|宠物|dtc|出海品牌|消费品牌/i,
  data: /数据|分析|复盘|归因|ab\s*test|roi|转化|增长/i,
  english: /英语|英文|新闻|传播|国际|海外|留学|翻译|雅思|托福|cet|专八/i,
  strongEvidence: /\d+\s*[%万+]|从0到1|从零到一|搭建|策划|落地|负责.{0,20}(社区|社群|社媒|活动|项目)|增长|提升|覆盖|转化|招募|签约/i,
};

function s(value) {
  return value == null ? '' : String(value).trim();
}

function nowMonth() {
  const d = new Date();
  return d.getFullYear() * 12 + (d.getMonth() + 1);
}

export function parseMonth(value, fallback = nowMonth()) {
  const t = s(value);
  if (!t) return null;
  if (/至今|现在|present|now/i.test(t)) return fallback;
  const m = t.match(/(19|20)\d{2}\D*(\d{1,2})?/);
  if (!m) return null;
  const year = Number(m[0].slice(0, 4));
  const month = m[2] ? Number(m[2]) : 1;
  if (month < 1 || month > 12) return null;
  return year * 12 + month;
}

function period(start, end) {
  if (start == null || end == null) return null;
  const months = end - start;
  return months < 0 ? null : months;
}

export function mergeIntervals(intervals) {
  const list = intervals
    .filter((x) => Array.isArray(x) && x.length === 2 && x[0] != null && x[1] != null && x[1] > x[0])
    .map(([a, b]) => [a, b])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = [];
  for (const [a, b] of list) {
    const last = out[out.length - 1];
    if (!last || a > last[1]) out.push([a, b]);
    else if (b > last[1]) last[1] = b;
  }
  return out;
}

export function unionMonths(intervals) {
  return mergeIntervals(intervals).reduce((sum, [a, b]) => sum + (b - a), 0);
}

export function overlapMonths(intervals) {
  const total = intervals
    .filter((x) => Array.isArray(x) && x[1] > x[0])
    .reduce((sum, [a, b]) => sum + (b - a), 0);
  return Math.max(0, total - unionMonths(intervals));
}

export function classifyWork(entry, now = nowMonth()) {
  const company = s(entry.company || entry.companyName);
  const position = s(entry.positionName || entry.position || entry.title);
  const description = s(entry.description || entry.workContent || entry.responsibility || entry.achievements || entry.summary);
  const text = `${company} ${position} ${description}`;
  const startRaw = entry.startYearMonStr || entry.startDateDesc || entry.startDate || entry.start;
  const endRaw = entry.endYearMonStr || entry.endDateDesc || entry.endDate || entry.end;
  const start = parseMonth(startRaw, now);
  let end = parseMonth(endRaw, now);
  if (end == null && /至今|现在|present|now/i.test(s(endRaw))) end = now;
  const months = period(start, end);

  // "海外销售/跨境销售" are overseas roles, not a domestic/overseas mix.
  // Strip those phrases before looking for domestic markers.
  const domesticText = text.replace(/海外(销售|客服|教师|老师|助教)|跨境销售|国际销售/g, '');
  const hasOverseas = RE.overseas.test(text);
  const hasDomestic = RE.domestic.test(domesticText);
  const mixed = hasOverseas && hasDomestic;

  // Title first: a GTM/marketing lead who merely coordinates a community is not
  // a direct community operator. Only generic titles fall back to the body.
  const communityTitle = /社区|社群|community|reddit|facebook\s*group|discord/i.test(position);
  const socialTitle = /社媒|社交媒体|新媒体|内容运营|账号运营|social\s*media/i.test(position);
  const platformTitle = /instagram|facebook|tiktok|youtube/i.test(position);
  const kolTitle = /kol|koc|达人|红人|网红|博主|creator|influencer|affiliate|联盟|带货/i.test(position);
  const otherTitle = /市场|营销|品牌|推广|渠道|销售|商务|创意|设计|产品|gtm|公关|pr/i.test(position);

  // Drop negation-only clauses before looking for direct actions. Without this,
  // "没有从零搭建用户社区" or "未独立运营社群" would be read as direct work.
  const directClauses = description
    .split(/[。；;\n]/)
    .flatMap((sentence) => sentence.split(/[，,]/))
    .map((clause) => clause.trim())
    .filter((clause) => clause && (!/(没有|未|不|无|非)/.test(clause) || !/(社区|社群|社媒|官方账号|账号运营)/.test(clause)));
  const communityDirect = directClauses.some((clause) => /(独立|负责|搭建|创建|运营|维护|管理|策划|组织|执行|开展|从0到1|从零到一).{0,60}(社区|社群|community|reddit|facebook\s*group|facebook\s*群组|fb\s*群组|discord|ugc)/i.test(clause));
  const socialDirect = directClauses.some((clause) => /(独立|负责|搭建|运营|维护|管理|从0到1|从零到一).{0,40}(社媒|社交媒体|instagram|facebook|tiktok|youtube|官方账号|账号运营)/i.test(clause));
  const kolDirect = directClauses.some((clause) => /(独立|负责|搭建|运营|维护|管理|从0到1|从零到一|签约|开发|拓展|建立).{0,20}(kol|koc|达人|红人|网红|博主|creator|influencer|affiliate)/i.test(clause));

  let category = 'unknown';
  // An explicitly domestic-only role must not be stolen by the broad "other"
  // pattern (e.g. "国内电商运营" contains "电商").
  if (hasDomestic && !hasOverseas) category = 'domestic';
  else if (communityTitle) category = 'community';
  else if (kolTitle && !socialTitle) category = 'kol';
  else if (socialTitle || platformTitle) category = 'social';
  else if (communityDirect) category = 'community';
  else if (socialDirect) category = 'social';
  else if (otherTitle) category = 'other';
  else if (kolDirect) category = 'kol';
  else if (RE.other.test(text)) category = 'other';
  else if (hasDomestic) category = 'domestic';

  // Cross-channel work only counts when the body describes direct operation of
  // that channel; coordination mentions alone must not inflate direct months.
  const autoExtras = [];
  // KOL/KOC collaboration is coordination, not direct community operation, so it
  // contributes to the KOL dimension without turning the role into a community role.
  if (RE.kol.test(text)) autoExtras.push('kol');
  if (category === 'community' && socialDirect) autoExtras.push('social');
  if (category === 'community' && kolDirect) autoExtras.push('kol');
  if (category === 'social' && communityDirect) autoExtras.push('community');
  if (category === 'social' && kolDirect) autoExtras.push('kol');

  let overseas = false;
  if (hasOverseas && !hasDomestic) overseas = true;
  if (hasOverseas && hasDomestic) overseas = 'mixed';
  if (!hasOverseas && category === 'domestic') overseas = false;
  if (!hasOverseas && category !== 'domestic') overseas = 'unknown';

  // Extraction layer may provide labels backed by the full resume text. Keep
  // them explicit so a generic title is not silently scored as direct work.
  const categoryHint = s(entry.categoryHint).toLowerCase();
  if (['community', 'social', 'kol', 'other', 'domestic'].includes(categoryHint)) category = categoryHint;
  if (entry.overseasHint === true || entry.overseasHint === false || ['mixed', 'unknown'].includes(entry.overseasHint)) {
    overseas = entry.overseasHint;
  }
  const explicitExtras = Array.isArray(entry.extraCategories)
    ? entry.extraCategories.map((x) => s(x).toLowerCase()).filter((x) => ['community', 'social', 'kol', 'other'].includes(x))
    : [];
  const extraCategories = [...new Set([...explicitExtras, ...autoExtras])];

  return {
    company,
    position,
    description,
    startRaw: s(startRaw),
    endRaw: s(endRaw),
    start,
    end,
    months,
    category,
    extraCategories,
    overseas,
    mixed,
    text,
    evidenceGrade: 'C',
  };
}

function normWorkList(work, now) {
  if (!Array.isArray(work)) return [];
  return work.map((entry) => classifyWork(entry || {}, now));
}

function listText(works, projects, edu) {
  return [
    ...works.map((w) => `${w.company} ${w.position} ${w.description || ''}`),
    ...(Array.isArray(projects) ? projects.map((p) => `${p.name || ''} ${p.roleName || ''}`) : []),
    ...(Array.isArray(edu) ? edu.map((e) => `${e.school || ''} ${e.major || ''} ${e.degreeName || ''}`) : []),
  ].join(' ');
}

function allIntervals(works, predicate) {
  return works
    .filter((w) => w.months != null && w.months > 0 && predicate(w))
    .map((w) => [w.start, w.end]);
}

function sumRelevant(works) {
  return works.filter((w) => w.overseas === true && w.months != null);
}

function scoreByMonths(months, levels) {
  for (const [min, score] of levels) if (months >= min) return score;
  return 2;
}

function cap(score, grade) {
  const limit = { A: 10, B: 9, C: 6, D: 4 }[grade] ?? 4;
  return Math.max(0, Math.min(10, Math.min(score, limit)));
}

function evalBusiness(ctx) {
  const { works, projects, edu, text, months, evidenceGrade } = ctx;
  const hasHardware = RE.hardware.test(text);
  const hasEnglish = RE.english.test(text);
  const hasData = RE.data.test(text);
  const platformHit = /instagram|facebook|tiktok|reddit|youtube|twitter/i.test(text);

  const community = scoreByMonths(ctx.directCommunityMonths, [
    [24, 7], [12, 6], [6, 5], [3, 4], [1, 3],
  ]) + (ctx.directCommunityMonths > 0 && /种子|ugc|从0到1|冷启动/i.test(text) ? 1 : 0);
  const social = scoreByMonths(ctx.directSocialMonths, [
    [24, 7], [12, 6], [6, 5], [3, 4], [1, 3],
  ]) + (platformHit ? 1 : 0);
  const english = (hasEnglish ? 6 : 3) + (ctx.overseasMonths >= 12 ? 1 : 0);
  const hardware = hasHardware ? 6 : 3;
  const conversion = (ctx.directCommunityMonths + ctx.directSocialMonths >= 6 ? 5 : 3) + (hasData ? 1 : 0);
  const analytics = (hasData ? 6 : 3) + (ctx.overseasMonths >= 12 ? 1 : 0);
  const kol = scoreByMonths(ctx.kolMonths, [[12, 6], [6, 5], [3, 4], [1, 3]]) + (ctx.kolMonths > 0 ? 1 : 0);

  const raw = { community, social, english, hardware, conversion, analytics, kol };
  const reasons = {
    community: ctx.directCommunityMonths
      ? `直接社区/社群运营 ${ctx.directCommunityMonths} 个月`
      : '简历摘要中没有“社区/社群/种子用户/UGC”直接运营证据',
    social: ctx.directSocialMonths
      ? `直接海外社媒运营 ${ctx.directSocialMonths} 个月`
      : '摘要中没有明确的海外官方社媒运营经历',
    english: hasEnglish ? '教育/专业或工作文本含英语、新闻传播、海外元素' : '摘要未体现英文内容或本地化能力',
    hardware: hasHardware ? '公司/产品文本含科技、消费电子、家电或 DTC 等关键词' : '摘要未体现消费硬件/DTC 业务',
    conversion: ctx.directCommunityMonths + ctx.directSocialMonths
      ? '有社媒/社区经历，但摘要没有转化、订阅、预售或购买结果'
      : '摘要没有用户转化或产品体验相关证据',
    analytics: hasData ? '文本含数据、分析、复盘、归因或 ROI 关键词' : '摘要没有数据分析/归因证据',
    kol: ctx.kolMonths ? `KOL/达人相关经历 ${ctx.kolMonths} 个月` : '摘要没有 KOL/KOC/达人经历',
  };

  const dims = {};
  for (const key of Object.keys(JOB.weights)) {
    const grade = raw[key] <= 3 ? 'D' : evidenceGrade;
    dims[key] = {
      score: cap(raw[key], grade),
      weight: JOB.weights[key],
      reason: reasons[key],
      evidenceGrade: grade,
    };
  }
  const businessScore = Object.values(dims).reduce((sum, d) => sum + d.score * d.weight, 0);
  return { dims, businessScore, raw };
}

function evalHr(ctx) {
  const { works, evidenceGrade } = ctx;
  const durations = works.map((w) => w.months).filter((x) => x != null && x > 0);
  const avg = durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : 0;
  const stability = avg >= 24 ? 7 : avg >= 12 ? 6 : avg >= 6 ? 5 : 4;
  const levelText = works.map((w) => w.position).join(' ');
  const level = /总监|负责人|主管|经理|head|lead/i.test(levelText) ? 7 : /专员|运营|助理|实习/i.test(levelText) ? 5 : 5;
  const missingDates = works.filter((w) => w.months == null).length;
  const onboarding = missingDates ? 3 : 6;
  const raw = { stability, motivation: 5, level, salaryLocation: 5, onboarding };
  const dims = {};
  for (const key of Object.keys(JOB.hrWeights)) {
    dims[key] = {
      score: cap(raw[key], evidenceGrade),
      weight: JOB.hrWeights[key],
      reason: {
        stability: durations.length ? `平均单段任职 ${Math.round(avg)} 个月` : '无可用任职时长',
        motivation: '摘要没有求职动机信息',
        level: '按职位名称粗判，需面试确认',
        salaryLocation: '摘要没有薪资/地点确认信息',
        onboarding: missingDates ? `${missingDates} 段经历缺起止月份` : '起止月份完整',
      }[key],
      evidenceGrade,
    };
  }
  const hrScore = Object.values(dims).reduce((sum, d) => sum + d.score * d.weight, 0);
  return { dims, hrScore, raw };
}

function hardConditions(ctx) {
  const { overseasMonths, unknownOverseasMonths, unknownOverseasWorks, works } = ctx;
  const hasUndatedUnknown = (unknownOverseasWorks || []).some((w) => w.months == null);
  let overseas;
  if (works.length === 0) overseas = 'UNKNOWN';
  else if (overseasMonths >= JOB.minOverseasMonths) overseas = 'PASS';
  else if (hasUndatedUnknown || overseasMonths + unknownOverseasMonths >= JOB.minOverseasMonths) overseas = 'UNKNOWN';
  else overseas = 'FAIL';

  const degrees = (ctx.edu || []).map((e) => s(e.degreeName));
  const eduRank = degrees.some((d) => /博士|硕士|本科|学士/.test(d)) ? 'PASS'
    : degrees.length ? 'UNKNOWN' : 'UNKNOWN';

  return {
    overseas: {
      status: overseas,
      months: overseasMonths,
      threshold: JOB.minOverseasMonths,
      unknownMonths: unknownOverseasMonths,
      note: overseas === 'PASS' ? '已确认海外相关经验达到 18 个月'
        : overseas === 'FAIL' ? `已确认海外相关经验仅 ${overseasMonths} 个月，低于 18 个月`
          : `已确认 ${overseasMonths} 个月，另有 ${unknownOverseasMonths} 个月职责/归属待核实，可能达到 18 个月`,
    },
    location: {
      status: ctx.locationAccept === false ? 'FAIL'
        : String(ctx.city || '').includes('深圳') ? 'PASS'
          : ctx.city ? 'UNKNOWN' : 'UNKNOWN',
      value: ctx.city || null,
      note: ctx.locationAccept === false ? '简历/沟通明确不接受深圳'
        : String(ctx.city || '').includes('深圳') ? '当前在深圳'
          : ctx.city ? `当前城市为${ctx.city}，是否接受深圳仍需核实` : '摘要未提供当前城市/是否接受深圳',
    },
    education: { status: eduRank, value: degrees.join('/') || null, note: eduRank === 'PASS' ? '本科及以上' : '摘要未提供明确学历' },
    salary: { status: 'UNKNOWN', value: ctx.salary || null, note: '摘要未提供期望薪资' },
    availability: { status: 'UNKNOWN', value: ctx.availability || null, note: '摘要未提供到岗时间' },
  };
}

function recommend(ctx, hard, business, hr, evidence) {
  if (hard.overseas.status === 'FAIL') {
    return { code: 'D', label: '不建议首通', reason: `海外相关经验 ${hard.overseas.months} 个月，低于 18 个月门槛` };
  }
  const community = ctx.directCommunityMonths;
  const social = ctx.directSocialMonths;
  const hasCore = community >= 3 || social >= 6;
  const hasDirect = community >= 6 || social >= 12;
  const strongDirect = community >= 12 || social >= 18;
  const hardware = business.dims.hardware.score;
  const overall = business.businessScore * 0.8 + hr.hrScore * 0.2;
  const unknownCore = (ctx.unknownOverseasWorks || []).some(
    (w) => ['community', 'social'].includes(w.category) || (w.extraCategories || []).some((c) => ['community', 'social'].includes(c)),
  );

  if (hard.location.status === 'FAIL') {
    return { code: 'D', label: '不建议首通', reason: '硬条件不符合：候选人明确不接受深圳' };
  }
  if (!hasCore && !unknownCore) {
    if ((business.businessScore >= 4.8 || (hardware >= 5 && business.businessScore >= 3.4)) && evidence.grade !== 'D') {
      return { code: 'C', label: '暂存核实', reason: '有可迁移的海外市场/内容能力，但没有直接社区/官方社媒运营证据，需核实' };
    }
    return { code: 'D', label: '不建议首通', reason: '海外经历主要是市场/渠道/KOL/跨境，没有直接社媒或社区运营证据' };
  }
  if (hard.overseas.status === 'UNKNOWN') {
    return { code: 'C', label: '暂存核实', reason: '海外年限处于边界或存在归属不明，需先核实' };
  }
  if (strongDirect && hardware >= 5 && business.businessScore >= 6.8 && overall >= 6.5
    && ctx.primaryCommunityMonths >= 12
    && (evidence.grade === 'A' || evidence.grade === 'B')) {
    return { code: 'A', label: '优先首通', reason: '核心社媒/社区证据较强，消费硬件/DTC 匹配，综合分较高' };
  }
  if (hasDirect && hard.overseas.status === 'PASS' && (community >= 6 || hardware >= 5)) {
    return { code: 'B', label: '建议首通', reason: '有直接海外社媒/社区经验，但时长/公司/产品/成果仍需面试或背景核实' };
  }
  if (hasDirect) {
    return { code: 'C', label: '暂存核实', reason: '有直接社媒经验，但社区深度或消费硬件匹配不足，需核实' };
  }
  if (hasCore) {
    return { code: 'C', label: '暂存核实', reason: '有部分直接社媒/社区经验，但时长或核心成果证据不足' };
  }
  return { code: 'D', label: '不建议首通', reason: '没有直接海外社媒/社区运营证据，主要是其他海外职能' };
}

export function assessResume(input = {}, options = {}) {
  const now = options.now || nowMonth();
  const works = normWorkList(input.work || input.geekWorkExpList || [], now);
  const projects = input.projects || input.geekProjExpList || [];
  const edu = input.education || input.geekEduExpList || [];
  const base = input.base || input.geekBaseInfo || {};
  const text = listText(works, projects, edu) + ' ' + s(input.fullText || '');

  const overseasWorks = works.filter((w) => w.overseas === true && w.months != null);
  const hasCategory = (w, cat) => w.category === cat || (w.extraCategories || []).includes(cat);
  const unknownOverseasWorks = works.filter((w) => w.overseas === 'unknown' || w.overseas === 'mixed' || w.months == null);
  const directCommunity = overseasWorks.filter((w) => hasCategory(w, 'community'));
  const primaryCommunity = overseasWorks.filter((w) => w.category === 'community');
  const directSocial = overseasWorks.filter((w) => hasCategory(w, 'social'));
  const kol = overseasWorks.filter((w) => hasCategory(w, 'kol'));
  const other = overseasWorks.filter((w) => hasCategory(w, 'other'));

  const overseasIntervals = overseasWorks.map((w) => [w.start, w.end]);
  const communityIntervals = directCommunity.map((w) => [w.start, w.end]);
  const primaryCommunityIntervals = primaryCommunity.map((w) => [w.start, w.end]);
  const socialIntervals = directSocial.map((w) => [w.start, w.end]);
  const kolIntervals = kol.map((w) => [w.start, w.end]);
  const otherIntervals = other.map((w) => [w.start, w.end]);

  const overseasMonths = unionMonths(overseasIntervals);
  const directCommunityMonths = unionMonths(communityIntervals);
  const primaryCommunityMonths = unionMonths(primaryCommunityIntervals);
  const directSocialMonths = unionMonths(socialIntervals);
  const kolMonths = unionMonths(kolIntervals);
  const otherOverseasMonths = unionMonths(otherIntervals);
  const unknownOverseasMonths = unionMonths(unknownOverseasWorks.filter((w) => w.months != null).map((w) => [w.start, w.end]));

  const evidence = {
    grade: options.source === 'official' ? 'A' : options.fullText && RE.strongEvidence.test(options.fullText) ? 'B' : 'C',
    note: options.source === 'official' ? '官方材料' : options.fullText ? '简历正文含具体动作/结果' : '仅有 BOSS 结构化摘要，职责和成果尚未验证',
  };

  const ctx = {
    works, projects, edu, text, base,
    overseasMonths, directCommunityMonths, primaryCommunityMonths, directSocialMonths, kolMonths, otherOverseasMonths,
    unknownOverseasMonths, unknownOverseasWorks, evidenceGrade: evidence.grade,
    city: input.city || base.city || null,
    locationAccept: input.locationAccept,
    salary: input.salary || null,
    availability: input.availability || null,
  };
  const hard = hardConditions(ctx);
  const business = evalBusiness(ctx);
  const hr = evalHr(ctx);
  const overall = business.businessScore * 0.8 + hr.hrScore * 0.2;
  const rec = recommend(ctx, hard, business, hr, evidence);

  const flags = [];
  if (works.some((w) => w.months == null)) flags.push('有工作经历缺起止月份');
  if (works.some((w) => w.overseas === 'mixed')) flags.push('有国内外双轨经历，海外职责占比待拆分');
  if (unknownOverseasWorks.length) flags.push('有经历无法确认是否属于海外业务');
  if (overlapMonths(overseasIntervals) > 0) flags.push(`海外经历存在 ${overlapMonths(overseasIntervals)} 个月重叠，已去重`);
  if (!options.fullText) flags.push('缺少简历职责正文，业务评分按摘要上限封顶');

  return {
    job: { id: JOB.id, title: JOB.title, product: JOB.product, minOverseasMonths: JOB.minOverseasMonths },
    candidate: { name: s(base.name || input.name), encryptGeekId: s(base.encryptGeekId || input.encryptGeekId) },
    months: {
      overseas: overseasMonths,
      directCommunity: directCommunityMonths,
      primaryCommunity: primaryCommunityMonths,
      directSocial: directSocialMonths,
      kol: kolMonths,
      otherOverseas: otherOverseasMonths,
      unknownOverseas: unknownOverseasMonths,
      overlapOverseas: overlapMonths(overseasIntervals),
    },
    hard,
    business: { score: Number(business.businessScore.toFixed(2)), dims: business.dims },
    hr: { score: Number(hr.hrScore.toFixed(2)), dims: hr.dims },
    overall: Number(overall.toFixed(2)),
    evidence,
    recommendation: rec,
    // Keep the raw classification visible for audit; never silently count a domestic role.
    workAudit: works.map((w) => ({
      company: w.company, position: w.position, start: w.startRaw, end: w.endRaw,
      months: w.months, category: w.category, overseas: w.overseas,
    })),
    flags,
    verificationQuestions: buildQuestions(ctx, hard, business, rec),
  };
}

function buildQuestions(ctx, hard, business, rec) {
  const q = [];
  if (hard.overseas.status === 'UNKNOWN') q.push('请说明每段海外相关经历的起止时间，以及是否存在同期兼职/项目重叠。');
  if (ctx.works.some((w) => w.overseas === 'mixed')) q.push('请拆分国内外双轨岗位中海外业务的实际占比和具体平台。');
  if (hard.location.status === 'UNKNOWN') q.push('目前是否接受深圳工作？如不接受，可接受的城市和到岗时间是什么？');
  if (hard.salary.status === 'UNKNOWN') q.push('当前期望薪资和最低可接受薪资是多少？');
  if (hard.availability.status === 'UNKNOWN') q.push('目前在职状态、离职周期和最快到岗时间是什么？');
  if (ctx.directCommunityMonths < 12) q.push('请说明你直接运营过的海外社区/社群名称、平台、规模、日常动作和增长结果。');
  if (ctx.directSocialMonths < 12) q.push('请说明你直接运营过的海外官方社媒账号、内容类型、发布频率和增长数据。');
  if (business.dims.hardware.score < 5) q.push('请说明你服务过的消费硬件/DTC 产品、目标市场和你负责的具体环节。');
  if (business.dims.english.score < 5) q.push('请提供英文内容、本地化文案或海外用户沟通的实际作品。');
  if (rec.code === 'B' || rec.code === 'C') q.push('请提供账号后台、活动记录、社区规模或转化数据，以区分个人贡献和团队成果。');
  return q.slice(0, 6);
}

export function formatAssessment(a) {
  const h = a.hard;
  const lines = [];
  lines.push(`${a.candidate.name || '(未命名)'}  ${a.recommendation.code} ${a.recommendation.label}  综合 ${a.overall}/10`);
  lines.push(`海外 ${a.months.overseas} 个月 | 社区 ${a.months.directCommunity} | 社媒 ${a.months.directSocial} | KOL ${a.months.kol} | 其他海外 ${a.months.otherOverseas} | 未知 ${a.months.unknownOverseas}`);
  lines.push(`硬条件：海外 ${h.overseas.status} / 地点 ${h.location.status} / 学历 ${h.education.status} / 薪资 ${h.salary.status} / 到岗 ${h.availability.status}`);
  lines.push(`业务 ${a.business.score} × 80% + HR ${a.hr.score} × 20% = ${a.overall}`);
  lines.push(`证据 ${a.evidence.grade}：${a.evidence.note}`);
  lines.push(`理由：${a.recommendation.reason}`);
  if (a.flags.length) lines.push(`标记：${a.flags.join('；')}`);
  return lines.join('\n');
}
