#!/usr/bin/env bash
# Copies the open issues of a GitHub repo to the plan of a project.
#   import-issues.sh <project> <owner/repo on GitHub> [--yes]
#
# It shows what it will make, and asks. GitHub is only read. An issue titled
# "PRD: ..." becomes a feature, an issue with that PRD under "## Parent" one of
# its stories, and each other issue a story of the feature "Smaller fixes in
# <repo>". Closed issues stay on GitHub.
#
# Each copy ends with the address it came from. A second run finds that, and
# copies only what is new; one that was stopped half-way is finished.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

fail() {
    echo "$1" >&2
    exit 1
}

project=${1:?give the project} from=${2:?give the repo on GitHub, as owner/repo} sure=${3:-}
[[ "$from" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]] || fail "Give the repo as owner/repo, not '$from'."
plan=$project/plan
site=https://github.com/$from
command -v gh > /dev/null 2>&1 || fail "gh, GitHub's CLI, is missing: https://cli.github.com"
has_gt || fail "gt, Gitea's CLI, is missing. Install it with just setup."
GITEA_CLI_HOST=$(url skali-gitea gitea 3000)
export GITEA_CLI_HOST

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

pages() { # <path>: every page of a list, as one list
    gt api "$1" --paginate --slurp | jq 'add // []'
}
send() { # <method> <path>: the JSON on stdin; prints the reply
    gt api -X "$1" "$2" --input -
}

# --- what is there ---

gt api "repos/$plan" > /dev/null 2>&1 || fail "There is no project '$project' with a plan here. Make it first: just project $project"
echo "Reading $site ..."
gh issue list -R "$from" --state open --limit 1000 --json number,title,body,comments,labels > "$work/issues"
[[ "$(jq length "$work/issues")" -lt 1000 ]] || fail "There are 1000 open issues or more, which is more than this can read."
gh pr list -R "$from" --state open --limit 200 --json number,title > "$work/pulls"
# "#333" can be a colour: a number that GitHub has not reached is not an issue
newest=$(gh api "repos/$from/issues?state=all&per_page=1" --jq '.[0].number // 0')
pages "repos/$plan/issues?state=all&type=issues&limit=50" > "$work/stories"
pages "repos/$plan/milestones?state=all&limit=50" > "$work/features"

# --- what becomes what ---

# shellcheck disable=SC2016 # the $ are jq's
jq_text='
    def clean: (. // "") | gsub("\r"; "");
    # [{name, text}] for the part before the first "## " and each one after it
    def sections: ("\n" + clean) | split("\n## ") | to_entries
        | map(if .key == 0 then {name: "", text: .value[1:]}
              else (.value | capture("^(?<name>[^\n]*)\n?(?<text>[\\s\\S]*)$")) end);
    def section($name): [sections[] | select(.name | rtrimstr(" ") == $name) | .text][0] // "";
    def unsection: map(if .name == "" then .text else "## " + .name + "\n" + .text end) | join("\n");
    def by_hand: clean | test("Type:\\**\\s*HITL|\\*\\*HITL|This is HITL");
    def blocker_line: "^\\s*[-*]?\\s*Blocked by #(?<n>[0-9]+)[^\n]*$";
'
jq --arg site "$site" --arg address "$GITEA_CLI_HOST/$plan/milestone" --arg repo "${from#*/}" --slurpfile features "$work/features" --slurpfile stories "$work/stories" "$jq_text"'
    # what an earlier run made: {"<address>": {id, number, finished}}
    def source($text): $text | clean | (capture("\n(?<how>Imported from|Import of) (?<url>https://\\S+)( is not finished)?\\s*$") // null);
    ([$features[0][] | source(.description) as $s | select($s) | {key: $s.url, value: {id, number: .id, url: "\($address)/\(.id)", finished: ($s.how == "Imported from")}}]
     + [$stories[0][] | source(.body) as $s | select($s) | {key: $s.url, value: {id, number, url: .html_url, finished: ($s.how == "Imported from")}}]
     | from_entries) as $made
    | sort_by(.number)
    | (map(select(.title | startswith("PRD:")) | .number)) as $prds
    | (map(.number)) as $open
    | map(. as $i
        | (.body | section("Parent") | (capture("^\\s*#(?<n>[0-9]+)") // {n: "0"}).n | tonumber) as $parent
        | (.title | startswith("PRD:")) as $is_prd
        | {number, title: (.title | ltrimstr("PRD:") | ltrimstr(" ")), body: (.body | clean),
           from: "\($site)/issues/\(.number)", kind: (if $is_prd then "feature" else "story" end),
           parent: (if $is_prd then null elif IN($parent; $prds[]) then $parent else 0 end),
           by_hand: (.body | by_hand),
           blockers: (if $is_prd then [] else [.body | section("Blocked by") | split("\n")[] | capture(blocker_line; "i") | .n | tonumber
                      | select(IN($open[]) and (IN($prds[]) | not))] | unique end),
           comments: [.comments[] | {by: (.author.login // "someone"), at: .createdAt[:10], body: (.body | clean)}],
           labels: [.labels[].name]})
    # one feature for what belongs to no open PRD
    | if any(.[]; .parent == 0) then [{number: 0, title: "Smaller fixes in \($repo)", kind: "feature", parent: null, by_hand: false, blockers: [],
          comments: [], labels: [], from: "\($site)/issues",
          body: "Issues of \($repo) that belong to no open feature. It stays open: new ones can be added."}] + . else . end
    | map(. + {made: $made[.from]})
' "$work/issues" > "$work/all"

todo() { # <jq filter on what is left to do>
    jq -r "map(select(.made.finished | not)) | $1" "$work/all"
}

if [[ "$(todo length)" == 0 ]]; then
    echo "Nothing to do: every open issue of $from is in $plan already."
    exit 0
fi
jq -r --arg plan "$plan" --arg repo "${from#*/}" --slurpfile pulls "$work/pulls" '
    def line: "  \(if .number == 0 then "new" else "#\(.number)" end)  \(.title)"
        + (if .by_hand then "  [by hand]" else "" end)
        + (if .blockers != [] then "  [after \(.blockers | map("#\(.)") | join(", "))]" else "" end)
        + (if .made.finished then "  [is there already]" elif .made then "  [to be finished]" else "" end);
    . as $all
    | (map(select(.kind == "feature")) | .[1:] + .[:1] | if $all[0].number == 0 then . else $all | map(select(.kind == "feature")) end) as $features
    | "", ($features[] | . as $f | "Feature" + line, ($all[] | select(.kind == "story" and .parent == $f.number) | "    Story" + line)),
    "", "\(map(select(.kind == "feature" and (.made.finished | not))) | length) feature(s) and \(map(select(.kind == "story" and (.made.finished | not))) | length) stories for \($plan), with the label repo/\($repo).",
    (if $pulls[0] != [] then "Open pull requests stay on GitHub: \($pulls[0] | map("#\(.number)") | join(", ")). Merge them first, or their stories are copied as not done." else empty end),
    ([.[].labels[] | select(. != "bug")] | unique | if . == [] then empty else "Other GitHub labels are not copied: \(join(", "))." end)
' "$work/all"

if [[ "$sure" != --yes ]]; then
    [[ -t 0 ]] || { echo "Nothing was changed. Run it in a terminal, or add --yes."; exit 0; }
    read -r -p "Make them in $GITEA_CLI_HOST/$plan? [y/N] " answer || answer=n
    [[ "$answer" == [yY]* ]] || { echo "Nothing was changed."; exit 0; }
fi

# --- first make them all, so that every number is known ---

labels=$(pages "repos/$plan/labels")
types=$(jq 'map(select(.name | startswith("type/")) | {key: .name, value: .id}) | from_entries' <<< "$labels")
jq -e 'has("type/story") and has("type/bug")' <<< "$types" > /dev/null ||
    fail "The plan of $project has no labels for the type of a story. Run just project $project."
label=$(jq --arg name "repo/${from#*/}" 'map(select(.name == $name))[0].id // empty' <<< "$labels")
[[ -n "$label" ]] || label=$(jq -n --arg name "repo/${from#*/}" \
    '{name: $name, color: "#1f6feb", exclusive: true, description: "Stories that change this repo"}' |
    send POST "repos/$plan/labels" | jq .id)
board=$(pages "orgs/$project/projects?state=open" | jq 'map(select(.title == "Stories"))[0].id // empty')
[[ -n "$board" ]] || fail "The project $project has no board. Run just project $project."
column=$(pages "orgs/$project/projects/$board/columns" | jq 'map(select(.title == "Todo"))[0].id // empty')
[[ -n "$column" ]] || fail "The board of $project has no column Todo. Run just project $project."

item() { # <number> <jq filter>
    jq -r --argjson n "$1" ".[] | select(.number == \$n) | $2" "$work/all"
}
remember() { # <number>: the new one, from Gitea's reply on stdin
    jq --argjson n "$1" --slurpfile new /dev/stdin \
        'map(if .number == $n then .made = ($new[0] | {id, number: (.number // .id), url: .html_url, finished: false}) else . end)' \
        "$work/all" > "$work/next"
    mv "$work/next" "$work/all"
}
unfinished='"\n\n---\nImport of \(.from) is not finished\n"'
for number in $(jq -r '.[] | select(.kind == "feature" and .made == null) | .number' "$work/all"); do
    item "$number" "{title, description: (.body + $unfinished)}" | send POST "repos/$plan/milestones" > "$work/reply"
    # the address of a feature is not in every reply
    jq --arg base "$GITEA_CLI_HOST/$plan/milestone/" '.html_url = $base + (.id | tostring)' "$work/reply" | remember "$number"
done
for number in $(jq -r '.[] | select(.kind == "story" and .made == null) | .number' "$work/all"); do
    feature=$(item "$(item "$number" .parent)" .made.id)
    item "$number" "{title, body: (.body + $unfinished), milestone: $feature,
        labels: [$label, ($types)[if .labels | index(\"bug\") then \"type/bug\" else \"type/story\" end]]}" |
        send POST "repos/$plan/issues" > "$work/reply"
    remember "$number" < "$work/reply"
    echo "  #$number is story $(jq .number "$work/reply")"
done

# --- then their texts, with the new numbers, and what comes first ---

# "Parent" is the feature now, and "Blocked by" a dependency. What else is
# said there stays.
# shellcheck disable=SC2016 # the $ are jq's
jq_new_text='
    ($all[0] | map({key: (.number | tostring), value: {kind, number: .made.number, url: .made.url}}) | from_entries) as $new
    | def link($pre; $n):
        $pre + ($new[$n] as $to
            | if ($n | tonumber) > $newest or $n == "0" then "#" + $n
              elif $to == null and $pre == "[" then "\($from)#\($n)"
              elif $to == null then "[\($from)#\($n)](https://github.com/\($from)/issues/\($n))"
              elif $to.kind == "story" then "#\($to.number)"
              elif $pre == "[" then "F\($to.number)"
              else "[F\($to.number)](\($to.url))" end);
    # not in code
    def links: [scan("```[\\s\\S]*?```|`[^`\n]*`|[^`]+|`")
        | if startswith("`") and length > 1 then .
          else gsub("(?<pre>^|[^A-Za-z0-9_/&#])#(?<n>[0-9]+)(?![0-9A-Za-z_-])"; link(.pre; .n)) end] | add // "";
    def new_text: . as $i
        | (.body | sections
            | map(if $i.kind == "story" and .name == "Parent" and $i.parent != 0 then empty
                  elif $i.kind == "story" and .name == "Blocked by" then
                      .text |= (split("\n") | map(select(test(blocker_line; "i") or test("^\\W*none\\b.*$"; "i") | not)) | join("\n"))
                      | select(.text | test("\\S"))
                  else . end)
            | unsection | sub("^\\s+"; "") | sub("\\s+$"; "")) as $text
        # it can have been said in a part that is gone
        | $text + (if $i.by_hand and ($text | by_hand | not) then "\n\nType: HITL" else "" end) | links;
'
for number in $(todo '.[].number'); do
    kind=$(item "$number" .kind) id=$(item "$number" .made.id) new=$(item "$number" .made.number)
    if [[ "$kind" == story ]]; then
        gt api -X POST "orgs/$project/projects/$board/columns/$column/issues/$id" --silent
        there=$(pages "repos/$plan/issues/$new/dependencies" | jq -c 'map(.number)')
        for blocker in $(item "$number" '.blockers[]'); do
            blocker=$(item "$blocker" .made.number)
            jq -e --argjson n "$blocker" 'index($n) == null' <<< "$there" > /dev/null || continue
            jq -n --arg owner "$project" --argjson n "$blocker" '{owner: $owner, repo: "plan", index: $n}' |
                send POST "repos/$plan/issues/$new/dependencies" > /dev/null
        done
        there=$(pages "repos/$plan/issues/$new/comments" | jq length)
        for ((n = there; n < $(item "$number" '.comments | length'); n++)); do
            jq --argjson number "$number" --argjson n "$n" --slurpfile all "$work/all" --arg from "$from" --argjson newest "$newest" \
                "$jq_text$jq_new_text"'.[] | select(.number == $number) | .comments[$n] | {body: "\(.by) wrote on GitHub on \(.at):\n\n\(.body | links)"}' \
                "$work/all" | send POST "repos/$plan/issues/$new/comments" > /dev/null
        done
    fi
    jq --argjson number "$number" --slurpfile all "$work/all" --arg from "$from" --argjson newest "$newest" "$jq_text$jq_new_text"'
        .[] | select(.number == $number) | (new_text + "\n\n---\nImported from \(.from)\n") as $text
        | if .kind == "story" then {body: $text} else {description: $text} end' "$work/all" > "$work/text"
    if [[ "$kind" == story ]]; then
        send PATCH "repos/$plan/issues/$new" < "$work/text" > /dev/null
    else
        # the text is a file, which has a history; the feature links to it
        file=features/F$id.md
        old=$(gt api "repos/$plan/contents/features" 2> /dev/null | jq -r --arg path "$file" '.[] | select(.path == $path) | .sha') || old=""
        jq --arg sha "$old" --arg message "docs(plan): add F$id from $from" \
            '{message: $message, branch: "main", content: (.description | @base64)} + if $sha == "" then {} else {sha: $sha} end' \
            "$work/text" > "$work/file"
        send "$([[ -n "$old" ]] && echo PUT || echo POST)" "repos/$plan/contents/$file" < "$work/file" > /dev/null
        # the last line is how a later run knows it
        jq -n --arg file "$file" --arg address "$GITEA_CLI_HOST/$plan/src/branch/main/$file" --arg from "$(item "$number" .from)" \
            '{description: "The PRD: [\($file)](\($address))\n\n---\nImported from \($from)\n"}' |
            send PATCH "repos/$plan/milestones/$id" > /dev/null
    fi
done
echo "Done: $GITEA_CLI_HOST/$plan/milestones"
echo "The issues on GitHub are as they were. Close them there yourself when the work goes on here."
