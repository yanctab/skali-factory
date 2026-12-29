#!/usr/bin/env bash
# A fast check of one file, such as after an edit.
#
#   lint-file.sh <path>
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

file=${1:-}
[[ -n "$file" ]] || { echo "usage: just lint-file <path>" >&2; exit 2; }
[[ -f "$file" ]] || exit 0

case "$file" in
    *.ts | *.tsx)
        # installed only when missing: this may run after every edit
        [[ -x ui/node_modules/.bin/prettier ]] || frontend_install
        frontend_prettier --log-level warn --check "$file"
        frontend_eslint --no-warn-ignored "$file"
        ;;
    *.sh) bash -n "$file" ;;
    *.json) jq . "$file" > /dev/null ;;
esac
