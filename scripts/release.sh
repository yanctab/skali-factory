#!/usr/bin/env bash
# Publishes main of a repo, and its tags, to where it is released.
#   release.sh <project> <repo>
#
# The address is the website of the repo in Gitea, which only an administrator
# can change. It shows what is new and asks. The commit first goes to the
# branch "candidate", where the other side can check it, and then to main. What
# is on main there is never overwritten.
#
# Only a person makes a release: it needs a terminal, which Claude sessions do
# not have.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

fail() {
    echo "$1" >&2
    exit 1
}

project=${1:?give the project} repo=${2:?give the name of the repo}
[[ -t 0 ]] || fail "A release is made by a person: run it in a terminal."
has_gt || fail "gt, Gitea's CLI, is missing. Install it with just setup."
GITEA_CLI_HOST=$(url skali-gitea gitea 3000)
export GITEA_CLI_HOST

site=$(gt api "repos/$project/$repo" --jq .website) || fail "There is no repo $project/$repo here."
[[ "$site" =~ ^https://([^/@]+)/([^/]+)/([^/]+)$ ]] ||
    fail "$project/$repo has no release target. An administrator sets it: the website in the settings of the repo."
host=${BASH_REMATCH[1]} there=${BASH_REMATCH[2]}/${BASH_REMATCH[3]}
# with your own login, over SSH
target=git@$host:$there.git

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
copy=$work/copy
git -c "credential.$GITEA_CLI_HOST.helper=" -c "credential.$GITEA_CLI_HOST.helper=!gt auth git-credential" \
    clone --quiet --bare --single-branch --branch main "$GITEA_CLI_HOST/$project/$repo.git" "$copy"
in_copy() { # without a pager, which would take the answer to the question
    git --no-pager -C "$copy" "$@"
}
new=$(in_copy rev-parse main)

# --- what is new there ---

in_copy ls-remote "$target" > "$work/remote" || fail "Cannot read $target with your SSH key."
old=$(awk '$2 == "refs/heads/main" {print $1}' "$work/remote")
if [[ -n "$old" ]]; then
    in_copy fetch --quiet --no-tags "$target" refs/heads/main
    in_copy merge-base --is-ancestor "$old" "$new" ||
        fail "main on $site has commits that are not here. Bring them into $project/$repo first; a release never overwrites them."
fi
# tags in the history of main; one that is there already never moves
tags=()
while read -r tag; do
    [[ -n "$tag" ]] || continue
    if ! grep -q "refs/tags/$tag\$" "$work/remote"; then
        tags+=("$tag")
    elif [[ "$(awk -v ref="refs/tags/$tag" '$2 == ref {print $1}' "$work/remote")" != "$(in_copy rev-parse "refs/tags/$tag")" ]]; then
        fail "The tag $tag is another one on $site."
    fi
done < <(in_copy tag --merged main)
if [[ "$old" == "$new" && ${#tags[@]} -eq 0 ]]; then
    echo "$site has everything already."
    exit 0
fi

# A submodule with a relative address is released by itself, and first: nobody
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
        git -C "$work/module" fetch --quiet --depth 1 "git@$host:${there%%/*}/$name.git" "$pinned" 2> /dev/null ||
            fail "$path uses commit ${pinned:0:7} of $name, which is not released yet. First: just release $project $name"
        rm -rf "$work/module"
    done < <(git config --file "$work/gitmodules" --get-regexp '\.url$')
fi

echo "To publish on $site:"
if [[ -z "$old" ]]; then
    echo "  main, for the first time, at $(in_copy log -1 --format='%h %s' main)"
elif [[ "$old" != "$new" ]]; then
    in_copy log --format='  %h %s' "$old..main"
fi
[[ ${#tags[@]} -eq 0 ]] || printf '  tag %s\n' "${tags[@]}"
read -r -p "Publish? [y/N] " answer || answer=n
[[ "$answer" == [yY]* ]] || { echo "Nothing was published."; exit 0; }

# --- let the other side check it ---

checked_there() {
    [[ "$host" == github.com ]] || return 1
    in_copy grep -qwE 'candidate' main -- .github/workflows 2> /dev/null
}
if [[ "$old" != "$new" ]] && checked_there; then
    command -v gh > /dev/null 2>&1 || fail "gh, GitHub's CLI, is missing: https://cli.github.com"
    # a branch for this only, so an old candidate may be replaced
    in_copy push --quiet "$target" "+main:refs/heads/candidate"
    echo "Waiting for the checks on GitHub ..."
    pause=${RELEASE_SECONDS:-10}
    runs=""
    for _ in $(seq 12); do
        runs=$(gh run list -R "$there" --branch candidate --commit "$new" --json databaseId --jq '.[].databaseId')
        [[ -z "$runs" ]] || break
        sleep "$pause"
    done
    [[ -n "$runs" ]] || fail "GitHub started no checks. main there is as it was: $site/actions"
    for run in $runs; do
        gh run watch "$run" -R "$there" --interval 30 --exit-status > /dev/null 2>&1 ||
            fail "The checks failed. main there is as it was: $site/actions/runs/$run"
    done
    echo "The checks passed."
elif [[ "$old" != "$new" ]]; then
    echo "Nothing checks this on $host first."
fi

# --- publish ---

refs=(main:refs/heads/main)
for tag in "${tags[@]+"${tags[@]}"}"; do
    refs+=("refs/tags/$tag")
done
# all or nothing; without force, so what is there cannot be lost
in_copy push --quiet --atomic "$target" "${refs[@]}"
in_copy push --quiet "$target" :refs/heads/candidate 2> /dev/null || true
echo "Published $(in_copy log -1 --format='%h' main) on $site"
