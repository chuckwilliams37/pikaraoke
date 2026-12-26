#!/bin/bash
# Use the Club's own login on this Mac. No credentials travel through the phone.
set -euo pipefail
umask 077
base="$HOME/Library/Application Support/Karaoke Club"
release=$(cat "$base/current")
cd "$release/app"
exec .venv/bin/python -I -m pikaraoke.lib.chatgpt_plan "$@"
