#!/usr/bin/env bash
# Makes projects and their repos in Gitea.
#
# A project is an organisation. Its repo `plan` holds every feature and
# story, its board shows them, and its other repos hold only code and pull
# requests.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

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
    if compose exec -T gitea gitea admin user list | awk '{print $2}' | grep -qx "$factory"; then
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

check_name() { # <what> <name>
    [[ "$2" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?$ ]] ||
        fail "The name of a $1 has only lowercase letters, digits and single hyphens: '$2'"
}

# Whoever ran `just admin` owns the projects.
find_owner() {
    api GET '/admin/users?limit=50'
    local owners
    owners=$(jq -r --arg factory "$factory" \
        '.[] | select(.is_admin and .login != $factory) | .login' <<< "$reply")
    owner=${FACTORY_OWNER:-$owners}
    [[ -n "$owner" ]] || fail "There is no administrator to own the project. Make your login first: just admin <name>"
    [[ "$owner" != *$'\n'* ]] || fail "There are several administrators. Say who owns the project: FACTORY_OWNER=<name> just project ..."
}

# Only pull requests change main, each as one commit.
protect_main() { # <project> <repo>
    exists "/repos/$1/$2/branch_protections/main" && return
    api POST "/repos/$1/$2/branch_protections" '{"rule_name":"main","enable_push":false,"enable_force_push":false}'
}

make_project() { # <name>
    local name=$1 title color columns board
    check_name project "$name"
    log_in

    if ! exists "/orgs/$name"; then
        find_owner
        api POST "/admin/users/$owner/orgs" "{\"username\":\"$name\",\"visibility\":\"private\"}"
        echo "Made the project '$name', owned by $owner."
    fi

    api GET "/orgs/$name/teams?limit=50"
    if ! jq -e 'any(.name == "agents")' <<< "$reply" > /dev/null; then
        api POST "/orgs/$name/teams" '{"name":"agents","permission":"write",
            "description":"The Claude sessions","includes_all_repositories":true,"can_create_org_repo":false,
            "units":["repo.code","repo.issues","repo.pulls","repo.projects","repo.releases"]}'
        api PUT "/teams/$(jq .id <<< "$reply")/members/$agent"
        echo "The agents can work in it."
    fi

    if ! exists "/repos/$name/plan"; then
        api POST "/orgs/$name/repos" '{"name":"plan","description":"The features and stories of this project",
            "private":true,"auto_init":true,"default_branch":"main"}'
        echo "Made its plan, for features and stories."
    fi
    api PATCH "/repos/$name/plan" '{"has_pull_requests":false,"has_wiki":false,"has_packages":false,"has_projects":false}'
    protect_main "$name" plan

    api GET "/orgs/$name/projects?limit=50"
    board=$(jq -r 'map(select(.title == "Stories"))[0].id // empty' <<< "$reply")
    if [[ -z "$board" ]]; then
        api POST "/orgs/$name/projects" '{"title":"Stories","description":"Every story, from Todo to Done","template_type":"none"}'
        board=$(jq .id <<< "$reply")
        echo "Made its board."
    fi
    api GET "/orgs/$name/projects/$board/columns"
    columns=$(jq -r '.[].title' <<< "$reply")
    while IFS='|' read -r title color; do
        grep -qxF "$title" <<< "$columns" ||
            api POST "/orgs/$name/projects/$board/columns" "{\"title\":\"$title\",\"color\":\"$color\"}"
    done <<< $'Todo|#6e7781\nIn progress|#1f6feb\nTo test|#bf8700\nDone|#1a7f37'

    echo "Plan:  $base/$name/plan"
    echo "Board: $base/$name/-/projects/$board"
}

# The page of a remote, without a login that its address may hold.
web_address() { # <git address>
    sed -E -e 's#^ssh://##' -e 's#^([a-z]+://)[^/@]*@#\1#' \
        -e 's#^[^/@]+@([^:/]+)(:[0-9]+/|[:/])#https://\1/#' -e 's#\.git$##' <<< "$1" | grep -E '^https?://' || true
}

make_repo() { # <project> <name> [path or address to copy from]
    local project=$1 name=$2 from=${3:-} release='' copy branch
    check_name repo "$name"
    log_in
    exists "/orgs/$project" || fail "There is no project '$project'. Make it first: just project $project"

    if exists "/repos/$project/$name"; then
        # an empty one is left from a copy that failed
        [[ -n "$from" ]] && jq -e .empty <<< "$reply" > /dev/null || fail "$project/$name exists already."
    fi

    if [[ -n "$from" ]]; then
        copy=$(mktemp -d)
        # shellcheck disable=SC2064
        trap "rm -rf '$copy'" EXIT
        # only main and the tags in its history: branches stay behind
        git clone --quiet --bare --single-branch --branch main "$from" "$copy" ||
            fail "Could not copy the branch main of $from."
        if [[ -d "$from" ]]; then
            release=$(web_address "$(git -C "$from" remote get-url origin 2> /dev/null || true)")
            branch=$(git -C "$from" rev-parse --verify --quiet refs/remotes/origin/main || true)
            [[ -z "$branch" || "$branch" == "$(git -C "$copy" rev-parse main)" ]] ||
                fail "main in $from differs from its origin/main. Bring them together first."
        else
            release=$(web_address "$from")
        fi
    fi

    if [[ "$status" == 404 ]]; then
        api POST "/orgs/$project/repos" "$(jq -n --arg name "$name" --argjson init "$([[ -z "$from" ]] && echo true || echo false)" \
            '{name: $name, private: true, auto_init: $init, default_branch: "main"}')"
    fi
    if [[ -n "$from" ]]; then
        # the login goes in the environment, where other programs cannot list it
        GIT_CONFIG_COUNT=2 GIT_CONFIG_KEY_0=credential.helper GIT_CONFIG_VALUE_0='' \
            GIT_CONFIG_KEY_1=http.extraHeader \
            GIT_CONFIG_VALUE_1="Authorization: Basic $(printf '%s' "$factory:$password" | base64 -w0)" \
            git -C "$copy" push --quiet "$base/$project/$name.git" main --tags
    fi

    # Stories live in the plan. The website is the release target: only an
    # administrator can change it, so an agent cannot send a release elsewhere.
    api PATCH "/repos/$project/$name" "$(jq -n --arg website "$release" '{
        website: $website, default_branch: "main",
        has_issues: false, has_projects: false, has_wiki: false,
        allow_squash_merge: true, allow_merge_commits: false, allow_rebase: false,
        allow_rebase_explicit: false, allow_fast_forward_only_merge: false,
        default_merge_style: "squash", default_delete_branch_after_merge: true}')"
    protect_main "$project" "$name"

    echo "Made $base/$project/$name"
    [[ -z "$from" ]] || echo "Copied main at $(git -C "$copy" log -1 --format='%h %s' main)"
    echo "Release target: ${release:-none yet}"
}

case "${1:-}" in
    project)
        make_project "${2:?give the name of the project}"
        ;;
    repo)
        make_repo "${2:?give the project}" "${3:?give the name of the repo}" "${4:-}"
        ;;
    *)
        echo "usage: $0 project <name> | repo <project> <name> [path or address to copy from]" >&2
        exit 2
        ;;
esac
