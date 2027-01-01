#!/bin/bash
# Optional native helper. A failure must never break installation or a rollback.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
out="$PWD/.venv/bin/club-search"
if [[ "${PIKARAOKE_BLOOD_SEARCH:-}" = off ]]; then exit 0; fi
if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]] ||
   [[ $(sw_vers -productVersion | cut -d. -f1) -lt 15 ]] ||
   ! xcode-select -p >/dev/null 2>&1; then
    echo "Using incremental Python search. Native search needs Apple Silicon, macOS 15+ and Xcode Command Line Tools."
    exit 0
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
compiler=$(command -v blood || true)
if [[ -z "$compiler" || $("$compiler" --version) != "blood 0.0.30 "* ]]; then
    echo "Preparing optional Blood 0.0.30 compiler (125 MiB)."
    asset=blood-0.0.30-macos-arm64.tar.gz
    hash=302e8fa1c7cdf15822870f8c4577eb7fd1f4796f06beedba6f545f2ac55007ed
    cache="$HOME/Library/Caches/Karaoke Club"
    mkdir -p "$cache"
    verified() {
        [[ -f "$1" ]] && [[ $(shasum -a 256 < "$1" | cut -d' ' -f1) = "$hash" ]]
    }
    if ! verified "$cache/$asset"; then
        curl --fail --location --proto '=https' --proto-redir '=https' --connect-timeout 8 --max-time 120 \
            "https://github.com/anomalyco/blood/releases/download/v0.0.30/$asset" -o "$work/archive"
        verified "$work/archive" || { echo "Compiler checksum mismatch."; exit 1; }
        mv "$work/archive" "$cache/$asset"
    fi
    tar -xzf "$cache/$asset" -C "$work"
    compiler="$work/blood"
fi
[[ $("$compiler" --version) = "blood 0.0.30 "* ]]
(cd pikaraoke/blood && "$compiler" test && "$compiler" build --release -o "$work/club-search")
# Check actual IPC on this machine before enabling the worker for the new install.
PIKARAOKE_BLOOD_SEARCH="$work/club-search" .venv/bin/python - <<'PY'
from gevent import monkey
monkey.patch_all()
from pikaraoke.lib.song_manager import SongManager
manager = SongManager("/fixtures", None, None)
try:
    manager.songs.add("/fixtures/Luz del día.mp4")
    assert manager.search("luz dia") == ["/fixtures/Luz del día.mp4"]
    manager.songs.add("/fixtures/Encore.mp4")
    assert manager.search("encore") == ["/fixtures/Encore.mp4"]
    assert manager.search_backend == "Blood"
finally:
    manager.close()
PY
install -m 700 "$work/club-search" "$out"
echo "Blood search installed and tested."
