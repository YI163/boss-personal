import net from 'node:net';

// Local single-instance IPC. No listener on a network port, no user-supplied scripts.
export async function listen(endpoint, init) {
  let run, failure, close, stopping = false;
  const server = net.createServer(socket => {
    let raw = '';
    let received = false;
    socket.setEncoding('utf8');
    socket.setTimeout(120000, () => socket.destroy());
    socket.on('error', () => socket.destroy());
    socket.on('data', async part => {
      if (received) return;
      raw += part;
      if (raw.length > 131072) return socket.destroy();
      if (!raw.includes('\n')) return;
      received = true;
      const reply = result => socket.end(JSON.stringify(result));
      try {
        const request = JSON.parse(raw);
        if (request.action === 'stop') {
          stopping = true;
          close?.();
          server.close();
          return reply({ ok: true, result: { phase: 'STOPPED' } });
        }
        if (stopping || failure) throw new Error(failure || '连接已结束');
        if (!run) return reply({ ok: true, result: { phase: 'CONNECTING' } });
        reply({ ok: true, result: await run(request) });
      } catch (err) {
        reply({ ok: false, error: err.message });
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', err => reject(err.code === 'EADDRINUSE' ? new Error('已有常驻进程，请读 status') : err));
    server.listen(endpoint, resolve);
  });
  try {
    ({ run, close } = await init());
    if (stopping) close();
  } catch (err) {
    failure = err.message;
    if (server.listening) server.close();
    throw err;
  }
  return server;
}

export function send(endpoint, request) {
  return new Promise((resolve, reject) => {
    const conn = net.connect(endpoint);
    let raw = '';
    conn.setTimeout(120000, () => conn.destroy(new Error('等待超时，先查 status，不可重复提交')));
    conn.setEncoding('utf8');
    conn.on('connect', () => conn.write(JSON.stringify(request) + '\n'));
    conn.on('data', chunk => { raw += chunk; });
    conn.on('error', err => reject(['ENOENT','ECONNREFUSED'].includes(err.code) ?
      new Error('常驻进程未连接') : err));
    conn.on('end', () => {
      try {
        const result = JSON.parse(raw);
        if (!result.ok) throw new Error(result.error);
        resolve(result.result);
      } catch (err) { reject(err); }
    });
  });
}
