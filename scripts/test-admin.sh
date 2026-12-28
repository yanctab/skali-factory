#!/usr/bin/env bash
# Checks what `just admin` sets up: a login, an SSH key and an access token.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/test-lib.sh
own_gitea admin "${FACTORY_ADMIN_PORT:-18000}"
unset GIT_CONFIG_COUNT GIT_ASKPASS
export GIT_TERMINAL_PROMPT=0

admin() {
    scripts/gitea.sh admin "$@" < /dev/null 2>&1
}
result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}
over_ssh() { # <git arguments>
    GIT_SSH_COMMAND="ssh -F none -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes \
        -o UserKnownHostsFile=$FACTORY_SSH_DIR/known_hosts -i $FACTORY_SSH_DIR/$1" git "${@:2}"
}
# everything that a second run could change
state() {
    (cd "$XDG_CONFIG_HOME" && cat "$FACTORY_SSH_DIR"/id_* "$FACTORY_SSH_DIR/known_hosts" gitconfig skali-factory/git-credentials | sort | sha256sum)
}

start
yours=$(sha256sum "$HOME/.gitconfig" "$HOME/.ssh/known_hosts" 2> /dev/null || true)
said=$(admin owner) || echo "$said"
ssh=ssh://git@skali-gitea.localhost:$FACTORY_SSH_PORT
expect "a new login gets a password" 1 "$(grep -ci 'generated random password' <<< "$said")"
expect "without a key one is made" "1 600" \
    "$(grep -c 'Made an SSH key' <<< "$said") $(stat -c %a "$FACTORY_SSH_DIR/id_ed25519")"
expect "only you can read the token" 600 "$(stat -c %a "$XDG_CONFIG_HOME/skali-factory/git-credentials")"
expect "the token is not shown" 0 \
    "$(grep -cF "$(sed -E 's#.*:([^@]+)@.*#\1#' "$XDG_CONFIG_HOME/skali-factory/git-credentials")" <<< "$said" || true)"

scripts/project.sh project club > /dev/null
expect "git gets in over SSH, without a question" "done" "$(result over_ssh id_ed25519 clone "$ssh/club/plan.git" "$XDG_CONFIG_HOME/one")"
# as you do at the first login; Gitea refuses the token until then
(source scripts/lib.sh && compose exec -T gitea gitea admin user must-change-password --unset owner > /dev/null)
expect "and over http" "done" "$(result git clone "$base/club/plan.git" "$XDG_CONFIG_HOME/two")"
git -C "$XDG_CONFIG_HOME/two" checkout --quiet -b try
expect "it can push over http" "done" "$(result git -C "$XDG_CONFIG_HOME/two" push origin try)"
expect "the token cannot change the projects" 403 \
    "$(curl --silent --output /dev/null --write-out '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{"username":"more"}' \
        --config - "$base/api/v1/orgs" <<< "header = \"Authorization: token $(sed -E 's#.*:([^@]+)@.*#\1#' "$XDG_CONFIG_HOME/skali-factory/git-credentials")\"")"

before=$(state)
admin owner > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "a second run changes nothing" "$before" "$(state)"
sed -i -E 's#:[^:@]+@#:wrong@#' "$XDG_CONFIG_HOME/skali-factory/git-credentials"
admin owner > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "a token that does not work is replaced" "done" "$(result git ls-remote "$base/club/plan.git")"

# a machine that has a key already
rm "$FACTORY_SSH_DIR"/*
ssh-keygen -q -t rsa -b 3072 -N '' -f "$FACTORY_SSH_DIR/id_rsa"
echo "[skali-gitea.localhost]:$FACTORY_SSH_PORT $(cut -d ' ' -f 1,2 "$FACTORY_SSH_DIR/id_rsa.pub")" > "$FACTORY_SSH_DIR/known_hosts"
echo "github.com ssh-ed25519 kept" >> "$FACTORY_SSH_DIR/known_hosts"
key=$(sha256sum "$FACTORY_SSH_DIR/id_rsa")
admin owner > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "an existing key is used and not changed" "$key id_rsa id_rsa.pub" \
    "$(sha256sum "$FACTORY_SSH_DIR/id_rsa") $(cd "$FACTORY_SSH_DIR" && echo id_*)"
expect "git gets in with it, also when an earlier Gitea had another key" "done" \
    "$(result over_ssh id_rsa ls-remote "$ssh/club/plan.git")"
expect "the other known hosts are kept" 1 "$(grep -c '^github.com ssh-ed25519 kept$' "$FACTORY_SSH_DIR/known_hosts")"

expect "the agents' account does not become an administrator" "refused false" \
    "$(result admin agent) $(agent_api GET /user | jq .is_admin)"
expect "your own git and SSH settings are not touched by the tests" "$yours" \
    "$(sha256sum "$HOME/.gitconfig" "$HOME/.ssh/known_hosts" 2> /dev/null || true)"

[[ $errors -eq 0 ]]
