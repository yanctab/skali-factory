#!/usr/bin/env bash
# Checks what `just dev` does on a new machine, with a Gitea of its own.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/test-lib.sh
own_gitea start "${FACTORY_START_PORT:-14000}"

agent_login() {
    agent_status GET /user
}

start
expect "a new machine gets a token that works" 200 "$(agent_login)"
expect "only you can read the token" 600 "$(stat -c %a "$token_file")"

gt_user() {
    scripts/gitea.sh gt api user --jq .login 2>&1 || true
}
expect "gt is logged in as the agents' account" agent "$(gt_user)"
expect "only you can read gt's login" 600 \
    "$(find "$XDG_CONFIG_HOME/skali-factory/gt/credentials" -type f -printf '%m\n' | sort -u)"

first=$(< "$token_file")
start
expect "a token that works is kept" "$first" "$(< "$token_file")"

rm "$token_file"
start
expect "a lost token is replaced" 200 "$(agent_login)"

remove_gitea
start
expect "a token of an earlier Gitea is replaced" 200 "$(agent_login)"

scripts/gitea.sh agent-token > /dev/null 2>&1 || true
expect "a new token is given to gt too" agent "$(gt_user)"

mv "$XDG_CONFIG_HOME/skali-factory/env" "$XDG_CONFIG_HOME/env"
expect "Gitea's data without its secret key is refused" refused \
    "$(scripts/gitea.sh start > /dev/null 2>&1 && echo started || echo refused)"

[[ $errors -eq 0 ]]
