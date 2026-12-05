// Open a candidate by recommend-page card index and toggle "已收藏" -> "收藏".
// Usage: node scripts/unfav-index.mjs <index>
const index = Number(process.argv[2]);
if (!Number.isInteger(index) || index < 0) {
  console.error('usage: node scripts/unfav-index.mjs <index>');
  process.exit(2);
}

async function bridge(path, body) {
  const r = await fetch('http://127.0.0.1:9333' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (j.error) throw new Error(j.error);
  return j;
}
async function ev(expression) {
  const j = await bridge('/eval', { expression });
  if (j.error) throw new Error(j.error);
  return j.value;
}

const state0 = await ev(`(() => ({origin: performance.timeOrigin, popups: document.querySelectorAll('.boss-popup__wrapper').length}))()`);
const clicked = await ev(`(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  const cards = d ? [...d.querySelectorAll('.candidate-card-wrap')] : [];
  const c = cards[${index}];
  if (!c) return {clicked:false, count:cards.length};
  const name = (c.querySelector('.name')?.innerText || '').trim().replace(/\\s+/g, ' ');
  (c.querySelector('.row.name-wrap') || c).click();
  return {clicked:true, count:cards.length, name};
})()`);
console.log('open', JSON.stringify(clicked));
await new Promise(r => setTimeout(r, 2500));

const before = await ev(`(() => {
  const p = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => x.getBoundingClientRect().width > 50).pop();
  if (!p) return {found:false, reason:'no-popup'};
  const el = [...p.querySelectorAll('.like-icon-and-text')].find(e => /^(收藏|已收藏)$/.test((e.innerText || '').trim()));
  return {found:!!el, text: el ? (el.innerText || '').trim().replace(/\\s+/g,' ') : ''};
})()`);
console.log('before', JSON.stringify(before));

if (before.found && before.text.includes('已收藏')) {
  const click = await ev(`(() => {
    const p = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => x.getBoundingClientRect().width > 50).pop();
    const el = p && [...p.querySelectorAll('.like-icon-and-text')].find(e => /^已收藏$/.test((e.innerText || '').trim()));
    if (!el) return {clicked:false};
    el.click();
    return {clicked:true};
  })()`);
  console.log('click', JSON.stringify(click));
  await new Promise(r => setTimeout(r, 1200));
  const after = await ev(`(() => {
    const p = [...document.querySelectorAll('.boss-popup__wrapper')].filter(x => x.getBoundingClientRect().width > 50).pop();
    const el = p && [...p.querySelectorAll('.like-icon-and-text')].find(e => /^(收藏|已收藏)$/.test((e.innerText || '').trim()));
    return {text: el ? (el.innerText || '').trim().replace(/\\s+/g,' ') : '', origin: performance.timeOrigin};
  })()`);
  console.log('after', JSON.stringify(after), 'originSame', after.origin === state0.origin);
} else {
  console.log('skip: not currently favorited');
}
