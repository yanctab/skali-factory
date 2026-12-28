#!/usr/bin/env bash
# Makes your own login in Gitea, and lets your git in without a password:
# over SSH with your key, and over http with an access token. Safe to run
# again: it only adds what is missing.
#   admin.sh <name>
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh
source scripts/admin-lib.sh

name=${1:?give the name of the administrator}
[[ "$name" != "$agent" && "$name" != "$factory" ]] ||
    fail "'$name' is an account of the factory itself. Take another name."

# the tests have a folder of their own, so that yours stays as it is
ssh_dir=${FACTORY_SSH_DIR:-$HOME/.ssh}
logins=$config_dir/git-credentials

make_login() {
    if exists "/users/$name"; then
        [[ "$(jq .is_admin <<< "$reply")" == true ]] || fail "'$name' exists already, and is not an administrator."
        echo "The login '$name' is there already."
        return
    fi
    compose exec -T gitea gitea admin user create --admin \
        --username "$name" --email "$name@factory.local" \
        --random-password --must-change-password
    echo "Log in at $base with that password, and choose your own. Until then git works over SSH only."
}

# Prints your public key. The key that ssh takes by itself comes first.
find_key() {
    local file
    for file in id_ed25519 id_ecdsa id_rsa; do
        [[ -f "$ssh_dir/$file" && -f "$ssh_dir/$file.pub" ]] || continue
        echo "$ssh_dir/$file.pub"
        return
    done
}

add_key() {
    local file key keys port host=skali-gitea.localhost
    file=$(find_key)
    if [[ -n "$file" ]]; then
        echo "Your SSH key: $file"
    else
        (umask 077 && mkdir -p "$ssh_dir")
        file=$ssh_dir/id_ed25519.pub
        [[ ! -e "$ssh_dir/id_ed25519" && ! -e "$file" ]] ||
            fail "$ssh_dir/id_ed25519 has only one of its two files. Repair it first."
        # with somebody at the keyboard it asks for a passphrase
        if [[ -t 0 ]]; then
            ssh-keygen -q -t ed25519 -f "$ssh_dir/id_ed25519"
        else
            ssh-keygen -q -t ed25519 -N '' -f "$ssh_dir/id_ed25519"
        fi
        echo "Made an SSH key: $file"
    fi
    key=$(awk '{print $1, $2; exit}' "$file")
    api GET "/users/$name/keys?limit=50"
    if ! jq -e --arg key "$key" 'any(.key | split(" ")[:2] | join(" ") == $key)' <<< "$reply" > /dev/null; then
        api POST "/admin/users/$name/keys" "$(jq -n --arg key "$key" --arg title "$(hostname), $(date '+%Y-%m-%d %H:%M:%S')" '{key: $key, title: $title}')"
        echo "Gitea knows it now."
    fi

    # Gitea's own key, so that ssh does not ask whether to trust it. Only this
    # machine can answer on this address.
    port=$(compose port gitea 2222)
    port=${port##*:}
    # -4: the name also has an IPv6 address, where Gitea does not listen
    keys=$(ssh-keyscan -4 -T 10 -p "$port" "$host" 2> /dev/null | grep -v '^#') ||
        fail "Gitea does not answer over SSH on port $port."
    touch "$ssh_dir/known_hosts"
    # another Gitea was here before: its key would make ssh refuse this one
    ssh-keygen -R "[$host]:$port" -f "$ssh_dir/known_hosts" > /dev/null 2>&1 || true
    echo "$keys" >> "$ssh_dir/known_hosts"
    ssh_address=ssh://git@$host:$port
}

# For addresses that start with http, such as those the agents use.
add_token() {
    local token status=""
    token=$(printf 'url=%s\nusername=%s\n\n' "$base" "$name" |
        git credential-store --file "$logins" get 2> /dev/null | sed -n 's/^password=//p')
    [[ -z "$token" ]] || status=$(curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' \
        --config - "$base/api/v1/user" <<< "header = \"Authorization: token $token\"") || true
    if [[ -z "$token" || "$status" == 401 ]]; then
        token=$(compose exec -T gitea gitea admin user generate-access-token --raw --username "$name" \
            --token-name "git-$(hostname)-$(date +%Y%m%d%H%M%S)" --scopes write:repository,read:user)
        rm -f "$logins"
        printf 'url=%s\nusername=%s\npassword=%s\n\n' "$base" "$name" "$token" |
            (umask 077 && git credential-store --file "$logins" store)
        echo "Made an access token for git, in $logins."
    fi
    # the empty one drops the helpers for other addresses
    git config --global --unset-all "credential.$base.helper" || true
    git config --global --add "credential.$base.helper" ""
    git config --global --add "credential.$base.helper" "store --file \"$logins\""
}

log_in
make_login
add_key
add_token
echo "Your git reaches Gitea without a password. Clone over SSH:"
echo "  git clone $ssh_address/<project>/<repo>.git"
