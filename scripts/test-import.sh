#!/usr/bin/env bash
# Imports made-up GitHub issues into a Gitea of its own. A stand-in for gh
# answers from files, so GitHub is not asked.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/test-lib.sh
own_gitea import "${FACTORY_IMPORT_PORT:-19000}"
hub=$XDG_CONFIG_HOME/github
mkdir "$hub" "$hub/bin"
export hub
cat > "$hub/bin/gh" << 'STUB'
#!/bin/bash
echo "$*" >> "$hub/calls"
case "$1 $2" in
    "issue list") cat "$hub/issues" ;;
    "pr list") echo '[{"number": 40, "title": "feat: open"}]' ;;
    "api repos/"*) echo 41 ;;
    *) exit 1 ;;
esac
STUB
chmod +x "$hub/bin/gh"

issue() { # <number> <title> <body> [comments]
    jq -n --argjson n "$1" --arg title "$2" --arg body "$3" --argjson comments "${4:-[]}" \
        '{number: $n, title: $title, body: $body, comments: $comments, labels: [{name: (if $n == 14 then "bug" else "question" end)}]}'
}
{
    issue 10 "PRD: Borrow a book" $'## Problem Statement\r\n\r\nSee #12 and #3.\r\n\r\n## Solution\r\n\r\nShelves.'
    issue 11 "Search" $'## Parent\r\n\r\n#10\r\n\r\n## What to build\r\n\r\nPart of #10, after #3. Not `#12`, not #333 and not #11-a.\n\n```\n#12\n```\n\n## Blocked by\r\n\r\nNone — can start immediately\r\n\r\n## Files\r\n\r\n- `a.rs`'
    issue 12 "Reserve" $'## Parent\n\n#10 (moved)\n\n## What to build\n\nIt "quotes" $HOME.\n\n## Blocked by\n\n- Blocked by #11 (Search)\n- Blocked by #3\n\n**Type:** HITL' \
        '[{"author": {"login": "ann"}, "createdAt": "2026-01-02T03:04:05Z", "body": "Is #11 done?"}, {"author": null, "createdAt": "2026-01-03T03:04:05Z", "body": "Yes."}]'
    issue 13 "Under a closed one" $'## Parent\n\n#3\n\n## Blocked by\n\nThe chart, which does not exist.'
    issue 14 "By itself" "Just a text."
} | jq -s . > "$hub/issues"

import() {
    PATH="$hub/bin:$PATH" scripts/import-issues.sh "$@" < /dev/null 2>&1
}
result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}
story() { # <jq filter> <title>
    agent_api GET '/repos/club/plan/issues?state=all&limit=50' | jq -r --arg t "$2" ".[] | select(.title == \$t) | $1"
}
features() { # <jq filter>
    agent_api GET '/repos/club/plan/milestones?state=all' | jq -r "sort_by(.id) | $1"
}

start
expect "it needs the project" refused "$(result import club acme/app --yes)"
scripts/gitea.sh admin owner > /dev/null 2>&1
scripts/project.sh project club > /dev/null
# a story from before, so that the numbers differ from GitHub's
agent_api POST /repos/club/plan/issues '{"title":"Before"}' > /dev/null

said=$(import club acme/app)
expect "it shows the features and their stories" 1 \
    "$(grep -A 2 '^Feature  #10  Borrow a book$' <<< "$said" | grep -c '^    Story  #12  Reserve  \[by hand\]  \[after #11\]$')"
expect "and what stays behind" "1 1" "$(grep -c 'stay on GitHub: #40' <<< "$said") $(grep -c 'not copied: question$\|not copied: question\.' <<< "$said")"
expect "nothing is made without a yes" "1 0" "$(agent_api GET /repos/club/plan/issues | jq length) $(features length)"

import club acme/app --yes > "$hub/said" || cat "$hub/said"
expect "the PRD and the loose ones are features" "Smaller fixes in app,Borrow a book" "$(features 'map(.title) | join(",")')"
expect "each story is in its feature" "Borrow a book,Borrow a book,Smaller fixes in app,Smaller fixes in app" \
    "$(for t in Search Reserve "Under a closed one" "By itself"; do story .milestone.title "$t"; done | paste -sd ,)"
expect "with the labels of its repo and its type" "repo/app,type/story" "$(story '.labels | map(.name) | sort | join(",")' Search)"
expect "a bug is a bug" "repo/app,type/bug" "$(story '.labels | map(.name) | sort | join(",")' "By itself")"
prd=$(features '.[] | select(.title == "Borrow a book") | .id')
search=$(story .number Search) reserve=$(story .number Reserve)
expect "numbers in a text point to the new ones, not in code, and closed ones to GitHub" \
    "Part of [F$prd]($base/club/plan/milestone/$prd), after [acme/app#3](https://github.com/acme/app/issues/3). Not \`#12\`, not #333 and not #11-a." \
    "$(story .body Search | grep '^Part of')"
expect "a text in a code block is kept" 1 "$(story .body Search | grep -c '^#12$')"
expect "a feature points to its stories" "See #$reserve and [acme/app#3](https://github.com/acme/app/issues/3)." \
    "$(agent_api GET "/repos/club/plan/contents/features/F$prd.md" | jq -r '.content | @base64d' | grep '^See')"
expect "its text is a file, and it links to that" "The PRD: [features/F$prd.md]($base/club/plan/src/branch/main/features/F$prd.md)" \
    "$(features '.[] | select(.title == "Borrow a book") | .description' | head -n 1)"
expect "what is a dependency now is not in the text" "## What to build,## Files" "$(story .body Search | grep '^## ' | paste -sd ,)"
expect "the rest of the text is as it was" 'It "quotes" $HOME.' "$(story .body Reserve | grep quotes)"
expect "a story by hand still says so" 1 "$(story .body Reserve | grep -c '^\*\*Type:\*\* HITL$')"
expect "the parent that is closed, and a reason in words, are kept" "1 1" \
    "$(story .body "Under a closed one" | grep -c '^\[acme/app#3\]') $(story .body "Under a closed one" | grep -c '^The chart')"
expect "it says where it came from" "Imported from https://github.com/acme/app/issues/14" "$(story .body "By itself" | grep Imported)"
expect "an open blocker is a dependency" "$search" "$(agent_api GET "/repos/club/plan/issues/$reserve/dependencies" | jq -r 'map(.number) | join(",")')"
expect "comments are copied, with who and when" "ann wrote on GitHub on 2026-01-02: Is #$search done?|someone wrote on GitHub on 2026-01-03: Yes." \
    "$(agent_api GET "/repos/club/plan/issues/$reserve/comments" | jq -r 'map(.body | gsub("\n+"; " ")) | join("|")')"
todo() {
    agent_api GET /orgs/club/projects/1/columns/1/issues | jq -r 'map(.title) | sort | join(",")'
}
expect "the stories are in Todo" "By itself,Reserve,Search,Under a closed one" "$(todo)"

# again: what was changed here is kept, and only what is new is copied
agent_api PATCH "/repos/club/plan/issues/$search" '{"title":"Search faster"}' > /dev/null
# all of what it said, so that a failure shows it
expect "a second run has nothing to do" \
    $'Reading https://github.com/acme/app ...\nNothing to do: every open issue of acme/app is in club/plan already.' \
    "$(import club acme/app --yes)"
issue 41 "Later" $'## Parent\n\n#10\n\n## What to build\n\nThe end of #10.\n\n## Blocked by\n\n- Blocked by #12' | jq -s --slurpfile old "$hub/issues" '$old[0] + .' > "$hub/next"
mv "$hub/next" "$hub/issues"
# as if it was stopped after one of the two comments, and before the text
agent_api DELETE "/repos/club/plan/issues/comments/$(agent_api GET "/repos/club/plan/issues/$reserve/comments" | jq '.[1].id')"
half=$(jq -r '.[] | select(.number == 12) | .body + "\n\n---\nImport of https://github.com/acme/app/issues/12 is not finished\n"' "$hub/issues" | jq -Rs '{body: .}')
agent_api PATCH "/repos/club/plan/issues/$reserve" "$half" > /dev/null
import club acme/app --yes > "$hub/said" || cat "$hub/said"
expect "a new issue is added, and the one that was half-way is finished" "6 2 1 $reserve" \
    "$(agent_api GET '/repos/club/plan/issues?state=all' | jq length) $(agent_api GET "/repos/club/plan/issues/$reserve/comments" | jq length) $(story .body Reserve | grep -c 'Imported from') $(agent_api GET "/repos/club/plan/issues/$(story .number Later)/dependencies" | jq -r '.[].number')"
expect "a new one links to the feature that was there" "The end of [F$prd]($base/club/plan/milestone/$prd)." \
    "$(story .body Later | grep '^The end')"
expect "a change made here is kept" "$search" "$(story .number "Search faster")"
expect "GitHub was only read" "api issue pr" "$(awk '{print $1}' "$hub/calls" | sort -u | xargs)"

[[ $errors -eq 0 ]]
