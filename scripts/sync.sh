#!/usr/bin/env bash
# Brings main of a repo, and its tags, to GitHub.
#   sync.sh <project> <repo>                  shows what it will do, and asks
#   sync.sh <project> <repo> --open           only step 1, and waits for the checks
#   sync.sh <project> <repo> --main <commit>  only step 2, for that commit
#
# The address is the website of the repo in Gitea, which only an administrator
# can change. It takes two steps:
#   1. main goes to the branch "candidate" there, with a draft pull request, so
#      that the checks of the repo run
#   2. when they have passed, that same commit goes to main there
# GitHub's own merge would make another commit of it, and the next sync would
# not fit. What is on main there is never overwritten.
#
# What GitHub does with it, such as making a version, is up to the repo.
#
# Without --open or --main it needs a person at a terminal. Those two are for the
# session that orchestrates: --main only after the developer's yes.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

fail() {
    echo "$1" >&2
    exit 1
}

project=${1:?give the project} repo=${2:?give the name of the repo}
step=${3:-} approved=${4:-}
case "$step" in
    '') [[ -t 0 ]] || fail "This asks before each step: run it in a terminal, or say --open or --main <commit>." ;;
    --open) ;;
    --main) [[ "$approved" =~ ^[0-9a-f]{7,40}$ ]] || fail "Give the commit that was approved: --main <commit>" ;;
    *) fail "Unknown: $step. It is --open or --main <commit>." ;;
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
branch=candidate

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

# --- what is there ---

in_copy ls-remote "$target" > "$work/remote" || fail "Cannot read $target with your SSH key."
is_there() { # <ref>: its commit there, or nothing
    awk -v ref="$1" '$2 == ref {print $1}' "$work/remote"
}
old=$(is_there refs/heads/main)
if [[ -n "$old" ]]; then
    in_copy fetch --quiet --no-tags "$target" refs/heads/main
    in_copy merge-base --is-ancestor "$old" "$new" ||
        fail "main on $site has commits that are not here. Bring them into $project/$repo first; a sync never overwrites them."
fi

# Sets tags: those in the history of a commit that are not there yet. One that
# is there already never moves.
find_tags() { # <commit>
    local tag commit
    tags=()
    while read -r tag; do
        [[ -n "$tag" ]] || continue
        commit=$(is_there "refs/tags/$tag")
        if [[ -z "$commit" ]]; then
            tags+=("$tag")
        elif [[ "$commit" != "$(in_copy rev-parse "refs/tags/$tag")" ]]; then
            fail "The tag $tag is another one on $site."
        fi
    done < <(in_copy tag --merged "$1")
}

# A submodule with a relative address is synced by itself, and first: nobody
# could clone this one otherwise.
modules_are_there() { # <commit>
    local key address path pinned name
    in_copy cat-file -e "$1:.gitmodules" 2> /dev/null || return 0
    in_copy show "$1:.gitmodules" > "$work/gitmodules"
    while read -r key address; do
        [[ "$address" == ../* ]] || continue
        path=$(git config --file "$work/gitmodules" "${key%.url}.path")
        pinned=$(in_copy rev-parse "$1:$path")
        name=${address#../}
        name=${name%.git}
        git init --quiet --bare "$work/module"
        git -C "$work/module" fetch --quiet "git@github.com:$owner/$name.git" main ||
            fail "Cannot read $name on GitHub with your SSH key."
        git -C "$work/module" merge-base --is-ancestor "$pinned" FETCH_HEAD 2> /dev/null ||
            fail "$path uses commit ${pinned:0:7} of $name, which is not on main there yet. First: just sync $project $name"
        rm -rf "$work/module"
    done < <(git config --file "$work/gitmodules" --get-regexp '\.url$')
}

show() { # <commit>: what it brings
    if [[ -z "$old" ]]; then
        echo "  main, for the first time, at $(in_copy log -1 --format='%h %s' "$1")"
    else
        in_copy log --format='  %h %s' "$old..$1"
    fi
    [[ ${#tags[@]} -eq 0 ]] || printf '  tag %s\n' "${tags[@]}"
}

# All or nothing; without force, so what is there cannot be lost.
put_on_main() { # <commit>
    local refs=("$1:refs/heads/main") tag
    for tag in "${tags[@]+"${tags[@]}"}"; do
        refs+=("refs/tags/$tag")
    done
    in_copy push --quiet --atomic "$target" "${refs[@]}"
    # GitHub sees the commit on main, and calls the pull request merged
    [[ -z "$waiting" ]] || in_copy push --quiet "$target" ":refs/heads/$branch" ||
        echo "The branch $branch is still there. The next sync replaces it."
    echo "main on $site is now at $(in_copy log -1 --format='%h %s' "$1")"
}

# --- finish the pull request that is open ---

expects_checks() { # <commit>: whether a workflow of the repo looks at it
    in_copy grep -qwE "$branch|pull_request" "$1" -- .github/workflows 2> /dev/null
}
checks_of() { # <commit>: none, missing, running, passed or failed
    local runs
    expects_checks "$1" || { echo none; return; }
    runs=$(gh run list -R "$there" --branch "$branch" --commit "$1" --json status,conclusion) || return 1
    jq -r 'if . == [] then "missing"
        elif any(.status != "completed") then "running"
        elif all(.conclusion | IN("success", "skipped", "neutral")) then "passed"
        else "failed" end' <<< "$runs"
}

# Waits until the checks of a commit have ended. They take a moment to start.
wait_for_checks() { # <commit>
    local runs="" run pause=${SYNC_SECONDS:-10}
    for _ in $(seq 12); do
        runs=$(gh run list -R "$there" --branch "$branch" --commit "$1" --json databaseId --jq '.[].databaseId') || return 1
        [[ -z "$runs" ]] || break
        sleep "$pause"
    done
    for run in $runs; do
        # how it ended is read afterwards
        gh run watch "$run" -R "$there" --interval 60 > /dev/null 2>&1 || true
    done
}

pull="" waiting=$(is_there "refs/heads/$branch")
if [[ -n "$waiting" ]]; then
    pull=$(gh pr list -R "$there" --head "$branch" --base main --state open --json url --jq '.[0].url // empty') ||
        fail "gh cannot read the pull requests of $there."
fi
if [[ -n "$pull" && "$waiting" != "$old" ]] && in_copy merge-base --is-ancestor "$waiting" main 2> /dev/null; then
    [[ "$step" != --main || "$waiting" == "$approved"* ]] ||
        fail "The pull request is at ${waiting:0:7} now, not at the approved $approved. Ask again."
    checks=$(checks_of "$waiting") || fail "gh cannot read the checks of $there."
    if [[ "$step" == --open && "$checks" =~ ^(running|missing)$ ]]; then
        wait_for_checks "$waiting" || fail "gh cannot read the checks of $there."
        checks=$(checks_of "$waiting") || fail "gh cannot read the checks of $there."
    fi
    echo "The pull request: $pull"
    case "$checks" in
        passed | none)
            [[ "$checks" == passed ]] && said="Its checks have passed:" || said="This repo has no checks on GitHub:"
            echo "$said"
            modules_are_there "$waiting"
            find_tags "$waiting"
            show "$waiting"
            if [[ "$step" == --open ]]; then
                echo "It can go to main after the developer's yes: --main ${waiting:0:12}"
                exit 0
            fi
            ask "Put it on main on GitHub?"
            put_on_main "$waiting"
            [[ "$waiting" == "$new" ]] || echo "There is more since then. Run this again for that."
            exit 0
            ;;
        running)
            [[ "$step" != --main ]] || fail "Its checks are still running."
            echo "Its checks are still running. Run this again when they are done."
            exit 0
            ;;
        failed) problem="Its checks failed: $site/actions" ;;
        *) problem="Its checks have not started: $site/actions" ;;
    esac
    [[ "$waiting" != "$new" && "$step" != --main ]] || fail "$problem"
    echo "$problem"
    echo "There is more since then, which can be added to it."
fi

# --- or open one ---

[[ "$step" != --main ]] || fail "There is no open pull request to put on main."
find_tags "$new"
if [[ "$old" == "$new" && ${#tags[@]} -eq 0 ]]; then
    echo "$site has everything already."
    exit 0
fi
modules_are_there "$new"
echo "New for $site:"
show "$new"
if [[ -z "$old" || "$old" == "$new" ]]; then
    # nothing to compare in a pull request
    [[ -z "$step" ]] || fail "This goes to GitHub without a pull request, so the developer does it in a terminal: just sync $project $repo"
    ask "Put it on GitHub?"
    put_on_main "$new"
    exit 0
fi
if [[ -n "$pull" ]]; then
    ask "Update the pull request on GitHub?"
else
    ask "Open a pull request on GitHub?"
fi

# a branch for this only, so an old one may be replaced
in_copy push --quiet "$target" "+main:refs/heads/$branch"
if [[ -z "$pull" ]]; then
    {
        echo "What is new on \`main\` where the work is done:"
        echo
        # as code: a number in it is not one of GitHub's
        echo '```'
        in_copy log --format='%h %s' "$old..main"
        echo '```'
        echo
        echo "Do not merge it with the button, which would make another commit of it."
        echo "\`just sync $project $repo\` in skali-factory puts it on main when the checks have passed."
    } > "$work/text"
    # a draft, so that the button is off
    pull=$(gh pr create -R "$there" --draft --base main --head "$branch" \
        --title "Sync main at $(in_copy rev-parse --short main)" --body-file "$work/text") ||
        fail "The branch $branch is on GitHub, but its pull request could not be opened. Run this again."
fi
echo "The pull request: $pull"
if [[ "$step" == --open ]]; then
    if expects_checks main; then
        wait_for_checks "$new" || fail "gh cannot read the checks of $there."
        checks=$(checks_of "$new") || fail "gh cannot read the checks of $there."
        case "$checks" in
            passed) echo "Its checks have passed." ;;
            failed) fail "Its checks failed: $site/actions" ;;
            *) fail "Its checks have not ended: $site/actions" ;;
        esac
    else
        echo "This repo has no checks on GitHub."
    fi
    echo "It can go to main after the developer's yes: --main ${new:0:12}"
elif expects_checks main; then
    echo "Its checks run now. When they have passed, run this again to put it on main."
else
    echo "This repo has no checks on GitHub. Run this again to put it on main."
fi
