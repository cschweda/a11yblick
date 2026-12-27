#!/usr/bin/env bash
#
# rebuild.sh: update this a11yblick instance. One command, the same every
# time (design §13.2). Run it by hand, on the server, from the checkout:
#
#   ./rebuild.sh            back up, pull, build, switch over, check health
#   ./rebuild.sh --check    only check that an update could run; change nothing
#   ./rebuild.sh --no-pull  build what is checked out now (do not git pull)
#
# What it never does: run on its own. A push to GitHub does not rebuild an
# instance. An update is a decision someone makes, with a backup taken first.
#
# Nothing else keeps the instance running: Docker restarts the containers
# after a crash or a reboot. There is no PM2, no systemd unit, no Node on
# the host.

set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY="$HERE/deploy"
CHECK_ONLY=0
PULL=1
for arg in "$@"; do
  case "$arg" in
    --check) CHECK_ONLY=1 ;;
    --no-pull) PULL=0 ;;
    -h | --help) sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "unknown option: $arg (try --help)" >&2; exit 2 ;;
  esac
done

# Which compose file this instance uses: COMPOSE_FILE in deploy/.env, else
# the Nginx variant if this server already runs Nginx, else Caddy.
if [ -f "$DEPLOY/.env" ]; then
  A11YBLICK_COMPOSE="$(grep -E '^A11YBLICK_COMPOSE=' "$DEPLOY/.env" | tail -1 | cut -d= -f2- || true)"
  A11YBLICK_PORT="$(grep -E '^A11YBLICK_PORT=' "$DEPLOY/.env" | tail -1 | cut -d= -f2- || true)"
fi
if [ -z "${A11YBLICK_COMPOSE:-}" ]; then
  if command -v nginx >/dev/null 2>&1; then A11YBLICK_COMPOSE=docker-compose.nginx.yml; else A11YBLICK_COMPOSE=docker-compose.yml; fi
fi
PORT="${A11YBLICK_PORT:-5150}"
HEALTH_URL="http://127.0.0.1:${PORT}/health"
compose() { docker compose --project-directory "$DEPLOY" -f "$DEPLOY/$A11YBLICK_COMPOSE" "$@"; }

# Step 6 first, so everything below is recorded: a timestamped log outside
# the checkout.
LOG_DIR="${A11YBLICK_LOG_DIR:-$HOME/a11yblick-logs}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
if [ "$CHECK_ONLY" -eq 0 ]; then
  mkdir -p "$LOG_DIR"
  LOG="$LOG_DIR/rebuild-$STAMP.log"
  exec > >(tee -a "$LOG") 2>&1
  echo "rebuild.sh $STAMP, log: $LOG"
fi

say() { printf '\n== %s\n' "$*"; }
fail() { printf '\nFAILED: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- 1. preflight
say "1. Preflight"
problems=0
problem() { printf '  problem: %s\n' "$*"; problems=$((problems + 1)); }
ok() { printf '  ok: %s\n' "$*"; }

if command -v docker >/dev/null 2>&1; then ok "docker $(docker --version | sed 's/Docker version //; s/,.*//')"; else problem "Docker is not installed"; fi
if docker compose version >/dev/null 2>&1; then ok "docker compose $(docker compose version --short 2>/dev/null || echo present)"; else problem "the Docker Compose plugin is not installed"; fi
if docker info >/dev/null 2>&1; then
  ok "the Docker daemon answers"
  # The scanning network is isolated from the host as well as the internet,
  # which Docker Engine can do from 27.1.
  engine="$(docker version --format '{{.Server.Version}}' 2>/dev/null || echo 0.0)"
  major="${engine%%.*}"; rest="${engine#*.}"; minor="${rest%%.*}"
  if [ "${major:-0}" -gt 27 ] 2>/dev/null || { [ "${major:-0}" -eq 27 ] 2>/dev/null && [ "${minor:-0}" -ge 1 ] 2>/dev/null; }; then ok "Docker Engine $engine"; else problem "Docker Engine $engine is too old; 27.1 or later is needed (the worker's network is isolated from the host)"; fi
else
  problem "the Docker daemon does not answer (is it running, and is $(id -un) in the docker group?)"
fi

if [ -f "$DEPLOY/.env" ]; then
  ok "deploy/.env exists"
  for name in A11YBLICK_DOMAIN TZ; do
    value="$(grep -E "^${name}=" "$DEPLOY/.env" | tail -1 | cut -d= -f2- || true)"
    if [ -z "$value" ]; then problem "deploy/.env: $name is empty"; fi
  done
  if grep -Eq '^A11YBLICK_DOMAIN=app\.example\.org$' "$DEPLOY/.env"; then problem "deploy/.env: A11YBLICK_DOMAIN is still the example value"; fi
else
  problem "deploy/.env is missing (copy deploy/.env.example to deploy/.env and fill it in)"
fi
[ -f "$DEPLOY/$A11YBLICK_COMPOSE" ] && ok "compose file: deploy/$A11YBLICK_COMPOSE" || problem "deploy/$A11YBLICK_COMPOSE does not exist"

# Building needs room: the images are 3 to 4 GB and are built beside the
# running ones.
free_kb="$(df -Pk "$HERE" | awk 'NR==2 {print $4}')"
free_gb=$((free_kb / 1024 / 1024))
if [ "$free_gb" -ge 8 ]; then ok "${free_gb} GB of disk free"; else problem "only ${free_gb} GB of disk free; a build needs about 8 GB (docker image prune frees old images)"; fi
if [ -r /proc/meminfo ]; then
  avail_mb="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
  swap_mb="$(awk '/SwapFree/ {print int($2/1024)}' /proc/meminfo)"
  if [ $((avail_mb + swap_mb)) -ge 1500 ]; then ok "${avail_mb} MB of memory available (+${swap_mb} MB swap)"; else problem "only ${avail_mb} MB of memory available (+${swap_mb} MB swap); a build needs about 1.5 GB"; fi
fi
if [ "$PULL" -eq 1 ]; then
  if git -C "$HERE" diff --quiet && git -C "$HERE" diff --cached --quiet; then ok "the checkout has no local changes"; else problem "the checkout has local changes; git pull would not be clean (git status shows them)"; fi
fi

if [ "$problems" -gt 0 ]; then fail "$problems preflight problem(s). Nothing was changed."; fi
if [ "$CHECK_ONLY" -eq 1 ]; then printf '\nPreflight passed. Nothing was changed.\n'; exit 0; fi

# ------------------------------------------------------------------- 2. backup
say "2. Back up"
BACKUP=""
if [ -n "$(compose ps -q web 2>/dev/null)" ]; then
  BACKUP="$(compose exec -T web a11yblick backup --to /backups --keep 14 | tail -1)"
  echo "  backup inside the backups volume: $BACKUP"
else
  echo "  no web container is running: a first install, nothing to back up"
fi

# ------------------------------------------------------------- 3. pull, build
say "3. Pull and build (the running containers are untouched)"
BEFORE="$(git -C "$HERE" rev-parse --short HEAD)"
if [ "$PULL" -eq 1 ]; then git -C "$HERE" pull --ff-only; fi
AFTER="$(git -C "$HERE" rev-parse --short HEAD)"
echo "  $BEFORE -> $AFTER"
# Shown at the end of every screen of the app.
A11YBLICK_COMMIT="$(git -C "$HERE" rev-parse HEAD)"
A11YBLICK_COMMITTED_AT="$(git -C "$HERE" log -1 --format=%cI)"
export A11YBLICK_COMMIT A11YBLICK_COMMITTED_AT

# Step 4's "previous" tag has to be made before the build replaces
# `current`: keep what is running now under another name.
for image in a11yblick-web a11yblick-worker a11yblick-egress-proxy; do
  if docker image inspect "$image:current" >/dev/null 2>&1; then docker tag "$image:current" "$image:previous"; fi
done
compose build || fail "the build failed. Nothing was changed: the instance is still running $BEFORE."

# ---------------------------------------------------------------- 4. switch
say "4. Start the new images"
# Containers are always made anew: a change to the seccomp profile or another
# mounted setting is otherwise not noticed.
compose up -d --force-recreate --remove-orphans

# ------------------------------------------------------------------ 5. health
say "5. Wait for $HEALTH_URL"
healthy=0
for _ in $(seq 1 60); do
  if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then healthy=1; break; fi
  sleep 2
done

if [ "$healthy" -eq 1 ]; then
  curl -fsS --max-time 3 "$HEALTH_URL" || true
  say "Done: $AFTER is running."
  compose ps
  exit 0
fi

say "The new version did not come up. Going back to the previous images."
compose logs --tail 40 web worker || true
if docker image inspect a11yblick-web:previous >/dev/null 2>&1; then
  A11YBLICK_TAG=previous compose up -d --no-build --remove-orphans
  echo
  echo "The previous images are running again."
  echo "If the failed start changed the database (a migration), restore the backup"
  echo "taken a moment ago:"
  echo
  echo "  A11YBLICK_TAG=previous docker compose --project-directory $DEPLOY -f $DEPLOY/$A11YBLICK_COMPOSE stop web worker"
  echo "  A11YBLICK_TAG=previous docker compose --project-directory $DEPLOY -f $DEPLOY/$A11YBLICK_COMPOSE run --rm --no-deps web a11yblick restore --from $BACKUP"
  echo "  A11YBLICK_TAG=previous docker compose --project-directory $DEPLOY -f $DEPLOY/$A11YBLICK_COMPOSE up -d"
  echo
  echo "and return the checkout to what was running: git -C $HERE checkout $BEFORE"
else
  echo "There are no previous images to go back to (this was the first build)."
fi
fail "update to $AFTER did not pass its health check. Log: $LOG"
