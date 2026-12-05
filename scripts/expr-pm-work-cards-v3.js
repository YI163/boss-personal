(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  if (!d) return { ok: false, reason: 'recommend iframe missing' };
  const cards = [...d.querySelectorAll('.candidate-card-wrap')];
  const MED = /医疗|医学|医药|医械|器械|生物|超声|影像|临床|脑机|神经|康复|手术|诊断|B超|彩超|介入|内窥镜|内镜|放疗|消融|监护/;
  // 工作经历行：公司 · 职位（或 公司 | 职位），只认职位含项目经理/项目管理
  const WORK_PM = /[·•|]\s*[^\n·•|]{0,30}(项目经理|项目管理)[^\n]{0,20}/;
  const out = [];
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const raw = (c.innerText || '').replace(/\r/g, '');
    const name = (c.querySelector('.name')?.innerText || '').trim().replace(/\s+/g, ' ');
    if (!name || /[*＊]/.test(name)) continue;
    if (!MED.test(raw)) continue;
    const lines = raw.split('\n').map(s => s.trim()).filter(Boolean);
    // 期望/最近关注/优势/自我评价不是工作经历
    const workLines = lines.filter(s => !/^(期望|最近关注|优势|自我评价|个人优势)/.test(s));
    const hit = workLines.find(s => WORK_PM.test(s));
    if (!hit) continue;
    out.push({ index: i, name, workLine: hit.slice(0, 160), text: raw.slice(0, 700) });
  }
  return { ok: true, cards: cards.length, count: out.length, matches: out };
})()
