#!/usr/bin/env bash
# One-shot production deploy, run by Vantage once every GitHub run on a release commit is green
# (`pull-build-deploy.sh --sha=<commit> --work-dir=/opt/towerdive/deploy`). See docs/DEPLOY.md.
# The server has no repo clone and builds nothing: CI pushed ghcr.io/liammorgandev/towerdive-{api,worker,web}:<sha>
# after smoke-testing them. This pulls those exact tags, copies the api image's /deploy bundle (compose file + this
# script) into the deploy folder, and pins the stack to the sha with IMAGE_TAG. Rollback = the previous sha.
#
# Flags: --sha=<full hash>  commit to deploy (required; Vantage always passes it)
#        --force            redeploy even if that commit is already deployed
#        --work-dir=<path>  deploy folder (default: the folder above this script)
#        --branch=<name>|--release|--main|--dev and --once: accepted for Vantage, logged only
# Exit:  0 deployed, or skipped ([VANTAGE_SKIP]: already deployed)
#        1 deploy failed (rolled back when possible), bad --sha, image missing on GHCR, or lock wait timed out
set -euo pipefail
trap '' HUP PIPE

### CONFIG ###
if [[ -n "${BASH_SOURCE[0]:-}" && "${BASH_SOURCE[0]}" != "bash" ]]; then
  DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
else
  DEPLOY_DIR="/opt/towerdive/deploy" # piped via `bash -s` (Vantage also passes --work-dir)
fi
export COMPOSE_PROJECT_NAME="towerdive"
COMPOSE_FILE="docker-compose.prod.yml"
IMAGE_PREFIX="ghcr.io/liammorgandev/towerdive"
APPS=(api worker web)
LOCK_WAIT=1800     # a webhook that arrives mid-deploy waits this long for its turn, then fails
HEALTH_WAIT=240    # compose --wait: every service healthy/running, migrate exited 0

### FLAGS ###
FORCE=false
SHA=""
BRANCH="release"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --force)      FORCE=true ;;
    --sha=*)      SHA="${1#--sha=}" ;;
    --work-dir=*) DEPLOY_DIR="${1#--work-dir=}" ;;
    --branch=*)   BRANCH="${1#--branch=}" ;;
    --release|--main|--dev) BRANCH="${1#--}" ;;
    --once)       ;;
  esac
  shift
done

### LOGS ###
cd "$DEPLOY_DIR"
mkdir -p logs/deploy logs/docker
DATE_STR="$(date '+%Y-%m-%d')"
DOCKER_LOG="logs/docker/docker-$DATE_STR.log"
STATE_FILE="logs/last-deployed-hash" # only the hash: Vantage reads this file
exec > >(tee -a "logs/deploy/deploy-$DATE_STR.log") 2>&1
TEE_PID=$!
trap 'S=$?; [ $S -ne 0 ] && log "[ERROR] exited with status $S"; exec >&- 2>&-; wait "$TEE_PID" 2>/dev/null || true' EXIT

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
stamp() { while IFS= read -r l; do echo "[$(date '+%Y-%m-%d %H:%M:%S')] $l"; done; }
compose() { docker compose -f "$COMPOSE_FILE" "$@"; }

echo "========================================"
log "[INFO] deploy dir $DEPLOY_DIR, branch $BRANCH, sha ${SHA:-<none>}, force $FORCE"
echo "[VANTAGE_WORK_DIR=$DEPLOY_DIR]"
find logs -type f -name '*.log' -mtime +90 -delete

### LOCK ###
# Wait (don't skip): with webhooks there is no later poll to pick up a skipped commit. The kernel drops the lock if we die.
exec 9>"$DEPLOY_DIR/.deploy.lock"
if ! flock -n 9; then
  log "[INFO] another deploy is running, waiting up to ${LOCK_WAIT}s"
  flock -w "$LOCK_WAIT" 9 || { log "[ERROR] timed out waiting for the deploy lock"; exit 1; }
fi

### RESOLVE ###
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { log "[ERROR] pass --sha=<full 40-character commit hash>"; exit 1; }
PREV=""
[ -f "$STATE_FILE" ] && PREV="$(tr -d '[:space:]' < "$STATE_FILE")"
log "[INFO] last deployed: ${PREV:-<none>}"
if [ "$FORCE" != true ] && [ "$SHA" = "$PREV" ]; then
  log "[INFO] already deployed, skipping"
  echo "[VANTAGE_SKIP]"
  [ -n "$(compose ps -q 2>/dev/null)" ] || IMAGE_TAG="$SHA" compose up -d 2>&1 | stamp >> "$DOCKER_LOG"
  exit 0
fi

# Pull before touching anything: a missing image (CI didn't push it) leaves the running stack serving.
for app in "${APPS[@]}"; do
  log "[INFO] pulling $IMAGE_PREFIX-$app:$SHA"
  docker pull -q "$IMAGE_PREFIX-$app:$SHA" 2>&1 | stamp >> "$DOCKER_LOG" \
    || { log "[ERROR] pull failed: did CI's docker job push this sha?"; exit 1; }
done

### BUNDLE ###
# Rename each file into place (new inode), so this running script keeps reading its old copy.
[ -f "$COMPOSE_FILE" ] && cp -f "$COMPOSE_FILE" "$COMPOSE_FILE.prev"
TMP="$(mktemp -d "$DEPLOY_DIR/.bundle.XXXXXX")"
CID="$(docker create "$IMAGE_PREFIX-api:$SHA")"
docker cp "$CID:/deploy/." "$TMP/" >> "$DOCKER_LOG" 2>&1 || { docker rm "$CID" >/dev/null; rm -rf "$TMP"; log "[ERROR] no /deploy bundle in the api image"; exit 1; }
docker rm "$CID" > /dev/null
(cd "$TMP" && find . -type f) | while IFS= read -r f; do mkdir -p "$(dirname "$f")"; mv -f "$TMP/$f" "$f"; done
rm -rf "$TMP"
chmod +x scripts/pull-build-deploy.sh
mkdir -p ../data

# Keeps .env's IMAGE_TAG on what runs, so a manual `docker compose up -d` doesn't jump to another version.
pin() { if grep -q '^IMAGE_TAG=' .env; then sed -i "s/^IMAGE_TAG=.*/IMAGE_TAG=$1/" .env; else echo "IMAGE_TAG=$1" >> .env; fi; }

up() {
  # towerdive-migrate (Drizzle) must exit 0 before api/worker start, so a failed migration fails --wait.
  IMAGE_TAG="$1" compose up -d --remove-orphans --wait --wait-timeout "$HEALTH_WAIT" 2>&1 | stamp >> "$DOCKER_LOG"
}

### DEPLOY ###
START=$SECONDS
log "[INFO] recreating containers on ${SHA:0:7}"
if up "$SHA"; then
  pin "$SHA"
  echo "$SHA" > "$STATE_FILE"
  compose ps 2>&1 | stamp
  # Keep this release's and the previous one's images (rollback); untag the rest, then drop dangling layers.
  docker image ls --format '{{.Repository}}:{{.Tag}}' | grep "^$IMAGE_PREFIX-" \
    | grep -vE ":(${SHA}${PREV:+|$PREV})$" | xargs -r docker image rm 2>&1 | stamp >> "$DOCKER_LOG" || true
  docker image prune -f 2>&1 | stamp >> "$DOCKER_LOG" || true
  log "[SUCCESS] deployed ${SHA:0:7} in $((SECONDS - START))s"
  exit 0
fi

log "[ERROR] stack not healthy on ${SHA:0:7}"
compose ps -a 2>&1 | stamp
for c in towerdive-migrate towerdive-api towerdive-worker towerdive-web towerdive-db towerdive-redis; do
  log "[WARN] === last 50 log lines: $c ==="
  docker logs --tail 50 "$c" 2>&1 | stamp || true
done
if [ -z "$PREV" ]; then
  log "[ERROR] first deploy, nothing to roll back to"
  exit 1
fi
# The database is not rolled back: migrations must stay compatible with the previous release (docs/DEPLOY.md).
log "[WARN] rolling back to ${PREV:0:7}"
[ -f "$COMPOSE_FILE.prev" ] && cp -f "$COMPOSE_FILE.prev" "$COMPOSE_FILE"
if up "$PREV"; then
  pin "$PREV"
  log "[WARN] rolled back to ${PREV:0:7}, healthy"
else
  log "[ERROR] rollback unhealthy too, manual intervention required"
fi
exit 1
