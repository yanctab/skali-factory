#!/usr/bin/env bash
# Syncs from a Gitea of its own to a folder that stands in for GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/test-lib.sh
own_gitea sync "${FACTORY_SYNC_PORT:-20000}"
# settings that a Claude session gives git
unset GIT_CONFIG_COUNT
hub=$XDG_CONFIG_HOME/github
export hub SYNC_SECONDS=0
mkdir -p "$hub/bin"
# The file "checks" holds the runs, and "pull" the open pull request. One is
# open until its commit is on main, as on GitHub.
cat > "$hub/bin/gh" << 'STUB'
#!/bin/bash
echo "$*" >> "$hub/calls"
case "$1 $2" in
    "run list")
        [[ "$*" == *databaseId* ]] || exec cat "$hub/checks"
        [[ "$(< "$hub/checks")" == '[]' ]] || echo 7
        ;;
    "run watch") cp "$hub/after" "$hub/checks" ;;
    "pr list") cat "$hub/pull" 2> /dev/null || true ;;
    "pr create")
        [[ ! -e "$hub/no-pull" ]] || exit 1
        while [[ $# -gt 0 ]]; do [[ "$1" == --body-file ]] && cp "$2" "$hub/text"; shift; done
        echo "https://github.com/club/app/pull/1" | tee "$hub/pull"
        ;;
esac
STUB
chmod +x "$hub/bin/gh"

sync() { # <answer> <repo>: as a person in a terminal
    printf '%s\n' "$1" | PATH="$hub/bin:$PATH" script --quiet --return --command "scripts/sync.sh club $2" /dev/null 2>&1 | tr -d '\r'
}
result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}
says() { # <text> <answer> <repo>: how often a sync says it
    sync "$2" "$3" > "$hub/said" || true
    grep -c -- "$1" "$hub/said" || true
}
agent_git() { # as the agents' account
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="http.$base.extraHeader" \
        GIT_CONFIG_VALUE_0="Authorization: token $(< "$token_file")" git "$@"
}
there() { # <repo> <ref>
    git -C "$hub/$1.git" rev-parse --verify --quiet "$2" || echo none
}
merge() { # <repo> <branch> <title>: a pull request in Gitea
    local pull
    pull=$(agent_api POST "/repos/club/$1/pulls" "$(jq -n --arg b "$2" --arg t "$3" '{title: $t, base: "main", head: $b}')" | jq .number)
    for _ in $(seq 20); do
        [[ "$(agent_api GET "/repos/club/$1/pulls/$pull" | jq .mergeable)" == true ]] && break
        sleep 0.5
    done
    agent_api POST "/repos/club/$1/pulls/$pull/merge" '{"Do":"squash"}' > /dev/null
}
change() { # <repo> <file> [text]: a commit on its main in Gitea
    local name=add-${2//[^a-z]/-}
    agent_api POST "/repos/club/$1/contents/$2" "$(jq -n --arg c "$(printf '%s' "${3:-text}" | base64 -w0)" --arg b "$name" \
        '{content: $c, message: "feat: add file", new_branch: $b}')" > /dev/null
    merge "$1" "$name" "feat: add $2"
}
here() { # <repo>: main in Gitea
    agent_api GET "/repos/club/$1/branches/main" | jq -r .commit.id
}
checks() { # <status> <conclusion>
    echo "[{\"status\": \"completed\", \"conclusion\": \"success\"}, {\"status\": \"$1\", \"conclusion\": \"$2\"}]" > "$hub/checks"
}

start
scripts/gitea.sh admin owner > /dev/null 2>&1
scripts/project.sh project club > /dev/null
git config --global user.name test
git config --global user.email test@factory.local
for name in part app; do
    git init --quiet --bare --initial-branch main "$hub/$name.git"
    git init --quiet --initial-branch main "$hub/$name"
    git -C "$hub/$name" commit --quiet --allow-empty -m "feat: start"
    git -C "$hub/$name" push --quiet "$hub/$name.git" main
    git -C "$hub/$name" remote add origin "git@github.com:club/$name.git"
    scripts/project.sh repo club "$name" "$hub/$name" > /dev/null
    # from here on, this address is the folder
    git config --global "url.$hub/$name.git.insteadOf" "git@github.com:club/$name.git"
done

expect "it needs a person at a terminal" refused "$(result scripts/sync.sh club app)"
expect "without changes there is nothing to do" 1 "$(says 'has everything already' y app)"

# a repo without checks
change app one.txt
before=$(there app main)
expect "it shows what is new" 1 "$(says 'feat: add one.txt' n app)"
expect "without a yes nothing changes on GitHub" "$before none" "$(there app main) $(there app candidate)"
expect "with a yes there is a pull request, and main waits" "1 $before $(here app)" \
    "$(says 'The pull request: https://github.com/club/app/pull/1' y app) $(there app main) $(there app candidate)"
expect "it is a draft, since the button would make another commit" 1 "$(grep -c -- 'pr create.*--draft' "$hub/calls")"
expect "that says what is new" 1 "$(grep -c 'feat: add one.txt' "$hub/text")"
expect "a no keeps it open" "$before" "$(sync n app > /dev/null; there app main)"
expect "the second run says that nothing checks it, and puts it on main" "1 $(here app) none" \
    "$(says 'has no checks' y app) $(there app main) $(there app candidate)"
rm "$hub/pull"

# one with checks
change app .github/workflows/ci.yml $'on:\n  push:\n    branches: [candidate]'
agent_api POST /repos/club/app/tags '{"tag_name":"v1.0.0","message":"Release"}' > /dev/null
before=$(there app main) first=$(here app)
touch "$hub/no-pull"
expect "it says so when the pull request cannot be opened" 1 "$(says 'could not be opened' y app)"
rm "$hub/no-pull"
expect "and the next run opens it" "1 $first" "$(says 'Its checks run now' y app) $(there app candidate)"
echo '[]' > "$hub/checks"
expect "main waits when no checks started" "1 $before" "$(says 'have not started' y app) $(there app main)"
checks in_progress ""
expect "and while they run" "1 $before" "$(says 'still running' y app) $(there app main)"
checks completed failure
expect "and when they failed" "1 $before" "$(says 'checks failed' y app) $(there app main)"
change app two.txt
expect "a fix goes to the same pull request" "1 $(here app) 3" \
    "$(says 'Its checks run now' y app) $(there app candidate) $(grep -c 'pr create' "$hub/calls")"
first=$(here app)
checks completed success
change app three.txt
expect "the commit that was checked goes to main, with its tag, and not what came later" "1 $first $(git -C "$hub/app.git" rev-parse "$first")" \
    "$(says 'more since then' y app) $(there app main) $(there app candidate | sed "s/none/$first/")"
expect "the tag is there" "$(agent_api GET /repos/club/app/tags | jq -r '.[0].commit.sha')" "$(there app 'v1.0.0^{commit}')"
expect "the checks were those of this commit" 1 "$(grep 'run list' "$hub/calls" | tail -n 1 | grep -c -- "--commit $first")"
rm "$hub/pull"
sync y app > /dev/null
sync y app > /dev/null
expect "and then the rest" "$(here app)" "$(there app main)"
rm "$hub/pull"

# as the session that orchestrates, without a terminal
session() { # <step...>
    PATH="$hub/bin:$PATH" scripts/sync.sh club app "$@" < /dev/null > "$hub/said" 2>&1
}
change app five.txt
before=$(there app main) first=$(here app)
checks completed success && mv "$hub/checks" "$hub/after"
checks in_progress ""
expect "a session opens one, and waits for its checks" "done 1 $before $first" \
    "$(result session --open) $(grep -c "after the developer's yes: --main ${first:0:12}" "$hub/said") $(there app main) $(there app candidate)"
expect "opening it again changes nothing" "done $before" "$(result session --open) $(there app main)"
expect "it cannot put another commit on main" "refused refused $before" \
    "$(result session --main "${before:0:12}") $(result session --main) $(there app main)"
checks completed failure
expect "nor one whose checks failed" "refused $before" "$(result session --main "$first") $(there app main)"
checks completed success
expect "but the approved one it can" "done $first none" \
    "$(result session --main "${first:0:12}") $(there app main) $(there app candidate)"
rm "$hub/pull"
expect "with nothing open there is nothing to put on main" refused "$(result session --main "$first")"
change app six.txt
checks in_progress "" && cp "$hub/checks" "$hub/now"
checks completed failure && mv "$hub/checks" "$hub/after" && mv "$hub/now" "$hub/checks"
expect "it hears that the checks failed" "refused 1" "$(result session --open) $(grep -c 'checks failed' "$hub/said")"
checks completed success
session --main "$(here app)"
rm "$hub/pull"

# a submodule that is synced by itself
change part new.txt
pinned=$(here part)
agent_git clone --quiet "$base/club/app.git" "$hub/clone"
git -C "$hub/clone" checkout --quiet -b pin
printf '[submodule "part"]\n\tpath = part\n\turl = ../part\n' > "$hub/clone/.gitmodules"
git -C "$hub/clone" add .gitmodules
git -C "$hub/clone" update-index --add --cacheinfo "160000,$pinned,part"
git -C "$hub/clone" commit --quiet -m "feat: pin part"
agent_git -C "$hub/clone" push --quiet origin pin 2> /dev/null
merge app pin "feat: pin part"
expect "a submodule comes first" "1 none" "$(says 'First: just sync club part' y app) $(there app candidate)"
sync y part > /dev/null
expect "and has to be on main" 1 "$(says 'First: just sync club part' y app)"
sync y part > /dev/null
rm "$hub/pull"
expect "then this one can go" "1 $(here app)" "$(says 'Its checks run now' y app) $(there app candidate)"
sync y app > /dev/null
rm "$hub/pull"

# somebody committed on GitHub
git -C "$hub/app" pull --quiet "$hub/app.git" main
git -C "$hub/app" commit --quiet --allow-empty -m "fix: on GitHub"
git -C "$hub/app" push --quiet "$hub/app.git" main
other=$(there app main)
change app four.txt
expect "a commit that is only on GitHub is never overwritten" "1 $other" \
    "$(says 'commits that are not here' y app) $(there app main)"
expect "a repo without an address on GitHub is refused" 1 "$(says 'no address on GitHub' y plan)"

[[ $errors -eq 0 ]]
