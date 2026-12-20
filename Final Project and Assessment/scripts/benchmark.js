'use strict';
// Measures the effect of the database indexes on realistic data volumes.
// Usage: npm run benchmark   (loads 30,000 applications across 3 users, then times the main queries)
const { openDb } = require('../src/db');
const { createRepo } = require('../src/repo');

const db = openDb(':memory:');
const insertUser = db.prepare("INSERT INTO users (email,name,password_hash) VALUES (?,?,'x')");
const ids = [1, 2, 3].map((n) => Number(insertUser.run(`u${n}@x.co`, `U${n}`).lastInsertRowid));

const STATUSES = ['Saved', 'Applied', 'Test', 'Interview', 'Offer', 'Rejected'];
const ins = db.prepare(`INSERT INTO applications (user_id,company,role,location,job_type,status,deadline,created_at,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?)`);
const N = 30000;
db.exec('BEGIN');
for (let i = 0; i < N; i++) {
  const t = new Date(Date.UTC(2026, 0, 1) + i * 600000).toISOString();
  const d = new Date(Date.UTC(2026, 11, 1) + (i % 90) * 86400000).toISOString().slice(0, 10);
  ins.run(ids[i % 3], `Company ${i % 700}`, `Role ${i % 40}`, ['Nashik', 'Pune', 'Mumbai', 'Remote'][i % 4],
    i % 5 === 0 ? 'Internship' : 'Full-time', STATUSES[i % 6], d, t, t);
}
db.exec('COMMIT');

const repo = createRepo(db);
const uid = ids[0];
const time = (label, fn, runs = 200) => {
  fn(); // warm up
  const t0 = performance.now();
  for (let i = 0; i < runs; i++) fn();
  const ms = (performance.now() - t0) / runs;
  return { label, ms };
};
const queries = [
  ['Dashboard stats (counts + deadlines)', () => repo.stats(uid, '2026-12-19')],
  ['List page 1, newest first', () => repo.listApplications(uid, { page: 1, pageSize: 10, sort: 'updated', order: 'desc', q: '' })],
  ['List filtered by status', () => repo.listApplications(uid, { status: 'Interview', page: 1, pageSize: 10, sort: 'updated', order: 'desc', q: '' })],
  ['List sorted by deadline', () => repo.listApplications(uid, { page: 1, pageSize: 10, sort: 'deadline', order: 'asc', q: '' })],
  ['Search text "Company 12"', () => repo.listApplications(uid, { page: 1, pageSize: 10, sort: 'updated', order: 'desc', q: 'Company 12' })],
];

console.log(`Rows: ${N} applications (${N / 3} for the benchmark user)\n`);
const withIdx = queries.map(([l, f]) => time(l, f));
db.exec('DROP INDEX idx_app_user_status; DROP INDEX idx_app_user_updated; DROP INDEX idx_app_user_deadline;');
const without = queries.map(([l, f]) => time(l, f));

console.log('Query'.padEnd(40) + 'No index'.padStart(12) + 'With index'.padStart(14) + 'Speed-up'.padStart(11));
withIdx.forEach((w, i) => {
  const o = without[i];
  console.log(w.label.padEnd(40) + `${o.ms.toFixed(2)} ms`.padStart(12) + `${w.ms.toFixed(2)} ms`.padStart(14) + `${(o.ms / w.ms).toFixed(1)}x`.padStart(11));
});

// Show the query plan so the reason for the speed-up is visible
db.exec('CREATE INDEX idx_app_user_status ON applications(user_id, status); CREATE INDEX idx_app_user_updated ON applications(user_id, updated_at DESC); CREATE INDEX idx_app_user_deadline ON applications(user_id, deadline);');
const plan = db.prepare("EXPLAIN QUERY PLAN SELECT * FROM applications WHERE user_id = 1 AND status = 'Interview' ORDER BY updated_at DESC LIMIT 10").all();
console.log('\nQuery plan (status filter) with indexes:');
plan.forEach((p) => console.log('  ' + p.detail));
