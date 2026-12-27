#!/usr/bin/env bash
#
# offsite.sh: set up the weekly copy of the backups in a second place, a
# DigitalOcean Spaces bucket (docs/operations.md, section 2). Run it by hand,
# on the server, in a terminal of your own:
#
#   ./deploy/offsite.sh https://<bucket>.<region>.digitaloceanspaces.com
#
# It asks for the bucket's access key and secret, makes the encryption key and
# shows it once, writes all of them to deploy/.env, which only this account can
# read, restarts the web app, and sends the first copy. Run again, it asks for
# the access key anew and keeps the encryption key.

set -euo pipefail
umask 077
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ENV="$HERE/.env"
fail() { printf '\n%s\n' "$*" >&2; exit 1; }
setting() { if [ -f "$ENV" ]; then grep -E "^$1=" "$ENV" | tail -1 | cut -d= -f2- || true; fi; }

URL="${1:-$(setting A11YBLICK_OFFSITE_URL)}"
URL="${URL%/}"
[[ "$URL" =~ ^https://[a-z0-9][a-z0-9-]*\.[a-z]{3}[0-9]\.digitaloceanspaces\.com$ ]] || fail "Give the bucket's address, as in: ./deploy/offsite.sh https://my-bucket.nyc3.digitaloceanspaces.com"
[ -t 0 ] || fail "Run this in a terminal: it asks for the keys, so that they are in no command and no history."

echo "Copies of the backups will go to $URL, encrypted."
echo
printf 'Access key: '; read -r KEY
printf 'Secret key (nothing is shown as you paste): '; read -rs SECRET; echo
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"; SECRET="$(printf '%s' "$SECRET" | tr -d '[:space:]')"
[[ "$KEY" =~ ^[A-Za-z0-9]+$ ]] || fail "That is not an access key. Nothing was changed."
[[ "$SECRET" =~ ^[A-Za-z0-9/+=]+$ ]] || fail "That is not a secret key. Nothing was changed."

ENCRYPTION="$(setting A11YBLICK_OFFSITE_ENCRYPTION)"
if [ -z "$ENCRYPTION" ]; then
  ENCRYPTION="$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')"
  echo
  echo "This is the encryption key. Save it in your password manager now:"
  echo
  echo "    $ENCRYPTION"
  echo
  echo "If this server is lost, the copies can be opened with it and with nothing else."
  printf 'When it is saved, type its last six characters: '; read -r LAST
  [ "$LAST" = "${ENCRYPTION: -6}" ] || fail "Those are not the last six characters. Nothing was changed; run this again for a new key."
else
  echo "The encryption key made before is kept."
fi

NEW="$(mktemp "$HERE/.env.XXXXXX")"
trap 'rm -f "$NEW"' EXIT
if [ -f "$ENV" ]; then grep -vE '^A11YBLICK_OFFSITE_(URL|KEY|SECRET|ENCRYPTION)=' "$ENV" > "$NEW" || true; fi
printf 'A11YBLICK_OFFSITE_URL=%s\nA11YBLICK_OFFSITE_KEY=%s\nA11YBLICK_OFFSITE_SECRET=%s\nA11YBLICK_OFFSITE_ENCRYPTION=%s\n' "$URL" "$KEY" "$SECRET" "$ENCRYPTION" >> "$NEW"
chmod 600 "$NEW"
mv "$NEW" "$ENV"

COMPOSE="$(setting A11YBLICK_COMPOSE)"
if [ -z "$COMPOSE" ]; then if command -v nginx >/dev/null 2>&1; then COMPOSE=docker-compose.nginx.yml; else COMPOSE=docker-compose.yml; fi; fi
dc() { docker compose --project-directory "$HERE" -f "$HERE/$COMPOSE" "$@"; }
echo
echo "Saved. Restarting the web app; a scan in progress goes on."
dc up -d --no-deps --no-build --wait web
echo
echo "Taking a backup and sending it…"
dc exec -T web a11yblick backup --offsite </dev/null || fail "The first copy did not work; the reason is above. The settings are saved: put right what it says, then run this again."
echo
echo "Done. A copy goes there every week, and the Status page says how it stands."
