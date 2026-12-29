# Talks to Gitea's API as an administrator. Source it after lib.sh.
# shellcheck shell=bash

# Changes that only an administrator can make go through an account of the
# scripts' own. It gets a new password in every run, and nobody keeps it.
factory=factory

fail() {
    echo "$1" >&2
    exit 1
}

log_in() {
    [[ -f "$env_file" ]] && compose exec -T gitea true 2> /dev/null || fail "Gitea does not run. Start it with just dev."
    base=$(url skali-gitea gitea 3000)
    password=$(random_key)
    local users
    users=$(compose exec -T gitea gitea admin user list | awk '{print $2}')
    if grep -qx "$factory" <<< "$users"; then
        compose exec -T gitea gitea admin user change-password --username "$factory" \
            --password "$password" --must-change-password=false > /dev/null
    else
        compose exec -T gitea gitea admin user create --admin --username "$factory" \
            --email "$factory@factory.local" --password "$password" --must-change-password=false > /dev/null
    fi
}

request() { # <method> <path> [body]; sets status and reply
    local output
    output=$(curl --silent --show-error --max-time 30 --request "$1" --config - \
        --header 'Content-Type: application/json' ${3:+--data "$3"} \
        --write-out '\n%{http_code}' "$base/api/v1$2" <<< "user = \"$factory:$password\"")
    status=${output##*$'\n'}
    reply=${output%$'\n'*}
}
api() { # <method> <path> [body]; sets reply, stops at an error
    request "$@"
    [[ "$status" == 2* ]] || fail "Gitea refused $1 $2 ($status): $(jq -r '.message // .' <<< "$reply" 2> /dev/null || echo "$reply")"
}
exists() { # <path>
    request GET "$1"
    case "$status" in
        200) return 0 ;;
        404) return 1 ;;
        *) fail "Gitea answered $status for $1." ;;
    esac
}
