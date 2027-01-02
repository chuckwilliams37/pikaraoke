# Chuck & Deborah’s Karaoke Club for Mac

[All platforms](../docs/README.md) · [Party guide](../FAMILY-STAGE.md) · [Alpha 1.2 release notes](../docs/alpha.md)

Quit PiKaraoke, connect your song drive and check that your media backup is current. Use the same Mac login that runs karaoke. Keep the original installation.

## Install once

You need internet access, uv, a current FFmpeg with ffprobe, and a browser such as Chrome. If tools are missing and you have Homebrew, run `brew install uv ffmpeg deno`. Deno helps with online downloads.

Download the [Alpha 1.2 macOS ZIP](https://github.com/chuckwilliams37/pikaraoke/releases/download/club-alpha-1.2/Karaoke-Club-1.2-macOS.zip) and extract the whole folder into Downloads. In Terminal run

```bash
bash "$HOME/Downloads/Karaoke-Club-1.2-macOS/Install Mac.command"
```

Open **Start Karaoke Club**. To try [live Club Orbit](../docs/graphics.md), use the local TV browser on the Mac. The host phone can control the benchmark over Wi-Fi.

Check the printed settings, database and song paths. If the installer asks for the song folder, enter the full path without quotes. Set a host password when prompted to enable selfie moderation and Backstage controls. Keep the server on your trusted home network.

## Separate karaoke machine over AUX

Use this setup if the karaoke machine can mix its wired or wireless microphones with AUX or LINE IN. The machine handles the microphones, echo and speaker level. The Club can play music, introductions, effects and applause without any Mac microphone access.

1. Connect the Mac to the TV for lyrics. Connect the Mac’s headphone output or a USB audio adapter to the machine’s **AUX IN** or **LINE IN**. When both ends are 3.5 mm, use a stereo 3.5 mm male-to-male cable. For red and white RCA inputs use a stereo 3.5 mm to dual RCA cable. Leave the machine’s mic sockets for microphones.
2. Select AUX or LINE on the machine. Start with low volume. After the display is connected, choose **Headphones** or the adapter in [Mac Sound → Output](https://support.apple.com/guide/mac-help/change-the-sound-output-settings-mchlp2256/mac). Check this again if the TV starts playing sound.
3. Start the Club. Keep one TV player open on the Mac. Sign in as host on the phone, open **Home → Backstage → AUX sound check** and tap **Play 2 seconds of applause**. You can do this before opening the party. The app checks that the Mac starts the clip. Listen to confirm it reaches the machine.
4. Start a familiar song. Speak into each mic while the song plays. Balance the backing track with the Club volume and use the machine’s mic level and echo controls for the voices. If music plays but the mics are silent, check microphone pairing, mute, mic level and the machine’s support for mixing in AUX mode.

Keep **Geek Mode** and **mic passthrough** off for an output-only setup. The default launcher leaves passthrough off. Remove any custom `--enable-mic-passthrough` argument and restart if the host panel warns it is enabled.

A stereo AUX cable to the machine sends no vocals back. For optional vocal estimates, use a separate vocal feed that shows up as a [Mac audio input](https://support.apple.com/guide/mac-help/change-the-sound-input-settings-mchlp2567/mac), such as a supported USB audio output from the machine or a vocal line output into a USB audio interface. A USB charging or music-file port alone does not imply audio input support. A mixed output or a room microphone also picks up backing music, so it cannot isolate a singer.

## First song

1. Open **Start Karaoke Club.command** on your Desktop. Leave Terminal open. If needed, open [the TV screen](http://localhost:5555/splash) in Chrome and click to enable audio.
2. Scan the QR code on a phone on the same Wi-Fi. Open **Menu → Settings → Admin**, enter the host password and tap **Login**. Check **Home → Party readiness** for visible local TVs, recent connections and indexed songs. Compare favorites, run the AUX check and try both microphones during a familiar local track.
3. In Settings, uncheck **Disable the score screen after each song** to see Lucky Points. Let the song finish. Try a selfie and approve it from the host phone.
4. Press Control-C in the server Terminal to stop. See the [party guide](../FAMILY-STAGE.md) for optional features.

## Party controls

On Home, look for **TV remote** below the song. Tap **Remote** beside **Selected singer** from any phone page to open all controls without leaving that page. Sign in as host and choose **Home → Backstage → Open Backstage** to give guests the remote. Try pausing and resuming from Queue. See the [remote guide](../FAMILY-STAGE.md#shared-tv-remote) for timing and access.

**Home → Backstage → Open with remote locked** lets guests send silent audience reactions during songs. Use **Home → Party readiness** for the reaction switch and **Party Break**. A break holds the next song and allows games with a full queue. Try **Family Game Night → Wheel of Destiny**. Each participant can volunteer from a shared phone. **Resume queue** returns to the configured Autoplay or manual start. See the [host guide](../FAMILY-STAGE.md#party-readiness-and-party-break).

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

**From Alpha 1.1**, stop the server with Control-C. Double-click **Update Karaoke Club.command** on your Desktop. Wait for setup to finish, then open **Start Karaoke Club.command**. Refresh the TV and phone pages. Your existing updater downloads Alpha 1.2 from `main` and keeps using that branch. Your song folder stays in place.

The separate macOS Alpha 1.2 prerelease ZIP follows `alpha-1.2`. To switch that installation to `main` or replace a missing shortcut, stop the server, extract the [main ZIP](https://github.com/chuckwilliams37/pikaraoke/archive/refs/heads/main.zip) and run `bash "$HOME/Downloads/pikaraoke-main/Install Mac.command"`.

Quit the server first. **Roll Back Karaoke Club.command** switches between the two most recent Club installations and their respective saved profiles. Each update retains the earlier release on disk. Open **Start Karaoke Club.command** after switching.

To return to standard PiKaraoke at any time, stop the Club and start your original app as usual.

## Optional Geek Mode

Choose the singing microphone as the Mac’s default input and check Chrome’s microphone selection. Use the launcher’s TV window or open [the local TV page](http://127.0.0.1:5555/splash) on this Mac. Keep a single local player visible. No API key or extra audio software is needed.

On a signed-in host phone, open **Home → Backstage**, open the party and tap **Offer Geek Mode**. During a solo, use the phone that queued it, select the singer, and open **Home → Geek Mode**. Results default to this phone. Opt into TV highlights before starting if desired. Keep Home open and the phone awake. The first time, check for microphone permission prompts on the Mac.

See [Geek Mode](../FAMILY-STAGE.md#geek-mode) for the privacy controls, the six estimates and what to expect in a noisy room. You can also try **Geek Mode demo** in [the offline preview](../party-preview.html) without using a microphone.

## Optional ChatGPT connection

The host can use voice announcements, local emcee scripts, awards and games without signing in to OpenAI. To write jokes with a ChatGPT plan, use the new installer in this kit. If you updated with an older launcher and **Connect ChatGPT.command** is missing, run the current installer once. It preserves the current Club profile as described above.

1. Set a karaoke host password. On the Mac open **Connect ChatGPT.command** on the desktop. Enter `yes` to continue. The helper opens the Mac browser. Choose the account, review the requested permissions and approve ChatGPT plan usage if offered. The browser returns to a temporary listener on this Mac only. This sign-in is separate from any ChatGPT or Codex session already on the computer. Availability depends on your account and workspace. See [OpenAI’s registration guide](https://developers.openai.com/siwc/token-sharing-open-source/sign-in).
2. Check Terminal for the result. On the signed-in host phone, open **Home → Backstage**, open the party, then choose **Draft with ChatGPT**. Review, edit and publish from the phone. Any signed-in host can request a draft. Use **Manage usage** to view [ChatGPT usage settings](https://chatgpt.com/settings/usage). The app selects the first listed model from your account’s catalog. No model requests run during sign-in.
3. There is no need to paste an API key on the phone. If you separately configured a server API key, **Draft with API credits** is a distinct choice. No automatic paid retries or fallback. Keep credentials out of the phone interface, chat, shared folders and logs.

The helper keeps its own registration and renewable connection in the Mac account’s private `~/Library/Application Support/Karaoke Club/chatgpt` folder outside releases and karaoke backups. The connection survives updates and closing Backstage. To sign out, wait for drafts to finish and run the following on the Mac.

```bash
bash "$HOME/Desktop/Connect ChatGPT.command" --disconnect
```

This clears the local session and attempts to revoke it remotely. If revocation is unconfirmed, disconnect the app in ChatGPT settings. The helper retains the registration for reconnecting to the same account. The one-time Mac sign-in and the voices on your TV still need a rehearsal on your equipment.

## Family videos

The installer creates `~/Karaoke Club Videos`. Copy a downloaded Google Drive video there or use the host phone’s **Home → Intermission videos** uploader. Keep this folder separate from the song library. The [rotation guide](../FAMILY-STAGE.md#intermission-videos) covers playback, section times, privacy and remote controls. The Mac launcher shares the Club TV browser profile across Club versions, so browser bookmarks and cookies remain current even after rollback.

### Private review on your phone

Open **Home → Intermission videos** as a signed-in host. Choose **Add videos** or **Drive link**. Use **Refresh** to see new arrivals from another phone. Preview a video, then choose **Approve** to add a section to your draft or **Set aside** to keep the file off TV. Select **Play videos between songs** and **Save rotation** to publish the draft. Anyone on the karaoke network can then fetch the whole saved file. **Club Orbit** is an included sample you can preview right away.

### Let guests send videos

On the host phone choose **Home → Intermission videos → Open guest uploads for 4 hours**. Guests use **Home → Share a video → Choose videos → Send for review** without signing in. You can browse songs or use Remote while sending. Keep the tab open and phone awake. Tap the progress bar for details and a receipt. The Mac uses the existing FFmpeg tools to make a silent copy. A guest can send iPhone MOV files directly. For reliable playback across devices, use H.264 MP4.

Check **Party readiness** for live upload progress. **Intermission videos** shows each new silent copy with its receipt code. Choose **Preview**, then **Delete** or **Approve**. Enable playback and **Save rotation** to share the whole silent copy. Closing uploads keeps completed copies private until you review them. See [guest video uploads](../FAMILY-STAGE.md#guest-video-uploads) for storage limits and privacy details.

## Local library search

Both search paths update small additions, removals, renames and rescans incrementally. On Apple Silicon with macOS 15+ and Xcode Command Line Tools, the installer tries to build a local [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) helper. Without a matching compiler on PATH it downloads a checksum-verified compiler archive of about 125 MiB to `~/Library/Caches/Karaoke Club`. The build and a test query run before the helper becomes available. Installation continues with Python if any of these steps fail.

**Home → Party readiness** shows **Blood ready** until the first local song search, **Blood** when running or **Python** when using the fallback. The helper runs locally over pipes. It never receives a directory, database, audio, video or API key. A stopped or unresponsive worker falls back to Python until restart. Online search still uses the existing provider.

To skip the optional compiler and use Python, prefix the install or launch command with `PIKARAOKE_BLOOD_SEARCH=off`. For example, after quitting the Club, run the following from Terminal.

```sh
PIKARAOKE_BLOOD_SEARCH=off bash "$HOME/Library/Application Support/Karaoke Club/Start.command"
```

## Restricted Google Drive links

Try **Home → Intermission videos → Drive link → Download for review** first. A downloadable link that works signed out requires no Google setup. If the owner shared the video with a specific account, you can keep it restricted. Either download a permitted copy yourself and use the phone uploader or connect that account on the Mac.

**Optional account connection** uses Google’s [Drive read-only scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth). It allows reading all Drive files available to the account. The app requests only the file ID you paste. Any signed-in karaoke host with a video link can use this connection. Prefer a dedicated Google account with access only to your party videos. Never send anyone your OAuth files, password or tokens.

1. Follow [Google’s desktop setup](https://developers.google.com/workspace/drive/api/quickstart/python) through enabling the Google Drive API, configuring the consent screen and creating a **Desktop app** OAuth client. Include the Drive read-only scope and add your chosen account as a test user if required. You do not need to run Google’s sample app.
2. Download your client JSON and save it as `~/Downloads/drive-client.json`. On the updated Mac run the following in Terminal.

```bash
base="$HOME/Library/Application Support/Karaoke Club"
bash "$(cat "$base/current")/app/mac/Connect-Google-Drive.command"
```

3. Sign in through Google in your Mac browser and review the permission. Refresh Home on the phone. Paste a link to a video this account can download. If Google expires or revokes the grant, rerun the command to reconnect.

The helper keeps a reusable authorization token in the user-only file `~/Library/Application Support/Karaoke Club/drive-token.json`. It is outside release folders, so updating or rolling back does not remove the connection. To disconnect, wait for active imports to finish, run the command below and remove the grant from [your Google connections](https://myaccount.google.com/connections).

```bash
base="$HOME/Library/Application Support/Karaoke Club"
bash "$(cat "$base/current")/app/mac/Connect-Google-Drive.command" --disconnect
```

Disconnecting leaves the downloaded files and saved rotation intact. No setup can override the owner’s download restrictions.
