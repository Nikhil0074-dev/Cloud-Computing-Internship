'use strict';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { validateRegister, validateApplication, parseListQuery, isRealDate, isHttpUrl } = require('../src/validation');
const { hashPassword, verifyPassword, signToken } = require('../src/auth');
const { computeStats } = require('../src/stats');
const { toCsv, safeCell } = require('../src/csv');
const { createLogger } = require('../src/logger');
const { openDb, MIGRATIONS } = require('../src/db');

describe('validation: dates and URLs', () => {
  test('accepts real dates, rejects impossible ones', () => {
    assert.equal(isRealDate('2026-12-19'), true);
    assert.equal(isRealDate('2028-02-29'), true); // leap year
    assert.equal(isRealDate('2026-02-31'), false);
    assert.equal(isRealDate('19-12-2026'), false);
    assert.equal(isRealDate(20261219), false);
  });
  test('accepts only http(s) URLs', () => {
    assert.equal(isHttpUrl('https://example.com/jobs/1'), true);
    assert.equal(isHttpUrl('javascript:alert(1)'), false);
    assert.equal(isHttpUrl('ftp://example.com'), false);
    assert.equal(isHttpUrl('not a url'), false);
  });
});

describe('validation: registration', () => {
  test('valid input is normalised (e-mail lower-cased, names trimmed)', () => {
    const { errors, value } = validateRegister({ name: '  Asha ', email: 'Asha@Example.COM', password: 'longenough' });
    assert.deepEqual(errors, {});
    assert.equal(value.email, 'asha@example.com');
    assert.equal(value.name, 'Asha');
  });
  test('reports every problem at once', () => {
    const { errors } = validateRegister({ name: '', email: 'nope', password: 'short' });
    assert.ok(errors.name && errors.email && errors.password);
  });
  test('rejects oversized and non-string passwords', () => {
    assert.ok(validateRegister({ name: 'a', email: 'a@b.co', password: 'x'.repeat(129) }).errors.password);
    assert.ok(validateRegister({ name: 'a', email: 'a@b.co', password: 12345678 }).errors.password);
  });
});

describe('validation: application', () => {
  test('applies defaults', () => {
    const { errors, value } = validateApplication({ company: 'Acme', role: 'QA' });
    assert.deepEqual(errors, {});
    assert.equal(value.status, 'Saved');
    assert.equal(value.jobType, 'Full-time');
    assert.equal(value.feeWarning, false);
    assert.equal(value.deadline, null);
  });
  test('requires company and role', () => {
    const { errors } = validateApplication({});
    assert.ok(errors.company && errors.role);
  });
  test('rejects bad enum, date, URL and boolean values', () => {
    const { errors } = validateApplication({ company: 'A', role: 'B', status: 'Hired', jobType: 'Gig', deadline: '2026-13-01', sourceUrl: 'javascript:x', feeWarning: 'yes' });
    for (const k of ['status', 'jobType', 'deadline', 'sourceUrl', 'feeWarning']) assert.ok(errors[k], `${k} should be rejected`);
  });
  test('partial mode validates only the fields that were sent', () => {
    const { errors, value } = validateApplication({ status: 'Applied' }, { partial: true });
    assert.deepEqual(errors, {});
    assert.deepEqual(value, { status: 'Applied' });
  });
  test('length limits are enforced', () => {
    assert.ok(validateApplication({ company: 'x'.repeat(101), role: 'r' }).errors.company);
    assert.ok(validateApplication({ company: 'c', role: 'r', notes: 'n'.repeat(2001) }).errors.notes);
  });
});

describe('validation: list query', () => {
  test('defaults and clamping', () => {
    const { value } = parseListQuery({});
    assert.equal(value.page, 1); assert.equal(value.pageSize, 10); assert.equal(value.sort, 'updated'); assert.equal(value.order, 'desc');
    assert.equal(parseListQuery({ pageSize: '5000' }).value.pageSize, 100);
    assert.equal(parseListQuery({ page: '-4' }).value.page, 1);
  });
  test('unknown sort column falls back to the default (no SQL from user input)', () => {
    assert.equal(parseListQuery({ sort: 'id; DROP TABLE users' }).value.sort, 'updated');
  });
  test('unknown status filter is an error', () => {
    assert.ok(parseListQuery({ status: 'Bogus' }).errors.status);
  });
});

describe('auth helpers', () => {
  test('password hash verifies and is salted', () => {
    const a = hashPassword('secret-pass'); const b = hashPassword('secret-pass');
    assert.notEqual(a, b);
    assert.equal(verifyPassword('secret-pass', a), true);
    assert.equal(verifyPassword('wrong', a), false);
    assert.equal(verifyPassword('x', 'garbage'), false);
  });
  test('token carries the user id and is rejected with the wrong secret', () => {
    const token = signToken({ id: 7, email: 'a@b.co' }, 's1');
    assert.equal(jwt.verify(token, 's1').sub, '7');
    assert.throws(() => jwt.verify(token, 's2'));
  });
});

describe('dashboard statistics', () => {
  test('empty data gives zeros, not NaN', () => {
    const s = computeStats({});
    assert.equal(s.total, 0); assert.equal(s.responseRate, 0); assert.equal(s.offerRate, 0);
  });
  test('rates are computed from applied applications only', () => {
    const s = computeStats({ Saved: 5, Applied: 6, Test: 1, Interview: 2, Offer: 1, Rejected: 0 });
    assert.equal(s.total, 15); assert.equal(s.applied, 10);
    assert.equal(s.responseRate, 40); // 4 of 10 responded
    assert.equal(s.offerRate, 10);
  });
});

describe('CSV export safety', () => {
  test('quotes commas, quotes and newlines', () => {
    assert.equal(safeCell('a,b'), '"a,b"');
    assert.equal(safeCell('say "hi"'), '"say ""hi"""');
    assert.equal(safeCell('line1\nline2'), '"line1\nline2"');
  });
  test('neutralises spreadsheet formulas', () => {
    for (const evil of ['=1+1', '+SUM(A1)', '-2+3', '@cmd']) assert.ok(safeCell(evil).startsWith("'"), evil);
    assert.equal(safeCell(null), '');
  });
  test('builds header and rows with CRLF line ends', () => {
    const out = toCsv([{ a: 1, b: 'x' }], [{ header: 'A', key: 'a' }, { header: 'B', key: 'b' }]);
    assert.equal(out, 'A,B\r\n1,x\r\n');
  });
});

describe('logger and database migrations', () => {
  test('logger honours the level and writes JSON', () => {
    const lines = [];
    const log = createLogger('warn', (l) => lines.push(l));
    log.info('hidden'); log.warn('shown', { a: 1 });
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).msg, 'shown');
  });
  test('migrations run once and set user_version', () => {
    const db = openDb(':memory:');
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRATIONS.length);
    const idx = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'").all();
    assert.equal(idx.length, 4);
  });
  test('database enforces constraints even if the app were bypassed', () => {
    const db = openDb(':memory:');
    db.prepare("INSERT INTO users (email,name,password_hash) VALUES ('a@b.co','A','x')").run();
    assert.throws(() => db.prepare("INSERT INTO applications (user_id,company,role,status,created_at,updated_at) VALUES (1,'c','r','Hired','t','t')").run());
    assert.throws(() => db.prepare("INSERT INTO users (email,name,password_hash) VALUES ('a@b.co','B','y')").run()); // duplicate
  });
});
