const base = 'http://127.0.0.1:9333';
const r = await fetch(base + '/eval', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({
    expression: `(async () => {
      const f = [...document.querySelectorAll('iframe[src*="c-resume"]')].pop();
      if (!f) return { found: false, timeOrigin: performance.timeOrigin };
      const w = f.contentWindow;
      const c = w.document?.querySelector('canvas');
      const out = {
        found: true,
        timeOrigin: performance.timeOrigin,
        frameVisibility: w.document?.visibilityState,
        canvas: c ? { w: c.width, h: c.height, data: c.toDataURL().length } : null,
        marker: !!w.__bossCopyExactInstalled,
        hasRead: typeof w.__dshBossCopyRead === 'function'
      };
      if (out.hasRead) {
        try { out.read = await w.__dshBossCopyRead(2500); } catch (e) { out.readError = String(e); }
      }
      return out;
    })()`,
    awaitPromise: true,
  }),
});
const data = await r.json();
console.log(JSON.stringify(data, null, 2));
