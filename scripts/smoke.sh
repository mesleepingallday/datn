#!/usr/bin/env bash
# Usage: scripts/smoke.sh [baseUrl]   (default http://localhost:3000)
BASE="${1:-http://localhost:3000}"
BASE="${BASE%/}"
DATE="$(date +%F)"
fail() { echo "SMOKE FAIL: $1"; exit 1; }

code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$BASE/health") || code=000
[ "$code" = "200" ] || fail "GET /health returned $code"

url="$BASE/search?from=HNO&to=SGO&date=$DATE"
body=$(curl -s -w '\n%{http_code}' --max-time 30 "$url") || fail "GET /search unreachable"
code="${body##*$'\n'}"
body="${body%$'\n'*}"
[ "$code" = "200" ] || fail "GET /search returned $code"
# Non-empty: not an empty array and not an empty journeys list.
case "$(printf '%s' "$body" | tr -d '[:space:]')" in
  ''|'[]'|'{}'|'{"journeys":[]}') fail "GET /search returned an empty result" ;;
esac

echo "SMOKE OK"
