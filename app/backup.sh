#!/usr/bin/env bash
# Weekly backup of the live database (members, plans, logs, notes and logins) for the Free plan, which has no backups.
# Run: bash app/backup.sh   First-time setup: "Weekly backup" in app/SETUP.md.
# Backups hold members' private data. They go into an encrypted disk image in your home folder.
# Never copy a backup into this repo, a chat, an email or a shared drive.
set -euo pipefail
IMAGE="$HOME/StrongYearsClub-backups.sparsebundle" KEEP=8 TABLES=9
BIN=/opt/homebrew/opt/libpq/bin

[ -x "$BIN/pg_dump" ] || { echo "The backup tool is missing. Run: brew install libpq   Then run this again."; exit 1; }
valid() { case "$1" in postgresql://*:*@*pooler.supabase.com:5432/*) [[ "$1" != *YOUR-PASSWORD* && "$1" != *[[:space:]]* ]];; *) false;; esac; }

if [ "${1:-}" = "--setup" ]; then
  echo "Paste the full Session pooler address from Supabase > Connect, with your database password in place of [YOUR-PASSWORD]."
  echo "It starts with postgresql:// and nothing shows while you paste. Press Enter when done."
  read -rs URL; echo
  valid "$URL" || { echo "That is not a full address: it must start with postgresql:// and contain your password and pooler.supabase.com:5432. Nothing was saved. Try again."; exit 1; }
  security add-generic-password -U -a "$USER" -s strongyearsclub-db -w "$URL"
  echo "Saved in Keychain. Now run: bash app/backup.sh"; exit 0
fi

URL=$(security find-generic-password -s strongyearsclub-db -w 2>/dev/null) ||
  { echo "The database address is not saved yet. Run: bash app/backup.sh --setup"; exit 1; }
valid "$URL" || { echo "Keychain has something other than the full database address. Run: bash app/backup.sh --setup"; exit 1; }

if [ ! -d "$IMAGE" ]; then
  echo "First run: creating the encrypted backup folder."
  echo "Choose a strong password and save it in a password manager. Without it, the backups cannot be opened."
  hdiutil create -quiet -size 2g -type SPARSEBUNDLE -fs APFS -encryption AES-256 -volname "SYC Backups" "$IMAGE"
fi

MNT=$(mktemp -d)
echo "Enter the backup folder password:"
hdiutil attach -quiet -nobrowse -mountpoint "$MNT" "$IMAGE"
trap 'hdiutil detach -quiet "$MNT" || hdiutil detach -quiet -force "$MNT"; rmdir "$MNT" 2>/dev/null || true' EXIT

FILE="$MNT/syc-$(date +%Y-%m-%d-%H%M).dump"
echo "Copying the database..."
PGSSLMODE=require PGCONNECT_TIMEOUT=20 "$BIN/pg_dump" "$URL" --schema=public --schema=auth --no-owner --no-privileges -Fc -f "$FILE" ||
  { rm -f "$FILE"; echo "The copy failed. Check your internet, and that the project is not paused in Supabase. Then run this again."; exit 1; }

FOUND=$("$BIN/pg_restore" -l "$FILE" | grep -c "TABLE DATA public " || true)
[ "$FOUND" -ge "$TABLES" ] ||
  { rm -f "$FILE"; echo "The copy looks incomplete ($FOUND of $TABLES tables). Nothing was kept. Run this again, and tell the developer if it repeats."; exit 1; }

ls -1t "$MNT"/syc-*.dump | tail -n +$((KEEP + 1)) | while read -r old; do rm -f "$old"; done
echo "Backup saved: $(basename "$FILE") ($(du -h "$FILE" | cut -f1), $FOUND tables). Keeping the newest $KEEP."
