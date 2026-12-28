# skali-factory

The local software factory: a Gitea that holds the repos, features and
stories, and, later, an interface of our own on top of it. Work happens
here; GitHub is for releases.

## Start

```sh
just setup         # check and install the tools
just dev           # start Gitea and its MCP server
just admin <name>  # create your login, the first time
just stop          # stop it; the data is kept
```

Gitea is at http://skali-gitea.localhost:3000. Only this machine can reach it, and
nobody can register an account.

The data is in the Docker volumes `skali-factory_data` and
`skali-factory_config`. The key that encrypts stored tokens is in
`~/.config/skali-factory/env`. A backup needs both.

## Agents

`just dev` also makes an account named `agent` in Gitea, which is no
administrator, and keeps its token in `~/.config/skali-factory/agent-token`.
It sees only the repos it is given access to: put it in a team of the
organisation that can write, never in the owners. The token can change an
organisation's boards, so an agent that owned one could change all of it.
Agents cannot make organisations.

You never handle the token yourself. `just dev` makes one when there is
none, or when Gitea does not know the one that is there. Each machine has
its own Gitea and its own token, so there is nothing to copy.

`gitea/agent-scopes` says what the token can do. After a change there, or if
the token has leaked, `just agent-token` makes a new one and removes the old.
Open Claude sessions then need `/mcp` to connect again.

Claude sessions in this repo reach Gitea through the MCP server at
http://skali-gitea-mcp.localhost:3001/mcp: `.mcp.json` names it, and `scripts/mcp-headers.sh`
gives it the token. Claude Code asks once whether to trust it.

`just --list` shows every recipe, and `ywflow --help` the workflows.
