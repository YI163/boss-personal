const base = 'http://127.0.0.1:9333';
async function ev(expression) {
  const r = await fetch(base + '/eval', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expression, awaitPromise: true }),
  });
  const d = await r.json();
  if (d.error) throw new Error(d.error);
  return d.value;
}
const info = await ev(`(async () => {
  const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
  if (!f) return { found: false };
  const w = f.contentWindow;
  const d = f.contentDocument;
  const scrollables = [];
  const collect = (root, label) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.scrollHeight > el.clientHeight + 20 && el.clientHeight > 100) {
        scrollables.push({ label, tag: el.tagName, cls: String(el.className).slice(0, 80), sh: el.scrollHeight, ch: el.clientHeight, st: el.scrollTop });
      }
    }
  };
  collect(document, 'parent');
  if (d) collect(d, 'frame');
  const frameScroller = d && (d.scrollingElement || d.documentElement);
  const before = d && d.body ? d.body.innerText.length : 0;
  for (const el of scrollables) {
    const root = el.label === 'parent' ? document : d;
    const target = [...root.querySelectorAll('*')].find(x => x.tagName === el.tag && String(x.className).slice(0, 80) === el.cls);
    if (target) {
      target.scrollTop = target.scrollHeight;
      target.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
  }
  if (frameScroller) frameScroller.scrollTop = frameScroller.scrollHeight;
  await new Promise(r => setTimeout(r, 1200));
  let read = null;
  if (typeof w.__dshBossCopyRead === 'function') {
    read = await w.__dshBossCopyRead(2500);
  }
  return {
    found: true,
    timeOrigin: performance.timeOrigin,
    frameVisibility: w.document?.visibilityState,
    scrollables,
    before,
    read,
  };
})()`);
console.log(JSON.stringify(info, null, 2));
