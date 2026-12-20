#!/usr/bin/env bash
# Archive an environment's data volume. Keeps the 7 newest backups.
# Usage: scripts/backup.sh <staging|production>
# Cron example (daily at 02:00):  0 2 * * * /opt/taskflow/scripts/backup.sh production
set -euo pipefail

ENVIRONMENT="${1:?usage: backup.sh <staging|production>}"
cd "$(dirname "$0")/.."
BACKUP_DIR="$PWD/backups"
mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
VOLUME="taskflow-${ENVIRONMENT}_${ENVIRONMENT}_data"

docker run --rm -v "$VOLUME":/data:ro -v "$BACKUP_DIR":/backup alpine \
  tar czf "/backup/${ENVIRONMENT}-${STAMP}.tar.gz" -C /data .

# Retention: delete everything but the 7 newest archives for this environment
ls -1t "$BACKUP_DIR"/${ENVIRONMENT}-*.tar.gz 2>/dev/null | tail -n +8 | xargs -r rm -f
echo "Backup written: $BACKUP_DIR/${ENVIRONMENT}-${STAMP}.tar.gz"
