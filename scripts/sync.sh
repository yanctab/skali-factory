#!/usr/bin/env bash
# Brings main of a repo to GitHub, as a pull request there.
#   sync.sh <project> <repo>         shows what is new, and asks
#   sync.sh <project> <repo> --open  does not ask, and waits for the checks: for
#                                    the session that orchestrates
#
# The address is the website of the repo in Gitea, which only an administrator
# can change. A person merges the pull request on GitHub, in the way of that
# repo. A squash or rebase there gives the work other commits than it has here,
# so the pull request says which commit of Gitea it brings. The next one starts
# there, after a check that GitHub has the same files as that commit: changes
# that were made on GitHub itself are never overwritten.
#
# What GitHub does with it, such as making a version, is up to the repo.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

fail() {
    echo "$1" >&2
    exit 1
}

project=${1:?give the project} repo=${2:?give the name of the repo} step=${3:-}
case "$step" in
    '') [[ -t 0 ]] || fail "This asks first: run it in a terminal, or say --open." ;;
    --open) ;;
    *) fail "Unknown: $step. It is --open, or nothing." ;;
esac
has_gt || fail "gt, Gitea's CLI, is missing. Install it with just setup."
command -v gh > /dev/null 2>&1 || fail "gh, GitHub's CLI, is missing: https://cli.github.com"
GITEA_CLI_HOST=$(url skali-gitea gitea 3000)
export GITEA_CLI_HOST

site=$(gt api "repos/$project/$repo" --jq .website) || fail "There is no repo $project/$repo here."
[[ "$site" =~ ^https://github\.com/([^/]+)/([^/]+)$ ]] ||
    fail "$project/$repo has no address on GitHub. An administrator sets it: the website in the settings of the repo."
owner=${BASH_REMATCH[1]} there=${BASH_REMATCH[1]}/${BASH_REMATCH[2]}
# with your own login, over SSH
target=git@github.com:$there.git
branch=candidate # of the pull request; for this only, so it may be replaced
originals=gitea  # the commits as they are here, for repos that others pin

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
copy=$work/copy
git -c "credential.$GITEA_CLI_HOST.helper=" -c "credential.$GITEA_CLI_HOST.helper=!gt auth git-credential" \
    clone --quiet --bare --single-branch --branch main "$GITEA_CLI_HOST/$project/$repo.git" "$copy"
in_copy() { # without a pager, which would take the answer to the question
    git --no-pager -C "$copy" "$@"
}
new=$(in_copy rev-parse main)

ask() { # <question>
    local answer
    [[ -z "$step" ]] || return 0
    read -r -p "$1 [y/N] " answer || answer=n
    [[ "$answer" == [yY]* ]] || { echo "Nothing was changed on GitHub."; exit 0; }
}

# --- how far GitHub is ---

in_copy ls-remote "$target" > "$work/remote" || fail "Cannot read $target with your SSH key."
is_there() { # <ref>: its commit there, or nothing
    awk -v ref="$1" '$2 == ref {print $1}' "$work/remote"
}
old=$(is_there refs/heads/main)
if [[ -z "$old" ]]; then
    [[ -z "$step" ]] || fail "$site is empty, so there is nothing to open a pull request against. The developer does this one in a terminal: just sync $project $repo"
    echo "$site gets main for the first time, at $(in_copy log -1 --format='%h %s' main)"
    ask "Put it on GitHub?"
    in_copy push --quiet "$target" main:refs/heads/main
    exit 0
fi
in_copy fetch --quiet --no-tags "$target" refs/heads/main

same_files() { # <commit> <commit>
    [[ "$(in_copy rev-parse "$1^{tree}")" == "$(in_copy rev-parse "$2^{tree}")" ]]
}
# Prints the commit here that GitHub's main has the files of.
last_synced() {
    local said
    if in_copy merge-base --is-ancestor "$old" main; then
        echo "$old"
        return
    fi
    said=$(gh pr list -R "$there" --head "$branch" --base main --state merged --limit 1 --json body --jq '.[0].body // empty') || return 1
    said=$(sed -n 's/^Gitea commit: \([0-9a-f]\{40\}\).*/\1/p' <<< "$said" | head -n 1)
    if [[ -n "$said" ]] && in_copy merge-base --is-ancestor "$said" main 2> /dev/null && same_files "$said" "$old"; then
        echo "$said"
        return
    fi
    # the line can be edited away; the newest commit with the same files is it too
    in_copy log --first-parent --format='%H %T' main > "$work/trees"
    awk -v tree="$(in_copy rev-parse "$old^{tree}")" '$2 == tree {print $1; exit}' "$work/trees"
}
base=$(last_synced) || fail "gh cannot read the pull requests of $there."
[[ -n "$base" ]] ||
    fail "main on $site has changes that are not here. Bring them into $project/$repo first; a sync never overwrites them."
if [[ "$base" == "$new" ]]; then
    echo "$site has everything already."
    exit 0
fi

# --- what goes there ---

# A submodule with a relative address is synced by itself, and first: nobody
# could clone this one otherwise.
if in_copy cat-file -e main:.gitmodules 2> /dev/null; then
    in_copy show main:.gitmodules > "$work/gitmodules"
    while read -r key address; do
        [[ "$address" == ../* ]] || continue
        path=$(git config --file "$work/gitmodules" "${key%.url}.path")
        pinned=$(in_copy rev-parse "main:$path")
        name=${address#../}
        name=${name%.git}
        git init --quiet --bare "$work/module"
        git -C "$work/module" fetch --quiet "git@github.com:$owner/$name.git" '+refs/heads/*:refs/heads/*' ||
            fail "Cannot read $name on GitHub with your SSH key."
        [[ -n "$(git -C "$work/module" for-each-ref --contains "$pinned" "refs/heads/main" "refs/heads/$originals" 2> /dev/null)" ]] ||
            fail "$path uses commit ${pinned:0:7} of $name, which is not on GitHub yet. First: just sync $project $name"
        rm -rf "$work/module"
    done < <(git config --file "$work/gitmodules" --get-regexp '\.url$')
fi

# Prints the commit for the pull request: the new commits on top of GitHub's
# main. The files are the same as here, so nothing can conflict. Doing it again
# gives the same commits.
on_top() {
    local commit parent=$old
    if [[ "$old" == "$base" ]]; then
        echo "$new"
        return
    fi
    for commit in $(in_copy rev-list --reverse --first-parent "$base..main"); do
        parent=$(
            GIT_AUTHOR_NAME=$(in_copy log -1 --format=%an "$commit")
            GIT_AUTHOR_EMAIL=$(in_copy log -1 --format=%ae "$commit")
            GIT_AUTHOR_DATE=$(in_copy log -1 --format=%ad --date=raw "$commit")
            GIT_COMMITTER_NAME=$(in_copy log -1 --format=%cn "$commit")
            GIT_COMMITTER_EMAIL=$(in_copy log -1 --format=%ce "$commit")
            GIT_COMMITTER_DATE=$(in_copy log -1 --format=%cd --date=raw "$commit")
            export GIT_AUTHOR_NAME GIT_AUTHOR_EMAIL GIT_AUTHOR_DATE
            export GIT_COMMITTER_NAME GIT_COMMITTER_EMAIL GIT_COMMITTER_DATE
            in_copy log -1 --format=%B "$commit" | in_copy commit-tree "$commit^{tree}" -p "$parent"
        )
    done
    echo "$parent"
}
tip=$(on_top)

# Whether another repo of the project has this one as a submodule.
is_pinned() {
    local other modules
    for other in $(gt api "orgs/$project/repos?limit=50" --jq '.[].name'); do
        # a repo without .gitmodules answers 404: it pins nothing
        modules=$(gt api "repos/$project/$other/contents/.gitmodules" --jq '.content // empty' 2> /dev/null |
            base64 -d 2> /dev/null) || continue
        grep -qE "=[[:space:]]*\.\./$repo(\.git)?[[:space:]]*$" <<< "$modules" && return 0
    done
    return 1
}

# The title of the whole, as one commit: a repo that squashes can number its
# versions by it.
title() {
    local type=chore
    in_copy log --first-parent --format='%s%n%b' "$base..main" > "$work/messages"
    if grep -qE '^([a-z]+(\([^)]*\))?!: |BREAKING CHANGE: )' "$work/messages"; then
        type='feat!'
    elif grep -qE '^feat(\([^)]*\))?: ' "$work/messages"; then
        type=feat
    elif grep -qE '^fix(\([^)]*\))?: ' "$work/messages"; then
        type=fix
    fi
    echo "$type: sync main at ${new:0:7} from Gitea"
}
text() {
    echo "Gitea commit: $new"
    echo
    echo "New since the last sync:"
    echo
    # as code: a number in it is not one of GitHub's
    echo '```'
    in_copy log --first-parent --format='%h %s' "$base..main"
    echo '```'
    echo
    echo "Merge it in the way of this repo: squash, rebase or a merge commit. The next sync"
    echo "reads the first line, so leave it as it is."
}

# --- the pull request ---

pull=$(gh pr list -R "$there" --head "$branch" --base main --state open --json url --jq '.[0].url // empty') ||
    fail "gh cannot read the pull requests of $there."
if [[ -n "$pull" && "$(is_there "refs/heads/$branch")" == "$tip" ]]; then
    echo "The pull request has everything: $pull"
else
    echo "New for $site:"
    in_copy log --first-parent --format='  %h %s' "$base..main"
    ask "$([[ -n "$pull" ]] && echo "Update the pull request on GitHub?" || echo "Open a pull request on GitHub?")"
    if is_pinned; then
        in_copy push --quiet "$target" "main:refs/heads/$originals" ||
            fail "The branch $originals on $site has commits that are not here. It is only for this: remove it there."
    fi
    in_copy push --quiet "$target" "+$tip:refs/heads/$branch"
    text > "$work/text"
    if [[ -n "$pull" ]]; then
        jq -n --arg title "$(title)" --rawfile body "$work/text" '{title: $title, body: $body}' > "$work/change"
        gh api -X PATCH "repos/$there/pulls/${pull##*/}" --input "$work/change" > /dev/null ||
            fail "The commits are in the pull request, but its text is the old one: $pull. Run this again."
    else
        pull=$(gh pr create -R "$there" --base main --head "$branch" --title "$(title)" --body-file "$work/text") ||
            fail "The branch $branch is on GitHub, but its pull request could not be opened. Run this again."
    fi
    echo "The pull request: $pull"
fi

# --- its checks ---

if ! in_copy grep -qwE "$branch|pull_request" main -- .github/workflows 2> /dev/null; then
    echo "This repo has no checks on GitHub. It is ready to be merged there."
    exit 0
fi
if [[ -z "$step" ]]; then
    echo "Merge it on GitHub when its checks have passed."
    exit 0
fi
pause=${SYNC_SECONDS:-10}
runs=""
for _ in $(seq 12); do
    runs=$(gh run list -R "$there" --branch "$branch" --commit "$tip" --json databaseId --jq '.[].databaseId') ||
        fail "gh cannot read the checks of $there."
    [[ -z "$runs" ]] || break
    sleep "$pause"
done
[[ -n "$runs" ]] || fail "Its checks have not started: $site/actions"
for run in $runs; do
    gh run watch "$run" -R "$there" --interval 60 --exit-status > /dev/null 2>&1 ||
        fail "Its checks did not pass: $site/actions/runs/$run"
done
echo "Its checks have passed. It is ready to be merged there."
