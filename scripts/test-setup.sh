#!/usr/bin/env bash
# Checks what `just setup` says on a machine where the tools are not there yet,
# and what the tests say when a tool that they keep is damaged. It runs with a
# home, a cache and tools of its own, so it installs nothing, needs no network
# and starts no Gitea.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh
source scripts/test-lib.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# only what setup needs: Node, npm and pnpm are not among them
mkdir "$work/bin" "$work/home"
for tool in bash dirname uname sort head mktemp rm mkdir ln grep install; do
    ln -s "$(command -v "$tool")" "$work/bin/$tool"
done
fake() { # <name> <script>
    printf '#!/bin/sh\n%s\n' "$2" > "$work/bin/$1"
    chmod +x "$work/bin/$1"
}
# as if every download and every other tool were fine
for tool in jq curl age ssh-keyscan xz tar sha256sum docker; do
    fake "$tool" 'exit 0'
done
fake sudo 'exit 1'
fake flock 'shift; exec "$@"'
fake just 'echo just 99.0.0'
fake gt 'echo "gt version 2.3.0 test"; echo https://gitea.com/gitea/cli/'

setup() { # prints the status and all that setup says
    local status=0 said
    said=$(env -i HOME="$work/home" PATH="$work/bin" CI=1 bash scripts/setup.sh 2>&1) || status=$?
    printf '%s\n%s' "$status" "$said"
}

# Node is installed into ~/.local/bin, which the PATH of this shell does not have
no_node="1
Installed Node 22.24.0 in $work/home/.local/lib/node-22.24.0.
Node is not found: open a new login shell (exec bash -l), or add $work/home/.local/bin before others in your PATH."
expect "setup without Node on the PATH only says that Node is not found" "$no_node" "$(setup)"

fake pnpm 'echo pnpm ran'
expect "setup does not run a pnpm that is there when Node is not" "$no_node" "$(setup)"

# with Node there, gt and pnpm go to ~/.local/bin, which is not on the PATH either
fake node 'exit 0'
fake npm 'exit 0'
rm "$work/bin/pnpm"
expect "setup says when to open a new shell for pnpm" "1
pnpm is not found: open a new login shell (exec bash -l), or add $work/home/.local/bin to your PATH." "$(setup)"

fake pnpm 'exit 0'
rm "$work/bin/gt"
expect "setup says when to open a new shell for gt" "1
Installed gt 2.3.0 in $work/home/.local/bin.
gt is not found: open a new login shell (exec bash -l), or add $work/home/.local/bin to your PATH." "$(setup)"

# just itself, from its installer, goes there too
rm "$work/bin/just"
expect "setup says when to open a new shell for just" "1
just is not found: open a new login shell (exec bash -l), or add $work/home/.local/bin to your PATH." "$(setup)"

# the Start section of the README, up to the next heading
start=$(sed -n '/^## Start$/,/^## The interface$/p' README.md)
expect "the README says when the first just setup needs a new shell" yes \
    "$([[ "$start" == *'first `just setup`'*'new login shell'* ]] && echo yes || echo no)"

# the just that test-just.sh keeps is damaged, and there is no network
kept=$work/cache/skali-factory/just-$just_version_min-$(uname -m)-unknown-linux-musl.tar.gz
mkdir -p "$(dirname "$kept")" "$work/offline"
echo damaged > "$kept"
printf '#!/bin/sh\necho "curl: (6) Could not resolve host" >&2\nexit 6\n' > "$work/offline/curl"
chmod +x "$work/offline/curl"
status=0
said=$(XDG_CACHE_HOME=$work/cache PATH="$work/offline:$PATH" scripts/test-just.sh 2>&1) || status=$?
expect "a damaged cached just without network is named, with the need to download" \
    "1 $kept is damaged, so just has to be downloaded again, and that failed. Run this again with network." \
    "$status $(tail -n 1 <<< "$said")"

[[ $errors -eq 0 ]]
