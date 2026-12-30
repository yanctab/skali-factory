#!/usr/bin/env bash
# Installs the tools needed to work on this repo. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

for tool in jq curl age; do
    command -v "$tool" > /dev/null 2>&1 || sudo apt-get install -y "$tool"
done

# the tests lock the ports they use with it
command -v flock > /dev/null 2>&1 || sudo apt-get install -y util-linux

command -v ssh-keyscan > /dev/null 2>&1 || sudo apt-get install -y openssh-client

if ! command -v just > /dev/null 2>&1; then
    # packaged on recent Debian/Ubuntu; otherwise the official installer
    sudo apt-get install -y just || {
        mkdir -p "$HOME/.local/bin"
        curl --proto '=https' --tlsv1.2 -sSf https://just.systems/install.sh |
            bash -s -- --to "$HOME/.local/bin"
    }
    hash -r
fi
just_version=$(just --version 2> /dev/null) ||
    { echo "just is not found: open a new login shell (exec bash -l), or add $HOME/.local/bin to your PATH." >&2; exit 1; }
just_version=${just_version#just }
# sort -V puts the lower version first
if [[ "$(printf '%s\n' "$just_version_min" "$just_version" | sort -V | head -n 1)" != "$just_version_min" ]]; then
    echo "just $just_version is too old: this repo needs $just_version_min or newer. See https://just.systems" >&2
    exit 1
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
    has_gt || { echo "gt is not found: open a new login shell (exec bash -l), or add $HOME/.local/bin to your PATH." >&2; missing=1; }
fi
# Node and pnpm build the interface, in the major versions that lib.sh says. A
# Node that is new enough is kept; else this version is installed.
node_version=22.24.0
node_is_new_enough() {
    command -v npm > /dev/null 2>&1 &&
        node -e 'const wanted = Number(process.argv[1])
                 const [major, minor] = process.versions.node.split(".").map(Number)
                 process.exit(major > wanted || (major === wanted && minor >= 22) ? 0 : 1)' "$node_major" 2> /dev/null
}
install_node() {
    local arch checksum work file home=$HOME/.local/lib/node-$node_version tool
    case "$(uname -s)-$(uname -m)" in
        Linux-x86_64)
            arch=x64
            checksum=d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2
            ;;
        Linux-aarch64)
            arch=arm64
            checksum=2c80687029b236cb3db838be270e061391b6cee0bf32ac9aa303a3f15c405152
            ;;
        *)
            echo "No Node for this machine here: see https://nodejs.org" >&2
            return 1
            ;;
    esac
    command -v xz > /dev/null 2>&1 || sudo apt-get install -y xz-utils
    work=$(mktemp -d)
    file=node-v$node_version-linux-$arch.tar.xz
    if curl --proto '=https' -fsSL --max-time 300 -o "$work/$file" \
        "https://nodejs.org/dist/v$node_version/$file" &&
        echo "$checksum  $work/$file" | sha256sum --check --quiet; then
        rm -rf "$home"
        mkdir -p "$home" "$HOME/.local/bin"
        tar -xJf "$work/$file" -C "$home" --strip-components 1
        for tool in node npm npx; do
            ln -sf "$home/bin/$tool" "$HOME/.local/bin/$tool"
        done
        rm -rf "$work"
        echo "Installed Node $node_version in $home."
    else
        rm -rf "$work"
        echo "Could not download Node $node_version, or its checksum is wrong." >&2
        return 1
    fi
}

if ! node_is_new_enough; then
    install_node || missing=1
    hash -r
    node_is_new_enough || { echo "Node is not found: open a new login shell (exec bash -l), or add $HOME/.local/bin before others in your PATH." >&2; missing=1; }
fi
# pnpm runs on Node: without it, what is said above is enough
has_node() {
    command -v node > /dev/null 2>&1 && command -v npm > /dev/null 2>&1
}
if has_node && ! command -v pnpm > /dev/null 2>&1; then
    # npm checks what it downloads against the registry's checksum
    npm install --global --prefix "$HOME/.local" "pnpm@$pnpm_major" || missing=1
    hash -r
    command -v pnpm > /dev/null 2>&1 || { echo "pnpm is not found: open a new login shell (exec bash -l), or add $HOME/.local/bin to your PATH." >&2; missing=1; }
fi

if ! docker compose version > /dev/null 2>&1; then
    echo "Docker with Compose is missing: https://docs.docker.com/engine/install/" >&2
    missing=1
fi
# the interface's tests run in a browser of Playwright's, which needs packages of
# the system too. It is installed again only when it does not start.
if has_node && command -v pnpm > /dev/null 2>&1; then
    frontend_install || missing=1
    pnpm --dir ui exec node -e "require('@playwright/test').chromium.launch().then((b) => b.close())" 2> /dev/null ||
        pnpm --dir ui exec playwright install --with-deps chromium || missing=1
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
elif ! marketplaces=$(claude plugin marketplace list 2> /dev/null) ||
    ! grep -q yanctab-marketplace <<< "$marketplaces"; then
    echo "The skali plugin's marketplace is missing. Add it, then start claude here:" >&2
    echo "  claude plugin marketplace add yanctab/yanctab-claude-marketplace" >&2
    missing=1
fi
[[ $missing -eq 0 ]] && echo "All tools are installed."
exit "$missing"
