# Shared by the tests. Source it from the top folder of the repo.
# shellcheck shell=bash

errors=0
expect() { # <name> <wanted> <actual>
    if [[ "$2" == "$3" ]]; then
        echo "ok   $1"
    else
        echo "FAIL $1: wanted '$2', got '$3'"
        errors=$((errors + 1))
    fi
}

port_in_use() { # <port>
    (exec 3<> "/dev/tcp/127.0.0.1/$1") 2> /dev/null
}

# Ports of this run's own, for Gitea, MCP, the interface and SSH. Tests run at
# the same time from several folders, so a run locks a block of ten ports for as
# long as it lasts, and passes over a block where another program listens.
claim_ports() {
    local dir first lock
    # not TMPDIR, which may differ between the runs that must see each other
    dir=/tmp/skali-factory-test-ports-$(id -u)
    mkdir -p "$dir"
    for ((first = 25000; first < 32000; first += 10)); do
        exec {lock}> "$dir/$first"
        if flock --nonblock "$lock" && ! port_in_use "$first" && ! port_in_use $((first + 1)) &&
            ! port_in_use $((first + 2)) && ! port_in_use $((first + 3)); then
            export FACTORY_HTTP_PORT=$first FACTORY_MCP_PORT=$((first + 1))
            export FACTORY_UI_PORT=$((first + 2)) FACTORY_SSH_PORT=$((first + 3))
            return
        fi
        exec {lock}>&-
    done
    echo "No free ports for the tests between 25000 and 32000." >&2
    exit 1
}

# A Gitea of the test's own: its name, ports, data and configuration folder.
# The factory's Gitea is not touched.
own_gitea() { # <name>
    XDG_CONFIG_HOME=$(mktemp -d)
    export XDG_CONFIG_HOME
    # `just admin` changes git's settings and the SSH folder: not yours
    export GIT_CONFIG_GLOBAL=$XDG_CONFIG_HOME/gitconfig FACTORY_SSH_DIR=$XDG_CONFIG_HOME/ssh
    export COMPOSE_PROJECT_NAME=skali-factory-$1-$$
    claim_ports
    token_file=$XDG_CONFIG_HOME/skali-factory/agent-token
    base=http://skali-gitea.localhost:$FACTORY_HTTP_PORT
    trap 'remove_gitea; rm -rf "$XDG_CONFIG_HOME"' EXIT
}
remove_gitea() {
    GITEA_SECRET_KEY=any docker compose -f gitea/compose.yaml down --volumes > /dev/null 2>&1
}
start() {
    local output
    output=$(scripts/gitea.sh start 2>&1) || echo "$output"
}

# As the agents' account.
agent_api() { # <method> <path> [body]
    curl --silent --max-time 10 -X "$1" -H "Authorization: token $(< "$token_file")" \
        -H 'Content-Type: application/json' ${3:+-d "$3"} "$base/api/v1$2"
}
agent_status() { # <method> <path> [body]
    curl --silent --max-time 10 --output /dev/null --write-out '%{http_code}' -X "$1" \
        -H "Authorization: token $(< "$token_file")" \
        -H 'Content-Type: application/json' ${3:+-d "$3"} "$base/api/v1$2" || true
}
