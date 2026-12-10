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

# check_json <path> <needle>: 200 with <needle> somewhere in the body.
check_json() {
  local body code
  body=$(curl -s -w '\n%{http_code}' --max-time 30 "$BASE$1") || fail "GET $1 unreachable"
  code="${body##*$'\n'}"
  body="${body%$'\n'*}"
  [ "$code" = "200" ] || fail "GET $1 returned $code"
  case "$body" in
    *"$2"*) ;;
    *) fail "GET $1 body has no $2" ;;
  esac
}

check_json /network '"line"'
check_json /network '"track"'
check_json /clock '"epoch"'
check_json /live '"runs"'
check_json /trains/SE1/runs '"trainCode"'
check_json '/incidents?active=1' '['

# /live/stream: the first event on a new connection is the clock.
stream=$(curl -s -N --max-time 3 "$BASE/live/stream" || true)
case "$stream" in
  *'event: clock'*) ;;
  *) fail "GET /live/stream sent no clock event within 3 s" ;;
esac

echo "SMOKE OK"
