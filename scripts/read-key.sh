#!/usr/bin/env bash
# Makes a key that can only read one repo, for a program that follows it.
#   read-key.sh <project> <repo>
#
# Safe to run again: a key that is there stays.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh
source scripts/admin-lib.sh

project=${1:?give the project} repo=${2:?give the name of the repo}
log_in
exists "/repos/$project/$repo" || fail "There is no repo $project/$repo here."

folder=$config_dir/read-keys/$project-$repo
(umask 077 && mkdir -p "$folder")
[[ -f "$folder/key" ]] || ssh-keygen -q -t ed25519 -N '' -C "reads $project/$repo" -f "$folder/key"
public=$(cut -d ' ' -f 1,2 "$folder/key.pub")

api GET "/repos/$project/$repo/keys?limit=50"
if ! jq -e --arg key "$public" 'any(.[]; .key | startswith($key))' <<< "$reply" > /dev/null; then
    api POST "/repos/$project/$repo/keys" "$(jq -n --arg key "$public" --arg title "read-only $(date +%Y-%m-%dT%H%M%S)" \
        '{title: $title, key: $key, read_only: true}')"
fi

# Gitea's own key, under the name that it has in another Docker network
port=$(compose port gitea 2222)
hosts=$(ssh-keyscan -4 -p "${port##*:}" 127.0.0.1 2> /dev/null | sed -n 's/^[^# ][^ ]* /[skali-gitea]:2222 /p')
[[ -n "$hosts" ]] || fail "Gitea did not answer over SSH."
echo "$hosts" > "$folder/known_hosts"

echo "A key that can read $project/$repo, and nothing else, is in $folder"
