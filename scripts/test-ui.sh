#!/usr/bin/env bash
# Runs the interface's tests: Vitest, and Playwright in a browser against a
# Gitea of its own with Caddy in front and a small made-up project.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/test-lib.sh

# in a shell of its own: lib.sh points at your configuration, not the test's
(source scripts/lib.sh && frontend_install)
pnpm --dir ui exec vitest run || errors=$((errors + 1))

own_gitea ui "${FACTORY_UI_E2E_PORT:-24000}"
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

The fields are in [the form](../docs/form.md).'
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
manual=$(post issues "{\"title\":\"Pay with a real card\",\"milestone\":$payments,\"labels\":[$web,$(label type/test)]}")
place "$manual" "To test"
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

UI_URL=http://skali-factory.localhost:$FACTORY_UI_PORT GITEA_URL=$base PERSON_PASSWORD=$password \
    pnpm --dir ui exec playwright test || errors=$((errors + 1))

[[ $errors -eq 0 ]]
