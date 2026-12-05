const base = process.env.CDP_BRIDGE_URL || 'http://127.0.0.1:9333';
for (let i = 1; i <= 10; i++) {
  const r = await fetch(base + '/cdp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'Page.removeScriptToEvaluateOnNewDocument', params: { identifier: String(i) } }),
  });
  const data = await r.json();
  console.log(i, JSON.stringify(data.result));
}
