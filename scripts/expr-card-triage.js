(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  if (!d) return { error: 'recommend iframe missing' };
  const cards = [...d.querySelectorAll('.candidate-card-wrap')];
  const has = (t, re) => re.test(t);
  const rows = cards.map((c, i) => {
    const name = (c.querySelector('.name')?.innerText || '').trim();
    const text = (c.innerText || '').replace(/\s+/g, ' ').trim();
    const overseas = has(text, /海外|出海|跨境|欧美|北美|欧洲|美国|英国|东南亚|印尼|泰国|日本|韩国|中东|拉美|澳洲/i);
    const domestic = has(text, /国内|小红书|抖音|公众号|微博|淘宝|天猫|京东|拼多多|视频号/);
    const community = has(text, /社区|社群|Reddit|Discord|Facebook群|种子用户|UGC|私域|用户运营|用户增长/i);
    const social = has(text, /社媒|Instagram|Facebook|TikTok|YouTube|内容运营|新媒体|账号运营/i);
    const kol = has(text, /KOL|KOC|达人|网红|Affiliate|带货|联盟/i);
    const seo = has(text, /SEO|独立站|EDM|Google Ads|Meta Ads|投放|SEM/i);
    const sales = has(text, /销售|BD|商务拓展|客户开发|渠道销售/i);
    const hardware = has(text, /硬件|消费电子|家电|厨电|机器人|咖啡|清洁|摄影|相机|储能|3C|DTC/i);
    let action = '可细看';
    let reason = '';
    if (/[*＊]/.test(name)) { action = '跳过'; reason = '姓名打码'; }
    else if (!overseas) { action = '跳过'; reason = '卡片无海外经历'; }
    else if (domestic && !has(text, /海外|出海|跨境/)) { action = '跳过'; reason = '国内运营为主'; }
    else if (!community && !social && kol) { action = '跳过'; reason = '偏达人BD/KOL，无官方社媒或社区'; }
    else if (!community && !social && seo) { action = '跳过'; reason = '偏SEO/独立站/投放，无社区运营'; }
    else if (!community && !social && sales) { action = '跳过'; reason = '偏销售/商务，无社媒社区'; }
    else if (community && social) { action = '优先细看'; reason = '卡片同时有社区/社媒信号'; }
    else if (community) { action = '细看'; reason = '有社区信号，需核实是否本人直接运营'; }
    else if (social) { action = '细看'; reason = '有官方社媒信号，需核实社区深度'; }
    else { action = '细看'; reason = '有海外经历，但核心动作需核实'; }
    return { i, name, action, reason, overseas, community, social, kol, seo, hardware, years: (text.match(/(\d+)年/) || [])[1] || '', text: text.slice(0, 140) };
  });
  const counts = rows.reduce((a, r) => { a[r.action] = (a[r.action] || 0) + 1; return a; }, {});
  return { cards: rows.length, counts, rows };
})()
