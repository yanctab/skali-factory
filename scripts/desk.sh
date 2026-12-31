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
#        desk.sh --stop        close the session: shows the panes, asks, then
#                              exits each Claude when it is idle and closes
#                              the session when all have exited
#        desk.sh --stop --wait <seconds>
#                              wait that long for them (600); then it shows
#                              which still run, and asks whether to close
#        desk.sh --stop --now  close it at once, also a Claude that works
#        desk.sh --stop --yes  do not ask; after the wait, leave it open
#
# Wind the sessions down first: the orchestrating session stops them and
# writes down where each one stopped. --stop only closes them.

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

attach=1 stop=0 yes=0 now=0 wait_s=600
while (( $# > 0 )); do
  case "$1" in
    --no-attach) attach=0 ;;
    --stop) stop=1 ;;
    --yes) yes=1 ;;
    --now) now=1 ;;
    --wait)
      if [[ ! "${2:-}" =~ ^[0-9]+$ ]]; then
        echo "skali-desk: --wait needs a number of seconds" >&2
        exit 2
      fi
      wait_s="$2"
      shift
      ;;
    *)
      echo "skali-desk: unknown option $1 (see the top of $0)" >&2
      exit 2
      ;;
  esac
  shift
done

# ask <question>: true when the developer answers yes. --yes answers it.
ask() {
  local answer
  [[ $yes == 1 ]] && return 0
  if ! read -r -p "$1 [y/N] " answer </dev/tty; then
    echo "skali-desk: no answer; nothing closed." >&2
    exit 1
  fi
  [[ "$answer" == [yY]* ]]
}

pane_name() { # <pane>
  tmux display -p -t "$1" '#{window_name}: #{?@name,#{@name},#{pane_title}}'
}

# A pane is done when its shell is back in front: its Claude has exited.
pane_done() { # <pane>
  case "$(tmux display -p -t "$1" '#{pane_current_command}')" in
    bash | zsh | sh | dash | fish) return 0 ;;
    *) return 1 ;;
  esac
}

# What the Claude in a pane is doing, from its screen. While it works, the
# status line says "esc to interrupt". When it waits for a message, its input
# line is the prompt sign, a no-break space, and nothing or a dimmed hint
# (ESC[2m), so the screen is read with its colours. Anything else, such as a
# question it asks or a message the developer has begun to type, is left to
# the developer.
pane_state() { # <pane>: working, idle, or what it waits for
  local screen
  screen="$(tmux capture-pane -e -p -t "$1")"
  if grep -q 'esc to interrupt' <<< "$screen"; then
    echo working
  elif LC_ALL=C grep -qP \
    '^(\x1b\[[0-9;]*m)*\xe2\x9d\xaf(\xc2\xa0| )*(\x1b\[2m.*)?(\x1b\[0m)?\s*$' \
    <<< "$screen"; then
    echo idle
  else
    echo "waits for you: a question or a half-typed message"
  fi
}

# Close every Claude when it is idle, then the session. An /exit typed while
# a Claude works is lost, so each one gets it only when it waits, and again
# when it is still there 15 seconds later. A Claude
# session keeps its conversation: `claude --resume` finds it again.
stop_gently() {
  local pane deadline left
  local -A sent=()
  deadline=$(( SECONDS + wait_s ))
  while :; do
    left=()
    for pane in $(tmux list-panes -s -t "=$SESSION" -F '#{pane_id}'); do
      pane_done "$pane" && continue
      left+=("$pane")
      # Again after 15s, when the first /exit was lost.
      if (( SECONDS - ${sent[$pane]:--100} >= 15 )) &&
        [[ "$(pane_state "$pane")" == idle ]]; then
        tmux send-keys -t "$pane" -l '/exit'
        sleep 0.5
        tmux send-keys -t "$pane" Enter
        sent[$pane]=$SECONDS
        echo "skali-desk: /exit to $(pane_name "$pane")"
      fi
    done
    (( ${#left[@]} == 0 )) && break
    if (( SECONDS >= deadline )); then
      echo "skali-desk: after ${wait_s}s these panes still run a program:"
      for pane in "${left[@]}"; do
        echo "  $(pane_name "$pane") ($(pane_state "$pane"))"
      done
      if [[ $yes == 1 ]] || ! ask "Close them anyway?"; then
        echo "skali-desk: the session '$SESSION' is left open."
        exit 1
      fi
      break
    fi
    sleep 2
  done
  tmux kill-session -t "=$SESSION"
  echo "skali-desk: closed the session '$SESSION'."
}

stop_desk() {
  if ! tmux has-session -t "=$SESSION" 2>/dev/null; then
    echo "skali-desk: no session '$SESSION' is running."
    return 0
  fi
  echo "skali-desk: closing the session '$SESSION' ends these panes:"
  tmux list-panes -s -t "=$SESSION" \
    -F '  #{window_name}: #{?@name,#{@name},#{pane_title}}'
  if [[ $now == 1 ]]; then
    if ! ask "Close them all now, also a Claude that is working?"; then
      echo "skali-desk: nothing closed."
      return 0
    fi
    tmux kill-session -t "=$SESSION"
    echo "skali-desk: closed the session '$SESSION'."
    return 0
  fi
  if ! ask "Exit each Claude when it is idle, then close them (waits up to ${wait_s}s)?"; then
    echo "skali-desk: nothing closed."
    return 0
  fi
  stop_gently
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
