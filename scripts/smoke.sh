#!/usr/bin/env bash
# Usage: scripts/smoke.sh [baseUrl]   (default http://localhost:3000)
BASE="${1:-http://localhost:3000}"
BASE="${BASE%/}"
DATE="$(date +%F)"
fail() { echo "SMOKE FAIL: $1"; exit 1; }

code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$BASE/health") || code=000
[ "$code" = "200" ] || fail "GET /health returned $code"

# check_search <label> <query>: 200 with at least one journey (a "trainCode" in the body).
check_search() {
  local body code
  body=$(curl -s -w '\n%{http_code}' --max-time 30 "$BASE/search?$2") || fail "GET /search ($1) unreachable"
  code="${body##*$'\n'}"
  body="${body%$'\n'*}"
  [ "$code" = "200" ] || fail "GET /search ($1) returned $code"
  case "$body" in
    *'"trainCode"'*) ;;
    *) fail "GET /search ($1) returned no journeys" ;;
  esac
}

check_search "codes" "from=HNO&to=SGO&date=$DATE"
check_search "names" "from=H%C3%A0%20N%E1%BB%99i&to=S%C3%A0i%20G%C3%B2n&date=$DATE"

# /network: 200 with the line geometry (a "line" key in the body).
body=$(curl -s -w '\n%{http_code}' --max-time 30 "$BASE/network") || fail "GET /network unreachable"
code="${body##*$'\n'}"
body="${body%$'\n'*}"
[ "$code" = "200" ] || fail "GET /network returned $code"
case "$body" in
  *'"line"'*) ;;
  *) fail "GET /network body has no \"line\"" ;;
esac

echo "SMOKE OK"
