#!/usr/bin/env bash
# Chuck & Deborah's Karaoke Club • Linux and 64-bit Raspberry Pi OS
set -euo pipefail
umask 077
export PATH="$HOME/.local/bin:$PATH"
here="$(cd "$(dirname "$0")" && pwd)"
test -f "$here/install/club.py" || { echo "Extract the entire Club ZIP, then run this installer from it."; exit 1; }
echo "Chuck & Deborah's Karaoke Club | Linux setup"
if ! command -v ffmpeg >/dev/null || ! command -v ffprobe >/dev/null; then
  if command -v apt-get >/dev/null; then packages=(apt-get install ffmpeg)
  elif command -v dnf >/dev/null; then packages=(dnf install ffmpeg-free)
  elif command -v pacman >/dev/null; then packages=(pacman -S ffmpeg)
  else echo "Install FFmpeg including ffprobe with your package manager, then retry."; exit 1; fi
  echo "Missing FFmpeg. To install, run: sudo ${packages[*]}"
  if [[ -t 0 ]] && read -r -p 'Install that package now? [y/N] ' answer && [[ "$answer" =~ ^[Yy]$ ]]; then
    sudo "${packages[@]}"
  else exit 1; fi
fi
if ! command -v uv >/dev/null; then
  # Check the official release archive before running the per-user uv executable.
  case "$(uname -m)" in
    x86_64) target=x86_64-unknown-linux-gnu; sha=0bc2e0afabc7791518b20545e54bc5dec8c401b4063ce4b5060133a73210f8ee ;;
    aarch64|arm64) target=aarch64-unknown-linux-gnu; sha=33566e9a9736a658745e843cae59e9d749c46b370ec1a96394a1bbae4cfc64bc ;;
    *) echo "Install uv and Python 3.12 for this architecture, then retry."; exit 1 ;;
  esac
  command -v curl >/dev/null || { echo "Install curl first and retry."; exit 1; }
  echo "Downloading uv for this user…"
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  curl -fsSL --proto '=https' --proto-redir '=https' --retry 2 "https://github.com/astral-sh/uv/releases/download/0.13.12/uv-$target.tar.gz" -o "$work/uv.tgz"
  echo "$sha  $work/uv.tgz" | sha256sum -c -
  tar -xzf "$work/uv.tgz" -C "$work" "uv-$target/uv"
  mkdir -p "$HOME/.local/bin"
  if [[ -e "$HOME/.local/bin/uv" || -L "$HOME/.local/bin/uv" ]]; then echo "Check the existing ~/.local/bin/uv and retry."; exit 1; fi
  install -m 700 "$work/uv-$target/uv" "$HOME/.local/bin/uv"
fi
if ! command -v chromium >/dev/null && ! command -v google-chrome >/dev/null && ! command -v chromium-browser >/dev/null; then
  echo "For automatic TV playback, install Chromium or Google Chrome. A manual TV link is also printed at startup."
fi
unset VIRTUAL_ENV UV_PROJECT_ENVIRONMENT PYTHONPATH PYTHONHOME
uv run --no-project --no-config --python 3.12 -- python -I -X utf8 "$here/install/club.py" install
