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
# The file "open" holds the text of the open pull request, "merged" that of the
# last merged one, and "checks" how the checks end: none, passed or failed.
cat > "$hub/bin/gh" << 'STUB'
#!/bin/bash
echo "$*" >> "$hub/calls"
all="$*"
case "$1 $2" in
    "run list") [[ "$(< "$hub/checks")" == none ]] || echo 7 ;;
    "run watch") [[ "$(< "$hub/checks")" == passed ]] ;;
    "pr list")
        if [[ "$all" == *"--state merged"* ]]; then
            cat "$hub/merged" 2> /dev/null || true
        elif [[ -e "$hub/open" ]]; then
            echo "https://github.com/club/app/pull/1"
        fi
        ;;
    "pr create")
        [[ ! -e "$hub/no-pull" ]] || exit 1
        while [[ $# -gt 0 ]]; do
            [[ "$1" == --body-file ]] && cp "$2" "$hub/open"
            [[ "$1" == --title ]] && echo "$2" > "$hub/title"
            shift
        done
        echo "https://github.com/club/app/pull/1"
        ;;
    "api -X") jq -j .body "${@: -1}" > "$hub/open"; jq -r .title "${@: -1}" > "$hub/title" ;;
esac
STUB
chmod +x "$hub/bin/gh"

sync() { # <answer> <repo>: as a person in a terminal
    printf '%s\n' "$1" | PATH="$hub/bin:$PATH" script --quiet --return --command "scripts/sync.sh club $2" /dev/null 2>&1 | tr -d '\r'
}
session() { # <repo> [arguments]: as a session, without a terminal
    PATH="$hub/bin:$PATH" scripts/sync.sh club "$@" < /dev/null > "$hub/said" 2>&1
}
result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}
says() { # <text> <answer> <repo>: how often a sync says it; if never, what it said
    sync "$2" "$3" > "$hub/said" || true
    grep -c -- "$1" "$hub/said" || {
        echo "sync did not say '$1', but:" >&2
        cat "$hub/said" >&2
    }
}
agent_git() { # as the agents' account
    GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0="http.$base.extraHeader" \
        GIT_CONFIG_VALUE_0="Authorization: token $(< "$token_file")" git "$@"
}
there() { # <repo> <ref>
    git -C "$hub/$1.git" rev-parse --verify --quiet "$2" || echo none
}
subjects() { # <repo>: those in the pull request
    git -C "$hub/$1.git" log --reverse --format=%s main..candidate | sed 's/ (#.*//' | paste -sd ,
}
github_merges() { # <repo> <squash, rebase or merge>: the button
    local commit parent
    local -a git=(git -C "$hub/$1.git")
    parent=$("${git[@]}" rev-parse main)
    case "$2" in
        squash) parent=$("${git[@]}" commit-tree 'candidate^{tree}' -p main -m "$(< "$hub/title") (#1)") ;;
        merge) parent=$("${git[@]}" commit-tree 'candidate^{tree}' -p main -p candidate -m "Merge pull request #1") ;;
        rebase)
            for commit in $("${git[@]}" rev-list --reverse main..candidate); do
                parent=$("${git[@]}" commit-tree "$commit^{tree}" -p "$parent" -m "rebased")
            done
            ;;
    esac
    "${git[@]}" update-ref refs/heads/main "$parent"
    mv "$hub/open" "$hub/merged"
}
files() { # <repo> <ref on GitHub>: whether it has the files of main here
    [[ "$(there "$1" "$2^{tree}")" == "$(agent_api GET "/repos/club/$1/git/commits/$(here "$1")" | jq -r .commit.tree.sha)" ]] && echo same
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
change() { # <repo> <file> [text] [title]: a commit on its main in Gitea; the file can exist
    local name=change-$RANDOM sha
    sha=$(agent_api GET "/repos/club/$1/contents/$2" | jq -r '.sha // empty')
    agent_api "$([[ -n "$sha" ]] && echo PUT || echo POST)" "/repos/club/$1/contents/$2" \
        "$(jq -n --arg c "$(printf '%s' "${3:-text}" | base64 -w0)" --arg b "$name" --arg sha "$sha" \
            '{content: $c, message: "feat: change", new_branch: $b} + if $sha == "" then {} else {sha: $sha} end')" > /dev/null
    merge "$1" "$name" "${4:-feat: $2}"
}
here() { # <repo>: main in Gitea
    agent_api GET "/repos/club/$1/branches/main" | jq -r .commit.id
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

expect "without a terminal it needs --open" refused "$(result scripts/sync.sh club app)"
expect "there is no way to main" refused "$(result session app --main)"
expect "without changes there is nothing to do" 1 "$(says 'has everything already' y app)"

# a repo without checks
change app one.txt first "docs: one"
before=$(there app main)
expect "it shows what is new" 1 "$(says 'docs: one' n app)"
expect "without a yes nothing changes on GitHub" "$before none" "$(there app main) $(there app candidate)"
expect "with a yes there is a pull request, and main is as it was" "1 $before $(here app)" \
    "$(says 'ready to be merged there' y app) $(there app main) $(there app candidate)"
expect "it is no draft" 0 "$(grep -c -- '--draft' "$hub/calls")"
expect "it says which commit of Gitea it brings" "Gitea commit: $(here app)" "$(head -n 1 "$hub/open")"
expect "its title has the type of the work" "chore: sync main at $(here app | head -c 7) from Gitea" "$(< "$hub/title")"
expect "nobody pins it, so its own commits stay away" none "$(there app gitea)"
expect "again: there is nothing to add" "1 1" "$(says 'has everything: https' y app) $(grep -c 'pr create' "$hub/calls")"

# each way to merge, with changes of the same lines in between
github_merges app squash
expect "after a squash there is nothing to do" 1 "$(says 'has everything already' y app)"
change app one.txt second "fix: two"
change app one.txt third "feat(x): three"
session app --open
expect "after a squash only what is new is in the next one" "fix: two,feat(x): three same" "$(subjects app) $(files app candidate)"
expect "who wrote a commit is kept" "$(agent_api GET "/repos/club/app/git/commits/$(here app)" | jq -r .commit.author.email)" \
    "$(git -C "$hub/app.git" log -1 --format=%ae candidate)"
expect "a feature among them is in the title" "feat: sync main" "$(cut -d' ' -f1-3 "$hub/title")"
change app one.txt fourth "refactor!: four"
session app --open
expect "more work goes to the same pull request, with its text" "fix: two,feat(x): three,refactor!: four 2 Gitea commit: $(here app) feat!:" \
    "$(subjects app) $(grep -c 'pr create' "$hub/calls") $(head -n 1 "$hub/open") $(cut -d' ' -f1 "$hub/title")"
github_merges app rebase
change app one.txt fifth "feat: five"
session app --open
expect "a rebase is fine too" "feat: five same" "$(subjects app) $(files app candidate)"
github_merges app merge
change app one.txt sixth "feat: six"
session app --open
expect "and a merge commit" "feat: six same" "$(subjects app) $(files app candidate)"
github_merges app squash

# the same files twice: the text says which of the two it was
change app one.txt seventh "feat: seven"
change app one.txt sixth "revert: seven"
echo "Gitea commit: 0000000000000000000000000000000000000000" > "$hub/merged"
expect "without the text, the newest commit with the same files is it" 1 "$(says 'has everything already' n app)"
echo "Gitea commit: $(agent_api GET '/repos/club/app/commits?limit=3' | jq -r '.[2].sha')" > "$hub/merged"
expect "with it, the one it says" 1 "$(says 'revert: seven' n app)"

# one with checks
change app .github/workflows/ci.yml $'on:\n  push:\n    branches: [candidate]'
touch "$hub/no-pull"
expect "it says so when the pull request cannot be opened" 1 "$(says 'could not be opened' y app)"
rm "$hub/no-pull"
expect "and the next run opens it" 1 "$(says 'when its checks have passed' y app)"
echo none > "$hub/checks"
expect "a session hears that no checks started" "refused 1" "$(result session app --open) $(grep -c 'have not started' "$hub/said")"
echo failed > "$hub/checks"
expect "and that they failed" "refused 1" "$(result session app --open) $(grep -c 'did not pass' "$hub/said")"
echo passed > "$hub/checks"
expect "and that they passed" "done 1" "$(result session app --open) $(grep -c 'checks have passed' "$hub/said")"
expect "the checks were those of this commit" 1 "$(grep 'run list' "$hub/calls" | tail -n 1 | grep -c -- "--commit $(there app candidate)")"
github_merges app squash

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
before=$(there app candidate)
expect "a submodule comes first" "1 $before" "$(says 'First: just sync club part' y app) $(there app candidate)"
session part --open
github_merges part squash
expect "the commit that is pinned is there, also after a squash" "$pinned" "$(there part gitea)"
expect "then this one can go" 1 "$(says 'when its checks have passed' y app)"
github_merges app squash

# somebody changed something on GitHub
git -C "$hub/app" fetch --quiet "$hub/app.git" main
git -C "$hub/app" checkout --quiet FETCH_HEAD
echo other > "$hub/app/other.txt"
git -C "$hub/app" add other.txt
git -C "$hub/app" commit --quiet -m "fix: on GitHub"
git -C "$hub/app" push --quiet "$hub/app.git" HEAD:main
other=$(there app main) before=$(there app candidate)
change app four.txt
expect "a change that is only on GitHub stops it" "1 $other $before" \
    "$(says 'changes that are not here' y app) $(there app main) $(there app candidate)"
expect "a repo without an address on GitHub is refused" 1 "$(says 'no address on GitHub' y plan)"

# the first time
git init --quiet --bare --initial-branch main "$hub/part.git.new"
rm -rf "$hub/part.git" && mv "$hub/part.git.new" "$hub/part.git"
expect "an empty repo is not for a session" "refused none" "$(result session part --open) $(there part main)"
sync y part > /dev/null
expect "but for a person" "$(here part)" "$(there part main)"

[[ $errors -eq 0 ]]
