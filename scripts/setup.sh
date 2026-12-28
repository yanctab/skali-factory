#!/usr/bin/env bash
# Installs the tools needed to work on this repo. Safe to run again.
set -euo pipefail

for tool in jq curl; do
    command -v "$tool" > /dev/null 2>&1 || sudo apt-get install -y "$tool"
done

if ! command -v just > /dev/null 2>&1; then
    # packaged on recent Debian/Ubuntu; otherwise the official installer
    sudo apt-get install -y just || {
        mkdir -p "$HOME/.local/bin"
        curl --proto '=https' --tlsv1.2 -sSf https://just.systems/install.sh |
            bash -s -- --to "$HOME/.local/bin"
    }
fi

missing=0
if ! docker compose version > /dev/null 2>&1; then
    echo "Docker with Compose is missing: https://docs.docker.com/engine/install/" >&2
    missing=1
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
