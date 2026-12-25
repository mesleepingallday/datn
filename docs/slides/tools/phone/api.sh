#!/usr/bin/env bash
# A throwaway server on the CI machine: seeded database, fake accounts, scenario at its first step.
# The secrets below protect nothing: the machine is deleted after the run.
set -euo pipefail
cd "$(dirname "$0")/../../../.."
export DATABASE_URL="pglite:$RUNNER_TEMP/pg" API_LOG="$RUNNER_TEMP/api.log"
pnpm --silent db:seed
( cd apps/api && PORT=3107 WEB_ORIGINS=http://localhost:8108 OPS_KEY=scratch-ops BETTER_AUTH_SECRET=ci-only-ci-only-ci-only-ci-only-1234 \
  NODE_ENV=development HIBP_CHECK=off AUTH_RATE_LIMIT=off INGEST_TIMETABLE=off INGEST_NEWS=off \
  nohup node --import tsx src/server.ts > "$API_LOG" 2>&1 & )
for _ in $(seq 60); do curl -sf http://localhost:3107/network -o /dev/null && break; sleep 1; done
node docs/slides/tools/record.mjs accounts
bash docs/slides/tools/phone/scenario.sh
