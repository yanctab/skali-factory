#!/usr/bin/env bash
# Builds the interface into ui/dist.
#
#   build.sh [--if-stale]
#
# --if-stale builds only when something in ui/ is newer than what is built.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/lib.sh

# One build at a time in this folder: Vite refuses a second one, and a build
# empties ui/dist, which another run of the tests may be serving.
exec {lock}< ui/src
flock "$lock"

if [[ "${1:-}" == --if-stale && -f ui/dist/index.html && -z "$(find ui -type f -newer ui/dist/index.html \
    -not -path 'ui/dist/*' -not -path 'ui/node_modules/*' -print -quit)" ]]; then
    exit 0
fi

frontend_install
pnpm --dir ui exec vite build
