#!/usr/bin/env bash
# Starts, stops and shows the factory's Gitea and its MCP server.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/lib.sh

token_file=$config_dir/agent-token

# Gitea encrypts stored tokens with this key, so it is made once and kept.
ensure_secret_key() {
    [[ -f "$env_file" ]] && grep -q '^GITEA_SECRET_KEY=.' "$env_file" && return
    if docker volume inspect "${COMPOSE_PROJECT_NAME:-skali-factory}_data" > /dev/null 2>&1; then
        echo "Gitea has data, but $env_file with its secret key is missing. Put it back first." >&2
        exit 1
    fi
    mkdir -p "$config_dir"
    local key
    key=$(random_key)
    (umask 077 && echo "GITEA_SECRET_KEY=$key" >> "$env_file")
    echo "Made a secret key in $env_file. It is part of each backup."
}

# Boards of an organisation need write:organization. What the agents can do
# with it depends on their team, so they must never own an organisation.
new_agent_token() { # <token name>
    local token
    token=$(compose exec -T gitea gitea admin user generate-access-token --raw \
        --username "$agent" --token-name "$1" --scopes "$(< gitea/agent-scopes)")
    (umask 077 && echo "$token" > "$token_file")
    echo "Made a token for '$agent' in $token_file."
}

token_name() {
    echo "$(hostname)-$(date +%Y%m%d%H%M%S)"
}

# Gitea shows and removes tokens only with a password, so the account gets a
# new one that nobody keeps.
replace_agent_token() {
    local name password tokens id
    name=$(token_name)
    password=$(random_key)
    compose exec -T gitea gitea admin user change-password --username "$agent" \
        --password "$password" --must-change-password=false > /dev/null
    new_agent_token "$name"
    api() { # <method> <path>
        curl --fail --silent --show-error --max-time 10 --request "$1" \
            --config - "$(url skali-gitea gitea 3000)/api/v1/users/$agent/tokens$2" <<< "user = \"$agent:$password\""
    }
    tokens=$(api GET '?limit=50')
    for id in $(jq --arg name "$name" '.[] | select(.name != $name) | .id' <<< "$tokens"); do
        api DELETE "/$id"
        echo "Removed old token $id."
    done
}

log_in_gt() {
    if ! has_gt; then
        echo "gt, Gitea's CLI, is missing. Install it with just setup, then run just dev again." >&2
        return
    fi
    mkdir -p "$GITEA_CLI_CONFIG_DIR"
    gt auth login --host "$(url skali-gitea gitea 3000)" --with-token \
        --credential-store file --yes < "$token_file"
}

# The agents' account is no administrator.
ensure_agent() {
    if ! compose exec -T gitea gitea admin user list | awk '{print $2}' | grep -qx "$agent"; then
        # nobody logs in with the password, so it is not shown
        compose exec -T gitea gitea admin user create --username "$agent" \
            --email "$agent@factory.local" --random-password \
            --must-change-password=false > /dev/null
        echo "Made the account '$agent' in Gitea."
    fi
    if [[ -s "$token_file" ]]; then
        local status
        status=$(curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' \
            --config - "$(url skali-gitea gitea 3000)/api/v1/user" \
            <<< "header = \"Authorization: token $(< "$token_file")\"") || true
        case "$status" in
            200) return ;;
            401) echo "Gitea does not know the token in $token_file." ;;
            *)
                echo "Could not check the agents' token: Gitea answered $status." >&2
                exit 1
                ;;
        esac
    fi
    new_agent_token "$(token_name)"
}

case "${1:-}" in
    start)
        ensure_secret_key
        compose up --detach --wait --wait-timeout 90
        ensure_agent
        log_in_gt
        echo "Gitea: $(url skali-gitea gitea 3000)"
        echo "MCP:   $(url skali-gitea-mcp mcp 8080)/mcp"
        ;;
    stop)
        compose down
        ;;
    status)
        compose ps
        backup=$(list_backups | tail -n 1)
        if [[ -z "$(backup_dir)" ]]; then
            echo "Backup: none. Choose where they go with just backup-folder."
        elif [[ -z "$backup" ]]; then
            echo "Backup: none in $(backup_dir). Make one with just backup, and one every day with just backup-daily."
        else
            echo "Backup: $backup"
            [[ -z "$(find "$backup" -mtime +1)" ]] ||
                echo "It is more than two days old. See: journalctl --user -u skali-factory-backup"
        fi
        ;;
    logs)
        compose logs --follow --tail 100
        ;;
    admin)
        name=${2:?give the name of the administrator}
        compose exec gitea gitea admin user create --admin \
            --username "$name" --email "$name@factory.local" \
            --random-password --must-change-password
        ;;
    agent-token)
        replace_agent_token
        log_in_gt
        ;;
    gt)
        shift
        has_gt || { echo "gt, Gitea's CLI, is missing. Install it with just setup." >&2; exit 1; }
        exec gt "$@"
        ;;
    *)
        echo "usage: $0 start|stop|status|logs|admin <name>|agent-token|gt <arguments>" >&2
        exit 2
        ;;
esac
