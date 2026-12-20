'use strict';
// Creates a demo account with realistic sample data (fictional companies).
// Usage: npm run seed      (then sign in as demo@careertrack.local / demo-password-1)
const { openDb } = require('../src/db');
const { createRepo } = require('../src/repo');
const { hashPassword } = require('../src/auth');
const config = require('../src/config');

const db = openDb(process.env.SEED_DB || config.dbFile);
const repo = createRepo(db);
if (repo.findUserByEmail('demo@careertrack.local')) { console.log('Demo user already exists.'); process.exit(0); }
const user = repo.createUser({ name: 'Demo Fresher', email: 'demo@careertrack.local', passwordHash: hashPassword('demo-password-1') });

const day = (n) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const rows = [
  ['Northwind Software', 'Junior Software Tester', 'Nashik', 'Full-time', 'Saved', null, day(5), '3.2 LPA', 'https://example.com/northwind/jobs/101'],
  ['Contoso Systems', 'Python Developer Intern', 'Nashik', 'Internship', 'Applied', day(-4), null, '15,000 / month', 'https://example.com/contoso/careers/22'],
  ['Fabrikam Labs', 'Data Analyst Trainee', 'Pune', 'Full-time', 'Test', day(-9), null, '3.6 LPA', 'https://example.com/fabrikam/apply/7'],
  ['Adventure Works IT', 'QA Engineer', 'Nashik', 'Full-time', 'Interview', day(-15), null, '4 LPA', 'https://example.com/adventure/jobs/55'],
  ['Tailspin Cloud', 'Cloud Support Associate', 'Mumbai', 'Full-time', 'Offer', day(-30), null, '4.5 LPA', 'https://example.com/tailspin/careers/9'],
  ['Wingtip Web', 'Web Developer Intern', 'Remote', 'Internship', 'Rejected', day(-21), null, '10,000 / month', 'https://example.com/wingtip/jobs/3'],
  ['Litware Consulting', 'Java Developer', 'Nashik', 'Full-time', 'Saved', null, day(-2), '3 LPA', 'https://example.com/litware/jobs/88'],
  ['QuickHire Services', 'Data Entry to Developer', 'Remote', 'Full-time', 'Saved', null, day(9), '', ''],
];
for (const [company, role, location, jobType, status, appliedOn, deadline, salaryText, sourceUrl] of rows) {
  repo.createApplication(user.id, { company, role, location, jobType, status, appliedOn, deadline, salaryText, sourceUrl,
    notes: '', feeWarning: company === 'QuickHire Services' });
}
console.log(`Seeded ${rows.length} applications for demo@careertrack.local (password: demo-password-1)`);
