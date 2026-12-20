'use strict';
const { createApp } = require('../src/app');
const { openDb } = require('../src/db');

const silent = { debug() {}, info() {}, warn() {}, error() {} };

async function startApp(opts = {}) {
  const db = openDb(':memory:');
  const app = createApp({ db, logger: silent, jwtSecret: 'test-secret', authLimit: 1000, apiLimit: 10000, today: () => '2026-12-19', ...opts });
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const call = (token) => async (method, url, body) => {
    const res = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const type = res.headers.get('content-type') || '';
    const data = res.status === 204 ? null : type.includes('json') ? await res.json() : await res.text();
    return { status: res.status, data, headers: res.headers };
  };

  async function register(name = 'Test User', email = `u${Math.random().toString(36).slice(2)}@example.com`) {
    const r = await call()('POST', '/api/auth/register', { name, email, password: 'password123' });
    return { token: r.data.token, user: r.data.user, email, api: call(r.data.token) };
  }

  return { base, db, anon: call(), call, register, close: () => { server.close(); db.close(); } };
}

const sample = (over = {}) => ({ company: 'Acme Software', role: 'Junior Tester', location: 'Nashik', jobType: 'Full-time', ...over });

module.exports = { startApp, sample };
