# Mac rehearsal with your existing PiKaraoke library

Quit PiKaraoke, connect your song drive and check that your media backup is current. Use the same Mac login that runs karaoke. Keep the original installation.

## Install once

You need internet access, uv, a current FFmpeg with ffprobe, and a browser such as Chrome. If tools are missing and you have Homebrew, run `brew install uv ffmpeg deno`. Deno helps with online downloads.

Download the [installer](https://raw.githubusercontent.com/chuckwilliams37/pikaraoke/family-stage/mac/Install%20or%20Update.command) as `Install-Karaoke-Club.command` in Downloads. In Terminal run

```bash
bash "$HOME/Downloads/Install-Karaoke-Club.command"
```

Alternatively, unzip the Mac kit into Downloads and run the included snapshot with

```bash
bash "$HOME/Downloads/Karaoke Club/mac/Install or Update.command"
```

Check the printed settings, database and song paths. If the installer asks for the song folder, enter the full path without quotes. Set a host password when prompted to enable selfie moderation and Backstage controls. Keep the server on your trusted home network.

## First song

1. Open **Start Karaoke Club.command** on your Desktop. Leave Terminal open. If needed, open [the TV screen](http://localhost:5555/splash) in Chrome and click to enable audio.
2. Scan the QR code on a phone on the same Wi-Fi. Compare your song count and favorites after scanning. Queue a familiar local track and check the TV, speakers and microphone.
3. In Settings, uncheck **Disable the score screen after each song** to see Lucky Points. Let the song finish. Try a selfie and approve it from the host phone.
4. Press Control-C in the server Terminal to stop. See the [party guide](../FAMILY-STAGE.md) for optional features.

## What carries over

The first install copies any existing config.ini and SQLite database from `~/.pikaraoke` into a private release under `~/Library/Application Support/Karaoke Club/releases`. It uses the last scanned folder or looks for `~/pikaraoke-songs` and `~/pikaraoke/songs`. Older setups without a database can index songs on startup. If the installer reports an unavailable folder, reconnect the original drive before trying again.

Both apps use the same media files. Additions, renames and deletions affect both. Rolling back does not recover deleted songs. Settings, history, favorites and automatic database backups are separate after the initial copy. The installer does not transfer shell options, API keys or login items.

For unusual locations set only the relevant variables in Terminal before installing. Replace these examples with real paths.

```bash
export PIKARAOKE_SONGS="/Volumes/Party Drive/Karaoke"
export PIKARAOKE_SOURCE_DATA="$HOME/My PiKaraoke Profile"
export PIKARAOKE_SOURCE_CONFIG="$HOME/My PiKaraoke Profile/config.ini"
```

For extra startup options create a plain text file at `~/Library/Application Support/Karaoke Club/launch-args.txt`. Use one argument per line, including values on their own lines. Use absolute paths without quotes. Avoid overriding the profile, backup or song paths. For example, to run the server without opening the TV automatically, add a single line containing `--headless`.

## Update or go back

Quit the server first. **Update Karaoke Club.command** fetches the latest family-stage branch and copies the current Club profile. **Roll Back Karaoke Club.command** switches between the two most recent Club installations and their respective saved profiles. Each update retains the earlier release on disk. Open **Start Karaoke Club.command** after switching.

To return to standard PiKaraoke at any time, stop the Club and start your original app as usual.

## Family videos

The installer creates `~/Karaoke Club Videos`. Copy a downloaded Google Drive video there or use the host phone’s **Home → Intermission videos** uploader. Keep this folder separate from the song library. The [rotation guide](../FAMILY-STAGE.md#intermission-videos) covers playback, section times, privacy and remote controls. The Mac launcher shares the Club TV browser profile across Club versions, so browser bookmarks and cookies remain current even after rollback.
