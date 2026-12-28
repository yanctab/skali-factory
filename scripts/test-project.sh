#!/usr/bin/env bash
# Checks `just project` and `just repo` with a Gitea of its own.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/test-lib.sh
own_gitea project "${FACTORY_PROJECT_PORT:-15000}"

project() {
    scripts/project.sh "$@" 2>&1
}
result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}

start
expect "a project needs an administrator to own it" refused "$(result scripts/project.sh project club)"
scripts/gitea.sh admin owner > /dev/null 2>&1

project project club > /dev/null || true
expect "making a project again changes nothing" 0 "$(project project club | grep -c '^Made' || true)"
expect "a name with odd characters is refused" refused "$(result scripts/project.sh project 'Club/x')"
expect "agents see the plan" 200 "$(agent_status GET /repos/club/plan)"
board=$(agent_api GET /orgs/club/projects | jq '.[0].id')
expect "the board has its columns" "Todo,In progress,To test,Done" \
    "$(agent_api GET "/orgs/club/projects/$board/columns" | jq -r 'map(.title) | join(",")')"
expect "a story is one of three types" "type/bug,type/story,type/test true" \
    "$(agent_api GET /repos/club/plan/labels | jq -r 'sort_by(.name) | "\(map(.name) | join(",")) \(all(.exclusive))"')"

# a repo to copy, with a branch that must stay behind and a login in its address
source_repo=$XDG_CONFIG_HOME/source
as_test=(-c user.name=test -c user.email=test@factory.local)
git init --quiet --initial-branch main "$source_repo"
git -C "$source_repo" "${as_test[@]}" commit --quiet --allow-empty -m "feat: first"
git -C "$source_repo" tag v1
git -C "$source_repo" "${as_test[@]}" commit --quiet --allow-empty -m "feat: second"
git -C "$source_repo" branch unfinished
git -C "$source_repo" remote add origin https://someone:secret@example.com/club/app.git

output=$(project repo club app "$source_repo") || true
expect "a login is left out of the address on GitHub" 0 "$(grep -c secret <<< "$output" || true)"
expect "a copied repo has the same main" "$(git -C "$source_repo" rev-parse main)" \
    "$(agent_api GET /repos/club/app/branches/main | jq -r .commit.id)"
expect "only main is copied" main "$(agent_api GET /repos/club/app/branches | jq -r 'map(.name) | join(",")')"
expect "tags are copied" v1 "$(agent_api GET /repos/club/app/tags | jq -r 'map(.name) | join(",")')"
expect "that address is where it came from" https://example.com/club/app \
    "$(agent_api GET /repos/club/app | jq -r .website)"
expect "a repo that exists is not touched" refused "$(result scripts/project.sh repo club app "$source_repo")"
expect "a repo needs its project" refused "$(result scripts/project.sh repo nothing app)"

project repo club site > /dev/null || true
expect "each repo has a label for its stories, and the plan has none" "repo/app,repo/site true" \
    "$(agent_api GET /repos/club/plan/labels | jq -r 'map(select(.name | startswith("repo/"))) | sort_by(.name) | "\(map(.name) | join(",")) \(all(.exclusive))"')"
expect "a new repo has no address on GitHub" "" "$(agent_api GET /repos/club/site | jq -r .website)"

file='{"message":"feat: change","content":"aGVq","branch":"main"'
expect "an agent cannot change main directly" 403 "$(agent_status POST /repos/club/app/contents/a.md "$file}")"
expect "an agent cannot change the address on GitHub" 403 \
    "$(agent_status PATCH /repos/club/app '{"website":"https://example.com/elsewhere"}')"
expect "an agent cannot remove the protection of main" 403 \
    "$(agent_status DELETE /repos/club/app/branch_protections/main)"

expect "but it can change the texts in the plan" 201 "$(agent_status POST /repos/club/plan/contents/features/F1.md "$file}")"
expect "though not remove its history" 403 "$(agent_status DELETE /repos/club/plan/branches/main)"
# as in a project from before the labels
agent_api DELETE "/repos/club/plan/labels/$(agent_api GET /repos/club/plan/labels | jq '.[] | select(.name == "repo/site") | .id')"
api_rule() { # as `just project` finds it in a project from before
    scripts/project.sh project club > /dev/null
    agent_api GET /repos/club/plan/branches/main | jq .user_can_push
}
expect "making the project again keeps it so" true "$(api_rule)"
expect "and makes the label that is missing, none twice" "repo/app,repo/site,type/bug,type/story,type/test" \
    "$(agent_api GET /repos/club/plan/labels | jq -r 'map(.name) | sort | join(",")')"

# one round: a feature with a story in the plan, and its pull request in a repo
feature=$(agent_api POST /repos/club/plan/milestones '{"title":"A feature"}' | jq .id)
story=$(agent_api POST /repos/club/plan/issues "{\"title\":\"A story\",\"milestone\":$feature}" | jq .number)
agent_api POST /repos/club/app/contents/a.md "$file,\"new_branch\":\"feat/a\"}" > /dev/null
pr=$(agent_api POST /repos/club/app/pulls \
    "{\"title\":\"feat: a\",\"head\":\"feat/a\",\"base\":\"main\",\"body\":\"For club/plan#$story\"}" | jq .number)
expect "a pull request shows on its story in the plan" "club/app#$pr" \
    "$(agent_api GET "/repos/club/plan/issues/$story/timeline" |
        jq -r '[.[] | select(.type == "pull_ref") | .ref_issue | "\(.repository.full_name)#\(.number)"] | join(",")')"
# Gitea first works out whether it can be merged, and refuses until then
for _ in $(seq 20); do
    mergeable=$(agent_api GET "/repos/club/app/pulls/$pr" | jq .mergeable)
    [[ "$mergeable" == true ]] && break
    sleep 0.5
done
expect "the pull request can be merged" true "$mergeable"
merge() { # <style>
    agent_status POST "/repos/club/app/pulls/$pr/merge" "{\"Do\":\"$1\"}"
}
expect "a merge commit is refused" 405 "$(merge merge)"
expect "a squash merge is accepted" 200 "$(merge squash)"
expect "the story stays open after the merge, to be tested" open \
    "$(agent_api GET "/repos/club/plan/issues/$story" | jq -r .state)"

[[ $errors -eq 0 ]]
