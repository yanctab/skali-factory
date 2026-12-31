#!/usr/bin/env bash
# Start the skali byobu session again: four windows, one pane per Claude
# session, each started with ywflow in its own folder. Or close it down.
#
# Edit PANES to change what starts where. One line per pane:
#   window | folder | command
# Panes are made in the order given, window by window. LAYOUTS holds the
# saved layout of each window; it is used only when the window has as many
# panes as when it was saved, otherwise the window is tiled.
#
# Usage: desk.sh               start the session and attach to it
#        desk.sh --no-attach   start it in the background
#        desk.sh --stop        close the session and every Claude session in
#                              it: shows them, and asks
#        desk.sh --stop --yes  close it without asking

set -euo pipefail

SESSION="skali"
# The folder that holds the skali repos side by side: SKALI_PROJECT_DIR, or
# else the folder around this repo's main checkout, also when this script runs
# from a worktree. readlink follows a link to it, such as one in ~/.local/bin.
project_dir() {
  local here common
  here="$(dirname "$(readlink -f "$0")")"
  common="$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)"
  dirname "$(dirname "$common")"
}
P="${SKALI_PROJECT_DIR:-$(project_dir)}"

PANES=$(cat <<EOF
0 | $P/skali-factory        | ywflow orchestrator
0 | $P/skali               | ywflow designer skali-designer
0 | $P/skali               | ywflow questions skali-questions
1 | $P/skali               | ywflow worker skali-worker-1
1 | $P/skali               | ywflow worker skali-worker-3
1 | $P/skali               | ywflow worker skali-worker-2
1 | $P/skali               | ywflow worker skali-worker-4
2 | $P/skali               | ywflow tester skali-tester-1
2 | $P/skali               | ywflow tester skali-tester-2
3 | $P/skali-factory        | ywflow worker skali-factory-worker
3 | $P/skali-claude-plugin  | ywflow worker skali-plugin-worker
3 | $P/yanctab-claude-marketplace | ywflow worker skali-marketplace-worker
EOF
)

# The name of each window, shown in byobu's window list.
declare -A WINDOW_NAMES=(
  [0]="orchestrator"
  [1]="workers1"
  [2]="testers"
  [3]="workers2"
)

# Each pane shows its name on its top border: the last word of its command
# (orchestrator, skali-worker-1, ...). It is kept in the pane option @name, so
# it stays when Claude changes the pane's title or exits.
name_of() { # <command>
  echo "${1##* }"
}

# Saved on 2026-12-28 with: tmux list-windows -F '#{window_layout}'
# Window 0 had 4 panes then (with a planning session); it has 3 now, so it is
# tiled until a layout with 3 panes is saved here.
declare -A LAYOUTS=(
  [0]="7d3f,426x72,0,0[426x37,0,0,10,426x23,0,38,17,426x10,0,62{213x10,0,62,11,212x10,214,62,12}]"
  [1]="4a5c,426x72,0,0[426x10,0,0,3,426x15,0,11,16,426x20,0,27{213x20,0,27,8,212x20,214,27,13},426x24,0,48{213x24,0,48,9,212x24,214,48,15}]"
)

attach=1 stop=0 yes=0
for arg in "$@"; do
  case "$arg" in
    --no-attach) attach=0 ;;
    --stop) stop=1 ;;
    --yes) yes=1 ;;
    *)
      echo "skali-desk: unknown option $arg (see the top of $0)" >&2
      exit 2
      ;;
  esac
done

# Close the session: tmux ends every pane, and the Claude in it. A Claude
# session keeps its conversation, so `claude --resume` finds it again.
stop_desk() {
  if ! tmux has-session -t "=$SESSION" 2>/dev/null; then
    echo "skali-desk: no session '$SESSION' is running."
    return 0
  fi
  echo "skali-desk: closing the session '$SESSION' ends these panes:"
  tmux list-panes -s -t "=$SESSION" \
    -F '  #{window_name}: #{?@name,#{@name},#{pane_title}}'
  if [[ $yes == 0 ]]; then
    local answer
    if ! read -r -p "Close them all? [y/N] " answer </dev/tty; then
      echo "skali-desk: no answer; nothing closed." >&2
      return 1
    fi
    if [[ "$answer" != [yY]* ]]; then
      echo "skali-desk: nothing closed."
      return 0
    fi
  fi
  echo "skali-desk: closing the session '$SESSION'."
  tmux kill-session -t "=$SESSION"
}

if [[ $stop == 1 ]]; then
  stop_desk
  exit
fi

if tmux has-session -t "=$SESSION" 2>/dev/null; then
  echo "skali-desk: the session '$SESSION' is running already; attaching." >&2
  if [[ $attach == 1 ]]; then exec byobu attach-session -t "=$SESSION"; fi
  exit 0
fi

declare -A made=() count=() last=()
first=1
while IFS='|' read -r win dir cmd; do
  win="${win// /}"
  dir="$(echo "$dir" | xargs)"
  cmd="$(echo "$cmd" | xargs)"
  [[ -z "$win" ]] && continue
  if [[ ! -d "$dir" ]]; then
    echo "skali-desk: no folder $dir (for: $cmd)" >&2
    exit 1
  fi
  if [[ -z "${made[$win]:-}" ]]; then
    if [[ $first == 1 ]]; then
      first=0
      pane=$(byobu new-session -d -P -F '#{pane_id}' -s "$SESSION" -n "${WINDOW_NAMES[$win]:-w$win}" \
        -c "$dir" -x 426 -y 72)
      first_win=$(tmux display -p -t "$pane" '#{window_index}')
      if [[ "$first_win" != "$win" ]]; then
        tmux move-window -s "$SESSION:$first_win" -t "$SESSION:$win"
      fi
    else
      pane=$(tmux new-window -d -P -F '#{pane_id}' -t "$SESSION:$win" \
        -n "${WINDOW_NAMES[$win]:-w$win}" -c "$dir")
    fi
    # names on the pane borders, in this window only
    tmux set -w -t "$pane" pane-border-status top
    tmux set -w -t "$pane" pane-border-format \
      ' #{?pane_active,#[reverse],}#{?@name,#{@name},#{pane_title}}#[default] '
    made[$win]=1
    count[$win]=1
  else
    # Split the window's newest pane, so the panes keep the order of PANES.
    pane=$(tmux split-window -d -P -F '#{pane_id}' -t "${last[$win]}" -c "$dir")
    tmux select-layout -t "$SESSION:$win" tiled
    count[$win]=$(( count[$win] + 1 ))
  fi
  # The command goes to the pane's shell, so the pane keeps a shell when
  # Claude exits.
  last[$win]="$pane"
  tmux set -p -t "$pane" @name "$(name_of "$cmd")"
  tmux send-keys -t "$pane" "$cmd" Enter
done <<< "$PANES"

for win in "${!made[@]}"; do
  layout="${LAYOUTS[$win]:-}"
  saved=0
  [[ -n "$layout" ]] && saved=$(grep -o '[0-9]\+x[0-9]\+,[0-9]\+,[0-9]\+,[0-9]\+' <<< "$layout" | wc -l)
  if [[ -n "$layout" && "$saved" -eq "${count[$win]}" ]]; then
    tmux select-layout -t "$SESSION:$win" "$layout" \
      || tmux select-layout -t "$SESSION:$win" tiled
  else
    tmux select-layout -t "$SESSION:$win" tiled
  fi
done

tmux select-window -t "$SESSION:0"
tmux select-pane -t "$SESSION:0.0"
if [[ $attach == 1 ]]; then exec byobu attach-session -t "=$SESSION"; fi
