#!/bin/bash
set -euo pipefail
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
base="$HOME/Library/Application Support/Karaoke Club"
release=$(cat "$base/current")
# Keep TV playback positions across updates without copying a running browser.
export PIKARAOKE_BROWSER_PROFILE="$base/browser_profile"
export PIKARAOKE_DATA_DIR="$release/data"
songs=$(cat "$PIKARAOKE_DATA_DIR/club-songs.txt")
if [ ! -d "$songs" ] || [ ! -r "$songs" ] || [ ! -x "$songs" ]; then
  echo "Library unavailable. Connect the drive containing $songs and try again."
  exit 1
fi
port="${PIKARAOKE_PORT:-5555}"
if command -v lsof >/dev/null && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $port is in use. Stop your other PiKaraoke first."
  exit 1
fi
cd "$release/app"
if [ -z "${PIKARAOKE_BLOOD_SEARCH:-}" ] && [ -x "$PWD/.venv/bin/club-search" ]; then
  export PIKARAOKE_BLOOD_SEARCH="$PWD/.venv/bin/club-search"
fi
extra=()
if [ -f "$base/launch-args.txt" ]; then
  while IFS= read -r line || [ -n "$line" ]; do
    if [ -n "$line" ]; then extra+=("$line"); fi
  done < "$base/launch-args.txt"
fi
echo "Songs: $songs"
echo "TV: http://localhost:$port/splash"
echo "Press Control-C in this Terminal window to stop."
exec .venv/bin/pikaraoke --download-path "$songs" --port "$port" \
  --backup-path "$PIKARAOKE_DATA_DIR/backups" --skip-ytdl-upgrade \
  ${extra[@]+"${extra[@]}"} "$@"
