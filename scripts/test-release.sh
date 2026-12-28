#!/usr/bin/env bash
# Releases from a Gitea of its own to a folder that stands in for GitHub.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/test-lib.sh
own_gitea release "${FACTORY_RELEASE_PORT:-20000}"
# settings that a Claude session gives git
unset GIT_CONFIG_COUNT
hub=$XDG_CONFIG_HOME/github
export hub RELEASE_SECONDS=0
mkdir -p "$hub/bin"
# answers for the checks: none, passed or failed
cat > "$hub/bin/gh" << 'STUB'
#!/bin/bash
echo "$*" >> "$hub/calls"
case "$1 $2" in
    "run list") [[ "$(< "$hub/checks")" == none ]] || echo 7 ;;
    "run watch") [[ "$(< "$hub/checks")" == passed ]] ;;
esac
STUB
chmod +x "$hub/bin/gh"

release() { # <answer> <repo>: as a person in a terminal
    printf '%s\n' "$1" | PATH="$hub/bin:$PATH" script --quiet --return --command "scripts/release.sh club $2" /dev/null 2>&1 | tr -d '\r'
}
result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}
agent_git() { # as the agents' account
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="http.$base.extraHeader" \
        GIT_CONFIG_VALUE_0="Authorization: token $(< "$token_file")" git "$@"
}
there() { # <repo> <ref>
    git -C "$hub/$1.git" rev-parse --verify --quiet "$2" || echo none
}
change() { # <repo> <file> [text]: a commit on its main in Gitea, by its owner
    agent_api POST "/repos/club/$1/contents/$2" "$(jq -n --arg c "$(printf '%s' "${3:-text}" | base64 -w0)" --arg b "add-$2" \
        '{content: $c, message: "feat: add file", new_branch: ($b | gsub("[^a-z]"; "-"))}')" > /dev/null
    local pull
    pull=$(agent_api POST "/repos/club/$1/pulls" "$(jq -n --arg b "add-$2" --arg t "feat: add $2" '{title: $t, base: "main", head: ($b | gsub("[^a-z]"; "-"))}')" | jq .number)
    for _ in $(seq 20); do
        [[ "$(agent_api GET "/repos/club/$1/pulls/$pull" | jq .mergeable)" == true ]] && break
        sleep 0.5
    done
    agent_api POST "/repos/club/$1/pulls/$pull/merge" '{"Do":"squash"}' > /dev/null
}
here() { # <repo>: main in Gitea
    agent_api GET "/repos/club/$1/branches/main" | jq -r .commit.id
}

start
scripts/gitea.sh admin owner > /dev/null 2>&1
scripts/project.sh project club > /dev/null
git config --global user.name test
git config --global user.email test@factory.local
git config --global uploadpack.allowAnySHA1InWant true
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
echo passed > "$hub/checks"

expect "it needs a person at a terminal" refused "$(result scripts/release.sh club app)"
expect "without changes there is nothing to do" 1 "$(release y app | grep -c 'has everything already')"
change app one.txt
before=$(there app main)
said=$(release n app)
expect "it shows what is new" 1 "$(grep -c 'feat: add one.txt' <<< "$said")"
expect "without a yes nothing is published" "$before none" "$(there app main) $(there app candidate)"
expect "a repo without checks says so" 1 "$(release y app | grep -c 'Nothing checks this on github.com')"
expect "with a yes main is published" "$(here app)" "$(there app main)"

change app .github/workflows/ci.yml $'on:\n  push:\n    branches: [candidate]'
before=$(there app main)
echo failed > "$hub/checks"
expect "when the checks fail main is not touched" "1 $before $(here app)" \
    "$(release y app | grep -c 'The checks failed') $(there app main) $(there app candidate)"
echo none > "$hub/checks"
expect "nor when none start" "1 $before" "$(release y app | grep -c 'started no checks') $(there app main)"
echo passed > "$hub/checks"
agent_api POST /repos/club/app/tags '{"tag_name":"v1.0.0","message":"Release"}' > /dev/null
release y app > "$hub/said" || cat "$hub/said"
expect "after the checks main and the tag are published, and the candidate is gone" "$(here app) $(here app) none" \
    "$(there app main) $(there app 'v1.0.0^{commit}') $(there app candidate)"
expect "the checks were those of this commit" 1 "$(grep -c -- "--commit $(here app)" <(tail -n 2 "$hub/calls"))"

# a submodule that is released by itself
change part new.txt
pinned=$(here part)
agent_git clone --quiet "$base/club/app.git" "$hub/clone"
git -C "$hub/clone" checkout --quiet -b pin
printf '[submodule "part"]\n\tpath = part\n\turl = ../part\n' > "$hub/clone/.gitmodules"
git -C "$hub/clone" add .gitmodules
git -C "$hub/clone" update-index --add --cacheinfo "160000,$pinned,part"
git -C "$hub/clone" commit --quiet -m "feat: pin part"
agent_git -C "$hub/clone" push --quiet origin pin 2> /dev/null
pull=$(agent_api POST /repos/club/app/pulls '{"title":"feat: pin part","base":"main","head":"pin"}' | jq .number)
for _ in $(seq 20); do
    [[ "$(agent_api GET "/repos/club/app/pulls/$pull" | jq .mergeable)" == true ]] && break
    sleep 0.5
done
agent_api POST "/repos/club/app/pulls/$pull/merge" '{"Do":"squash"}' > /dev/null
before=$(there app main)
expect "a submodule that is not released comes first" "1 $before" \
    "$(release y app | grep -c 'First: just release club part') $(there app main)"
release y part > /dev/null
release y app > "$hub/said" || cat "$hub/said"
expect "and then this one can be released" "$(here app)" "$(there app main)"

# somebody committed on GitHub
git -C "$hub/app" pull --quiet "$hub/app.git" main
git -C "$hub/app" commit --quiet --allow-empty -m "fix: on GitHub"
git -C "$hub/app" push --quiet "$hub/app.git" main
other=$(there app main)
change app two.txt
expect "a commit that is only on GitHub is never overwritten" "1 $other" \
    "$(release y app | grep -c 'commits that are not here') $(there app main)"
expect "a repo without a target is refused" 1 "$(release y plan | grep -c 'no release target')"

[[ $errors -eq 0 ]]
