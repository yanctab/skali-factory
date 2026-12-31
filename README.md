# skali-factory

The local software factory: a Gitea that holds the repos, features and
stories, and an interface of our own on top of it.
Work happens here; GitHub gets `main` when you sync it.

## Start

`just` runs every task here, setup included, so it comes first. On Ubuntu
24.04 or newer:

```sh
sudo apt-get update && sudo apt-get install -y just
```

Where the packages have no `just`, or one that is too old, see
https://just.systems: `just setup` says which version it needs. Then, in this
repo:

```sh
just setup         # check and install the tools
just dev           # start Gitea, its MCP server and the interface
just admin <name>  # make your login, and let your git in without a password
just stop          # stop them; the data is kept
just lint          # check the scripts, the configuration files and the interface
just lint-file <p> # check one file
just fmt           # write the format of the interface's files
just test          # test everything, on Gitea instances of their own
just test --frontend  # only the interface's tests
```

The first `just setup` on a machine may install tools, such as Node, in
`~/.local/bin`. When that folder was not on your PATH yet, it says that they
are not found: open a new login shell (`exec bash -l`, or log out and in) and
run `just setup` again. If they are still not found, add `~/.local/bin` to your
PATH.

Several runs of the tests can go on at the same time. Each Gitea that they
start gets free ports of its own, between 25000 and 32000.

Gitea is at http://skali-gitea.localhost:3000. Only this machine can reach it, and
nobody can register an account.

The data is in the Docker volumes `skali-factory_data` and
`skali-factory_config`. The key that encrypts stored tokens is in
`~/.config/skali-factory/env`. A backup has both.

## The interface

`just dev` also serves our own interface.

### Address and login

It is at http://skali-factory.localhost:3002, on this machine only. You log in
there through Gitea, which asks you the first time to approve it. After that the
interface logs in by itself for as long as your login in Gitea lasts, also in
a new tab, until you click Log out.

The tokens of the login stay in the browser tab and are gone with it; Log out
drops them. It does not end your login in Gitea: the browser keeps a note that
you logged out, so that the interface waits for a click on Log in. Why this is
safe enough on your machine is in `ui/DESIGN.md`.

### What it can do

It starts on Needs you: across your
projects, the pull requests to approve (open, not drafts, for a story), the
stories in To test, and the stories that failed their test (open, in Todo,
with a merged pull request). Of the closed pull requests it reads those that
changed in the last 90 days. The tab's title has their number, as `(3)
skali-factory`. A row opens the story, or leads to
Gitea. A story to test has Pass and Fail with a note, in its row and in its
panel, which do what `skali-work story pass` and `story fail` do: Pass takes an
optional note, closes the story and moves it to Done, and is refused while a
story that it builds on is open; Fail needs a note, and moves it back to Todo.
A pull request to approve has Approve and merge, in its row and in the story's
panel. It is on when the pull request is open, not your own, not a draft, without
conflicts, and its check passed on its newest commit with the main of now;
otherwise it says why. It asks for the commit message, approves, squash-merges under the pull
request's title, removes the branch and moves the story's card to To test. The
story stays open. When a step fails, it shows which were done.
Beside it, on a pull request that is not a draft, is Request changes. On your
own pull request it is off and says so, as Gitea refuses that review. It asks
for a comment, sends it as a review that requests changes, and turns the pull
request into a draft, as `gt pr ready --undo` does, so that the agent takes it
up again. The pull request leaves Needs you.
You see your projects in the sidebar: the organisations you are a
member of that have a `plan` repo. A project shows its features, each a
milestone of its plan, by number, with how many stories are done, its repos
and its last update. A feature's page shows its number and title, the first
paragraph of its text from `features/F<n>.md` as what it brings, a bar of its
progress by station, its order of work, its stories grouped by station with
what each is blocked by, and the first part of the rest of the text, with
"Read the whole text" for all of it. The order of work puts the stories that
wait, or are waited on, in columns by what still holds them back; selecting
one lights what it builds on and what waits for it. Beside the page are the
stories that need you, the ones being built, the feature's repos and the day
it was planned. A project's Stories page shows every story as a list grouped
by station, or as a read-only board with the five stations as columns: Queued,
Building, Review, Testing and Shipped. A story is in the station that its
board column and its pull requests say, as `skali-work` works it out: one whose
open pull requests are all drafts is in Building, not Review. The list and the
board filter by feature, repo and type.

A story opens in a panel over Needs you, the list, the board or the feature's
page: its text, status, labels, blockers and comments, and its pull requests
from the project's repos, each with its state and the check that `skali-work
pr check` wrote on its newest commit. Its chips lead to the feature's page,
and to the stories with the same label. Under the comments is a box to write one,
which Gitea keeps under your name.

Ctrl K (⌘K on a Mac), or the button at the top of the sidebar, opens the
command menu from any page. It finds the stories, features and projects of all
your projects by the words of their titles or by number (`58`, `F9`), and
Enter goes there.
In Needs you, the stories list and the features list, `j` and `k` move to the
next and the previous row, and Enter opens it. None of these keys does
anything while you type in a text field.

### It polls Gitea

The pages update by themselves, so that you see the agents' work arrive: every
15 seconds while the tab is visible, at once when the tab or its window gets the
focus, and right after what you do there. A hidden tab reads only Needs you,
once a minute, so that the number in its title stays true.

Polling is a known limit: a change can take 15 seconds to show, and Gitea is
asked also when nothing changed. Gitea's API has no push channel. The way out
is a fork of Gitea, or a change offered upstream, that sends changes, for
example server-sent events on notifications.

### How it is built

It is a React app in `ui/`, designed as `ui/DESIGN.md` says. `just test` runs
its Vitest tests, and its Playwright tests in Chromium against a Gitea of
their own; `just setup` installs that browser.

It is a small Caddy container that serves the built app and forwards `/api`
and `/login/oauth` to Gitea, so that both have one address. `just dev` sets
it all up:

- It builds `ui/` with `just build` when there is no build, or `ui/` changed.
- It registers the interface in Gitea as a public OAuth2 application, which
  belongs to the `factory` account, and repairs it when it is not in order.
- It writes its `client_id`, the scopes to ask for and Gitea's address to
  `~/.config/skali-factory/ui/config.json`, which the app reads. The reason for
  each scope is in `scripts/gitea.sh`.

`FACTORY_UI_PORT` takes another port than 3002.

### How it is set up

It is set up and handled like skali's
frontend, so that who knows one knows the other.

As in skali:

- One function in `scripts/lib.sh`, `frontend_install`, installs the packages.
  Setup, lint, test and build call it, so a changed `ui/package.json` updates
  `ui/pnpm-lock.yaml` through the recipes. On GitHub pnpm only checks the
  lockfile.
- `package.json` has ranged versions, TypeScript on 5.9, and no scripts of its
  own: the scripts in `scripts/` call the tools.
- Node 22 and pnpm 10, named in `scripts/lib.sh`.
- The settings are in `ui/lint/`: ESLint, where a warning fails too, Prettier
  with `printWidth` 100, and the base of `ui/tsconfig.json`.
- `react-router` for the pages, and fonts from `@fontsource` packages.

Different on purpose:

- **TanStack Query** loads the data. It is Gitea's, read with the token of who
  is logged in: caching, refetching, polling and a login that ran out are in
  one place.
- **No API client package.** Gitea's API is not ours to describe, and
  `src/api/gitea.ts` is enough.
- **One package, no workspace:** there is one app, and no kit or tiles.
- **Playwright runs inside `just test`,** against a Gitea of its own, which
  starts in seconds. The login through Gitea can only be tested in a browser.
- **The build is in `ui/dist`,** which Caddy serves: there are no variants.
- **Node comes from a checked archive into `~/.local`,** not from an apt
  repository, so it needs no sudo. Setup keeps a Node that is 22.22 or newer,
  which `react-router` needs.
- **More checks:** the react-hooks lint rules, `noUnusedLocals` and
  `noUnusedParameters`. skali's own lint rules are about its tiles,
  translations and themes, which are not here.
- **No Dependabot:** GitHub only gets `main`, through `just sync`.

## Your login

`just admin <name>` makes you an administrator of Gitea and prints a password
to change at the first login. It also lets your git in without a password:

- **Over SSH, the usual way.** It uses the key you have in `~/.ssh`, or makes
  one, and gives the public part to Gitea. Addresses look like
  `ssh://git@skali-gitea.localhost:2222/skali/skali-factory.git`.
- **Over http,** with an access token that can only read and change repos. It
  is in `~/.config/skali-factory/git-credentials`, and git uses it for this
  Gitea only.

Run it again with the same name on a login that you have already: it adds
what is missing and keeps the rest.

To use SSH in a clone that has an http address:

```sh
git remote set-url origin ssh://git@skali-gitea.localhost:2222/skali/skali-factory.git
```

Claude sessions work as `agent` in the same clone. That is up to the skali
plugin, which sends their git over http with the agents' token. Update it
before you switch a clone to SSH: with an older one, sessions would push with
your key.

## Backup

```sh
just backup          # one encrypted file with everything
just backup-folder   # choose where they go
just backup-daily    # from now on, one every day at 12:00
just status          # shows the newest one
just restore <file>  # put one back
```

Gitea stops for a few seconds during a backup, so that the copy is exact. The
newest 5 are kept. `just backup-daily 18:30` takes another time: choose one
when the machine is on and nobody works. When it was off, the backup is made at
your next login.

**Keep a copy of the key.** The first backup makes
`~/.config/skali-factory/backup-key`. Put a copy in your password manager:
when this machine is lost, nobody can open a backup without it.

**Choose where they go.** The first `just backup` asks for a folder. It shows
which drive Gitea's data is on and which other drives there are: take another
one, so that the backups survive when that drive breaks. `just backup-folder`
changes it later. The answer is `FACTORY_BACKUP_DIR` in
`~/.config/skali-factory/env`.

Another drive in the same machine does not help when the whole machine is
lost. For that, choose a folder on a NAS, or have the folder copied elsewhere.
The files are encrypted, so they are safe there. When the drive is not
connected, the backup fails instead of writing somewhere else.

**On a new machine:** clone this repo and run `just setup`, put your copy of
the key back at `~/.config/skali-factory/backup-key`, and run `just restore`
with the file. A restore replaces everything in Gitea. What was there before
is saved first as a backup of its own, so you can go back.

## Projects

```sh
just project skali                         # make a project
just repo skali new-tool                   # add a new, empty repo
just repo skali skali-factory ../skali-factory  # add a copy of an existing one
```

A project is an organisation in Gitea:

- `plan` is the repo with every feature (a milestone) and story (an issue).
  They are in one place, so that a feature can span several repos. The text
  of a feature is a file there, such as `features/F3.md`, so you can see what
  changed and when. It is changed on `main` itself: `plan` holds no code.
- A label says what a story is: `type/story` for something new or changed,
  `type/bug` for a fault, `type/test` for a manual test, which a person or a
  test session runs. Automated tests belong to the story they test.
- Another label says which repo a story changes, such as `repo/skali`. Each
  repo of the project has one. A milestone cannot have labels: the repos of a
  feature are those of its stories.
- The board `Stories` shows them: Todo, In progress, To test, Done.
- The other repos hold only code and pull requests. A pull request names its
  story with `For skali/plan#12`. It does not close it: a story is closed
  when it has been tested.

In those, only pull requests change `main`, each as one commit. Agents can write in
every repo of the project, but cannot change its settings.

A copy takes `main` and its tags, not the other branches, issues or pull
requests. Nothing is pushed anywhere: the address it came from is kept as
the repo's website, for [syncing to GitHub](#sync-to-github).

Keep your clones of a project in one folder, next to this one: the skali plugin
looks for skali-factory next to the repo that a session is in.

## Issues from GitHub

```sh
just backup                             # so that you can go back
just import-issues skali yanctab/skali  # shows what it will make, and asks
```

It copies the open issues of a GitHub repo to the plan of a project. GitHub is
only read, with your login of `gh`. Closed issues and pull requests stay
there.

- An issue titled `PRD: ...` becomes a feature.
- An issue with that PRD under `## Parent` becomes one of its stories. Each
  other one goes in the feature "Smaller fixes in <repo>".
- An open issue under `## Blocked by` becomes a dependency, and comments are
  copied with who wrote them and when.
- The numbers change. A number in a text gets the new one, or a link to GitHub
  when that issue stayed there. Each copy ends with the address it came from.
- Each story gets the label `repo/<repo>`, since one plan covers several repos,
  and `type/bug` when it had the label `bug`, else `type/story`.

Run it again to copy what is new on GitHub, or to finish one that was
stopped. What you changed here since then is kept.

## Sync to GitHub

```sh
just sync skali skali-factory  # opens a pull request on GitHub
```

It brings what is new on `main` of a repo to GitHub, as one pull request there: to
the address that is the repo's website in Gitea. Only an administrator can change
that address. It shows what is new and asks first. It works with your own SSH key
and `gh`, so on GitHub it is you who opened it.

**You merge it on GitHub, in the way of that repo:** squash, rebase or a merge
commit. Nothing here ever changes `main` there, except the first time, when the
repo there is empty.

- The first line of the pull request says which commit of Gitea it brings. The
  next sync starts there, so leave that line as it is.
- Before that it checks that `main` on GitHub has the same files as that commit.
  A change that was made on GitHub itself stops the sync: bring it into Gitea
  first.
- While a pull request is open, another sync adds to it. When the checks failed,
  merge a fix in Gitea and sync again.
- To have a workflow check it, let it run on the branch `candidate`:

  ```yaml
  on:
    push:
      branches: [candidate]
  ```

- After a squash or rebase, the commits on GitHub are not those of Gitea. For a
  repo that another one has as a submodule, with a relative address such as
  `../skali`, the sync keeps the commits of Gitea there too, on the branch
  `gitea`. Never merge or remove that branch. Sync such a repo first.

The Claude session that orchestrates can do this too: `--open` does not ask, and
waits for the checks. The plugin's hook refuses it to other sessions. That
prevents mistakes; it is no lock, since every session runs as you.

A sync is not a release, and it leaves tags alone. How a repo makes a version,
and when, is up to that repo and its own recipes and workflows.

## Keys that only read

`just read-key <project> <repo>` makes an SSH key that can read one repo and
nothing else, for a program that follows it. The key is in
`~/.config/skali-factory/read-keys/<project>-<repo>/`, with a `known_hosts`
for a program that reaches Gitea as `skali-gitea` in a Docker network. What
the program does with them is up to the project.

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
