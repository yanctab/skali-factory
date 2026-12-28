#!/usr/bin/env bash
# Makes and restores backups of the factory's Gitea.
#
# A backup is one encrypted file with everything Gitea keeps (repos, features,
# stories, pull requests, boards, accounts) and the key that it encrypts stored
# tokens with. Gitea stops for a few seconds meanwhile, so that the copy is
# exact.
set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/lib.sh

backup_key=$config_dir/backup-key
keep=5

fail() {
    echo "$1" >&2
    exit 1
}

work=$(mktemp -d)
unfinished=""
stopped=no
clean_up() {
    [[ "$stopped" == no ]] || start_again
    [[ -z "$unfinished" ]] || rm -f "$unfinished"
    rm -rf "$work"
}
trap clean_up EXIT
start_again() {
    stopped=no
    compose up --detach --no-recreate --wait --wait-timeout 90 gitea > "$work/start" 2>&1 ||
        { cat "$work/start" >&2; echo "Gitea did not start again. Try just dev." >&2; return 1; }
}

need_age() {
    command -v age > /dev/null 2>&1 && command -v age-keygen > /dev/null 2>&1 ||
        fail "age, which encrypts the backups, is missing. Install it with just setup."
}

one_at_a_time() {
    mkdir -p "$config_dir"
    exec 9> "$config_dir/backup.lock"
    flock --nonblock 9 || fail "Another backup or restore is running."
}

# Prints the physical drives that hold a path, or the server of a network
# folder. Prints nothing when that cannot be found out.
drives_of() { # <path>
    local source
    source=$(df --output=source "$1" 2> /dev/null | tail -n 1) || return 0
    case "$source" in
        /dev/*) lsblk --noheadings --inverse --list --output NAME,TYPE "$source" 2> /dev/null |
            awk '$2 == "disk" {print $1}' | sort -u | xargs ;;
        //* | *:/*) echo "$source" ;;
    esac
}
# Where Docker keeps Gitea's data. Docker Desktop has it in a virtual machine,
# where this cannot look.
data_folder() {
    docker info --format '{{.OperatingSystem}}|{{.DockerRootDir}}' 2> /dev/null |
        awk -F '|' '$1 !~ /Docker Desktop/ {print $2}'
}
same_drive() { # <drives> <drives>
    local drive
    for drive in $1; do
        [[ " $2 " != *" $drive "* ]] || return 0
    done
    return 1
}
other_drives() { # <drives of Gitea>: a line for each other drive
    local place drives seen=$1
    while read -r place; do
        place=$(printf '%b' "$place")
        case "$place" in /boot* | /efi* | /snap*) continue ;; esac
        drives=$(drives_of "$place")
        [[ -n "$drives" ]] && ! same_drive "$drives" "$seen" || continue
        seen="$seen $drives"
        echo "  $place ($(df -h --output=avail "$place" | tail -n 1 | xargs) free)"
    done < <(findmnt --real --noheadings --raw --output TARGET 2> /dev/null)
}

# Asks where the backups go, and keeps the answer in env_file.
choose_folder() { # [folder]
    local folder=${1:-} data gitea others answer asked=no
    data=$(data_folder)
    gitea=""
    [[ -z "$data" ]] || gitea=$(drives_of "$data")
    if [[ -z "$folder" ]]; then
        asked=yes
        echo "Where should the backups of Gitea go?"
        if [[ -n "$gitea" ]]; then
            echo "Gitea's data is in $data, on the drive $gitea."
            others=$(other_drives "$gitea")
            if [[ -n "$others" ]]; then
                echo "Choose a folder on another drive, so that you still have them when that one breaks:"
                echo "$others"
            else
                echo "No other drive was found. A NAS or an external drive is safer than a folder on the same one."
            fi
        else
            echo "Choose a folder on another drive than Docker's data, which this cannot find by itself."
        fi
        read -r -p "Folder: " folder || fail "No folder chosen."
    fi
    # shellcheck disable=SC2088
    [[ "$folder" != "~" && "$folder" != "~/"* ]] || folder=$HOME${folder#\~}
    [[ "$folder" == /* ]] || fail "Give the whole path, starting with /."
    folder=${folder%/}

    # Its drive, also when the folder is not made yet: that of the nearest one
    # above it. When another drive is not connected, that is the system's own,
    # and the note below says so.
    answer=$folder
    while [[ ! -d "$answer" ]]; do
        answer=$(dirname "$answer")
    done
    if [[ -n "$gitea" ]] && same_drive "$(drives_of "$answer")" "$gitea"; then
        echo "Note: $folder is on the same drive as Gitea's data. When it breaks, both are lost."
        if [[ "$asked" == yes ]]; then
            read -r -p "Use it anyway? [y/N] " answer || answer=n
            [[ "$answer" == [yY]* ]] || fail "Nothing changed. Run it again to choose another folder."
        fi
    fi
    (umask 077 && mkdir -p "$folder") || fail "Could not make $folder."
    [[ -w "$folder" ]] || fail "You cannot write in $folder."
    set_setting FACTORY_BACKUP_DIR "$folder"
    echo "Backups go to $folder"
}
set_setting() { # <name> <value>: other settings in env_file stay as they are
    (
        umask 077
        { grep -v "^$1=" "$env_file" 2> /dev/null || true; echo "$1=$2"; } > "$work/env"
        cp "$work/env" "$env_file"
    )
}

ensure_folder() {
    if [[ -z "$(backup_dir)" ]]; then
        # nobody can answer the daily one
        [[ -t 0 ]] || fail "No folder is chosen for the backups yet. Run just backup-folder."
        choose_folder
    fi
    # it is not made here: it can be on a drive that is not connected now
    [[ -d "$(backup_dir)" ]] || fail "The backup folder $(backup_dir) is not there. Is its drive connected?"
}

ensure_key() {
    [[ ! -s "$backup_key" ]] || return 0
    (umask 077 && age-keygen -o "$backup_key" 2> /dev/null)
    echo "Made the key that opens the backups: $backup_key"
    echo "Keep a copy of it outside this machine, such as in your password manager."
    echo "Without it, nobody can open a backup when this machine is lost."
}

# Runs a program with Gitea's two volumes, as root so that owners are kept.
with_volumes() { # <docker options> -- <program> <arguments>
    local options=() image project=${COMPOSE_PROJECT_NAME:-skali-factory}
    while [[ "$1" != -- ]]; do
        options+=("$1")
        shift
    done
    shift
    image=$(compose config --images gitea | grep gitea: | head -n 1)
    docker run --rm --network none --user 0:0 "${options[@]+"${options[@]}"}" \
        --volume "${project}_data:/backup/data" --volume "${project}_config:/backup/config" \
        --entrypoint "$1" "$image" "${@:2}"
}

has_data() {
    docker volume inspect "${COMPOSE_PROJECT_NAME:-skali-factory}_data" > /dev/null 2>&1
}

make_backup() {
    local file
    [[ -s "$env_file" ]] || fail "$env_file with Gitea's secret key is missing. A backup needs it."
    has_data || fail "There is nothing to back up: Gitea has no data here."
    ensure_folder
    ensure_key
    file=$(backup_dir)/gitea-$(date +%Y-%m-%dT%H%M%S).tar.gz.age
    [[ ! -e "$file" ]] || fail "$file exists already."

    unfinished=$file.partial
    mkdir "$work/new"
    grep '^GITEA_SECRET_KEY=' "$env_file" > "$work/new/secret-key"
    if [[ -n "$(compose ps --quiet --status running gitea)" ]]; then
        stopped=yes
        compose stop gitea > /dev/null 2>&1
    fi
    with_volumes -- tar --create --numeric-owner --directory /backup data config > "$work/new/gitea.tar"
    [[ "$stopped" == no ]] || start_again

    tar --create --gzip --directory "$work/new" secret-key gitea.tar |
        (umask 077 && age --encrypt --recipient "$(age-keygen -y "$backup_key")" > "$file.partial")
    # only a file that can be opened and has the database counts
    mkdir "$work/check"
    open_backup "$file.partial" "$work/check"
    rm -r "$work/new" "$work/check"
    mv "$file.partial" "$file"
    unfinished=""
    echo "Backup: $file ($(du -h "$file" | cut -f 1))"
}

open_backup() { # <file> <folder>
    [[ -s "$backup_key" ]] || fail "The key $backup_key is missing. Put your copy of it there first."
    age --decrypt --identity "$backup_key" "$1" 2> "$work/age" > "$2/all.tar.gz" ||
        fail "$1 cannot be opened with $backup_key: $(head -n 1 "$work/age")"
    tar --extract --gzip --file "$2/all.tar.gz" --directory "$2" secret-key gitea.tar 2> /dev/null &&
        tar --list --file "$2/gitea.tar" > "$2/list" 2> /dev/null &&
        grep -qx data/data/gitea.db "$2/list" && grep -qx config/app.ini "$2/list" &&
        grep -q '^GITEA_SECRET_KEY=.' "$2/secret-key" ||
        fail "$1 is not a complete backup of Gitea."
    rm "$2/all.tar.gz"
}

# Removes the oldest, and never a file that is not a backup.
remove_old() {
    local file
    while read -r file; do
        rm "$file"
        echo "Removed an old one: ${file##*/}"
    done < <(list_backups | head -n "-$keep")
}

restore() { # <file>
    local file=$1
    [[ -f "$file" ]] || fail "There is no file $file."
    mkdir "$work/old"
    open_backup "$file" "$work/old"

    if has_data && with_volumes -- test -e /backup/data/restore-in-progress; then
        echo "An earlier restore stopped half-way. What it left is not saved."
    elif has_data; then
        echo "What is there now is saved first."
        make_backup
    fi
    mkdir -p "$config_dir"
    set_setting GITEA_SECRET_KEY "$(sed 's/^GITEA_SECRET_KEY=//' "$work/old/secret-key")"
    compose down > /dev/null 2>&1
    compose create gitea > "$work/create" 2>&1 || { cat "$work/create" >&2; exit 1; }
    with_volumes --interactive -- sh -ec '
        touch /backup/data/restore-in-progress
        find /backup/data /backup/config -mindepth 1 ! -path /backup/data/restore-in-progress -delete
        tar --extract --numeric-owner --directory /backup
        rm /backup/data/restore-in-progress' < "$work/old/gitea.tar" ||
        fail "The restore stopped half-way. Run it again, or restore the one that was saved first."
    scripts/gitea.sh start
    echo "Restored $file"
}

# Every day at that time, or when the machine is on again.
make_daily() { # [HH:MM]
    local at=${1:-12:00}
    [[ "$at" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || fail "Give the time as HH:MM, such as 12:00."
    local units=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user
    systemctl --user show-environment > /dev/null 2>&1 ||
        fail "This needs systemd. Run 'just backup' daily in another way, such as with cron."
    # so that the key and a folder that is not there show up now, not later
    make_backup
    remove_old
    mkdir -p "$units"
    cat > "$units/skali-factory-backup.service" << UNIT
[Unit]
Description=Backup of the skali-factory Gitea

[Service]
Type=oneshot
Environment="PATH=%h/.local/bin:/usr/local/bin:/usr/bin:/bin"
ExecStart="$PWD/scripts/backup.sh" make
UNIT
    cat > "$units/skali-factory-backup.timer" << UNIT
[Unit]
Description=Daily backup of the skali-factory Gitea

[Timer]
OnCalendar=*-*-* $at
Persistent=true

[Install]
WantedBy=timers.target
UNIT
    systemctl --user daemon-reload
    systemctl --user enable --now skali-factory-backup.timer
    echo "A backup is made every day at $at, or when you next log in after that."
}

case "${1:-}" in
    make | daily | restore | folder) need_age; one_at_a_time ;;
esac
case "${1:-}" in
    make)
        make_backup
        remove_old
        ;;
    restore) restore "${2:?give the backup to restore}" ;;
    daily) make_daily "${2:-}" ;;
    folder) choose_folder "${2:-}" ;;
    *)
        echo "usage: $0 make | daily [HH:MM] | restore <file> | folder [path]" >&2
        exit 2
        ;;
esac
