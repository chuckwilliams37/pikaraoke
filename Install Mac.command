#!/bin/bash
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
if [ ! -f "$here/mac/Install or Update.command" ]; then
  echo "Extract the entire Club ZIP before running setup."
  exit 1
fi
exec /bin/bash "$here/mac/Install or Update.command"
