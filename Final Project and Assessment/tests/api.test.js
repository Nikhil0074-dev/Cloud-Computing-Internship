'use strict';
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { startApp, sample } = require('./helpers');

let t;
before(async () => { t = await startApp(); });
after(() => t.close());

describe('operational endpoints and security headers', () => {
  test('health, ready and version respond', async () => {
    assert.equal((await t.anon('GET', '/health')).data.status, 'ok');
    assert.equal((await t.anon('GET', '/ready')).data.status, 'ready');
    assert.equal((await t.anon('GET', '/version')).data.name, 'careertrack');
  });
  test('security headers present, X-Powered-By hidden', async () => {
    const { headers } = await t.anon('GET', '/health');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.match(headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(headers.get('x-powered-by'), null);
    assert.ok(headers.get('x-request-id'));
  });
  test('front end is served', async () => {
    const r = await fetch(t.base + '/');
    assert.equal(r.status, 200);
    assert.match(await r.text(), /CareerTrack/);
  });
  test('unknown routes return JSON 404; bad JSON returns 400', async () => {
    // Anonymous callers get 401 for any protected path (the API does not reveal which routes exist);
    // signed-in users get a JSON 404 for an unknown route.
    assert.equal((await t.anon('GET', '/api/nope')).status, 401);
    assert.equal((await (await t.register()).api('GET', '/api/nope')).status, 404);
    const r = await fetch(t.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{oops' });
    assert.equal(r.status, 400);
  });
});

describe('registration and login', () => {
  test('register returns a token and never the password hash', async () => {
    const r = await t.anon('POST', '/api/auth/register', { name: 'Asha', email: 'asha@example.com', password: 'password123' });
    assert.equal(r.status, 201);
    assert.ok(r.data.token);
    assert.equal(JSON.stringify(r.data).includes('scrypt'), false);
  });
  test('duplicate e-mail (any letter case) is a 409', async () => {
    await t.anon('POST', '/api/auth/register', { name: 'Dup', email: 'dup@example.com', password: 'password123' });
    const r = await t.anon('POST', '/api/auth/register', { name: 'Dup', email: 'DUP@example.com', password: 'password123' });
    assert.equal(r.status, 409);
  });
  test('invalid registration returns field errors', async () => {
    const r = await t.anon('POST', '/api/auth/register', { name: '', email: 'bad', password: '1' });
    assert.equal(r.status, 400);
    assert.ok(r.data.details.email && r.data.details.password);
  });
  test('login works with correct password only, with one generic error message', async () => {
    await t.anon('POST', '/api/auth/register', { name: 'Login', email: 'login@example.com', password: 'password123' });
    assert.equal((await t.anon('POST', '/api/auth/login', { email: 'login@example.com', password: 'password123' })).status, 200);
    const wrong = await t.anon('POST', '/api/auth/login', { email: 'login@example.com', password: 'nope-nope' });
    const unknown = await t.anon('POST', '/api/auth/login', { email: 'ghost@example.com', password: 'password123' });
    assert.equal(wrong.status, 401); assert.equal(unknown.status, 401);
    assert.equal(wrong.data.error, unknown.data.error); // does not reveal which e-mails exist
  });
  test('/me needs a valid token', async () => {
    const u = await t.register();
    assert.equal((await u.api('GET', '/api/auth/me')).data.user.email, u.email);
    assert.equal((await t.anon('GET', '/api/auth/me')).status, 401);
  });
});

describe('authentication on protected routes', () => {
  test('no token, garbage token, expired token and wrongly signed token are all rejected', async () => {
    assert.equal((await t.anon('GET', '/api/applications')).status, 401);
    assert.equal((await t.call('garbage')('GET', '/api/applications')).status, 401);
    const expired = jwt.sign({ sub: '1', email: 'x@y.co' }, 'test-secret', { expiresIn: -10 });
    assert.equal((await t.call(expired)('GET', '/api/applications')).status, 401);
    const forged = jwt.sign({ sub: '1', email: 'x@y.co' }, 'other-secret');
    assert.equal((await t.call(forged)('GET', '/api/applications')).status, 401);
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"sub":"1"}').toString('base64url')}.`;
    assert.equal((await t.call(none)('GET', '/api/applications')).status, 401); // "alg none" attack
  });
});

describe('application CRUD and history', () => {
  test('full lifecycle: create, read, update, history, delete', async () => {
    const u = await t.register();
    const created = await u.api('POST', '/api/applications', sample({ sourceUrl: 'https://example.com/job', deadline: '2026-12-30' }));
    assert.equal(created.status, 201);
    const id = created.data.id;
    assert.equal(created.data.status, 'Saved');

    const upd = await u.api('PUT', `/api/applications/${id}`, { status: 'Applied', appliedOn: '2026-12-19' });
    assert.equal(upd.data.status, 'Applied');
    assert.equal(upd.data.company, 'Acme Software'); // untouched fields stay
    await u.api('PUT', `/api/applications/${id}`, { status: 'Interview' });
    await u.api('PUT', `/api/applications/${id}`, { notes: 'no status change' });

    const got = await u.api('GET', `/api/applications/${id}`);
    assert.deepEqual(got.data.history.map((h) => h.status), ['Saved', 'Applied', 'Interview']);

    assert.equal((await u.api('DELETE', `/api/applications/${id}`)).status, 204);
    assert.equal((await u.api('GET', `/api/applications/${id}`)).status, 404);
    assert.equal((await u.api('DELETE', `/api/applications/${id}`)).status, 404);
  });
  test('delete cascades to status history', async () => {
    const u = await t.register();
    const { data } = await u.api('POST', '/api/applications', sample());
    await u.api('DELETE', `/api/applications/${data.id}`);
    const left = t.db.prepare('SELECT COUNT(*) AS n FROM status_history WHERE application_id = ?').get(data.id).n;
    assert.equal(left, 0);
  });
  test('validation errors return 400 with details; nothing is saved', async () => {
    const u = await t.register();
    const r = await u.api('POST', '/api/applications', { company: '', role: 'x', status: 'Hired', deadline: '2026-02-31' });
    assert.equal(r.status, 400);
    assert.ok(r.data.details.company && r.data.details.status && r.data.details.deadline);
    assert.equal((await u.api('GET', '/api/applications')).data.total, 0);
  });
  test('update validates too, and bad ids are simply 404', async () => {
    const u = await t.register();
    const { data } = await u.api('POST', '/api/applications', sample());
    assert.equal((await u.api('PUT', `/api/applications/${data.id}`, { status: 'Hired' })).status, 400);
    for (const bad of ['abc', '0', '-1', '1.5', "1;DROP TABLE users"]) {
      assert.equal((await u.api('GET', `/api/applications/${encodeURIComponent(bad)}`)).status, 404, bad);
    }
  });
  test('script text is stored as data and returned as data (escaping is the front end\'s job)', async () => {
    const u = await t.register();
    const { data } = await u.api('POST', '/api/applications', sample({ company: '<script>alert(1)</script>' }));
    assert.equal(data.company, '<script>alert(1)</script>');
  });
});

describe('data isolation between users', () => {
  test('user B cannot read, change, delete, list or count user A\'s applications', async () => {
    const a = await t.register(); const b = await t.register();
    const { data } = await a.api('POST', '/api/applications', sample({ company: 'Secret Corp' }));
    assert.equal((await b.api('GET', `/api/applications/${data.id}`)).status, 404);
    assert.equal((await b.api('PUT', `/api/applications/${data.id}`, { status: 'Offer' })).status, 404);
    assert.equal((await b.api('DELETE', `/api/applications/${data.id}`)).status, 404);
    assert.equal((await b.api('GET', '/api/applications')).data.total, 0);
    assert.equal((await b.api('GET', '/api/stats')).data.total, 0);
    assert.equal((await b.api('GET', '/api/applications/export.csv')).data.includes('Secret Corp'), false);
    assert.equal((await a.api('GET', `/api/applications/${data.id}`)).data.status, 'Saved'); // untouched
  });
});

describe('list: filter, search, sort, pagination', () => {
  let u;
  before(async () => {
    u = await t.register();
    const rows = [
      sample({ company: 'Alpha Tech', role: 'QA Intern', jobType: 'Internship', status: 'Applied', deadline: '2026-12-25' }),
      sample({ company: 'beta soft', role: 'Python Developer', status: 'Saved', deadline: '2026-12-22' }),
      sample({ company: 'Gamma Labs', role: 'Data Analyst', status: 'Interview', location: 'Pune' }),
      sample({ company: '100% Real Co', role: 'Tester', status: 'Saved' }),
      sample({ company: 'Delta_Works', role: 'Java Developer', status: 'Rejected' }),
    ];
    for (const r of rows) await u.api('POST', '/api/applications', r);
  });
  test('filter by status and by job type', async () => {
    assert.equal((await u.api('GET', '/api/applications?status=Saved')).data.total, 2);
    assert.equal((await u.api('GET', '/api/applications?jobType=Internship')).data.total, 1);
    assert.equal((await u.api('GET', '/api/applications?status=Nope')).status, 400);
  });
  test('search is case-insensitive across company, role and location', async () => {
    assert.equal((await u.api('GET', '/api/applications?q=BETA')).data.total, 1);
    assert.equal((await u.api('GET', '/api/applications?q=developer')).data.total, 2);
    assert.equal((await u.api('GET', '/api/applications?q=pune')).data.total, 1);
  });
  test('LIKE wildcards in the search text are matched literally', async () => {
    assert.equal((await u.api('GET', '/api/applications?q=' + encodeURIComponent('100%'))).data.total, 1);
    assert.equal((await u.api('GET', '/api/applications?q=' + encodeURIComponent('%'))).data.total, 1);
    assert.equal((await u.api('GET', '/api/applications?q=' + encodeURIComponent('_'))).data.total, 1);
  });
  test('sort by company (case-insensitive) in both directions', async () => {
    const asc = (await u.api('GET', '/api/applications?sort=company&order=asc')).data.items.map((i) => i.company);
    assert.deepEqual(asc, ['100% Real Co', 'Alpha Tech', 'beta soft', 'Delta_Works', 'Gamma Labs']);
    const desc = (await u.api('GET', '/api/applications?sort=company&order=desc')).data.items.map((i) => i.company);
    assert.deepEqual(desc, [...asc].reverse());
  });
  test('sorting by deadline puts missing deadlines last', async () => {
    const items = (await u.api('GET', '/api/applications?sort=deadline&order=asc')).data.items;
    assert.deepEqual(items.slice(0, 2).map((i) => i.deadline), ['2026-12-22', '2026-12-25']);
    assert.equal(items[4].deadline, null);
  });
  test('pagination returns the right slice and totals', async () => {
    const p1 = (await u.api('GET', '/api/applications?pageSize=2&page=1&sort=company&order=asc')).data;
    const p3 = (await u.api('GET', '/api/applications?pageSize=2&page=3&sort=company&order=asc')).data;
    assert.equal(p1.total, 5); assert.equal(p1.pages, 3); assert.equal(p1.items.length, 2);
    assert.equal(p3.items.length, 1);
    assert.equal((await u.api('GET', '/api/applications?page=99')).data.items.length, 0);
  });
  test('a hostile sort value cannot reach the SQL', async () => {
    const r = await u.api('GET', '/api/applications?sort=' + encodeURIComponent('company; DROP TABLE applications--'));
    assert.equal(r.status, 200);
    assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM applications').get().n >= 5, true);
  });
});

describe('dashboard statistics', () => {
  test('counts, rates, deadlines, overdue and fee warnings', async () => {
    const u = await t.register();
    const mk = (o) => u.api('POST', '/api/applications', sample(o));
    await mk({ status: 'Saved', deadline: '2026-12-20' });               // due tomorrow
    await mk({ status: 'Saved', deadline: '2026-12-10', feeWarning: true }); // overdue
    await mk({ status: 'Saved', deadline: '2027-03-01' });               // too far away
    await mk({ status: 'Applied' });
    await mk({ status: 'Interview' });
    await mk({ status: 'Offer' });
    await mk({ status: 'Rejected', feeWarning: true });
    const s = (await u.api('GET', '/api/stats')).data;
    assert.equal(s.total, 7); assert.equal(s.applied, 4);
    assert.equal(s.byStatus.Saved, 3);
    assert.equal(s.responseRate, 75); // Interview, Offer, Rejected of 4 applied
    assert.equal(s.offerRate, 25);
    assert.deepEqual(s.upcomingDeadlines.map((d) => d.deadline), ['2026-12-20']);
    assert.equal(s.overdueDeadlines, 1);
    assert.equal(s.feeWarnings, 2);
  });
});

describe('CSV export', () => {
  test('downloads as CSV and neutralises formulas', async () => {
    const u = await t.register();
    await u.api('POST', '/api/applications', sample({ company: '=HYPERLINK("http://evil")', notes: 'has, comma' }));
    const r = await u.api('GET', '/api/applications/export.csv');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/csv/);
    assert.match(r.headers.get('content-disposition'), /attachment/);
    assert.ok(r.data.startsWith('Company,Role,'));
    assert.ok(r.data.includes("'=HYPERLINK"));
    assert.ok(r.data.includes('"has, comma"'));
  });
});

describe('abuse protection', () => {
  test('login attempts are rate limited', async () => {
    const limited = await startApp({ authLimit: 3 });
    const codes = [];
    for (let i = 0; i < 5; i++) codes.push((await limited.anon('POST', '/api/auth/login', { email: 'a@b.co', password: 'password123' })).status);
    limited.close();
    assert.deepEqual(codes, [401, 401, 401, 429, 429]);
  });
  test('oversized request bodies are rejected', async () => {
    const u = await t.register();
    const r = await u.api('POST', '/api/applications', sample({ notes: 'x'.repeat(30000) }));
    assert.equal(r.status, 413);
  });
});
