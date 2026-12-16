import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import net from 'node:net';
import { EventEmitter } from 'node:events';
import { connectEdge } from '../dsh/edge.mjs';

const page = { type: 'page', targetId: 'one', url: 'https://www.zhipin.com/web/chat/recommend?t=123' };

// No actual disk access, localhost request, or browser is necessary.
function stub(t) {
  const old = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = process.cwd();
  t.after(() => {
    if (old === undefined) delete process.env.LOCALAPPDATA;
    else process.env.LOCALAPPDATA = old;
  });
  const env = { sockets: [], calls: [], targets: [page], endpoint: '9222\r\n/devtools/browser/unit-test\r\n' };
  t.mock.method(fs, 'readFile', async () => env.endpoint);
  t.mock.method(net, 'connect', opts => {
    assert.deepEqual(opts, { host: '127.0.0.1', port: 9333 });
    const probe = Object.assign(new EventEmitter(), { setTimeout() {}, destroy() {} });
    queueMicrotask(() => env.occupied ? probe.emit('connect') : probe.emit('error', { code: 'ECONNREFUSED' }));
    return probe;
  });
  class MockSocket {
    constructor(url) {
      assert.equal(url, 'ws://127.0.0.1:9222/devtools/browser/unit-test');
      env.sockets.push(this);
      queueMicrotask(() => env.deny ? this.onerror() : this.onopen());
    }
    message(data) { this.onmessage({ data: JSON.stringify(data) }); }
    close() { this.closed = true; }
    send(data) {
      const call = JSON.parse(data);
      env.calls.push(call);
      const responses = {
        'Target.getTargets': { targetInfos: env.targets },
        'Target.attachToTarget': { sessionId: 'current' },
        'Page.enable': {},
        'Page.getFrameTree': { frameTree: { frame: { id: 'main', url: env.url || page.url } } },
        'Emulation.setFocusEmulationEnabled': {},
        'Runtime.evaluate': env.result ?? { result: { value: 'ok' } },
      };
      if (!env.wait) queueMicrotask(() => this.message({ id: call.id, result: responses[call.method] }));
    }
  }
  const original = globalThis.WebSocket;
  globalThis.WebSocket = MockSocket;
  t.after(() => { globalThis.WebSocket = original; });
  t.after(() => { for (const socket of env.sockets) socket.onclose(); });
  return env;
}

test('single attach to the correct page, evaluation by value, closing only the owned socket', async t => {
  const env = stub(t);
  env.targets.push({ type: 'iframe', url: page.url }, { ...page, url: 'https://www.zhipin.com/web/chat/index' });
  const edge = await connectEdge();
  assert.equal(edge.targetId, 'one');
  await assert.rejects(connectEdge(), /已有/);
  assert.equal(await edge.evaluate('example()'), 'ok');
  assert.deepEqual(env.calls.map(c => c.method), [
    'Target.getTargets', 'Target.attachToTarget', 'Page.enable', 'Page.getFrameTree',
    'Emulation.setFocusEmulationEnabled', 'Runtime.evaluate',
  ]);
  assert.deepEqual(env.calls[1].params, { targetId: 'one', flatten: true });
  assert.deepEqual(env.calls.at(-1).params, { expression: 'example()', awaitPromise: true, returnByValue: true });
  assert.ok(env.calls.slice(2).every(c => c.sessionId === 'current'));
  edge.close();
  edge.close();
  assert.equal(env.sockets.length, 1);
  assert.ok(env.sockets[0].closed);
  await assert.rejects(edge.evaluate('no'), /关闭/);
  assert.equal(env.calls.length, 6);
});

test('legacy bridge, invalid endpoint and failed handshake never trigger alternate routes', async t => {
  const env = stub(t);
  env.occupied = true;
  await assert.rejects(connectEdge(), /9333/);
  env.occupied = false;
  const valid = env.endpoint;
  for (const value of ['9222\n@outside', '99999\n/devtools/browser/a', '80\n/other']) {
    env.endpoint = value;
    await assert.rejects(connectEdge(), /格式/);
  }
  assert.equal(env.sockets.length, 0);
  env.endpoint = valid;
  env.deny = true;
  await assert.rejects(connectEdge(), /授权/);
  assert.equal(env.sockets.length, 1);
  assert.ok(env.sockets[0].closed);
});

test('no attach on ambiguous, unrelated or impostor targets', async t => {
  const env = stub(t);
  for (const targets of [[], [page, page], [{ ...page, url: 'https://www.zhipin.com.fake/web/chat/recommend' }],
    [{ ...page, url: 'https://www.zhipin.com/web/chat/recommend-other' }]]) {
    env.targets = targets;
    await assert.rejects(connectEdge(), /唯一/);
  }
  assert.ok(env.calls.every(c => c.method === 'Target.getTargets'));
  env.targets = [page];
  env.url = 'https://www.zhipin.com/verify';
  await assert.rejects(connectEdge(), /安全验证/);
  assert.ok(env.sockets.every(s => s.closed));
});

test('CDP events abort pending requests, never reconnect or retry after loss of page', async t => {
  const env = stub(t);
  const edge = await connectEdge();
  env.wait = true;
  const pending = edge.evaluate('first');
  await assert.rejects(edge.evaluate('second'), /一次/);
  env.sockets[0].message({ method: 'Inspector.detached', sessionId: 'current' });
  await assert.rejects(pending, /断开/);
  await assert.rejects(edge.evaluate('third'), /断开/);
  assert.equal(env.calls.filter(c => c.method === 'Runtime.evaluate').length, 1);
  assert.equal(env.sockets.length, 1);
});

test('resume frame load allowed, main document reload rejected and page exceptions surfaced', async t => {
  const env = stub(t);
  const edge = await connectEdge();
  const navigate = frame => env.sockets[0].message({ sessionId: 'current', method: 'Page.frameNavigated', params: { frame } });
  navigate({ id: 'resume', parentId: 'main' });
  env.result = { exceptionDetails: { exception: { description: '需安全验证\nstack' } } };
  await assert.rejects(edge.evaluate('check()'), { message: '需安全验证' });
  navigate({ id: 'main' });
  await assert.rejects(edge.evaluate('no'), /重载/);
});
