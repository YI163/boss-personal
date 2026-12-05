(() => {
  const f = [...document.querySelectorAll('iframe')].find(x => (x.src || '').includes('/web/frame/recommend'));
  const d = f && f.contentDocument;
  const cards = d ? [...d.querySelectorAll('.candidate-card-wrap')] : [];
  return {
    topUrl: location.href,
    topVisibility: document.visibilityState,
    topHasFocus: document.hasFocus(),
    timeOrigin: performance.timeOrigin,
    frameFound: !!f,
    frameSrc: f ? f.src : null,
    frameBodyLen: d && d.body ? d.body.innerText.length : null,
    frameText: d && d.body ? d.body.innerText.slice(0, 300) : null,
    cards: cards.length,
    names: cards.slice(0, 5).map(c => (c.querySelector('.name')?.innerText || '').trim()),
    resumeFrames: [...document.querySelectorAll('iframe[src*="c-resume"]')].map(x => x.src)
  };
})()
