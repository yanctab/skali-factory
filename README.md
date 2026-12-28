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

## Projects

```sh
just project skali                         # make a project
just repo skali new-tool                   # add a new, empty repo
just repo skali skali-factory ../skali-factory  # add a copy of an existing one
```

A project is an organisation in Gitea:

- `plan` is the repo with every feature (a milestone) and story (an issue).
  They are in one place, so that a feature can span several repos.
- The board `Stories` shows them: Todo, In progress, To test, Done.
- The other repos hold only code and pull requests. A pull request names its
  story with `For skali/plan#12`. It does not close it: a story is closed
  when it has been tested.

Only pull requests change `main`, each as one commit. Agents can write in
every repo of the project, but cannot change its settings.

A copy takes `main` and its tags, not the other branches, issues or pull
requests. Nothing is pushed anywhere: the address it came from is kept as
the repo's website, to be used for releases.

## Agents

Agents work in Gitea in two ways, both as the same account:

- `gt`, Gitea's CLI, for everything that skills and scripts do. `just gt`
  runs it with the agents' login: `just gt issue list -R skali/plan`. That
  login is in `~/.config/skali-factory/gt`, apart from one of your own.
- The MCP server, for sessions that look around or change something once.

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
