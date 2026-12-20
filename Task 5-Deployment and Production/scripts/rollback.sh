#!/usr/bin/env bash
# Manually roll an environment back to the previously deployed version.
# Usage: scripts/rollback.sh <staging|production>
set -euo pipefail

ENVIRONMENT="${1:?usage: rollback.sh <staging|production>}"
cd "$(dirname "$0")/.."
case "$ENVIRONMENT" in
  staging)    PORT=8081 ;;
  production) PORT=8080 ;;
  *) echo "environment must be staging or production"; exit 2 ;;
esac

COMPOSE="docker-compose.${ENVIRONMENT}.yml"
PREV="$(cat ".deploy/${ENVIRONMENT}.previous" 2>/dev/null || true)"
CUR="$(cat ".deploy/${ENVIRONMENT}.current" 2>/dev/null || true)"
[ -n "$PREV" ] || { echo "No previous version recorded for $ENVIRONMENT. Nothing to roll back to."; exit 1; }

echo "Rolling $ENVIRONMENT back: $CUR -> $PREV"
export IMAGE_TAG="$PREV"
docker compose -f "$COMPOSE" up -d
for i in $(seq 1 30); do curl -fs "http://localhost:$PORT/health" >/dev/null 2>&1 && break; sleep 2; done

scripts/smoke-test.sh "http://localhost:$PORT" "$ENVIRONMENT" "$PREV"
# Swap the pointers so a second rollback returns to the version we just left
echo "$PREV" > ".deploy/${ENVIRONMENT}.current"
echo "$CUR"  > ".deploy/${ENVIRONMENT}.previous"
echo "Rollback finished: $ENVIRONMENT is on $PREV"
