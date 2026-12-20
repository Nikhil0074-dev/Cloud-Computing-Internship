# Architecture

## Overview

```
Browser (HTML, CSS, vanilla JS)
      |  JSON over HTTPS, Bearer token
      v
Express app (src/app.js)
  security headers, compression, request id, access log, rate limits
      |
  routes/auth.js     routes/applications.js        <- HTTP only: parse, validate, call, respond
      |                       |
  validation.js  auth.js   repo.js  stats.js  csv.js  <- rules and data access, no HTTP
                              |
                           db.js (node:sqlite, migrations, transactions)
                              |
                         SQLite file (WAL mode)
```

## Layers and responsibilities

| Layer | Files | Rule |
|---|---|---|
| Presentation | `public/` | Draws data; never trusts itself for security |
| HTTP | `src/routes/` | Thin: validate, call the repository, return a status code |
| Domain rules | `validation.js`, `stats.js`, `csv.js`, `auth.js` | Pure functions, easy to unit test |
| Data access | `repo.js`, `db.js` | The only code that contains SQL |
| Infrastructure | `config.js`, `logger.js`, `server.js` | Environment, logging, start-up and shutdown |

`createApp()` receives its database, logger and clock as parameters. Tests pass an in-memory database and a fixed
date, so they are fast and repeatable (dependency injection).

## Data model

```
users(id, email UNIQUE, name, password_hash, created_at)
  1 --- * applications(id, user_id, company, role, location, job_type, source_url, status,
                       applied_on, deadline, salary_text, notes, fee_warning, created_at, updated_at)
              1 --- * status_history(id, application_id, status, changed_at)
```

- `CHECK` constraints enforce the allowed statuses and job types in the database itself, as a second safety net
- `ON DELETE CASCADE` removes history with its application
- Indexes: `(user_id, status)`, `(user_id, updated_at DESC)`, `(user_id, deadline)`, `(application_id)`
- Schema changes are **migrations** (`MIGRATIONS` array in `db.js`); `PRAGMA user_version` records how many have run

## Request flow: change a status

1. Browser sends `PUT /api/applications/12` with `{"status":"Interview"}` and the token
2. Rate limiter, then `requireAuth` verifies the token (HS256 only) and sets `req.user`
3. The `:id` parameter must be a positive integer, otherwise 404
4. `validateApplication(body, {partial:true})` checks only the fields sent
5. `repo.updateApplication(userId, id, changes)` runs in one transaction: update the row, add a history row
6. The response is the updated application; a log line records method, path, status, duration and user id

## Security design

| Threat | Defence |
|---|---|
| Stolen database | Passwords stored as salted scrypt hashes, never in plain text |
| Password guessing | scrypt is slow by design; login rate limit; identical error and equal work for unknown e-mails |
| Token forgery | HS256 only (blocks the "alg none" trick), secret required in production, expiry |
| SQL injection | Every query uses bound parameters; the sort column comes from a fixed whitelist; LIKE wildcards are escaped |
| Seeing other users' data | Every query includes `user_id`; another user's id returns 404 (tested) |
| XSS | Front end builds the page with `textContent`; strict Content-Security-Policy; links limited to http(s) |
| CSV injection | Formula-looking cells are prefixed with an apostrophe |
| Abuse | Rate limits, 20 KB body limit, input length limits |
| Information leaks | Generic 500 message; stack traces only in the log; `X-Powered-By` removed |
| Container | Runs as the unprivileged `node` user |

## Key design decisions

| Decision | Reason | Trade-off |
|---|---|---|
| SQLite via `node:sqlite` | Zero setup, one file to back up, transactions and indexes like a server database | One writer at a time; move to PostgreSQL for many simultaneous users |
| No front-end framework | No build step, tiny download, easy to read | More manual DOM code than React or Angular |
| Repository layer | SQL in one place; routes stay simple | One more file to maintain |
| Token in `sessionStorage` | Simple, no cookies to protect against CSRF | Cleared when the tab closes; an XSS bug could read it (mitigated by CSP and `textContent`) |
| Stats as a pure function | Testable without a database | Counts are queried, rates computed in JavaScript |
| Indexes only where measured | Benchmark showed which ones pay off | See `MAINTENANCE.md` for the findings |
