#!/bin/bash
# Optional Mac-only authorization for restricted Drive videos.
set -euo pipefail
umask 077
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
base="$HOME/Library/Application Support/Karaoke Club"
mkdir -p "$base"
if [ "${1:-}" = --disconnect ]; then
  /usr/bin/unlink "$base/drive-token.json"
  echo "Local token removed. Revoke the app at https://myaccount.google.com/connections too."
  exit
fi
client="${1:-$HOME/Downloads/drive-client.json}"
if [ ! -f "$client" ]; then
  echo "Save a Google Drive API Desktop OAuth client JSON as $HOME/Downloads/drive-client.json."
  echo "Instructions: https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/mac/README.md#restricted-google-drive-links"
  exit 1
fi
echo "This grants read access to ALL files available to the selected Google account."
echo "Use a dedicated account with only the videos you want to share."
echo "Any karaoke host with a file link can import a video using this grant."
uv run --no-project --python 3.12 --with 'google-auth-oauthlib>=1.2,<2' python - "$client" "$base/drive-token.json" <<'PY'
import json
import os
import sys
from pathlib import Path
from tempfile import NamedTemporaryFile
from google_auth_oauthlib.flow import InstalledAppFlow

client, target = map(Path, sys.argv[1:])
info = json.loads(client.read_text())["installed"]
info.update(auth_uri="https://accounts.google.com/o/oauth2/auth",
            token_uri="https://oauth2.googleapis.com/token")
flow = InstalledAppFlow.from_client_config(
    {"installed":info}, ["https://www.googleapis.com/auth/drive.readonly"],
    autogenerate_code_verifier=True)
grant = flow.run_local_server(host="127.0.0.1",port=0,timeout_seconds=300,prompt="consent",
    authorization_prompt_message="Finish authorization in your Mac browser.")
if not grant.refresh_token:
    sys.exit("No offline permission was granted. Try connecting again.")
with NamedTemporaryFile("w",dir=target.parent,delete=False) as out:
    json.dump(dict(client_id=grant.client_id,client_secret=grant.client_secret,
                   refresh_token=grant.refresh_token),out)
os.replace(out.name,target)
print("Drive connected. Refresh the host phone’s Home page.")
PY
