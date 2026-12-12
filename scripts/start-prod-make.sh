#!/usr/bin/env bash
# Start the published / production Axhub Make install (npx), isolated from R&D.
set -euo pipefail

# Do not set AXHUB_MAKE_HOME_DIR — production uses ~/.axhub/make
unset AXHUB_MAKE_HOME_DIR || true

PROD_PORT="${AXHUB_MAKE_PROD_PORT:-53817}"
PROD_HOST="${AXHUB_MAKE_PROD_HOST:-0.0.0.0}"

echo "[prod-make] home=~/.axhub/make port=$PROD_PORT"
echo "[prod-make] Admin UI: http://localhost:${PROD_PORT}"
echo "[prod-make] R&D (~/.axhub-make-dev , port 53818) is untouched."

exec npx -y @axhub/make@latest --host "$PROD_HOST" --port "$PROD_PORT"
