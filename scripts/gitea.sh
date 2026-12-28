#!/usr/bin/env bash
# Starts, stops and shows the factory's Gitea and its MCP server.
set -euo pipefail
cd "$(dirname "$0")/.."

# outside the repo, so that every worktree uses the same files
config_dir=${XDG_CONFIG_HOME:-$HOME/.config}/skali-factory
env_file=$config_dir/env
token_file=$config_dir/agent-token
agent=agent

# Gitea encrypts stored tokens with this key, so it is made once and kept.
ensure_secret_key() {
    [[ -f "$env_file" ]] && grep -q '^GITEA_SECRET_KEY=.' "$env_file" && return
    if docker volume inspect skali-factory_data > /dev/null 2>&1; then
        echo "Gitea has data, but $env_file with its secret key is missing. Put it back first." >&2
        exit 1
    fi
    mkdir -p "$config_dir"
    local key
    key=$(head -c 32 /dev/urandom | base64 | tr -d '/+=\n')
    (umask 077 && echo "GITEA_SECRET_KEY=$key" >> "$env_file")
    echo "Made a secret key in $env_file. Keep a copy with the backups."
}

compose() {
    docker compose --env-file "$env_file" -f gitea/compose.yaml "$@"
}

url() { # <service> <port in the container>
    echo "http://$(compose port "$1" "$2" | sed 's/127.0.0.1/localhost/')"
}

# The agents' account is no administrator, and its token reaches only repos,
# issues and boards.
ensure_agent() {
    if ! compose exec -T gitea gitea admin user list | awk '{print $2}' | grep -qx "$agent"; then
        # nobody logs in with the password, so it is not shown
        compose exec -T gitea gitea admin user create --username "$agent" \
            --email "$agent@factory.local" --random-password \
            --must-change-password=false > /dev/null
        echo "Made the account '$agent' in Gitea."
    fi
    [[ -s "$token_file" ]] && return
    local token
    token=$(compose exec -T gitea gitea admin user generate-access-token --raw \
        --username "$agent" --token-name "$(hostname)-$(date +%Y%m%d%H%M%S)" \
        --scopes write:repository,write:issue,read:organization,read:user)
    (umask 077 && echo "$token" > "$token_file")
    echo "Made a token for it in $token_file."
}

case "${1:-}" in
    start)
        ensure_secret_key
        compose up --detach --wait --wait-timeout 90
        ensure_agent
        echo "Gitea: $(url gitea 3000)"
        echo "MCP:   $(url mcp 8080)/mcp"
        ;;
    stop)
        compose down
        ;;
    status)
        compose ps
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
    *)
        echo "usage: $0 start|stop|status|logs|admin <name>" >&2
        exit 2
        ;;
esac
