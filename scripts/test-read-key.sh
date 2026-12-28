#!/usr/bin/env bash
# Makes a read-only key in a Gitea of its own, and tries it over SSH.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/test-lib.sh
own_gitea read-key "${FACTORY_READ_KEY_PORT:-22000}"
start
scripts/gitea.sh admin owner > /dev/null 2>&1
scripts/project.sh project club > /dev/null
scripts/project.sh repo club app > /dev/null
scripts/project.sh repo club other > /dev/null
folder=$XDG_CONFIG_HOME/skali-factory/read-keys/club-app
as_key() { # <git arguments>
    # the name in the other network is this machine here
    GIT_SSH_COMMAND="ssh -F /dev/null -i $folder/key -o IdentitiesOnly=yes -o IdentityAgent=none -o BatchMode=yes \
        -o HostName=127.0.0.1 -o HostKeyAlias=[skali-gitea]:2222 -o StrictHostKeyChecking=yes \
        -o UserKnownHostsFile=$folder/known_hosts" git "$@" > /dev/null 2>&1 && echo "done" || echo refused
}
address=ssh://git@skali-gitea:$FACTORY_SSH_PORT/club

expect "a repo that is not there is refused" 1 "$(scripts/read-key.sh club none 2>&1 | grep -c 'no repo club/none')"
scripts/read-key.sh club app > /dev/null
expect "only you can read the key" 600 "$(stat -c %a "$folder/key")"
expect "it reads the repo" "done" "$(as_key clone "$address/app.git" "$XDG_CONFIG_HOME/app")"
expect "and no other" refused "$(as_key clone "$address/other.git" "$XDG_CONFIG_HOME/other")"
expect "it cannot write" refused "$(as_key -C "$XDG_CONFIG_HOME/app" push origin HEAD:refs/heads/new)"
before=$(< "$folder/key.pub")
scripts/read-key.sh club app > /dev/null
expect "again keeps the key" "$before done" "$(< "$folder/key.pub") $(as_key ls-remote "$address/app.git")"

[[ $errors -eq 0 ]]
