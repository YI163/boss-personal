const base = 'http://127.0.0.1:9333';
async function req(path, body) {
  const r = await fetch(base + path, body === undefined ? undefined : {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  return await r.json();
}
console.log('status', JSON.stringify(await req('/status')));
console.log('focus', JSON.stringify(await req('/cdp', {
  method: 'Emulation.setFocusEmulationEnabled',
  params: { enabled: true },
})));
const r = await req('/eval', {
  expression: `JSON.stringify({
    visibility: document.visibilityState,
    hidden: document.hidden,
    hasFocus: document.hasFocus(),
    cards: document.querySelectorAll('.candidate-card-wrap').length,
    resumes: document.querySelectorAll('iframe[src*=c-resume]').length,
    timeOrigin: performance.timeOrigin
  })`,
});
console.log('eval', JSON.stringify(r));
