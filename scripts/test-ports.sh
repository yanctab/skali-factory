#!/usr/bin/env bash
# Checks that runs of the tests at the same time get ports of their own. It
# needs no Gitea.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/test-lib.sh

work=$(mktemp -d)
listener=
trap '[[ -z "$listener" ]] || kill "$listener"; touch "$work/end"; wait; rm -rf "$work"' EXIT

# A run of a test: it says which ports it got, and keeps them until it is told
# to end.
run() { # <name>
    # shellcheck disable=SC2016  # expanded by the run itself
    bash -c 'set -euo pipefail; source scripts/test-lib.sh; own_gitea ports
        echo "$FACTORY_HTTP_PORT $FACTORY_MCP_PORT $FACTORY_UI_PORT $FACTORY_SSH_PORT" > "$1/$2.part"
        mv "$1/$2.part" "$1/$2"
        while [[ -d "$1" && ! -e "$1/end" ]]; do sleep 0.1; done' run "$work" "$1" &
}
wait_for() { # <file>
    local _
    for _ in {1..100}; do
        [[ -s "$1" ]] && return
        sleep 0.1
    done
}
ports_of() { # <name>
    wait_for "$work/$1"
    cat "$work/$1" 2> /dev/null || true
}

run one
run two
read -r -a ports <<< "$(ports_of one) $(ports_of two)"
expect "two runs at once have no port in common" "8 8" \
    "${#ports[@]} $(printf '%s\n' "${ports[@]}" | sort -u | grep -c . || true)"
touch "$work/end"
wait
rm "$work/end" "$work/one" "$work/two"

# a port that another program listens on, the one that a run would get
taken=${ports[0]:-0}
node -e 'require("net").createServer().listen(Number(process.argv[1]), "127.0.0.1", () => console.log("up"))' \
    "$taken" > "$work/listening" &
listener=$!
wait_for "$work/listening"
run three
read -r -a ports <<< "$(ports_of three)"
expect "a port in use is passed over" yes \
    "$([[ -s "$work/listening" && ${#ports[@]} -eq 4 && " ${ports[*]} " != *" $taken "* ]] && echo yes || echo no)"

[[ $errors -eq 0 ]]
