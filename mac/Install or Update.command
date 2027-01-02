#!/bin/bash
# Chuck & Deborah's Karaoke Club. Installs beside PiKaraoke, never over it.
set -euo pipefail
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
base="$HOME/Library/Application Support/Karaoke Club"
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$base/releases" "$HOME/Desktop"
mkdir -p "$HOME/Karaoke Club Videos"
action="${1:-install}"
port="${PIKARAOKE_PORT:-5555}"
current=""
if [ -f "$base/current" ]; then current=$(cat "$base/current"); fi
if command -v lsof >/dev/null && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $port is busy. Quit PiKaraoke and the Club first, then run this again."
  exit 1
fi
if [ "$action" = --rollback ]; then
  if [ ! -f "$base/previous" ]; then
    echo "No previous Club install. Start your original PiKaraoke as usual."
    exit 0
  fi
  previous=$(cat "$base/previous")
  test -x "$previous/app/.venv/bin/pikaraoke"
  printf '%s\n' "$previous" > "$base/current.new"
  mv "$base/current.new" "$base/current"
  printf '%s\n' "$current" > "$base/previous"
  echo "Restored the previous Club version and its profile. Songs were not changed."
  exit 0
fi
if [ "$action" != install ] && [ "$action" != --update ]; then
  echo "Usage: bash 'Install or Update.command' [--update|--rollback]"
  exit 1
fi
if ! command -v uv >/dev/null || ! command -v ffmpeg >/dev/null || ! command -v ffprobe >/dev/null; then
  echo "Setup requires uv and FFmpeg. With Homebrew installed, run: brew install uv ffmpeg"
  if command -v brew >/dev/null && [ -t 0 ] && read -r -p 'Install missing tools with Homebrew now? [y/N] ' answer && [[ "$answer" =~ ^[Yy]$ ]]; then
    command -v uv >/dev/null || brew install uv
    { command -v ffmpeg >/dev/null && command -v ffprobe >/dev/null; } || brew install ffmpeg
  else
    echo "Homebrew instructions: https://brew.sh/   Run setup again when ready."
    exit 1
  fi
fi
ffmpeg -version | head -n 1 || true
if ! command -v deno >/dev/null && ! command -v node >/dev/null; then
  echo "For online song search and downloads, install Deno with: brew install deno"
fi
release=$(mktemp -d "$base/releases/club-XXXXXXXX")
mkdir "$release/app"
if [ "$action" = install ] && [ -f "$here/../mac/copy_profile.py" ] && [ -f "$here/../uv.lock" ]; then
  # The downloaded kit contains an exact source snapshot. Never copy another machine's venv.
  (cd "$here/.." && tar -cf - pyproject.toml uv.lock docs pikaraoke mac graphics FAMILY-STAGE.md) | (cd "$release/app" && tar -xf -)
else
  echo "Downloading alpha-1.2 from github.com/chuckwilliams37/pikaraoke"
  curl --fail --location --proto '=https' --proto-redir '=https' --retry 2 \
    https://codeload.github.com/chuckwilliams37/pikaraoke/tar.gz/refs/heads/alpha-1.2 \
    -o "$release/source.tar.gz"
  tar -xzf "$release/source.tar.gz" -C "$release/app" --strip-components=1
fi
cd "$release/app"
test -f mac/copy_profile.py
test -s pikaraoke/static/concert.js
unset VIRTUAL_ENV UV_PROJECT_ENVIRONMENT PYTHONPATH PYTHONHOME
uv sync --frozen --no-dev --extra chatgpt --python 3.12
if ! bash mac/build-search.sh; then
  echo "Optional Blood build unavailable. Continuing with incremental Python search."
fi
if [ -n "$current" ]; then
  source_dir="$current/data"
  test -f "$source_dir/pikaraoke.db"
  test -f "$source_dir/club-songs.txt"
else
  source_dir="${PIKARAOKE_SOURCE_DATA:-$HOME/.pikaraoke}"
fi
export PIKARAOKE_DATA_DIR="$release/data"
.venv/bin/python mac/copy_profile.py "$source_dir" "$PIKARAOKE_DATA_DIR"
.venv/bin/pikaraoke --help >/dev/null
if ! .venv/bin/pikaraoke set-admin-password --status; then
  echo "Set a host password to unlock Party readiness, breaks, reactions and photo review. If blank, everyone has admin access and those features stay off."
  .venv/bin/pikaraoke set-admin-password
fi
if [ -n "$current" ]; then printf '%s\n' "$current" > "$base/previous"; fi
# Replace the pathname atomically. Bash may still be reading the running updater.
for launcher in Start Update; do
  source_file="mac/Start.command"
  if [ "$launcher" = Update ]; then source_file="mac/Install or Update.command"; fi
  staged=$(mktemp "$base/.launcher-XXXXXXXX")
  cp "$source_file" "$staged"
  chmod 700 "$staged"
  mv -f "$staged" "$base/$launcher.command"
done
for name in "Start Karaoke Club" "Update Karaoke Club" "Roll Back Karaoke Club" "Connect ChatGPT"; do
  file="$HOME/Desktop/$name.command"
  if [ -e "$file" ] || [ -L "$file" ]; then
    if ! grep -q '^# Karaoke Club managed launcher$' "$file"; then
      echo "Kept existing $file. Launchers are also in $base."
      continue
    fi
  fi
  {
    echo '#!/bin/bash'
    echo '# Karaoke Club managed launcher'
    case "$name" in
      Connect*) echo 'exec /bin/bash "$(cat "$HOME/Library/Application Support/Karaoke Club/current")/app/mac/Connect-ChatGPT.command" "$@"' ;;
      Start*) echo 'exec /bin/bash "$HOME/Library/Application Support/Karaoke Club/Start.command" "$@"' ;;
      Update*) echo 'exec /bin/bash "$HOME/Library/Application Support/Karaoke Club/Update.command" --update' ;;
      *) echo 'exec /bin/bash "$HOME/Library/Application Support/Karaoke Club/Update.command" --rollback' ;;
    esac
  } > "$file"
  chmod u+x "$file"
done
printf '%s\n' "$release" > "$base/current.new"
mv "$base/current.new" "$base/current"
echo "Installed. Open Start Karaoke Club.command on your Desktop."
echo "Your original PiKaraoke install and its database are unchanged."
if .venv/bin/pikaraoke set-admin-password --status; then
  echo "Scan the TV code on the same Wi-Fi. Sign in under Menu → Settings → Admin, then open Home → Party readiness."
else
  echo "To enable the host tools later, quit the Club and run the installer again to set a password."
fi
