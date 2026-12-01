import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handleMessage } from '../server.js';

const call = (name, args) => handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }).result;

test('initialize and list tools', () => {
  const init = handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } });
  assert.equal(init.result.serverInfo.name, 'uchcharan');
  assert.ok(init.result.capabilities.tools);
  const list = handleMessage({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
  assert.deepEqual(list.result.tools.map((t) => t.name), ['normalize_for_tts', 'normalize_batch', 'detect_language']);
  assert.equal(handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
});

test('normalize_for_tts with auto language', () => {
  assert.equal(call('normalize_for_tts', { text: 'आपका OTP 4821 है, ₹500 भरें' }).content[0].text, 'आपका ओ टी पी चार आठ दो एक है, पाँच सौ रुपये भरें');
  assert.equal(call('normalize_for_tts', { text: 'तुमचा OTP 4821 आहे' }).structuredContent.lang, 'mr');
  assert.equal(call('normalize_for_tts', { text: 'Pay ₹1,25,000 today', lang: 'en' }).content[0].text, 'Pay one lakh twenty five thousand rupees today');
});

test('explain lists changes', () => {
  const r = call('normalize_for_tts', { text: '₹500', lang: 'hi', explain: true });
  assert.match(r.content[0].text, /Changes:\n- ₹500 → पाँच सौ रुपये/);
  assert.equal(r.structuredContent.changes.length, 1);
});

test('batch and detect', () => {
  assert.deepEqual(call('normalize_batch', { items: ['₹500', 'PIN 411001'], lang: 'hi' }).structuredContent.items, ['पाँच सौ रुपये', 'पिन चार एक एक शून्य शून्य एक']);
  assert.equal(call('detect_language', { text: 'Your order is ready' }).content[0].text, 'en');
});

test('bad input is a tool error, unknown method is a protocol error', () => {
  assert.equal(call('normalize_for_tts', {}).isError, true);
  assert.equal(call('normalize_for_tts', { text: 'x', lang: 'ta' }).isError, true);
  assert.equal(call('nope', {}).isError, true);
  assert.equal(handleMessage({ jsonrpc: '2.0', id: 9, method: 'foo/bar' }).error.code, -32601);
});

test('works end to end over stdio', async () => {
  const bin = fileURLToPath(new URL('../bin.js', import.meta.url));
  const p = spawn(process.execPath, [bin], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = [];
  p.stdout.setEncoding('utf8');
  let buf = '';
  const done = new Promise((resolve) => p.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) { lines.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); }
    if (lines.length >= 2) resolve();
  }));
  p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} })}\n`);
  p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  p.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'normalize_for_tts', arguments: { text: 'PNR 4521879630', lang: 'hi' } } })}\n`);
  await done;
  p.stdin.end();
  assert.equal(lines[0].id, 1);
  assert.equal(lines[1].result.content[0].text, 'पी एन आर चार पाँच दो एक आठ सात नौ छह तीन शून्य');
});
