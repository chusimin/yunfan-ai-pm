import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once } from 'node:events';
import { completion, connectTimeout } from '../src/harness.mjs';

const config = { model: 'fixture', base: 'http://127.0.0.1:1234/v1' };
const failure = (code) => new TypeError('fetch failed', { cause: { code } });
const timeout = () => failure('UND_ERR_CONNECT_TIMEOUT');
test('路由、执行和工具后续请求在同一服务上复用一条连接', async (t) => {
  const connections = new Set();
  const server = http.createServer(async (req, res) => {
    for await (const chunk of req) void chunk;
    connections.add(req.socket);
    res.end(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port + '/v1';
  for (const maxTokens of [350, 2800, 2800]) {
    const response = await completion({ ...config, base }, [], [], AbortSignal.timeout(3000), { maxTokens });
    assert.equal(response.content, 'ok');
  }
  assert.equal(connections.size, 1);
});
test('只对连接超时重连一次，保留同一请求和取消信号', async (t) => {
  const requests = [];
  let retried = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push([url, init]);
    throw timeout();
  });
  const signal = AbortSignal.timeout(3000);
  await assert.rejects(completion(config, [], [], signal, { onReconnect: () => retried++ }), connectTimeout);
  assert.equal(retried, 1);
  assert.equal(requests.length, 2);
  assert.equal(requests[0][1].signal, signal);
  assert.equal(requests[0][1].redirect, 'error');
  assert.deepEqual(requests[1], requests[0]);
});
test('用户停止后不重发、不覆盖取消状态', async (t) => {
  const c = new AbortController();
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    c.abort();
    throw timeout();
  });
  await assert.rejects(completion(config, [], [], c.signal), { name: 'AbortError' });
  assert.equal(fetch.mock.callCount(), 1);
});
test('响应等待超时、断流、凭证错误和服务报错均不重发', async (t) => {
  let code;
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (typeof code === 'number') return new Response('', { status: code });
    throw failure(code);
  });
  for (code of [
    'UND_ERR_HEADERS_TIMEOUT',
    'UND_ERR_BODY_TIMEOUT',
    'ECONNRESET',
    'UND_ERR_SOCKET',
    401,
    429,
    503,
  ]) {
    const start = fetch.mock.callCount();
    await assert.rejects(completion(config, [], []));
    assert.equal(fetch.mock.callCount(), start + 1);
  }
});
