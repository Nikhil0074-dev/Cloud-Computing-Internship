# Runbook: reading logs and fixing problems

## Where to look
| What | Command |
|---|---|
| Live application logs | `docker logs -f taskflow-production` |
| Last 100 lines | `docker logs --tail 100 taskflow-production` |
| Only errors | `docker logs taskflow-production 2>&1 \| grep '"level":"error"'` |
| One request across the logs | `docker logs taskflow-production 2>&1 \| grep <requestId>` |
| Container health | `docker ps` (STATUS shows `healthy` / `unhealthy`) |
| CPU and memory | `docker stats taskflow-production` |
| Metrics | `curl localhost:8080/metrics` |
| Reverse proxy | `/var/log/nginx/taskflow.access.log`, `taskflow.error.log` |

Every log line is JSON: `time`, `level`, `msg`, and for requests `requestId`, `method`, `path`, `status`, `durationMs`, `ip`.
The `requestId` is also returned to the client as the `X-Request-Id` header, so a user report can be traced to one line.

## Symptoms and fixes
| Symptom | Likely cause | Fix |
|---|---|---|
| Container restarting | Startup failure (see `"msg":"startup failed"`), e.g. bad `DATA_DIR` | Fix the setting, or `scripts/rollback.sh production` |
| `/ready` returns 503 | Data volume not writable / disk full | `df -h`; free space; check volume permissions |
| Many `429` responses | Client above `RATE_LIMIT_MAX` per minute | Check `ip` in logs; raise the limit only if traffic is legitimate |
| Rising `5xx` in `/metrics` | Application bug in the new release | Roll back first, investigate second |
| High latency (p95 up) | CPU limit reached, noisy neighbour | `docker stats`; raise `cpus` / `mem_limit` in the compose file |
| Data missing after rollback | Wrong volume mounted | `docker volume ls`; restore from `backups/` |

## Restore a backup
```bash
docker compose -f docker-compose.production.yml down
docker run --rm -v taskflow-production_production_data:/data -v "$PWD/backups":/backup alpine \
  sh -c "rm -rf /data/* && tar xzf /backup/<backup-file>.tar.gz -C /data"
IMAGE_TAG=$(cat .deploy/production.current) docker compose -f docker-compose.production.yml up -d
```

## Alert thresholds (suggested)
- `/health` fails 3 times in a row: page the owner
- 5xx responses above 1 % of requests for 5 minutes
- p95 latency above 500 ms for 10 minutes
- Disk usage above 80 %
