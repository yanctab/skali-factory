#!/usr/bin/env bash
# Installs the tools needed to work on this repo. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

for tool in jq curl age; do
    command -v "$tool" > /dev/null 2>&1 || sudo apt-get install -y "$tool"
done

command -v ssh-keyscan > /dev/null 2>&1 || sudo apt-get install -y openssh-client

if ! command -v just > /dev/null 2>&1; then
    # packaged on recent Debian/Ubuntu; otherwise the official installer
    sudo apt-get install -y just || {
        mkdir -p "$HOME/.local/bin"
        curl --proto '=https' --tlsv1.2 -sSf https://just.systems/install.sh |
            bash -s -- --to "$HOME/.local/bin"
    }
fi

# Gitea's CLI, always this version: the skills depend on how it behaves
gt_version=2.3.0
install_gt() {
    local arch checksum work file
    case "$(uname -s)-$(uname -m)" in
        Linux-x86_64)
            arch=amd64
            checksum=75ec6a309b9594c4aad0b36dfd64ebd0e8563ac0cdb51bc000371a247bcb2ef0
            ;;
        Linux-aarch64)
            arch=arm64
            checksum=83617a4a56ac34288f03bc09e0e7d656d503e31b3300eb1bcee9d2cd0297d408
            ;;
        *)
            echo "No gt for this machine here: see https://gitea.com/gitea/cli" >&2
            return 1
            ;;
    esac
    command -v xz > /dev/null 2>&1 || sudo apt-get install -y xz-utils
    work=$(mktemp -d)
    file=gitea-cli-$gt_version-linux-$arch.xz
    if curl --proto '=https' -fsSL --max-time 300 -o "$work/$file" \
        "https://dl.gitea.com/gitea-cli/$gt_version/$file" &&
        echo "$checksum  $work/$file" | sha256sum --check --quiet; then
        xz -dc "$work/$file" > "$work/gt"
        mkdir -p "$HOME/.local/bin"
        install -m 755 "$work/gt" "$HOME/.local/bin/gt"
        rm -rf "$work"
        echo "Installed gt $gt_version in $HOME/.local/bin."
    else
        rm -rf "$work"
        echo "Could not download gt $gt_version, or its checksum is wrong." >&2
        return 1
    fi
}

missing=0
if command -v gt > /dev/null 2>&1 && ! has_gt; then
    echo "$(command -v gt) is another program than Gitea's CLI. Remove it or rename it." >&2
    missing=1
elif ! has_gt || [[ "$(gt --version | head -1)" != "gt version $gt_version "* ]]; then
    install_gt || missing=1
    hash -r
    has_gt || { echo "gt is not found: add $HOME/.local/bin to your PATH." >&2; missing=1; }
fi
if ! docker compose version > /dev/null 2>&1; then
    echo "Docker with Compose is missing: https://docs.docker.com/engine/install/" >&2
    missing=1
fi
# a machine that only runs the checks, such as GitHub's, needs no more
if [[ -n "${CI:-}" ]]; then
    exit "$missing"
fi
if ! command -v ywflow > /dev/null 2>&1; then
    echo "ywflow is missing: https://github.com/yanctab/ywflow" >&2
    missing=1
fi
if ! command -v claude > /dev/null 2>&1; then
    echo "Claude Code is missing: https://code.claude.com/docs/en/setup" >&2
    missing=1
elif ! claude plugin marketplace list 2> /dev/null | grep -q yanctab-marketplace; then
    echo "The skali plugin's marketplace is missing. Add it, then start claude here:" >&2
    echo "  claude plugin marketplace add yanctab/yanctab-claude-marketplace" >&2
    missing=1
fi
[[ $missing -eq 0 ]] && echo "All tools are installed."
exit "$missing"
