#!/usr/bin/env bash
# Start Axhub Make R&D (source-repo) admin server, isolated from the production install.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export AXHUB_MAKE_HOME_DIR="${AXHUB_MAKE_HOME_DIR:-$HOME/.axhub-make-dev}"
DEV_PORT="${AXHUB_MAKE_DEV_PORT:-53818}"
DEV_HOST="${AXHUB_MAKE_DEV_HOST:-127.0.0.1}"

# Repo expects pnpm 10.x (see CONTRIBUTING.md). Prefer corepack pin over system pnpm 12+.
ensure_pnpm() {
  if command -v corepack >/dev/null 2>&1; then
    corepack prepare pnpm@10.20.0 --activate >/dev/null
  fi
  if ! command -v pnpm >/dev/null 2>&1; then
    echo "[dev-make] pnpm not found. Install pnpm 10.20.0 (corepack prepare pnpm@10.20.0 --activate)." >&2
    exit 1
  fi
}

mkdir -p "$AXHUB_MAKE_HOME_DIR" "$HOME/AI Prototype/axhub make-dev"
cd "$REPO_ROOT"
ensure_pnpm

if [[ ! -d node_modules ]]; then
  echo "[dev-make] Installing dependencies..."
  pnpm install --frozen-lockfile
fi

echo "[dev-make] home=$AXHUB_MAKE_HOME_DIR port=$DEV_PORT"
echo "[dev-make] Admin UI: http://${DEV_HOST}:${DEV_PORT}"
echo "[dev-make] Production (~/.axhub/make , port 53817) is untouched."

exec pnpm server:dev -- --host "$DEV_HOST" --port "$DEV_PORT" --no-open
