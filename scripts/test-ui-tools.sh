#!/usr/bin/env bash
# Checks how the recipes handle the interface: its packages and tools. In a
# copy of the repo, so that nothing here changes; it needs no Gitea.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/test-lib.sh

copy=$(mktemp -d)
trap 'rm -rf "$copy"' EXIT
git ls-files -z --cached --others --exclude-standard | xargs -0 cp --parents -t "$copy"
cd "$copy"
# pnpm freezes the lockfile by itself on a CI machine, which it knows by CI and
# by others, such as GITHUB_ACTIONS on GitHub's. CI=false says that this copy is
# not one, whatever else is set: the checks below are of a developer's machine.
export CI=false

said() { # <command...>; prints what it said, whether it failed or not
    "$@" 2>&1 || true
}

wanted() { # <name>; the version that package.json asks for
    jq -r --arg name "$1" '.dependencies[$name] // .devDependencies[$name] // empty' ui/package.json
}
expect "every version is a range, as skali has them" "" \
    "$(jq -r '.dependencies + .devDependencies | to_entries[] | select(.value | test("^[~^]") | not) | .key' ui/package.json)"
expect "TypeScript stays on 5.9, as in skali" "~5.9" "$(wanted typescript | grep -o '^~5\.9' || true)"
expect "@types/node follows the Node major" "^22." "$(wanted @types/node | grep -o '^^22\.' || true)"

expect "the TypeScript config extends a base file with skali's options" \
    './lint/base.tsconfig.json {"target":"ES2022","lib":["ES2022","DOM","DOM.Iterable"],"module":"ESNext","moduleResolution":"Bundler","jsx":"react-jsx","strict":true}' \
    "$(jq -r .extends ui/tsconfig.json) $(jq -c '.compilerOptions | {target, lib, module, moduleResolution, jsx, strict}' ui/lint/base.tsconfig.json 2> /dev/null || true)"
expect "the scripts call the tools themselves, not through package.json" "" \
    "$(jq -r '.scripts // {} | keys[]' ui/package.json; grep -nE '^[^#]*pnpm (--dir [^ ]+ )?run ' scripts/*.sh || true)"
expect "Node and pnpm have their major version in lib.sh" "22 10" \
    "$(bash -c 'source scripts/lib.sh; echo "${node_major:-} ${pnpm_major:-}"')"
expect "the Node that setup installs has that major" 22 "$(sed -n 's/^node_version=\([0-9]*\)\..*/\1/p' scripts/setup.sh)"
expect "setup installs pnpm by its major" 1 "$(grep -c '"pnpm@$pnpm_major"' scripts/setup.sh || true)"

saved=$(mktemp -d)
cp ui/package.json ui/pnpm-lock.yaml "$saved"
jq '.dependencies.clsx = "^2.1.1"' ui/package.json > package.json.new
mv package.json.new ui/package.json
said just lint > /dev/null
expect "just lint puts a package that was added into the lockfile" yes \
    "$(grep -q '^  clsx@2' ui/pnpm-lock.yaml && echo yes || echo no)"
# as it was, so that the checks below do not depend on this one
cp "$saved/package.json" "$saved/pnpm-lock.yaml" ui/
rm -rf "$saved"

failed() { # prints the names of the checks of just lint that failed
    said just lint | sed -n 's/^FAIL //p'
}
cat > ui/src/warns.ts <<'TS'
import { useEffect } from "react";

export function useWarns(value: number) {
  useEffect(() => console.log(value), []);
}
TS
expect "a warning of ESLint's fails just lint" "ui eslint" "$(failed)"
rm ui/src/warns.ts

# a browser test takes its test from e2e/fixtures.ts, which keeps it clear of
# network changes
printf 'import { test } from "@playwright/test";\n\ntest("bare", () => {});\n' > ui/e2e/bare.spec.ts
expect "a browser test that imports test from Playwright itself fails just lint" "ui eslint" "$(failed)"
printf 'import { test } from "./fixtures";\n\ntest("routed", () => {});\n' > ui/e2e/bare.spec.ts
expect "a browser test that imports test from the fixtures passes just lint" "" "$(failed)"
rm ui/e2e/bare.spec.ts

# a line of 92 characters stays as it is with printWidth 100
long='export const sum = (first: number, second: number, third: number) => first + second + third;'
printf 'export const answer={value:42}\n' > ui/src/untidy.ts
expect "just lint checks the format" "ui format" "$(failed)"
printf '%s\n' "$long" >> ui/src/untidy.ts
said just fmt > /dev/null
expect "just fmt writes the format of skali's settings" "export const answer = { value: 42 };"$'\n'"$long" \
    "$(< ui/src/untidy.ts)"
rm ui/src/untidy.ts

file_result() { # <file>; "passes" or "fails"
    just lint-file "$1" > /dev/null 2>&1 && echo passes || echo fails
}
expect "just lint-file passes a file that is in order" passes "$(file_result ui/src/domain/projects.ts)"
printf 'export const answer={value:42}\n' > ui/src/untidy.ts
expect "just lint-file checks a file's format" fails "$(file_result ui/src/untidy.ts)"
printf 'const unused = 1;\n' > ui/src/untidy.ts
expect "just lint-file checks a file with ESLint" fails "$(file_result ui/src/untidy.ts)"
rm ui/src/untidy.ts
printf 'if then\n' > scripts/broken.sh
expect "just lint-file checks a script's syntax" fails "$(file_result scripts/broken.sh)"
rm scripts/broken.sh

# as when two runs of the tests start in the same folder
rm -rf ui/dist
for run in one two; do
    said scripts/build.sh --if-stale > "$run.said" &
done
wait
expect "two runs at once build the interface only once, and neither fails" "1 0" \
    "$(cat one.said two.said | grep -c 'built in') $(cat one.said two.said | grep -ciE '^error' || true)"
rm one.said two.said

# in the copy, the interface's tests only say that they ran
printf '#!/usr/bin/env bash\necho "the interface was tested"\n' > scripts/test-ui.sh
expect "just test --frontend runs only the interface's tests" "the interface was tested" \
    "$(said just test --frontend)"

[[ $errors -eq 0 ]]
