const base = 'http://127.0.0.1:9333';
const r = await fetch(base + '/events');
const data = await r.json();
const events = Array.isArray(data) ? data : (data.events || []);
const hits = events.filter(e => JSON.stringify(e).includes('geek/info') || JSON.stringify(e).includes('c-resume') || JSON.stringify(e).includes('resume')).slice(-20);
console.log(JSON.stringify({ count: events.length, hits }, null, 2).slice(0, 8000));
