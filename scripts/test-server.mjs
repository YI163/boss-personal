import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve('test-site');
const port = Number(process.env.PORT || 9340);

const server = http.createServer((req, res) => {
  const rel = req.url === '/' ? '/neutral.html' : req.url.split('?')[0];
  const file = path.resolve(root, '.' + rel);
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403); res.end('forbidden'); return;
  }
  try {
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'content-type': rel.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/plain' });
    res.end(body);
  } catch {
    res.writeHead(404); res.end('not found');
  }
});
server.listen(port, '127.0.0.1', () => console.log(`test server http://127.0.0.1:${port}`));
