# skali-factory: every task goes through a recipe here.
# Recipes are thin; the logic is in scripts/.

set shell := ["bash", "-euo", "pipefail", "-c"]

# list the recipes
[default]
list:
    @{{ just_executable() }} --justfile "{{ justfile() }}" --list

# install the tools needed to work on this repo
setup:
    @scripts/setup.sh

# start Gitea (http://skali-gitea.localhost:3000) and its MCP server on this machine
dev:
    @scripts/gitea.sh start

# stop Gitea and its MCP server; the data is kept
stop:
    @scripts/gitea.sh stop

# show whether Gitea and its MCP server run, and which versions
status:
    @scripts/gitea.sh status

# follow the logs
logs:
    @scripts/gitea.sh logs

# create an administrator in Gitea, and print a password to change at the first login
admin name:
    @scripts/gitea.sh admin "{{ name }}"

# give the agents a new token, and remove their old ones
agent-token:
    @scripts/gitea.sh agent-token

# make a project: its plan for features and stories, its board, and the agents' access
project name:
    @scripts/project.sh project "{{ name }}"

# add a repo to a project: a new one, or a copy of main from a path or an address
[positional-arguments]
repo project name from="":
    @scripts/project.sh repo "$@"

# run Gitea's CLI as the agents' account, such as: just gt issue list -R skali/plan
[positional-arguments]
gt *args:
    @scripts/gitea.sh gt "$@"

# check the scripts and the configuration files
lint:
    @scripts/lint.sh

# start a separate, empty Gitea, check it, and remove it
test:
    @scripts/test.sh
