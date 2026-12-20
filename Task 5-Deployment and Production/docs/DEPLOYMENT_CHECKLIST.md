# Deployment Checklist

## Before the release
- [ ] `npm test` passes (11/11) and `npm run audit:prod` reports no high or critical issues
- [ ] No secrets in the repository (`.env` is git-ignored; only `.env.example` is committed)
- [ ] Version tag chosen (e.g. `1.1.0`); release notes written
- [ ] Previous version is recorded in `.deploy/production.current` (needed for rollback)
- [ ] Latest production backup exists in `backups/`

## Staging
- [ ] `scripts/deploy.sh staging <tag>` finished with "SUCCESS"
- [ ] Smoke test: all checks PASS
- [ ] Manual check of the front end at port 8081: add, tick, delete a task
- [ ] Logs reviewed: no `error` lines apart from expected ones
- [ ] Load test run: no non-200 responses, p95 within target (< 100 ms)

## Production
- [ ] Approval given (GitHub environment protection rule)
- [ ] `scripts/deploy.sh production <tag>` finished with "SUCCESS"
- [ ] `/version` shows the new tag and `production`
- [ ] First 15 minutes: watch `docker logs -f taskflow-production` and `/metrics` (5xx count stays 0)

## If something is wrong
- [ ] `scripts/rollback.sh production`
- [ ] Confirm `/version` shows the previous tag; confirm data is intact
- [ ] Write a short incident note (see RUNBOOK.md)
