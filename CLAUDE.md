# skali-factory

The local software factory: a Gitea on the developer's machine that holds
repos, features and stories, and an interface of our own on top of it. The
README describes how it is used. GitHub gets a copy of `main` when the
developer syncs it. How a repo makes a version of it is up to that repo, and
never part of skali-factory.

## Always use the just recipes

Never call the tools behind them directly (docker compose, npm, cargo, ...).
`just --list` shows the recipes. The ones for daily work:

- `just setup` — install the tools needed to work on this repo
- `just dev` — start Gitea and its MCP server
- `just lint` — check the scripts and the configuration files
- `just test` — run the tests, on Gitea instances of their own

Recipes are thin: each one calls a script or a program, and the logic is
there. When a task needs something new, such as a build, add a recipe for it.
Use the names of the other skali repos: `build`, `package`, `docs`,
`release`.

A new external tool, system package or toolchain goes into `just setup` in
the same change. It has to work on a clean machine.

## The running Gitea holds real work

- Never test on it. Tests start their own Gitea with `own_gitea` from
  `scripts/test-lib.sh`, and remove it.
- Never remove its Docker volumes or `~/.config/skali-factory/`, and never
  run `docker compose down --volumes` on the project `skali-factory`.
- `just backup` saves everything. `just restore` replaces everything: only
  the developer runs it.
- Only the organisation `demo` holds made-up data.

## This repo is public

- No secrets, tokens or private paths in it. Secrets are in
  `~/.config/skali-factory/`, readable only by the user.
- Never name a customer.
- Gitea and everything else here listens on 127.0.0.1 only. `just lint`
  checks that for the compose file.

## The agents' account

- `agent` is never an administrator and never an owner of an organisation.
- `gitea/agent-scopes` is the one place that says what its token can do. Ask
  the developer before you add to it.

## Features, stories and pull requests

They are in Gitea, in the project `skali`: features and stories in
`skali/plan`, code and pull requests in `skali/skali-factory`.

- Use `skali-work` for them, and `gt` for the rest. Never `gh`.
- The remote `origin` is Gitea. Never push to `github`: work
  gets there with `just sync`, which only the developer and the session that
  orchestrates run.
- Never commit to `main`: a branch `<type>/<short-description>` and a pull
  request, which is squash-merged.
- A merge does not close a story. It is closed when it has been tested.

## Commits

Conventional Commits, with a subject of at most 72 characters in the
imperative mood. The body says why, not what:

```
<type>(<scope>): <summary>
```

Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`

## Interface work

- Design every change to the interface with the
  `frontend-design:frontend-design` skill.
- Tasks come first: features, stories and what needs the developer now. Code
  and reviews are a link further away. Approve and Request changes are the
  exception: the developer does both here.
- The interface keeps no data of its own. It reads and changes Gitea through
  the API, with the rights of whoever is logged in.

## General

- Never leave TODO comments in committed code.
- Do not swallow errors silently.
- Ask before you decide something outside the task.
