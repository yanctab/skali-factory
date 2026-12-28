#!/usr/bin/env bash
# Checks what `just dev` does on a new machine, with a Gitea, a configuration
# folder and ports of its own. The factory's Gitea is not touched.
set -euo pipefail
cd "$(dirname "$0")/.."

XDG_CONFIG_HOME=$(mktemp -d)
export XDG_CONFIG_HOME
export COMPOSE_PROJECT_NAME=skali-factory-start-$$
export FACTORY_HTTP_PORT=${FACTORY_START_HTTP_PORT:-14000}
export FACTORY_SSH_PORT=${FACTORY_START_SSH_PORT:-14022}
export FACTORY_MCP_PORT=${FACTORY_START_MCP_PORT:-14001}
token_file=$XDG_CONFIG_HOME/skali-factory/agent-token

remove_gitea() {
    GITEA_SECRET_KEY=any docker compose -f gitea/compose.yaml down --volumes > /dev/null 2>&1
}
trap 'remove_gitea; rm -rf "$XDG_CONFIG_HOME"' EXIT

errors=0
expect() { # <name> <wanted> <actual>
    if [[ "$2" == "$3" ]]; then
        echo "ok   $1"
    else
        echo "FAIL $1: wanted '$2', got '$3'"
        errors=$((errors + 1))
    fi
}
start() {
    local output
    output=$(scripts/gitea.sh start 2>&1) || echo "$output"
}
agent_login() {
    curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' \
        -H "Authorization: token $(cat "$token_file")" \
        "http://skali-gitea.localhost:$FACTORY_HTTP_PORT/api/v1/user" || true
}

start
expect "a new machine gets a token that works" 200 "$(agent_login)"
expect "only you can read the token" 600 "$(stat -c %a "$token_file")"

first=$(< "$token_file")
start
expect "a token that works is kept" "$first" "$(< "$token_file")"

rm "$token_file"
start
expect "a lost token is replaced" 200 "$(agent_login)"

remove_gitea
start
expect "a token of an earlier Gitea is replaced" 200 "$(agent_login)"

mv "$XDG_CONFIG_HOME/skali-factory/env" "$XDG_CONFIG_HOME/env"
expect "Gitea's data without its secret key is refused" refused \
    "$(scripts/gitea.sh start > /dev/null 2>&1 && echo started || echo refused)"

[[ $errors -eq 0 ]]
