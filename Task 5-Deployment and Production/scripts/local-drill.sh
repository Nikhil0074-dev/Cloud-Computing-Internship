#!/usr/bin/env bash
# Docker-free rehearsal of the whole release process on one machine.
# It starts staging (:8081) and production (:8080) as separate processes using exactly the
# environment variables from the docker-compose files, then walks through:
#   deploy 1.0.0 -> promote 1.1.0 via staging -> bad release 1.2.0 -> automatic rollback -> manual rollback
# Usage: scripts/local-drill.sh
set -uo pipefail
cd "$(dirname "$0")/.."

RUN=".local"; LOGS="$RUN/logs"
rm -rf "$RUN"; mkdir -p "$LOGS" "$RUN/staging-data" "$RUN/production-data"
declare -A PORT=( [staging]=8081 [production]=8080 )
declare -A CUR PREV
step() { echo; echo "=== $* ==="; }

start_env() { # env version [data-dir-override]
  local env="$1" ver="$2" data="${3:-$PWD/$RUN/$1-data}" level=info max=100
  [ "$env" = staging ] && { level=debug; max=300; }
  NODE_ENV=production APP_ENV="$env" PORT="${PORT[$env]}" DATA_DIR="$data" LOG_LEVEL="$level" \
    RATE_LIMIT_MAX="$max" APP_VERSION="$ver" nohup node src/server.js >> "$LOGS/$env.log" 2>&1 &
  echo $! > "$RUN/$env.pid"
}
stop_env() { # graceful SIGTERM, like `docker stop`
  [ -f "$RUN/$1.pid" ] && kill -TERM "$(cat "$RUN/$1.pid")" 2>/dev/null
  for i in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$(cat "$RUN/$1.pid" 2>/dev/null)" 2>/dev/null || break; sleep 0.3; done
  rm -f "$RUN/$1.pid"
}
wait_healthy() { for i in $(seq 1 15); do curl -fs "http://localhost:${PORT[$1]}/health" >/dev/null 2>&1 && return 0; sleep 0.5; done; return 1; }

deploy() { # env version [data-dir-override]
  local env="$1" ver="$2" data="${3:-}"
  echo "[deploy] $ver -> $env (currently: ${CUR[$env]:-nothing})"
  stop_env "$env"; start_env "$env" "$ver" ${data:+"$data"}
  wait_healthy "$env"
  if scripts/smoke-test.sh "http://localhost:${PORT[$env]}" "$env" "$ver"; then
    PREV[$env]="${CUR[$env]:-}"; CUR[$env]="$ver"; echo "[deploy] SUCCESS: $ver live on $env"; return 0
  fi
  echo "[deploy] smoke test FAILED for $ver"
  if [ -n "${CUR[$env]:-}" ]; then
    echo "[deploy] automatic rollback to ${CUR[$env]}"
    stop_env "$env"; start_env "$env" "${CUR[$env]}"; wait_healthy "$env"
    scripts/smoke-test.sh "http://localhost:${PORT[$env]}" "$env" "${CUR[$env]}" && echo "[deploy] rollback complete: ${CUR[$env]} restored"
  fi
  return 1
}

step "1. Initial release 1.0.0 to staging, then production"
deploy staging 1.0.0; deploy production 1.0.0
curl -s -X POST localhost:8080/api/tasks -H 'Content-Type: application/json' -d '{"title":"customer data that must survive deploys"}' >/dev/null

step "2. Release 1.1.0: staging first, then promote to production"
deploy staging 1.1.0 && deploy production 1.1.0
echo "[check] production data after upgrade:"; curl -s localhost:8080/api/tasks | jq -c '.[] | {title}'

step "3. Bad release 1.2.0 (DATA_DIR points at a file, not a folder) goes to staging and must be caught"
deploy staging 1.2.0 /etc/hostname/data
echo "[check] staging is back on: $(curl -s localhost:8081/version | jq -r .version)"

step "4. Manual rollback drill on production: 1.1.0 -> 1.0.0"
echo "[rollback] production ${CUR[production]} -> ${PREV[production]}"
stop_env production; start_env production "${PREV[production]}"; wait_healthy production
scripts/smoke-test.sh http://localhost:8080 production "${PREV[production]}"
echo "[check] production data after rollback:"; curl -s localhost:8080/api/tasks | jq -c '.[] | {title}'

step "5. Graceful shutdown"
stop_env staging; stop_env production
echo "[logs] last shutdown lines:"; grep -h "shutdown\|closed cleanly" "$LOGS/production.log" | tail -2
