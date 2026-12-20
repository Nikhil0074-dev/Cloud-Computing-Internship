# CareerTrack

CareerTrack is a web application that helps freshers track every job and internship application in one place:
where they applied, what stage each application is at, which deadlines are coming up, and which listings look
suspicious (for example, ones that ask for an application fee).

It is the capstone project of the internship and brings together every skill from the programme: requirements
and planning, clean architecture and design principles, a REST API with a database, security, automated testing,
performance optimisation, documentation, and a production-ready deployment (Docker and CI).

## Features

- Create an account and sign in (passwords hashed with scrypt, sessions use signed tokens)
- Add, edit, delete and view applications (company, role, location, type, salary, links, notes, dates)
- Six-stage pipeline: Saved, Applied, Test, Interview, Offer, Rejected, with a timeline of every change
- Dashboard: totals, response rate, offer rate, a pipeline chart, deadlines in the next 14 days, overdue listings
- Search, filter by status and type, sort, and paginate
- Fee-warning flag for listings that ask candidates to pay
- Export all applications to CSV (safe to open in Excel or Google Sheets)
- Works on phones, supports dark mode, keyboard accessible

## Quick start

Requires **Node.js 22.13 or newer** (it uses the SQLite module built into Node, so no database server is needed).

```bash
npm install
npm test            # 50 automated tests
npm run seed        # optional: demo account with sample data
npm start           # http://localhost:3000
```

Demo login after seeding: `demo@careertrack.local` / `demo-password-1`

## Scripts

| Command | What it does |
|---|---|
| `npm start` | Run the server |
| `npm run dev` | Run with automatic restart on file changes |
| `npm test` | Run all unit and API tests |
| `npm run coverage` | Tests plus a code-coverage report |
| `npm run seed` | Create the demo account and sample applications |
| `npm run benchmark` | Time the main queries on 30,000 rows, with and without indexes |
| `npm run audit:prod` | Check production dependencies for known vulnerabilities |

## Configuration

Set environment variables (see `.env.example`):

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 3000 | HTTP port |
| `DB_FILE` | `data/careertrack.db` | SQLite database file |
| `JWT_SECRET` | random in development | **Required in production.** Long random string used to sign tokens |
| `TOKEN_TTL` | 8h | How long a sign-in lasts |
| `LOG_LEVEL` | info | debug, info, warn or error |
| `NODE_ENV` | development | Set to `production` when deployed |

## Run with Docker

```bash
docker build -t careertrack .
docker run -d -p 3000:3000 -e JWT_SECRET="$(openssl rand -hex 32)" -v careertrack-data:/data careertrack
```

## Documentation

| File | Contents |
|---|---|
| `docs/SPECIFICATION.md` | Goals, users, requirements, technical choices, timeline, resources |
| `docs/ARCHITECTURE.md` | Layers, data model, request flow, security design, design decisions |
| `docs/API.md` | Every endpoint with examples and error codes |
| `docs/USER_GUIDE.md` | How to use the application |
| `docs/MAINTENANCE.md` | How to run, back up, upgrade, troubleshoot and extend the project |

## Project layout

```
src/            server code (config, db, repo, validation, auth, routes)
public/         browser front end (HTML, CSS, JavaScript; no build step)
tests/          unit tests and API tests
scripts/        seed data and benchmark
docs/           documentation
```


