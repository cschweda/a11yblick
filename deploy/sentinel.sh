#!/usr/bin/env bash
# The production sentinel (design §15.2). Run weekly on the server, from cron:
#
#   17 6 * * 1  /home/forge/a11yblick/deploy/sentinel.sh >> "$HOME/a11yblick-logs/sentinel.log" 2>&1 || echo "a11yblick sentinel failed: see ~/a11yblick-logs/sentinel.log" | mail -s "a11yblick sentinel" you@example.org
#
# It asks the running instance to scan the demo site, whose defects are
# known, and fails unless every planted issue is found and nothing else is;
# then it checks that the TLS certificate has more than 14 days left. A
# scanner that has quietly stopped finding things is worse than one that is
# down, and this is how it gets noticed.
#
# Exit status: 0 all good, 1 something to look at. The demo site
# is in the app, as "Demo: Harbor County Library", only while it is scanned,
# and after a check that failed, so that it can be looked at.
set -uo pipefail

DEPLOY="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ -f "$DEPLOY/.env" ] || { echo "no $DEPLOY/.env"; exit 1; }
value() { grep -E "^$1=" "$DEPLOY/.env" | tail -1 | cut -d= -f2-; }
A11YBLICK_COMPOSE="${A11YBLICK_COMPOSE:-$(value A11YBLICK_COMPOSE)}"
if [ -z "$A11YBLICK_COMPOSE" ]; then
  if command -v nginx >/dev/null 2>&1; then A11YBLICK_COMPOSE=docker-compose.nginx.yml; else A11YBLICK_COMPOSE=docker-compose.yml; fi
fi
DOMAIN="$(value A11YBLICK_DOMAIN)"
compose() { docker compose --project-directory "$DEPLOY" -f "$DEPLOY/$A11YBLICK_COMPOSE" "$@"; }
failed=0
echo "== a11yblick sentinel, $(date -u +%Y-%m-%dT%H:%M:%SZ)"

# 1. The known answers.
if ! grep -Eq '^EGRESS_ALLOW=.*demo-site:8080' "$DEPLOY/.env"; then
  echo "PROBLEM  deploy/.env needs EGRESS_ALLOW=demo-site:8080 so the worker may reach the demo site. Add it and run ./rebuild.sh --no-pull."
  failed=1
elif ! compose --profile demo up -d demo-site >/dev/null 2>&1; then
  echo "PROBLEM  the demo site did not start: docker compose --profile demo up -d demo-site"
  failed=1
elif compose exec -T worker node apps/worker/src/demo-check.ts; then
  echo "ok       the demo site's planted issues were all found, and nothing else"
else
  echo "PROBLEM  the scan of the demo site did not give the known answers (above). Do not trust new results until this is understood: see docs/runbook.md, \"The sentinel failed\"."
  failed=1
fi

# 2. The certificate.
if [ -n "$DOMAIN" ] && command -v openssl >/dev/null 2>&1; then
  end="$(echo | openssl s_client -servername "$DOMAIN" -connect "$DOMAIN:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [ -z "$end" ]; then
    echo "PROBLEM  no TLS certificate could be read from $DOMAIN:443"
    failed=1
  elif echo | openssl s_client -servername "$DOMAIN" -connect "$DOMAIN:443" 2>/dev/null | openssl x509 -noout -checkend $((14 * 86400)) >/dev/null 2>&1; then
    echo "ok       the certificate for $DOMAIN is good until $end"
  else
    echo "PROBLEM  the certificate for $DOMAIN ends $end, in under 14 days. Renewal is not working: see docs/runbook.md, \"The certificate is about to expire\"."
    failed=1
  fi
else
  echo "note     certificate not checked (no A11YBLICK_DOMAIN, or no openssl on this server)"
fi

# 3. The instance's own view of itself.
if compose exec -T web a11yblick doctor; then :; else failed=1; fi
exit "$failed"
