(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  if (!d) return { ok: false, reason: 'recommend iframe missing' };
  const cards = [...d.querySelectorAll('.candidate-card-wrap')];
  const MED = /医疗|医学|医药|医械|器械|生物|超声|影像|临床|脑机|神经|康复|手术|诊断|B超|彩超|介入|内窥镜|内镜|放疗|消融|监护/;
  const PM = /项目经理|项目管理/;
  const out = [];
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    const text = (c.innerText || '').replace(/\s+/g, ' ').trim();
    const name = (c.querySelector('.name')?.innerText || '').trim().replace(/\s+/g, ' ');
    if (!name || /[*＊]/.test(name)) continue;
    if (!PM.test(text) || !MED.test(text)) continue;
    const hits = [...text.matchAll(new RegExp(MED.source, 'g'))].map(m => text.slice(Math.max(0, m.index - 25), m.index + 35));
    out.push({ index: i, name, text: text.slice(0, 700), hits: hits.slice(0, 3) });
  }
  return { ok: true, cards: cards.length, matches: out };
})()
