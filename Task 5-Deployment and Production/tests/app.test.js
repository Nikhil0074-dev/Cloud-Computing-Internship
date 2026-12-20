'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/app');

const silent = { debug() {}, info() {}, warn() {}, error() {} };
let server, base, dir;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'taskflow-'));
  const app = createApp({ dataDir: dir, logger: silent, rateLimitMax: 1000, appEnv: 'test', version: '9.9.9' });
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const json = (method, url, body) =>
  fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

test('GET /health returns ok', async () => {
  const res = await fetch(base + '/health');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'ok');
});

test('GET /ready confirms the data directory is writable', async () => {
  const res = await fetch(base + '/ready');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).status, 'ready');
});

test('GET /version reports version and environment', async () => {
  const body = await (await fetch(base + '/version')).json();
  assert.equal(body.version, '9.9.9');
  assert.equal(body.environment, 'test');
});

test('security headers are present and x-powered-by is hidden', async () => {
  const res = await fetch(base + '/health');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(res.headers.get('content-security-policy').includes("default-src 'self'"));
  assert.equal(res.headers.get('x-powered-by'), null);
  assert.ok(res.headers.get('x-request-id'));
});

test('task lifecycle: create, list, update, delete', async () => {
  const created = await json('POST', '/api/tasks', { title: '  Write report  ' });
  assert.equal(created.status, 201);
  const task = await created.json();
  assert.equal(task.title, 'Write report');
  assert.equal(task.done, false);

  const list = await (await fetch(base + '/api/tasks')).json();
  assert.ok(list.some((t) => t.id === task.id));

  const updated = await (await json('PUT', `/api/tasks/${task.id}`, { done: true })).json();
  assert.equal(updated.done, true);

  assert.equal((await json('DELETE', `/api/tasks/${task.id}`)).status, 204);
  assert.equal((await json('DELETE', `/api/tasks/${task.id}`)).status, 404);
});

test('validation rejects empty, missing and oversized titles', async () => {
  assert.equal((await json('POST', '/api/tasks', { title: '   ' })).status, 400);
  assert.equal((await json('POST', '/api/tasks', {})).status, 400);
  assert.equal((await json('POST', '/api/tasks', { title: 'x'.repeat(121) })).status, 400);
});

test('malformed JSON returns 400, not a stack trace', async () => {
  const res = await fetch(base + '/api/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
  assert.equal(res.status, 400);
  assert.equal((await res.json()).error, 'invalid JSON body');
});

test('unknown routes return a JSON 404', async () => {
  const res = await fetch(base + '/nope');
  assert.equal(res.status, 404);
  assert.equal((await res.json()).error, 'not found');
});

test('data survives an application restart (persistence)', async () => {
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'taskflow-persist-'));
  const first = createApp({ dataDir: dir2, logger: silent });
  const s1 = await new Promise((r) => { const s = first.listen(0, () => r(s)); });
  await fetch(`http://127.0.0.1:${s1.address().port}/api/tasks`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'persisted' }) });
  s1.close();
  const second = createApp({ dataDir: dir2, logger: silent });
  const s2 = await new Promise((r) => { const s = second.listen(0, () => r(s)); });
  const tasks = await (await fetch(`http://127.0.0.1:${s2.address().port}/api/tasks`)).json();
  s2.close();
  fs.rmSync(dir2, { recursive: true, force: true });
  assert.equal(tasks[0].title, 'persisted');
});

test('/metrics exposes Prometheus counters', async () => {
  await fetch(base + '/health');
  const text = await (await fetch(base + '/metrics')).text();
  assert.match(text, /http_requests_total\{method="GET",route="\/health",status="200"\}/);
  assert.match(text, /app_info\{version="9\.9\.9",environment="test"\} 1/);
});

test('rate limiter returns 429 after the limit is exceeded', async () => {
  const dir3 = fs.mkdtempSync(path.join(os.tmpdir(), 'taskflow-rl-'));
  const app = createApp({ dataDir: dir3, logger: silent, rateLimitMax: 3 });
  const s = await new Promise((r) => { const x = app.listen(0, () => r(x)); });
  const url = `http://127.0.0.1:${s.address().port}/api/tasks`;
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await fetch(url)).status);
  s.close();
  fs.rmSync(dir3, { recursive: true, force: true });
  assert.deepEqual(codes, [200, 200, 200, 429, 429]);
});
