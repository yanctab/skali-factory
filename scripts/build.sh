#!/usr/bin/env bash
# Builds the interface into ui/dist.
set -euo pipefail
cd "$(dirname "$0")/.."

command -v pnpm > /dev/null 2>&1 || { echo "pnpm is missing. Install it with just setup." >&2; exit 1; }
pnpm --dir ui install --frozen-lockfile
pnpm --dir ui run build
