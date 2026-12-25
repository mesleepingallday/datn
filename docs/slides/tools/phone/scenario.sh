#!/usr/bin/env bash
# Puts the simulated incident back to its first step: SE1 is 10 minutes late.
set -euo pipefail
ops() { curl -sf -X POST "http://localhost:3107/ops/scenario/$1" -H 'content-type: application/json' -H 'x-ops-key: scratch-ops' -d "$2" -o /dev/null; }
ops reset '{}'; ops start '{"id":"hai-van"}'; ops next '{}'
