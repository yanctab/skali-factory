#!/usr/bin/env bash
# Checks the scripts and the configuration files, without starting anything.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

errors=0
check() { # <name> <command...>
    local name=$1 output
    shift
    if output=$("$@" 2>&1); then
        echo "ok   $name"
    else
        echo "FAIL $name"
        echo "$output"
        errors=$((errors + 1))
    fi
}

only_local_ports() {
    GITEA_SECRET_KEY=lint docker compose -f gitea/compose.yaml config --format json |
        jq -e '[.services[].ports[]?] | length > 0 and all(.host_ip == "127.0.0.1")'
}

# grep -q stops reading at the first match, so the program before it in a pipe
# can die of SIGPIPE, and pipefail makes the whole pipe fail although the match
# was there. Its output is read first instead, as has_gt in lib.sh does.
no_pipe_into_grep_q() {
    ! awk '
        FNR == 1 { prev = "" }
        /^[[:space:]]*#/ { prev = ""; next }
        {
            if ((prev $0) ~ /(^|[^|])\|[[:space:]]*grep[[:space:]]+-[A-Za-z]*q/) print FILENAME ":" FNR ": " $0
            prev = ($0 ~ /(^|[^|])\|[[:space:]]*$/) ? "|" : ""
        }' scripts/*.sh | grep .
}

for f in scripts/*.sh; do
    check "syntax $f" bash -n "$f"
    # a library is sourced, not run
    [[ "$f" == *lib.sh ]] || check "executable $f" test -x "$f"
done
for f in .claude/settings.json .mcp.json .skali.json; do
    check "json $f" jq . "$f"
done
check "justfile" just --summary
check "no pipe into grep -q in the scripts" no_pipe_into_grep_q
check "compose file, reachable from this machine only" only_local_ports
check "ui packages" frontend_install
check "ui format" frontend_prettier --check ui
check "ui eslint" frontend_eslint ui
check "ui types" ui/node_modules/.bin/tsc --noEmit -p ui/tsconfig.json

if [[ $errors -ne 0 ]]; then
    echo "$errors lint problem(s)."
    exit 1
fi
echo "Lint passed."
