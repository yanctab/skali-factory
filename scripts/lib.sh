# Shared by the scripts that work with the factory's Gitea. Source it from
# the top folder of the repo.
# shellcheck shell=bash

# outside the repo, so that every worktree uses the same files
config_dir=${XDG_CONFIG_HOME:-$HOME/.config}/skali-factory
env_file=$config_dir/env
# what the interface reads when it starts
export FACTORY_UI_CONFIG_DIR=$config_dir/ui
# the account that the Claude sessions use
agent=agent

# Gitea's CLI, logged in as that account and apart from a login of your own
export GITEA_CLI_CONFIG_DIR=$config_dir/gt
export GITEA_CLI_NO_UPDATE_NOTIFIER=1
# another tool, Graphite, has a program with the same name. All that it writes is
# read first: in a pipe to grep -q, gt can be killed while it is still writing.
has_gt() {
    local version
    version=$(gt --version 2> /dev/null) || return
    grep -q '^https://gitea.com/gitea/cli/' <<< "$version"
}

# The lowest just that setup accepts, and the one that Ubuntu 24.04 packages.
# scripts/test-just.sh runs the justfile with it.
just_version_min=1.21.0

# The Node and pnpm major versions of the interface, the same as skali's
node_major=22
# shellcheck disable=SC2034  # used by setup.sh
pnpm_major=10

# Installs what the interface needs, and brings ui/pnpm-lock.yaml up to date
# with a changed ui/package.json. On GitHub's machines pnpm only checks it.
frontend_install() {
    command -v pnpm > /dev/null 2>&1 || { echo "pnpm is missing. Install it with just setup." >&2; return 1; }
    # two installs into the same node_modules at once can break it
    flock ui pnpm --dir ui install --loglevel=warn --config.confirmModulesPurge=false >&2
}

# Runs the interface's Prettier with its configuration.
frontend_prettier() {
    ui/node_modules/.bin/prettier --config ui/lint/prettier.json "$@"
}

# Runs the interface's ESLint with its configuration. A warning fails, too.
frontend_eslint() {
    ui/node_modules/.bin/eslint --config ui/lint/eslint.config.js --max-warnings 0 "$@"
}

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

# Where the backups go: FACTORY_BACKUP_DIR, from the environment or env_file.
# Nothing when the developer has not chosen yet.
backup_dir() {
    [[ -z "${FACTORY_BACKUP_DIR:-}" ]] || { echo "$FACTORY_BACKUP_DIR"; return; }
    sed -n 's/^FACTORY_BACKUP_DIR=//p' "$env_file" 2> /dev/null | tail -n 1
}
list_backups() { # oldest first
    [[ -d "$(backup_dir)" ]] || return 0
    find "$(backup_dir)" -maxdepth 1 -type f \
        -regex '.*/gitea-[0-9]+-[0-9]+-[0-9]+T[0-9]+\.tar\.gz\.age' 2> /dev/null | sort
}
