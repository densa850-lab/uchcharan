import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { handleMessage, VERSION } from '../server.js';
import { createHttpHandler, readKey, countChars } from '../http.js';

const call = (name, args, id = 1) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

test('stdio: initialize and tools/list', () => {
  const init = handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.serverInfo.version, VERSION);
  const list = handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['normalize_for_tts', 'normalize_batch', 'detect_language']);
});

test('stdio: normalize works offline with no key', () => {
  const r = handleMessage(call('normalize_for_tts', { text: 'आपका OTP 4821 है', lang: 'hi' }));
  assert.equal(r.result.isError, undefined);
  assert.match(r.result.content[0].text, /ओ टी पी/);
});

test('readKey and countChars', () => {
  assert.equal(readKey({ headers: { authorization: 'Bearer abc' }, url: '/mcp' }), 'abc');
  assert.equal(readKey({ headers: { 'x-api-key': 'xyz' }, url: '/mcp' }), 'xyz');
  assert.equal(readKey({ headers: {}, url: '/mcp?key=q1' }), 'q1');
  assert.equal(readKey({ headers: {}, url: '/mcp' }), '');
  assert.equal(countChars('normalize_batch', { items: ['ab', 'cde'] }), 5);
  assert.equal(countChars('normalize_for_tts', { text: 'abcd' }), 4);
});

async function withServer(opts, fn) {
  const usage = [];
  const handler = createHttpHandler({
    validateKey: async (k) => (k === 'good' ? { ok: true, plan: 'starter' } : k === 'empty' ? { ok: false, message: 'Quota used up' } : { ok: false }),
    recordUsage: async (k, u) => usage.push({ k, ...u }),
    ...opts,
  });
  const srv = createServer(handler);
  await new Promise((r) => srv.listen(0, r));
  const base = `http://127.0.0.1:${srv.address().port}/mcp`;
  try {
    await fn(base, usage);
  } finally {
    srv.close();
  }
}

const post = (url, body, headers = {}) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

test('http: tools/list works without a key', () =>
  withServer({}, async (url) => {
    const r = await post(url, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
    assert.equal(r.status, 200);
    const j = await r.json();
    assert.equal(j.result.tools.length, 3);
  }));

test('http: tools/call without a key returns a helpful tool error', () =>
  withServer({}, async (url, usage) => {
    const j = await (await post(url, call('normalize_for_tts', { text: '₹500' }))).json();
    assert.equal(j.result.isError, true);
    assert.match(j.result.content[0].text, /uchcharan\.dev/);
    assert.equal(usage.length, 0);
  }));

test('http: bad key and used-up key are refused', () =>
  withServer({}, async (url, usage) => {
    const bad = await (await post(url, call('normalize_for_tts', { text: '₹500' }), { authorization: 'Bearer nope' })).json();
    assert.equal(bad.result.isError, true);
    const empty = await (await post(url, call('normalize_for_tts', { text: '₹500' }), { authorization: 'Bearer empty' })).json();
    assert.equal(empty.result.content[0].text, 'Quota used up');
    assert.equal(usage.length, 0);
  }));

test('http: good key converts text and records usage', () =>
  withServer({}, async (url, usage) => {
    const j = await (await post(url, call('normalize_for_tts', { text: '₹2,500 भरें', lang: 'hi' }), { authorization: 'Bearer good' })).json();
    assert.equal(j.result.isError, undefined);
    assert.match(j.result.content[0].text, /दो हज़ार पाँच सौ रुपये/);
    assert.deepEqual(usage, [{ k: 'good', tool: 'normalize_for_tts', chars: 11, plan: 'starter' }]);
  }));

test('http: key in the URL works too', () =>
  withServer({}, async (url) => {
    const j = await (await post(`${url}?key=good`, call('detect_language', { text: 'तुमचा OTP आहे' }))).json();
    assert.equal(j.result.content[0].text, 'mr');
  }));

test('http: notifications get 202, GET gets 405, bad JSON gets 400', () =>
  withServer({}, async (url) => {
    assert.equal((await post(url, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
    assert.equal((await fetch(url)).status, 405);
    assert.equal((await post(url, '{oops')).status, 400);
  }));

test('http: a tool error from bad input does not record usage', () =>
  withServer({}, async (url, usage) => {
    const j = await (await post(url, call('normalize_for_tts', {}), { authorization: 'Bearer good' })).json();
    assert.equal(j.result.isError, true);
    assert.equal(usage.length, 0);
  }));

test('http: validateKey gets the request, and a pre-parsed body works', async () => {
  let seen;
  const h = createHttpHandler({ validateKey: (k, req) => { seen = req.headers['x-forwarded-for']; return { ok: true }; } });
  const out = {};
  const res = { writeHead: (s, hd) => { out.status = s; }, end: (b) => { out.body = b; } };
  const req = { method: 'POST', url: '/mcp', headers: { authorization: 'Bearer k', 'x-forwarded-for': '1.2.3.4' }, body: call('detect_language', { text: 'hello there' }) };
  await h(req, res);
  assert.equal(seen, '1.2.3.4');
  assert.equal(JSON.parse(out.body).result.content[0].text, 'en');
  const bad = { method: 'POST', url: '/mcp', headers: {}, get body() { throw new Error('Invalid JSON'); } };
  await h(bad, res);
  assert.equal(out.status, 400);
});

test('http: origin allow-list and body limit', () =>
  withServer({ allowedOrigins: ['https://claude.ai'], maxBodyBytes: 200 }, async (url) => {
    assert.equal((await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await post(url, { jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://claude.ai' })).status, 200);
    assert.equal((await post(url, call('normalize_for_tts', { text: 'x'.repeat(500) }))).status, 413);
  }));
