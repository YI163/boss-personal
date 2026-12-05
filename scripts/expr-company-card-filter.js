(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  if (!d) return { ok: false, reason: 'recommend iframe missing' };

  const STRONG = [
    '医疗', '医用', '医学', '医械', '医疗器械', '医疗设备', '医疗电子', '医疗科技',
    '医学工程', '医学影像', '诊断', '体外诊断', '影像', '超声', '脑机', '脑电',
    '神经调控', '神经科技', '康复', '监护', '微创', '手术', '介入', '内窥镜',
    '医电', '医工', '生命医疗', '生物医疗',
    '生物', '生物科技', '生物技术', '生命科学', '健康', '健康科技', '医药', '药业',
    '制药', '仪器', '仪表', '精密仪器', '科学仪器', '检测', '检验', '光学', '光电',
    '机器人', '智能装备', '电子科技', '自动化', '科技', '精密'
  ];
  const WHITE = [
    '迈瑞', '开立', '理邦', '飞依诺', '祥生', '华声', '海扶', '联影', '东软医疗',
    '安科高技术', '万东', '博睿康', '品驰', '景昱', '英智', '伟思', '瑞神安',
    '强脑', '脑虎', '康诺思腾', '精锋', '术锐', '微创机器人', '天智航', '华科精准',
    '科曼', '宝莱特', '普博', '普门', '龙之杰', '翔宇', '鱼跃', '怡和嘉业',
    '新产业', '亚辉龙', '帝迈', '迈克生物', '安图', '华大智造', '先健', '乐普',
    '德尔格', '美敦力', '飞利浦医疗', '西门子医疗', 'GE医疗'
  ];
  const PM = /项目经理|项目经理\/主管|项目管理/;
  const DATE = /((?:19|20)\d{2}\.\d{1,2})\s*[-–—~至]\s*((?:19|20)\d{2}\.\d{1,2}|至今)/g;
  const norm = s => (s || '').replace(/\s+/g, ' ').trim();

  const cards = [...d.querySelectorAll('.candidate-card-wrap')];
  const out = [];
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const raw = c.innerText || '';
    const name = norm(c.querySelector('.name')?.innerText || '');
    if (!name || /[*＊]/.test(name)) continue;

    let work = raw;
    const wi = work.indexOf('工作经历');
    if (wi >= 0) work = work.slice(wi);
    // 期望职位不算工作经历；只清掉“期望…”这一行，避免把期望 PM 当经历。
    work = work.split('\n').filter(line => !/^\s*期望/.test(line)).join('\n');

    const companies = [];
    DATE.lastIndex = 0;
    let m;
    while ((m = DATE.exec(work)) !== null) {
      const tail = work.slice(m.index + m[0].length).split('\n')[0].trim();
      if (tail) companies.push(tail.slice(0, 80));
    }
    const companyText = companies.length ? companies.join(' | ') : work.slice(0, 1000);
    const whiteHits = WHITE.filter(k => companyText.includes(k));
    const strongHits = STRONG.filter(k => companyText.includes(k));
    const pmHit = PM.test(work);

    let priority = 'none';
    if (whiteHits.length) priority = 'whitelist';
    else if (strongHits.length) priority = 'company-strong';
    else if (pmHit) priority = 'role-pm';

    if (priority === 'none') continue;
    out.push({
      index: i,
      name,
      priority,
      pmHit,
      companyHits: whiteHits.concat(strongHits),
      whiteHits,
      strongHits,
      companies: companies.slice(0, 6),
      text: norm(raw).slice(0, 900)
    });
  }

  return { ok: true, cards: cards.length, count: out.length, matches: out };
})()
