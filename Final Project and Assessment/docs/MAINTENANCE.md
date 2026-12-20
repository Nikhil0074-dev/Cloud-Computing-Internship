# Maintenance and extension guide

## Run in production
1. Install Node.js 22.13+ (or use the Dockerfile)
2. Set `NODE_ENV=production` and a long random `JWT_SECRET` (`openssl rand -hex 32`). The server refuses to start without it
3. Put nginx or a platform load balancer in front for HTTPS
4. Mount a persistent folder for `DB_FILE`

## Health and logs
- `GET /health` (process up), `GET /ready` (database answers), `GET /version`
- Logs are one JSON object per line: `time, level, msg, requestId, method, path, status, durationMs, userId`
- Find a user's failed request: `grep '"status":500' app.log`, then follow its `requestId`
- Start-up problems log `"msg":"startup failed"` and the process exits

## Backup and restore
The whole database is one file (plus `-wal` and `-shm` files while running).
```bash
sqlite3 data/careertrack.db ".backup 'backups/careertrack-$(date +%F).db'"   # safe while the app runs
# restore: stop the app, copy the backup over data/careertrack.db, start the app
```
Run the backup daily from cron and copy it off the machine.

## Upgrading
- Pull the new code, run `npm ci`, `npm test`, restart. Migrations run automatically at start-up
- Take a backup first; roll back by restoring the backup and the previous version

## Keeping dependencies safe
Run `npm run audit:prod` regularly (the project had 0 known vulnerabilities at release) and update with `npm update`, then re-run the tests.

## How to extend it

**Add a field to applications** (for example "contact person")
1. Append a migration to `MIGRATIONS` in `src/db.js`: `ALTER TABLE applications ADD COLUMN contact TEXT NOT NULL DEFAULT '';` (never edit earlier migrations)
2. Add the field to `toApp`, the insert and update statements in `src/repo.js`
3. Add validation in `src/validation.js` and document it in `docs/API.md`
4. Add the input in `public/index.html` and the field mapping in `public/app.js`
5. Add tests, run `npm test`

**Add a new status**: change `STATUSES` in `src/constants.js`, add a migration that rebuilds the `CHECK` constraint, add a bar colour in `styles.css`, update `stats.js` if it affects the rates.

**Add a new endpoint**: create the function in the repository, add the route in `routes/applications.js` (it is already protected), test it for success, bad input, no token and another user's data.

**Move to PostgreSQL**: only `db.js` and `repo.js` talk to the database. Replace them with a PostgreSQL client and keep the same repository function names; routes and tests stay the same.

## Performance notes (from `npm run benchmark`, 30,000 rows)
- Indexes on `(user_id, status)` and `(user_id, updated_at)` made the list and filtered-list queries about 14 times faster
- The deadline index helped the deadline sort only slightly, and the text search cannot use an index (`LIKE '%text%'`), so it stays a scan. That is still a few milliseconds at this size. If tables grow far larger, use SQLite FTS5 full-text search
- Timings vary from run to run; treat the speed-ups as approximate

## Troubleshooting
| Symptom | Likely cause | Fix |
|---|---|---|
| Will not start, "JWT_SECRET must be set" | Production without a secret | Set `JWT_SECRET` |
| "database is locked" | Two processes use one file | Run one instance per database file |
| Everyone signed out after restart | No fixed `JWT_SECRET` in development | Set `JWT_SECRET` |
| 429 responses | Rate limit | Wait, or raise the limits in `app.js` if traffic is legitimate |
| `ERR_UNKNOWN_BUILTIN_MODULE: node:sqlite` | Node older than 22.13 | Upgrade Node |
