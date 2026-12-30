#!/usr/bin/env bash
# Checks the justfile with the oldest just that setup accepts, and that setup
# refuses an older one. It starts no Gitea.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh
source scripts/test-lib.sh

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

version=$just_version_min
# the checksums are of this version: change them with it
case "$(uname -m)" in
    x86_64) checksum=3292fd257f2e2dfd4cb0d5650aa5e47d2c99cee1233446378eb45a7b045f3b30 ;;
    aarch64) checksum=2224bd7232f86db42a41411493c7806ae5938ad5ef3cfd37af064ed90d6688d2 ;;
    *)
        echo "No just for this machine here: see https://just.systems" >&2
        exit 1
        ;;
esac
file=just-$version-$(uname -m)-unknown-linux-musl.tar.gz
# kept between runs, so that the tests need the network only the first time
cache=${XDG_CACHE_HOME:-$HOME/.cache}/skali-factory
mkdir -p "$cache"
if ! { [[ -f "$cache/$file" ]] && echo "$checksum  $cache/$file" | sha256sum --check --status; }; then
    # into the cache only once it is whole, also when two runs fetch it at once
    curl --proto '=https' -fsSL --max-time 300 -o "$work/$file" \
        "https://github.com/casey/just/releases/download/$version/$file" || {
        # curl names only its own trouble, not the file that sent it to the network
        [[ ! -e "$cache/$file" ]] ||
            echo "$cache/$file is damaged, so just has to be downloaded again, and that failed. Run this again with network." >&2
        exit 1
    }
    echo "$checksum  $work/$file" | sha256sum --check --quiet
    mv -f "$work/$file" "$cache/$file"
fi
mkdir "$work/bin"
tar -xzf "$cache/$file" -C "$work/bin" just
old_just() { # [arguments]
    "$work/bin/just" --justfile "$PWD/justfile" --working-directory "$PWD" "$@" 2>&1 || true
}

expect "just $version reads every recipe" "$(just --summary)" "$(old_just --summary)"
# the versions align the list differently, so only the names are compared
names() { # reads a list of recipes
    awk '/^    / { print $1 }'
}
expect "just $version lists the recipes when none is given" "$(just --list | names)" "$(old_just | names)"
expect "just $version passes a recipe its arguments" "usage: just test [--frontend]" \
    "$(old_just test 'two words' | head -1)"

# setup says so when the just that it finds is older; it installs nothing then
mkdir "$work/older"
printf '#!/bin/sh\necho just 1.9.0\n' > "$work/older/just"
printf '#!/bin/sh\nexit 1\n' > "$work/older/sudo"
chmod +x "$work/older/just" "$work/older/sudo"
status=0
said=$(CI=1 PATH="$work/older:$PATH" scripts/setup.sh 2>&1) || status=$?
expect "setup refuses a just that is too old" \
    "1 just 1.9.0 is too old: this repo needs $version or newer. See https://just.systems" "$status $said"

[[ $errors -eq 0 ]]
