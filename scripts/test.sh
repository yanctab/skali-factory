#!/usr/bin/env bash
# Starts a Gitea of its own, with its own name, ports and data, checks it and
# removes it. The factory's Gitea is not touched.
#
#   test.sh [--frontend]
#
# --frontend runs only the interface's tests: Vitest, and Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."
case "$*" in
    "") ;;
    --frontend) exec scripts/test-ui.sh ;;
    *)
        echo "usage: just test [--frontend]" >&2
        exit 2
        ;;
esac
source scripts/test-lib.sh

project=skali-factory-test-$$
export FACTORY_HTTP_PORT=${FACTORY_TEST_HTTP_PORT:-13000}
export FACTORY_SSH_PORT=${FACTORY_TEST_SSH_PORT:-12222}
export FACTORY_MCP_PORT=${FACTORY_TEST_MCP_PORT:-13001}
export GITEA_SECRET_KEY=only-for-the-test
base=http://skali-gitea.localhost:$FACTORY_HTTP_PORT
mcp=http://skali-gitea-mcp.localhost:$FACTORY_MCP_PORT/mcp

compose() {
    docker compose --env-file /dev/null -p "$project" -f gitea/compose.yaml "$@"
}
# once, so that the tests do not all build the interface at the same time
just build > /dev/null
# the other tests run at the same time
logs=$(mktemp -d)
declare -A others
for name in start project backup admin import sync read-key ui-setup ui-tools ui; do
    "scripts/test-$name.sh" > "$logs/$name" 2>&1 &
    others[$name]=$!
done
trap 'compose down --volumes > /dev/null 2>&1; wait; rm -rf "$logs"' EXIT

http_status() {
    curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' "$@" || true
}

compose up --detach --wait --wait-timeout 90 gitea mcp

expect "Gitea is healthy" 200 "$(http_status "$base/api/healthz")"
expect "the API is closed without a login" 403 "$(http_status "$base/api/v1/version")"

compose exec -T gitea gitea admin user create --admin --username tester \
    --email tester@factory.local --password only-for-the-test-1 --must-change-password=false > /dev/null
login=(--user tester:only-for-the-test-1)
expect "an administrator can log in" 200 "$(http_status "${login[@]}" "$base/api/v1/user")"
expect "a repo can be created" 201 "$(http_status "${login[@]}" -H 'Content-Type: application/json' \
    -d '{"name":"demo","auto_init":true}' "$base/api/v1/user/repos")"
expect "a project can be created" 201 "$(http_status "${login[@]}" -H 'Content-Type: application/json' \
    -d '{"title":"Board"}' "$base/api/v1/repos/tester/demo/projects")"

mcp_status() { # <token>
    http_status -H "Authorization: Bearer $1" -H 'Content-Type: application/json' \
        -H 'Accept: application/json, text/event-stream' \
        -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' "$mcp"
}
mcp_call() { # <token> <tool> <arguments>
    curl --silent --max-time 10 -H "Authorization: Bearer $1" -H 'Content-Type: application/json' \
        -H 'Accept: application/json, text/event-stream' \
        -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$2\",\"arguments\":$3}}" \
        "$mcp" | sed 's/^data: //' | grep '^{' || true
}
mcp_call_status() { # <token>
    http_status -H "Authorization: Bearer $1" -H 'Content-Type: application/json' \
        -H 'Accept: application/json, text/event-stream' \
        -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_me","arguments":{}}}' \
        "$mcp"
}
token=$(compose exec -T gitea gitea admin user generate-access-token --raw \
    --username tester --token-name test --scopes "$(< gitea/agent-scopes)")
expect "the MCP server lists its tools" 200 "$(mcp_status "$token")"
expect "MCP knows whose token it is" true \
    "$(mcp_call "$token" get_me '{}' | jq '.result.isError != true and (.result.content[0].text | contains("tester"))')"
expect "links over MCP open in a browser" "$base/tester" \
    "$(mcp_call "$token" get_me '{}' | jq -r '.result.content[0].text | fromjson | .html_url')"
expect "MCP refuses a wrong token" 401 "$(mcp_call_status wrong)"
expect "MCP creates a story" true \
    "$(mcp_call "$token" issue_write '{"method":"create","owner":"tester","repo":"demo","title":"A story","body":"Made over MCP"}' | jq '.result.isError != true')"
expect "the story is in Gitea" "A story" \
    "$(curl --silent "${login[@]}" "$base/api/v1/repos/tester/demo/issues/1" | jq -r .title)"

# the agents: no administrator, and in a team that can write
json=(-H 'Content-Type: application/json')
admin_api() { # <method> <path> [body]
    curl --fail --silent --show-error --max-time 10 "${login[@]}" "${json[@]}" -X "$1" ${3:+-d "$3"} "$base/api/v1$2"
}
compose exec -T gitea gitea admin user create --username agent --email agent@factory.local \
    --random-password --must-change-password=false > /dev/null
agent_token=$(compose exec -T gitea gitea admin user generate-access-token --raw \
    --username agent --token-name test --scopes "$(< gitea/agent-scopes)")
admin_api POST /orgs '{"username":"club"}' > /dev/null
team=$(admin_api POST /orgs/club/teams '{"name":"agents","permission":"write","includes_all_repositories":true,
    "units":["repo.code","repo.issues","repo.pulls","repo.projects"]}' | jq .id)
admin_api PUT "/teams/$team/members/agent"
admin_api POST /orgs/club/repos '{"name":"app","auto_init":true}' > /dev/null
board() { # <arguments>; prints the id of what was made
    mcp_call "$agent_token" project_write "$1" | jq -r '.result.content[0].text | fromjson? | .id // empty'
}
board_id=$(board '{"method":"create","org":"club","title":"Stories"}')
todo=$(board "{\"method\":\"create_column\",\"org\":\"club\",\"project_id\":${board_id:-0},\"title\":\"Todo\"}")
finished=$(board "{\"method\":\"create_column\",\"org\":\"club\",\"project_id\":${board_id:-0},\"title\":\"Done\"}")
mcp_call "$agent_token" issue_write '{"method":"create","owner":"club","repo":"app","title":"Move me","body":""}' > /dev/null
story=$(admin_api GET /repos/club/app/issues/1 | jq .id)
for column in "$todo" "$finished"; do
    mcp_call "$agent_token" project_write \
        "{\"method\":\"add_issue\",\"org\":\"club\",\"project_id\":${board_id:-0},\"column_id\":${column:-0},\"issue_id\":$story}" > /dev/null
done
in_column() { # <column>
    curl --silent "${login[@]}" "$base/api/v1/orgs/club/projects/$board_id/columns/$1/issues" | jq -r 'map(.title) | join(",")'
}
expect "an agent moves a story on the organisation's board" "/Move me" "$(in_column "$todo")/$(in_column "$finished")"
club_status() { # <method> <path> <body>
    http_status -H "Authorization: token $agent_token" "${json[@]}" -X "$1" -d "$3" "$base/api/v1$2"
}
expect "an agent cannot make an organisation" 403 "$(club_status POST /orgs '{"username":"mine"}')"
expect "an agent cannot change the organisation" 403 "$(club_status PATCH /orgs/club '{"description":"mine"}')"
expect "an agent cannot make a team" 403 "$(club_status POST /orgs/club/teams '{"name":"more","permission":"admin","units":["repo.code"]}')"

compose down > /dev/null 2>&1
compose up --detach --wait --wait-timeout 90 gitea mcp > /dev/null 2>&1
expect "the repo is still there after a restart" 200 "$(http_status "${login[@]}" "$base/api/v1/repos/tester/demo")"

for name in "${!others[@]}"; do
    status=0
    wait "${others[$name]}" || status=$?
    cat "$logs/$name"
    if [[ $status -ne 0 ]]; then
        echo "FAIL scripts/test-$name.sh ended with status $status"
        errors=$((errors + 1))
    fi
done

if [[ $errors -ne 0 ]]; then
    echo "$errors test(s) failed."
    exit 1
fi
echo "Tests passed."
