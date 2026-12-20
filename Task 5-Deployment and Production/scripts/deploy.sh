#!/usr/bin/env bash
# Deploy a version to staging or production, verify it, and roll back automatically on failure.
# Usage: scripts/deploy.sh <staging|production> <version-tag>
# Example: scripts/deploy.sh staging 1.0.0
set -euo pipefail

ENVIRONMENT="${1:?usage: deploy.sh <staging|production> <version-tag>}"
TAG="${2:?usage: deploy.sh <staging|production> <version-tag>}"
cd "$(dirname "$0")/.."

case "$ENVIRONMENT" in
  staging)    PORT=8081 ;;
  production) PORT=8080 ;;
  *) echo "environment must be staging or production"; exit 2 ;;
esac

COMPOSE="docker-compose.${ENVIRONMENT}.yml"
STATE_DIR=".deploy"
CURRENT_FILE="$STATE_DIR/${ENVIRONMENT}.current"
PREVIOUS_FILE="$STATE_DIR/${ENVIRONMENT}.previous"
mkdir -p "$STATE_DIR"

PREV_TAG="$(cat "$CURRENT_FILE" 2>/dev/null || true)"
export IMAGE_TAG="$TAG"
log() { echo "[$(date -u +%H:%M:%S)] $*"; }

log "Deploying $TAG to $ENVIRONMENT (currently running: ${PREV_TAG:-nothing})"

# 1. Build (or pull) the image for this exact version
if [ "${SKIP_BUILD:-0}" = "1" ]; then
  docker compose -f "$COMPOSE" pull
else
  docker compose -f "$COMPOSE" build
fi

# 2. Back up production data before touching anything
if [ "$ENVIRONMENT" = "production" ] && [ -n "$PREV_TAG" ]; then
  log "Backing up production data"
  scripts/backup.sh production || log "WARNING: backup failed"
fi

# 3. Start the new version
docker compose -f "$COMPOSE" up -d --remove-orphans

# 4. Wait for the container healthcheck, then run the smoke test
log "Waiting for health check"
for i in $(seq 1 30); do
  if curl -fs "http://localhost:$PORT/health" >/dev/null 2>&1; then break; fi
  sleep 2
done

if scripts/smoke-test.sh "http://localhost:$PORT" "$ENVIRONMENT" "$TAG"; then
  [ -n "$PREV_TAG" ] && echo "$PREV_TAG" > "$PREVIOUS_FILE"
  echo "$TAG" > "$CURRENT_FILE"
  log "SUCCESS: $TAG is live on $ENVIRONMENT"
  exit 0
fi

# 5. Failure path: automatic rollback
log "Smoke test FAILED for $TAG"
if [ -n "$PREV_TAG" ]; then
  log "Rolling back to $PREV_TAG"
  export IMAGE_TAG="$PREV_TAG"
  docker compose -f "$COMPOSE" up -d
  sleep 5
  scripts/smoke-test.sh "http://localhost:$PORT" "$ENVIRONMENT" "$PREV_TAG" && log "Rollback complete: $PREV_TAG restored"
else
  log "No previous version recorded; stopping the failed release"
  docker compose -f "$COMPOSE" down
fi
exit 1
