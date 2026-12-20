# Task 5 - Deployment and Production

TaskFlow is a small task-manager web app (Node.js + Express REST API with a plain HTML/JS front end)
used to demonstrate a complete, professional release process: production preparation, a production
environment, a CI/CD pipeline, staging, final testing, production deployment, monitoring and rollback.

## What is in this repository

| Path | Purpose |
|---|---|
| `src/` | Application: config, structured logger, metrics, file-backed store, Express app, server with graceful shutdown |
| `public/` | Front end (no inline scripts or styles, so a strict Content-Security-Policy works) |
| `tests/` | 11 automated tests (`npm test`) |
| `Dockerfile` | Multi-stage, non-root image with a built-in health check |
| `docker-compose.staging.yml` / `docker-compose.production.yml` | The two environments (ports 8081 / 8080) |
| `nginx/taskflow.conf` | Reverse proxy with HTTPS (certbot) and a locked-down `/metrics` |
| `.github/workflows/ci-cd.yml` | Pipeline: test, build, deploy staging, approve, deploy production |
| `scripts/deploy.sh` | Deploy with smoke test and automatic rollback |
| `scripts/rollback.sh` | Manual rollback to the previous version |
| `scripts/smoke-test.sh` | Post-deploy verification (11 checks) |
| `scripts/backup.sh` | Data backup with 7-copy retention |
| `scripts/loadtest.js` | Dependency-free load test |
| `scripts/local-drill.sh` | Docker-free rehearsal of the whole release and rollback process |
| `docs/` | Deployment checklist and incident runbook |

## Quick start

```bash
npm ci
npm test                       # 11 tests
npm start                      # http://localhost:3000
```

## Deploy (Docker host)

```bash
cp .env.example .env
scripts/deploy.sh staging 1.0.0        # build, start, smoke test, auto-rollback on failure
scripts/deploy.sh production 1.0.0     # same, plus a data backup first
scripts/rollback.sh production         # go back to the previous version
```

Docker is not required for a rehearsal: `scripts/local-drill.sh` runs the same flow with plain processes.

## Operational endpoints

| Endpoint | Meaning |
|---|---|
| `GET /health` | Liveness: the process is up |
| `GET /ready` | Readiness: the data directory is writable (returns 503 otherwise) |
| `GET /version` | Version, environment, Node version, start time |
| `GET /metrics` | Prometheus-format request counters, latency histogram, memory, uptime |

## Configuration

All settings are environment variables; see `.env.example`.
