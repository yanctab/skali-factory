#!/usr/bin/env bash
# Starts a Gitea of its own, with its own name, ports and data, checks it and
# removes it. The factory's Gitea is not touched.
set -euo pipefail
cd "$(dirname "$0")/.."

project=skali-factory-test-$$
export FACTORY_HTTP_PORT=${FACTORY_TEST_HTTP_PORT:-13000}
export FACTORY_SSH_PORT=${FACTORY_TEST_SSH_PORT:-12222}
export FACTORY_MCP_PORT=${FACTORY_TEST_MCP_PORT:-13001}
export GITEA_SECRET_KEY=only-for-the-test
base=http://localhost:$FACTORY_HTTP_PORT

compose() {
    docker compose --env-file /dev/null -p "$project" -f gitea/compose.yaml "$@"
}
trap 'compose down --volumes > /dev/null 2>&1' EXIT

errors=0
expect() { # <name> <wanted> <actual>
    if [[ "$2" == "$3" ]]; then
        echo "ok   $1"
    else
        echo "FAIL $1: wanted '$2', got '$3'"
        errors=$((errors + 1))
    fi
}
http_status() {
    curl --silent --output /dev/null --max-time 10 --write-out '%{http_code}' "$@" || true
}

compose up --detach --wait --wait-timeout 90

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
        -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' "http://localhost:$FACTORY_MCP_PORT/mcp"
}
mcp_call() { # <token> <tool> <arguments>
    curl --silent --max-time 10 -H "Authorization: Bearer $1" -H 'Content-Type: application/json' \
        -H 'Accept: application/json, text/event-stream' \
        -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"$2\",\"arguments\":$3}}" \
        "http://localhost:$FACTORY_MCP_PORT/mcp" | sed 's/^data: //' | grep '^{' || true
}
mcp_call_status() { # <token>
    http_status -H "Authorization: Bearer $1" -H 'Content-Type: application/json' \
        -H 'Accept: application/json, text/event-stream' \
        -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_me","arguments":{}}}' \
        "http://localhost:$FACTORY_MCP_PORT/mcp"
}
token=$(compose exec -T gitea gitea admin user generate-access-token --raw \
    --username tester --token-name test --scopes write:repository,write:issue,read:organization,read:user)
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

compose down > /dev/null 2>&1
compose up --detach --wait --wait-timeout 90 > /dev/null 2>&1
expect "the repo is still there after a restart" 200 "$(http_status "${login[@]}" "$base/api/v1/repos/tester/demo")"

if [[ $errors -ne 0 ]]; then
    echo "$errors test(s) failed."
    exit 1
fi
echo "Tests passed."
