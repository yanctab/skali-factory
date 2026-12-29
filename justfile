# skali-factory: every task goes through a recipe here.
# Recipes are thin; the logic is in scripts/.

# Only what the just of Ubuntu 24.04 knows: scripts/test-just.sh checks it with
# that version. A newer feature makes it stop before any recipe can say why.
set shell := ["bash", "-euo", "pipefail", "-c"]
# a recipe that passes "$1" or "$@" to its script gets its arguments as they are
set positional-arguments

# list the recipes (the first one, so it runs when none is given)
list:
    @{{ just_executable() }} --justfile "{{ justfile() }}" --list

# install the tools needed to work on this repo
setup:
    @scripts/setup.sh

# start Gitea (http://skali-gitea.localhost:3000), its MCP server and the interface
dev:
    @scripts/gitea.sh start

# stop Gitea, its MCP server and the interface; the data is kept
stop:
    @scripts/gitea.sh stop

# show whether Gitea, its MCP server and the interface run, and which versions
status:
    @scripts/gitea.sh status

# follow the logs
logs:
    @scripts/gitea.sh logs

# back up everything in Gitea to one encrypted file (stops it for a few seconds)
backup:
    @scripts/backup.sh make

# choose where the backups go: it shows which drives there are, and asks
backup-folder path="":
    @scripts/backup.sh folder "$1"

# back up every day from now on, at 12:00 or the time you give
backup-daily time="12:00":
    @scripts/backup.sh daily "$1"

# put back a backup; what is there now is saved first
restore file:
    @scripts/backup.sh restore "$1"

# make your own login in Gitea, and let your git in with your SSH key
admin name:
    @scripts/gitea.sh admin "{{ name }}"

# give the agents a new token, and remove their old ones
agent-token:
    @scripts/gitea.sh agent-token

# make a project: its plan for features and stories, its board, and the agents' access
project name:
    @scripts/project.sh project "{{ name }}"

# add a repo to a project: a new one, or a copy of main from a path or an address
repo project name from="":
    @scripts/project.sh repo "$@"

# make a key that can only read one repo, for a program that follows it
read-key project repo:
    @scripts/read-key.sh "$@"

# copy the open issues of a GitHub repo to a project's plan: shows them, and asks
import-issues project from *yes:
    @scripts/import-issues.sh "$@"

# bring what is new on main of a repo to GitHub, as a pull request that you merge there: shows it, and asks
sync project repo *step:
    @scripts/sync.sh "$@"

# run Gitea's CLI as the agents' account, such as: just gt issue list -R skali/plan
gt *args:
    @scripts/gitea.sh gt "$@"

# build the interface into ui/dist
build:
    @scripts/build.sh

# check the scripts and the configuration files
lint:
    @scripts/lint.sh

# check one file, quickly
lint-file path:
    @scripts/lint-file.sh "$1"

# write the format of the interface's files
fmt:
    @scripts/fmt.sh

# start a separate, empty Gitea, check it, and remove it (--frontend: only the interface's tests)
test *args:
    @scripts/test.sh "$@"
