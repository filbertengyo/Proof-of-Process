#!/usr/bin/env bash
# Reproduces the paper's experiments. Run from Git Bash:  bash experiments/run.sh
# Optional: LOGS=<folder of process-log .json files from the Canvas> bash experiments/run.sh  (real drawings instead of synthetic).
# Needs: node 24+, frontend dependencies (cd frontend && npm ci), Docker running.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/experiments/out"
# Real drawings: any *.json in experiments/logs is used (override with LOGS=...). Otherwise synthetic sessions.
LOGS="${LOGS:-}"
if [ -z "$LOGS" ] && ls "$ROOT"/experiments/logs/*.json >/dev/null 2>&1; then LOGS="$ROOT/experiments/logs"; fi
mkdir -p "$OUT"

# 1. Generate 10 synthetic sessions, cut and hashed with the Canvas's own code.
#    gen.ts imports viem, so it needs the frontend's node_modules next to it (a junction, removed afterwards).
cmd //c "mklink /J $(cygpath -w "$ROOT/experiments/node_modules") $(cygpath -w "$ROOT/frontend/node_modules")" >/dev/null
trap 'cmd //c "rmdir $(cygpath -w "$ROOT/experiments/node_modules")" >/dev/null 2>&1 || true; rm -f "$ROOT/oracle/zz_experiment_test.go"' EXIT
rm -rf "$OUT/data"
node "$ROOT/experiments/gen.ts" "$OUT/data" 10 ${LOGS:+"$LOGS"} >/dev/null

# 2. Checkpoint frequency (RQ2) on those logs.
(cd "$ROOT/frontend" && npm run -s checkpoint-sim -- "$OUT"/data/s*/log.json) | tee "$OUT/frequency.txt"

# 3. Mutation + timing experiment, using the real oracle code, inside a Go container
#    (go test binaries can be blocked by Windows Application Control).
cp "$ROOT/experiments/experiment_test.go" "$ROOT/oracle/zz_experiment_test.go"
MSYS_NO_PATHCONV=1 docker run --rm \
  -v "$ROOT/oracle:/src" -v "$OUT:/out" -w /src \
  -e EXP_DIR=/out/data -e EXP_OUT=/out/results.json -e CGO_ENABLED=0 \
  golang:1.27-alpine go test -run TestExperiment -count=1 .

echo "Done. Results: $OUT/results.json and $OUT/frequency.txt"
# Copy the summary results next to the logs so they can be committed.
mkdir -p "$ROOT/experiments/results" && cp "$OUT/results.json" "$OUT/frequency.txt" "$ROOT/experiments/results/"
