#!/usr/bin/env bash
# Checks what `just build` and `just dev` do for the interface, with a Gitea of
# its own and in a copy of the repo, where nothing is built yet.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/test-lib.sh
own_gitea ui-setup

copy=$XDG_CONFIG_HOME/repo
mkdir "$copy"
git ls-files -z --cached --others --exclude-standard | xargs -0 cp --parents -t "$copy"
cd "$copy"

result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}

just build > /dev/null 2>&1 || true
expect "just build builds the interface into ui/dist" "done" "$(result test -s ui/dist/index.html)"

expect "the built index.html names no outside host" "" \
    "$(grep -oE '(https?:)?//[A-Za-z0-9-]+\.[A-Za-z0-9.-]+' ui/dist/index.html | sort -u || true)"

# as on a new machine
rm -rf ui/dist
ui=http://skali-factory.localhost:$FACTORY_UI_PORT
answer() { # <address> [curl options]
    curl --silent --max-time 10 "${@:2}" "$1" || true
}
applications() { # the OAuth2 applications of the factory account
    local password=only-for-the-test-1
    GITEA_SECRET_KEY=any docker compose -f gitea/compose.yaml exec -T gitea gitea admin user change-password --username factory \
        --password "$password" --must-change-password=false > /dev/null
    answer "$base/api/v1/user/applications/oauth2" --user "factory:$password"
}

just dev > /dev/null 2>&1 || true
expect "the interface answers with the built app" "$(cat ui/dist/index.html 2> /dev/null || echo nothing)" "$(answer "$ui/")"
client=$(answer "$ui/config.json" | jq -r '.client_id // empty' 2> /dev/null || true)
expect "config.json names a public OAuth2 application with the interface's callback, approved only once" \
    "false true $ui/callback" \
    "$(applications | jq -r --arg id "$client" '.[] | select(.client_id == $id) | "\(.confidential_client) \(.skip_secondary_authorization) \(.redirect_uris | join(" "))"' 2> /dev/null || true)"

expect "config.json says where Gitea is" "$base" "$(answer "$ui/config.json" | jq -r .gitea 2> /dev/null || true)"

# what a second run must leave as it is
config=$XDG_CONFIG_HOME/skali-factory/ui/config.json
kept() {
    stat -c '%n %Y' "$config" ui/dist/index.html
    cat "$config"
    applications | jq -c '[.[] | {id, client_id, redirect_uris, confidential_client}]'
}
first=$(kept 2>&1 || true)
sleep 1
just dev > /dev/null 2>&1 || true
expect "a second just dev makes no second application and changes nothing" "$first" "$(kept 2>&1 || true)"

# Gitea through the interface's address
expect "the API reaches Gitea through Caddy" 28.5.0 \
    "$(answer "$ui/api/v1/version" -H "Authorization: token $(< "$token_file")" | jq -r .version 2> /dev/null || true)"
expect "a wrong code gets Gitea's OAuth2 error" "unauthorized_client" \
    "$(answer "$ui/login/oauth/access_token" -H "Origin: $ui" -d grant_type=authorization_code \
        -d "client_id=$client" -d code=wrong -d code_verifier=wrong \
        --data-urlencode "redirect_uri=$ui/callback" | jq -r .error 2> /dev/null || true)"

# somebody logs in as the interface does, with the scope that config.json names
# and gets the token through Caddy
person=(--user person:only-for-the-test-1 --header 'Content-Type: application/json')
scripts/gitea.sh admin owner > /dev/null 2>&1
scripts/project.sh project club > /dev/null
scripts/project.sh repo club app > /dev/null
GITEA_SECRET_KEY=any docker compose -f gitea/compose.yaml exec -T gitea gitea admin user create \
    --username person --email person@factory.local --password only-for-the-test-1 \
    --must-change-password=false > /dev/null
applications > /dev/null # gives the factory account this password again
owners=$(answer "$base/api/v1/orgs/club/teams" --user factory:only-for-the-test-1 | jq '.[] | select(.name == "Owners") | .id')
answer "$base/api/v1/teams/$owners/members/person" --user factory:only-for-the-test-1 -X PUT > /dev/null

# an agent's pull request, and a story on the board
agent_api POST /repos/club/app/contents/file '{"branch":"main","new_branch":"feat/x","content":"aGk=","message":"feat: x"}' > /dev/null
agent_api POST /repos/club/app/pulls '{"head":"feat/x","base":"main","title":"feat: x"}' > /dev/null
story=$(agent_api POST /repos/club/plan/issues '{"title":"A story","body":""}' | jq .id)
board=$(answer "$base/api/v1/orgs/club/projects" "${person[@]}" | jq '.[0].id')
read -r todo doing _ < <(answer "$base/api/v1/orgs/club/projects/$board/columns" "${person[@]}" | jq -r 'map(.id) | join(" ")')
answer "$base/api/v1/orgs/club/projects/$board/columns/$todo/issues/$story" "${person[@]}" -X POST > /dev/null
for _ in {1..20}; do
    [[ "$(answer "$base/api/v1/repos/club/app/pulls/1" "${person[@]}" | jq .mergeable)" == true ]] && break
    sleep 0.5
done

log_in_to_interface() { # prints the access token
    local scope verifier=only-for-the-test-only-for-the-test-only-for-the-test
    local challenge location jar=$XDG_CONFIG_HOME/cookies
    scope=$(answer "$ui/config.json" | jq -r '.scope // empty')
    challenge=$(printf %s "$verifier" | openssl dgst -sha256 -binary | base64 | tr '+/' '-_' | tr -d =)
    answer "$base/user/login" -c "$jar" -b "$jar" -d user_name=person -d password=only-for-the-test-1 > /dev/null
    answer "$base/login/oauth/authorize" -c "$jar" -b "$jar" -G -d "client_id=$client" -d response_type=code \
        -d "code_challenge=$challenge" -d code_challenge_method=S256 -d state=s \
        --data-urlencode "redirect_uri=$ui/callback" --data-urlencode "scope=$scope" > /dev/null
    location=$(answer "$base/login/oauth/grant" -c "$jar" -b "$jar" -o /dev/null -w '%{redirect_url}' \
        -d "client_id=$client" -d state=s -d granted=true -d nonce= \
        --data-urlencode "redirect_uri=$ui/callback" --data-urlencode "scope=$scope")
    answer "$ui/login/oauth/access_token" -H "Origin: $ui" -d grant_type=authorization_code -d "client_id=$client" \
        -d "code=$(sed -n 's/.*[?&]code=\([^&]*\).*/\1/p' <<< "$location")" -d "code_verifier=$verifier" \
        --data-urlencode "redirect_uri=$ui/callback" | jq -r '.access_token // empty'
}
access=$(log_in_to_interface || true)
status_of() { # <method> <path> [body]
    answer "$ui/api/v1$2" -o /dev/null -w '%{http_code}' -X "$1" -H "Authorization: Bearer $access" \
        -H 'Content-Type: application/json' ${3:+-d "$3"}
}
not_allowed() { # <method> <path> [body]; says so when Gitea does not let it through
    local status
    status=$(status_of "$@")
    [[ "$status" == 2* ]] || echo "$1 $2: $status"
}
# what F11 reads and does; the merge comes last
f11() {
    local path
    for path in /user /user/orgs /orgs/club/repos /orgs/club/projects "/orgs/club/projects/$board/columns" \
        "/orgs/club/projects/$board/columns/$todo/issues" "/repos/issues/search?type=issues" \
        /repos/club/plan/milestones /repos/club/plan/issues/1 /repos/club/plan/issues/1/comments \
        /repos/club/plan/issues/1/dependencies /repos/club/plan/contents /repos/club/app/pulls/1 \
        /repos/club/app/commits/feat%2Fx/status; do
        not_allowed GET "$path"
    done
    not_allowed POST /repos/club/plan/issues/1/comments '{"body":"A comment"}'
    not_allowed POST "/orgs/club/projects/$board/issues/$story/move" "{\"column_id\":$doing}"
    not_allowed PATCH /repos/club/plan/issues/1 '{"state":"closed"}'
    not_allowed PATCH /repos/club/app/pulls/1 '{"title":"WIP: feat: x"}'
    not_allowed PATCH /repos/club/app/pulls/1 '{"title":"feat: x"}'
    not_allowed POST /repos/club/app/pulls/1/reviews '{"event":"REQUEST_CHANGES","body":"Not yet"}'
    not_allowed POST /repos/club/app/pulls/1/reviews '{"event":"APPROVED"}'
    sleep 2
    not_allowed POST /repos/club/app/pulls/1/merge '{"Do":"squash","delete_branch_after_merge":true}'
}
expect "the interface's login allows what it reads and does" "" "$(f11)"
expect "the interface's login allows no more than that" "403 403" \
    "$(status_of GET /notifications) $(status_of POST /user/applications/oauth2 '{"name":"x","redirect_uris":["http://localhost/x"]}')"

# what is not in order is put right
registered() {
    applications |
        jq -r '.[] | "\(.client_id) \(.confidential_client) \(.skip_secondary_authorization) \(.redirect_uris | join(" "))"'
}
id=$(applications | jq '.[0].id')
answer "$base/api/v1/user/applications/oauth2/$id" --user factory:only-for-the-test-1 -X PATCH \
    -H 'Content-Type: application/json' \
    -d '{"name":"skali-factory interface","redirect_uris":["http://localhost/other"],"confidential_client":false}' > /dev/null
echo '<!-- changed -->' >> ui/index.html
said=$(just dev 2>&1 || true)
expect "a wrong registration is repaired, with the same client_id" "$client false true $ui/callback" "$(registered)"
expect "a change in ui/ is built and served" 1 "$(answer "$ui/" | grep -c '<!-- changed -->' || true)"

expect "just dev prints the interface's address with the others" "Gitea: MCP: Interface: $ui" \
    "$(grep -oE "^(Gitea:|MCP:|Interface: .*)" <<< "$said" | xargs)"
just stop > /dev/null 2>&1 || true
expect "just stop stops the interface too" 000 "$(answer "$ui/" -o /dev/null -w '%{http_code}')"

# a port that other machines could reach is a lint problem
expect "just lint accepts the compose file" "done" "$(result just lint)"
sed -i 's/127\.0\.0\.1:\(${FACTORY_UI_PORT\)/0.0.0.0:\1/' gitea/compose.yaml
expect "just lint refuses an interface that other machines could reach" \
    "FAIL compose file, reachable from this machine only" "$(just lint 2>&1 | grep '^FAIL' || true)"

[[ $errors -eq 0 ]]
