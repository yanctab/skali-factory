#!/usr/bin/env bash
# Runs the interface's tests: Vitest, and Playwright in a browser against a
# Gitea of its own with Caddy in front and a small made-up project.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/test-lib.sh

# in a shell of its own: lib.sh points at your configuration, not the test's
(source scripts/lib.sh && frontend_install)
pnpm --dir ui exec vitest run || errors=$((errors + 1))

own_gitea ui
just dev > /dev/null

password=only-for-the-test-1
gitea_cli() { # <arguments>
    GITEA_SECRET_KEY=any docker compose -f gitea/compose.yaml exec -T gitea gitea admin "$@"
}
gitea_cli user create --username person --email person@factory.local --password "$password" \
    --must-change-password=false > /dev/null
scripts/gitea.sh admin owner > /dev/null
# two projects of the person's, one that is not, and an organisation with no plan
for name in club demo theirs; do
    scripts/project.sh project "$name" > /dev/null
done

gitea_cli user change-password --username factory --password "$password" --must-change-password=false > /dev/null
factory_api() { # <method> <path> [body]
    curl --fail --silent --show-error --max-time 10 --user "factory:$password" -X "$1" \
        -H 'Content-Type: application/json' ${3:+-d "$3"} "$base/api/v1$2"
}
join_owners() { # <organisation>
    local team
    team=$(factory_api GET "/orgs/$1/teams" | jq '.[] | select(.name == "Owners") | .id')
    factory_api PUT "/teams/$team/members/person" > /dev/null
}
factory_api POST /orgs '{"username":"notes"}' > /dev/null
for org in club demo notes; do
    join_owners "$org"
done
# two features of club: one with stories in two repos, one without any
post() { # <path> <body>; prints the id of what was made
    factory_api POST "/repos/club/plan/$1" "$2" | jq .id
}
app=$(post labels '{"name":"repo/app","color":"#1f6feb"}')
web=$(post labels '{"name":"repo/web","color":"#1f6feb"}')
signup=$(post milestones '{"title":"Members can sign up"}')
post milestones '{"title":"Invoices by email"}' > /dev/null
# the text of the first feature is a file of the plan; the second has none
text='## What it brings

People become members **by themselves**, without the board typing them in.

- A sign-up form
- A table of the members

The fields are in [the form](../docs/form.md).

## Out of scope

Paying a fee when signing up.'
factory_api POST "/repos/club/plan/contents/features/F$signup.md" \
    "$(jq -n --arg text "$text" '{content: ($text | @base64), branch: "main"}')" > /dev/null
post issues "{\"title\":\"Sign-up form\",\"milestone\":$signup,\"labels\":[$web]}" > /dev/null
post issues "{\"title\":\"Member table\",\"milestone\":$signup,\"labels\":[$app]}" > /dev/null
factory_api PATCH /repos/club/plan/issues/2 '{"state":"closed"}' > /dev/null
# and a third with a bug at work and a manual test to do, as their places on the board say
label() { # <name>; prints the id of the label that `just project` made
    factory_api GET "/repos/club/plan/labels?limit=50" | jq --arg name "$1" '.[] | select(.name == $name) | .id'
}
board=$(factory_api GET /orgs/club/projects | jq '.[] | select(.title == "Stories") | .id')
place() { # <issue id> <column of the board>
    local column
    column=$(factory_api GET "/orgs/club/projects/$board/columns" | jq --arg title "$2" '.[] | select(.title == $title) | .id')
    factory_api POST "/orgs/club/projects/$board/columns/$column/issues/$1" > /dev/null
}
payments=$(post milestones '{"title":"Members can pay"}')
bug=$(post issues "{\"title\":\"Payment is taken twice\",\"milestone\":$payments,\"labels\":[$app,$(label type/bug)]}")
place "$bug" "In progress"
# the bug is taken, as `skali-work story start` takes one
factory_api PATCH /repos/club/plan/issues/3 '{"assignees":["agent"]}' > /dev/null
manual=$(post issues "{\"title\":\"Pay with a real card\",\"milestone\":$payments,\"labels\":[$web,$(label type/test)]}")
place "$manual" "To test"
# a label that says neither a repo nor a type, on it and on the story that is done
urgent=$(post labels '{"name":"urgent","color":"#b3383d"}')
for story in 2 4; do
    factory_api POST "/repos/club/plan/issues/$story/labels" "{\"labels\":[$urgent]}" > /dev/null
done
# and one in Review: in progress, with an open pull request that says it is for it
transfer=$(factory_api POST /repos/club/plan/issues \
    "{\"title\":\"Pay by bank transfer\",\"milestone\":$payments,\"labels\":[$web,$(label type/story)]}")
place "$(jq .id <<< "$transfer")" "In progress"
factory_api POST /orgs/club/repos '{"name":"app","auto_init":true,"default_branch":"main"}' > /dev/null
factory_api POST /repos/club/app/contents/transfer.txt \
    "{\"content\":\"$(printf 'bank transfer\n' | base64)\",\"branch\":\"main\",\"new_branch\":\"feat/transfer\"}" > /dev/null
factory_api POST /repos/club/app/pulls "$(jq -n --arg body "For club/plan#$(jq .number <<< "$transfer")" \
    '{title: "feat: pay by bank transfer", head: "feat/transfer", base: "main", body: $body}')" > /dev/null

# the bank transfer waits on the bug, which is open; the sign-up form came after the
# member table, which is done
blocks() { # <story number> <the number of the story that comes first>
    factory_api POST "/repos/club/plan/issues/$1/dependencies" \
        "{\"owner\":\"club\",\"repo\":\"plan\",\"index\":$2}" > /dev/null
}
blocks "$(jq .number <<< "$transfer")" 3
blocks 1 2

# the bank transfer has a text and a comment
number=$(jq .number <<< "$transfer")
factory_api PATCH "/repos/club/plan/issues/$number" "$(jq -n --arg body '## What to build

Members pay by bank transfer.' '{body: $body}')" > /dev/null
factory_api POST "/repos/club/plan/issues/$number/comments" \
    '{"body":"The bank file comes **every night**."}' > /dev/null

# the bank transfer has pull requests in two repos, in every state, with every check
main_of() { # <repo>
    factory_api GET "/repos/club/$1/branches/main" | jq -r .commit.id
}
check() { # <repo> <commit> <state> [main]: as `skali-work pr check` writes it, with main
    factory_api POST "/repos/club/$1/statuses/$2" "$(jq -n --arg state "$3" --arg main "${4:-$(main_of "$1")}" \
        '{$state, context: "just lint and test", description: "\($state) with main \($main)"}')" > /dev/null
}
commit() { # <repo> <file> <branch to start from> [new branch]
    factory_api POST "/repos/club/$1/contents/$2" "$(jq -n --arg from "$3" --arg to "${4:-}" \
        '{content: ("made up\n" | @base64), branch: $from, new_branch: $to}')" > /dev/null
}
pull() { # <repo> <branch> <title>; prints the newest commit of the new pull request
    commit "$1" "$2.txt" main "$2"
    factory_api POST "/repos/club/$1/pulls" "$(jq -n --arg head "$2" --arg title "$3" --arg body "For club/plan#$number" \
        '{$title, $head, base: "main", $body}')" | jq -r .head.sha
}
# Gitea takes a moment before it can merge a new pull request
merge() { # <repo> <number>
    for _ in {1..20}; do
        factory_api POST "/repos/$1/pulls/$2/merge" '{"Do":"squash"}' > /dev/null 2>&1 && return
        sleep 0.5
    done
    factory_api POST "/repos/$1/pulls/$2/merge" '{"Do":"squash"}'
}
check app "$(factory_api GET /repos/club/app/pulls/1 | jq -r .head.sha)" success
commit app amount.txt feat/transfer
factory_api POST /orgs/club/repos '{"name":"web","auto_init":true,"default_branch":"main"}' > /dev/null
check web "$(pull web bank-file 'feat: read the bank file')" success
# the main from before the merge below
old_main=$(main_of web)
merge club/web 1
check web "$(pull web reminder 'WIP: feat: send a reminder')" pending
check web "$(pull web by-post 'feat: send the invoice by post')" failure
factory_api PATCH /repos/club/web/pulls/3 '{"state":"closed"}' > /dev/null
# open, and passed with a main that has changed since
check web "$(pull web export 'feat: export the payments')" success "$old_main"


# demo has a story that failed its test: open, in Todo, with a merged pull request,
# as `skali-work story fail` leaves one
failed=$(factory_api POST /repos/demo/plan/issues '{"title":"Send the newsletter"}' | jq .number)
factory_api POST /orgs/demo/repos '{"name":"app","auto_init":true,"default_branch":"main"}' > /dev/null
factory_api POST /repos/demo/app/contents/newsletter.txt \
    '{"content":"bWFkZSB1cAo=","branch":"main","new_branch":"feat/newsletter"}' > /dev/null
factory_api POST /repos/demo/app/pulls "$(jq -n --arg body "For demo/plan#$failed" \
    '{title: "feat: send the newsletter", head: "feat/newsletter", base: "main", body: $body}')" > /dev/null
merge demo/app 1

# more closed pull requests than one page of Gitea's search has, in an
# organisation with no plan, so that they are for no story
factory_api POST /orgs/notes/repos '{"name":"minutes","auto_init":true,"default_branch":"main"}' > /dev/null
factory_api POST /repos/notes/minutes/contents/may.txt \
    '{"content":"bWFkZSB1cAo=","branch":"main","new_branch":"docs/may"}' > /dev/null
for _ in {1..51}; do
    closed=$(factory_api POST /repos/notes/minutes/pulls '{"title":"docs: may","head":"docs/may","base":"main"}' | jq .number)
    factory_api PATCH "/repos/notes/minutes/pulls/$closed" '{"state":"closed"}' > /dev/null
done

UI_URL=http://skali-factory.localhost:$FACTORY_UI_PORT GITEA_URL=$base PERSON_PASSWORD=$password \
    AGENT_TOKEN=$(< "$token_file") \
    pnpm --dir ui exec playwright test || errors=$((errors + 1))

[[ $errors -eq 0 ]]
