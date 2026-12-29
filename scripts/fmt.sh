#!/usr/bin/env bash
# Writes the interface's format, as skali's Prettier settings have it.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

frontend_install
frontend_prettier --log-level warn --write ui
echo "Formatted."
