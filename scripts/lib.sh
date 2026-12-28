# Shared by the scripts that work with the factory's Gitea. Source it from
# the top folder of the repo.
# shellcheck shell=bash

# outside the repo, so that every worktree uses the same files
config_dir=${XDG_CONFIG_HOME:-$HOME/.config}/skali-factory
env_file=$config_dir/env
# the account that the Claude sessions use
agent=agent

compose() {
    docker compose --env-file "$env_file" -f gitea/compose.yaml "$@"
}

url() { # <name> <service> <port in the container>
    local address
    address=$(compose port "$2" "$3")
    echo "http://$1.localhost:${address##*:}"
}

random_key() {
    head -c 32 /dev/urandom | base64 | tr -d '/+=\n'
}
