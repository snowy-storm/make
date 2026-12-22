#!/usr/bin/env bash
# Start the published personal Axhub Make release, isolated from R&D.
# Code: ~/.axhub/runtimes/make-v0.1.4 (GitHub snowy-storm/make v0.1.4)
# State: ~/.axhub/make
set -euo pipefail

unset AXHUB_MAKE_HOME_DIR || true

PROD_PORT="${AXHUB_MAKE_PROD_PORT:-53817}"
PROD_HOST="${AXHUB_MAKE_PROD_HOST:-0.0.0.0}"
RUNTIME="${AXHUB_MAKE_PROD_RUNTIME:-$HOME/.axhub/runtimes/make-v0.1.4}"

echo "[prod-make] release=v0.1.4 runtime=$RUNTIME port=$PROD_PORT"
echo "[prod-make] Admin UI: http://localhost:${PROD_PORT}"
echo "[prod-make] R&D (~/.axhub-make-dev , port 53818) is untouched."

if [[ ! -f "$RUNTIME/package.json" ]]; then
  echo "[prod-make] production runtime not found: $RUNTIME" >&2
  exit 1
fi

cd "$RUNTIME"
exec pnpm exec tsx src/server/cli.ts --host "$PROD_HOST" --port "$PROD_PORT"
