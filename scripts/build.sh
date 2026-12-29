#!/usr/bin/env bash
# Builds the interface into ui/dist.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/lib.sh

frontend_install
pnpm --dir ui exec vite build
