#!/usr/bin/env bash
# Backs up a Gitea of its own, loses things, and restores them.
set -euo pipefail
cd "$(dirname "$0")/.."

source scripts/test-lib.sh
own_gitea backup "${FACTORY_BACKUP_PORT:-17000}"
settings=$XDG_CONFIG_HOME/skali-factory
export FACTORY_BACKUP_DIR=$XDG_CONFIG_HOME/backups

backup() {
    scripts/backup.sh "$@" 2>&1
}
result() { # <command...>; "done" or "refused"
    "$@" > /dev/null 2>&1 && echo "done" || echo refused
}
stories() {
    agent_api GET '/repos/club/plan/issues?state=all' | jq -r 'map(.title) | sort | join(",")'
}
add_story() { # <title>
    agent_api POST /repos/club/plan/issues "{\"title\":\"$1\"}" > /dev/null
}
newest() {
    find "$FACTORY_BACKUP_DIR" -name 'gitea-*.age' | sort | tail -n 1
}

start
scripts/gitea.sh admin owner > /dev/null 2>&1
scripts/project.sh project club > /dev/null
add_story First

# where they go; with drives of our own: /two is another drive than the rest
choose() { # <answers> [folder]
    printf "$1" | env -u FACTORY_BACKUP_DIR PATH="$XDG_CONFIG_HOME/drives:$PATH" scripts/backup.sh folder "${@:2}" 2>&1
}
chosen() {
    sed -n 's/^FACTORY_BACKUP_DIR=//p' "$settings/env"
}
near=$XDG_CONFIG_HOME/near far=$XDG_CONFIG_HOME/two
mkdir "$XDG_CONFIG_HOME/drives" "$far"
cat > "$XDG_CONFIG_HOME/drives/df" << 'STUB'
#!/bin/bash
echo header
case "$*" in *avail*) echo 5G ;; */two*) echo /dev/two1 ;; *) echo /dev/one1 ;; esac
STUB
cat > "$XDG_CONFIG_HOME/drives/lsblk" << 'STUB'
#!/bin/bash
name=${*: -1}
name=${name#/dev/}
printf '%s part\n%s disk\n' "$name" "${name%1}"
STUB
printf '#!/bin/bash\nprintf "/\\n/boot\\n%s\\n"\n' "$far" > "$XDG_CONFIG_HOME/drives/findmnt"
printf '#!/bin/bash\necho "Linux|/var/lib/docker"\n' > "$XDG_CONFIG_HOME/drives/docker"
chmod +x "$XDG_CONFIG_HOME"/drives/*

expect "without a folder no backup is made, and it says how to choose" 1 \
    "$(env -u FACTORY_BACKUP_DIR scripts/backup.sh make 2>&1 < /dev/null | grep -c 'just backup-folder')"
expect "the status says that there is no backup" 1 \
    "$(env -u FACTORY_BACKUP_DIR scripts/gitea.sh status | grep -c '^Backup: none')"
said=$(choose "$near\nn\n" || true)
expect "it says where Gitea's data is" 1 "$(grep -c 'in /var/lib/docker, on the drive one' <<< "$said")"
expect "it suggests the other drives only" "  $far (5G free)" "$(grep '^  /' <<< "$said")"
expect "a folder on the same drive needs a yes" "1 " "$(grep -c 'same drive' <<< "$said") $(chosen)"
choose "$near\ny\n" > /dev/null
expect "with a yes it is used" "$near 700" "$(chosen) $(stat -c %a "$near")"
expect "another drive needs no yes, and folders on the way are made" 0 "$(choose "$far/new/backups\n" | grep -c 'same drive' || true)"
expect "the new choice replaces the old, and the key stays" "$far/new/backups 1" \
    "$(chosen) $(grep -c '^GITEA_SECRET_KEY=.' "$settings/env")"
expect "a path can be given at once" "$near" "$(choose "" "$near" > /dev/null; chosen)"
expect "a path that is not whole is refused" "refused $near" "$(result choose "" here) $(chosen)"
expect "a folder that cannot be made is refused" "refused $near" "$(result choose "" /proc/backups/new) $(chosen)"
expect "a drive that is not connected shows as Gitea's drive" 1 \
    "$(choose "$XDG_CONFIG_HOME/unplugged/backups\nn\n" | grep -c 'same drive')"

expect "a chosen folder that is not there is refused" refused "$(result backup make)"
mkdir "$FACTORY_BACKUP_DIR"
expect "the first backup says to keep its key elsewhere" 1 "$(backup make | grep -c 'outside this machine')"
first=$(newest)
expect "Gitea runs again after it" 200 "$(agent_status GET /user)"
expect "only you can read the backup and its key" "600 600" \
    "$(stat -c %a "$first" "$settings/backup-key" | xargs)"
expect "it is encrypted" age-encryption.org/v1 "$(head -n 1 "$first" | tr -d '\0')"
expect "nothing half-made is left" 1 "$(find "$FACTORY_BACKUP_DIR" -type f | wc -l)"
expect "the status shows it" 1 "$(scripts/gitea.sh status | grep -c "$first")"

add_story Second
echo "not a backup" > "$XDG_CONFIG_HOME/other"
expect "another file is refused" refused "$(result backup restore "$XDG_CONFIG_HOME/other")"
expect "and changes nothing" "First,Second" "$(stories)"

backup restore "$first" > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "a restore brings back what was there then" First "$(stories)"
backup restore "$(newest)" > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "what was there before the restore was saved first" "First,Second" "$(stories)"

docker run --rm --user 0:0 --volume "${COMPOSE_PROJECT_NAME}_data:/data" --entrypoint sh \
    "$(docker inspect --format '{{.Config.Image}}' "$COMPOSE_PROJECT_NAME-gitea-1")" \
    -c 'rm -r /data/data; touch /data/restore-in-progress'
backup restore "$first" > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "a restore that stopped half-way can be done again" First "$(stories)"

# another machine: only the backup, and your copy of its key
key=$(grep '^GITEA_SECRET_KEY=' "$settings/env")
remove_gitea
mv "$settings/backup-key" "$XDG_CONFIG_HOME/key"
rm -r "$settings"
expect "without its key a backup cannot be opened" refused "$(result backup restore "$first")"
mkdir -p "$settings"
mv "$XDG_CONFIG_HOME/key" "$settings/backup-key"
echo "OTHER=kept" > "$settings/env"
backup restore "$first" > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "on a new machine everything is back, and the agents can log in" First "$(stories)"
expect "Gitea has its own key again, and other settings are kept" "OTHER=kept $key" "$(xargs < "$settings/env")"
expect "the board is there too" Stories "$(agent_api GET /orgs/club/projects | jq -r '.[].title')"

# old ones, and the timer, with a systemctl that only writes down what it is told
for day in $(seq 10 45); do
    touch "$FACTORY_BACKUP_DIR/gitea-2020-01-${day}T000000.tar.gz.age"
done
touch "$FACTORY_BACKUP_DIR/my-notes.txt"
mkdir "$XDG_CONFIG_HOME/bin"
printf '#!/bin/bash\necho "$*" >> "%s/systemctl"\n' "$XDG_CONFIG_HOME" > "$XDG_CONFIG_HOME/bin/systemctl"
chmod +x "$XDG_CONFIG_HOME/bin/systemctl"
PATH="$XDG_CONFIG_HOME/bin:$PATH" backup daily > "$XDG_CONFIG_HOME/said" || cat "$XDG_CONFIG_HOME/said"
expect "the newest 5 are kept" 5 "$(find "$FACTORY_BACKUP_DIR" -name 'gitea-*' | wc -l)"
expect "real ones are not taken for old" yes "$([[ -f "$first" ]] && echo yes)"
expect "another file in the folder is left alone" yes "$([[ -f "$FACTORY_BACKUP_DIR/my-notes.txt" ]] && echo yes)"
expect "it is made at 12:00" "OnCalendar=*-*-* 12:00" "$(grep OnCalendar "$XDG_CONFIG_HOME/systemd/user/skali-factory-backup.timer")"
expect "a time that does not exist is refused" "refused 12:00" \
    "$(PATH="$XDG_CONFIG_HOME/bin:$PATH" result backup daily 25:00) $(sed -n 's/^OnCalendar=.* //p' "$XDG_CONFIG_HOME/systemd/user/skali-factory-backup.timer")"
PATH="$XDG_CONFIG_HOME/bin:$PATH" backup daily 18:30 > /dev/null
expect "another time can be chosen" "OnCalendar=*-*-* 18:30" "$(grep OnCalendar "$XDG_CONFIG_HOME/systemd/user/skali-factory-backup.timer")"
expect "the timer is switched on" 2 "$(grep -c 'enable --now skali-factory-backup.timer' "$XDG_CONFIG_HOME/systemctl")"
if command -v systemd-analyze > /dev/null 2>&1; then
    expect "systemd accepts the timer" "done" \
        "$(result systemd-analyze --user verify "$XDG_CONFIG_HOME"/systemd/user/skali-factory-backup.{service,timer})"
fi

[[ $errors -eq 0 ]]
