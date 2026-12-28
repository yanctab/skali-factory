#!/usr/bin/env bash
# Prints the login of the agents' Gitea account for Claude Code, as the
# headersHelper of .mcp.json.
set -euo pipefail

token_file=${XDG_CONFIG_HOME:-$HOME/.config}/skali-factory/agent-token
if [[ ! -s "$token_file" ]]; then
    echo "No token in $token_file. Run just dev first." >&2
    exit 1
fi
jq -n --arg token "$(< "$token_file")" '{Authorization: "Bearer \($token)"}'
