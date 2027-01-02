# Chuck & Deborah’s Karaoke Club · Setup and updates

[Club home](../README.md) · [Download Alpha 1.2 prerelease](https://github.com/chuckwilliams37/pikaraoke/releases/tag/club-alpha-1.2) · [Family Stage guide](../FAMILY-STAGE.md) · [Alpha notes](alpha.md)

Install once on the computer that drives the TV. Everyone else joins from a browser. The ZIP includes the full Club source, controls, games, scenes and setup scripts. Initial setup and updates need internet access. Bring your own songs.

**Already installed Alpha 1.1 or Alpha 1.2?** Your existing **Update Karaoke Club** shortcut gets updates from the standard channel. [Jump to the upgrade steps](#updates-and-rollback).

## Before you start

1. Back up your library and settings, connect any external song drive and stop PiKaraoke or a running Club server. Use your regular login.
2. Download and **extract the whole ZIP**. Choose the platform ZIP in the release assets and open its **START HERE.txt** file.
3. Open the installer for your computer below. Check the song folder it reports. For a new library, press Enter if offered to create `pikaraoke-songs` in your home folder. Otherwise enter the full path of a dedicated song folder without quotes.
4. **Set a host password** when prompted. A blank password gives everyone administrator access and disables protected party features. To set it later, stop the Club and rerun setup.
5. Open **Start Karaoke Club**. Keep its terminal open. If the TV browser does not open, visit [the local player](http://127.0.0.1:5555/splash) on the computer. Keep just one TV player visible.

## macOS

Open Terminal and run the following for the macOS ZIP extracted in Downloads.

```sh
cd "$HOME/Downloads/Karaoke-Club-1.2-macOS"
bash "Install Mac.command"
```

Install Chrome for automatic TV playback. Setup offers to install missing uv and FFmpeg tools with Homebrew if it is already installed. Otherwise install [uv](https://docs.astral.sh/uv/getting-started/installation/) and [FFmpeg with ffprobe](https://ffmpeg.org/download.html) first. Launchers are on the desktop. See the [Mac guide](../mac/README.md) for external audio, existing installs, Blood search and connecting accounts.

## Windows

In File Explorer choose **Extract All**, then double-click **Install Windows.cmd** inside the extracted folder. The installer uses [WinGet](https://learn.microsoft.com/en-us/windows/package-manager/winget/install) for missing tools. If it requests a fresh terminal, close the window and run the installer again. With no WinGet, install uv and FFmpeg including ffprobe, make sure they are on PATH and retry. Chrome or Edge can run the TV.

Look on the desktop for **Start Karaoke Club.cmd**. If the desktop shortcut is missing, paste `%LOCALAPPDATA%\Karaoke Club` into File Explorer’s address bar. Allow network access only on the trusted private network where guests will connect.

## Linux and Raspberry Pi

For a desktop Linux computer or 64-bit Raspberry Pi OS, open a terminal in the extracted folder and run the following.

```sh
bash "Install Linux.sh"
```

Run setup as your regular user. It can offer to install FFmpeg via apt, dnf or pacman. Only the system package step needs elevated permissions. If uv is missing, the installer checks a pinned download for x86-64 or ARM64 GNU/Linux before installing it under `~/.local/bin`. Have curl, tar and Chromium or Chrome available.

Find **Start Karaoke Club** in Applications. If the menu has not refreshed, run the launcher directly.

```sh
bash "${XDG_DATA_HOME:-$HOME/.local/share}/karaoke-club/Start Karaoke Club.sh"
```

Raspberry Pi uses the Linux installer. Test TV playback and 3D performance on your board before relying on it for a party. A desktop session is needed to launch the TV automatically.

## Existing libraries

Setup creates a separate installation and copies the detected configuration, database, history, favorites, saved TV graphics picks and video rotation when present. It checks a SQLite snapshot before switching. Later upgrades copy the active Club profile. Reconnect removable drives before starting. If the reported song directory is wrong, stop before making library edits and rerun setup with the correct path.

| Host | First profile checked | Club installation and launch options |
| --- | --- | --- |
| macOS | `~/.pikaraoke` | `~/Library/Application Support/Karaoke Club` |
| Windows | `%APPDATA%\pikaraoke` | `%LOCALAPPDATA%\Karaoke Club` |
| Linux | `~/.pikaraoke` | `$XDG_DATA_HOME/karaoke-club` or `~/.local/share/karaoke-club` |

Songs stay in place. A rename or deletion affects every app using that folder. Keep a separate backup of music and family media. Use the same browser for TV playback to retain video positions. Sign in again where needed. Live parties and unfinished transfers end when the server stops.

For a custom setup, set the relevant environment variables in the shell you use to start installation. Use absolute paths. `PIKARAOKE_SOURCE_DATA` points to the original profile directory, `PIKARAOKE_SOURCE_CONFIG` to a particular config.ini and `PIKARAOKE_SONGS` to the song folder. For example, on Windows in PowerShell inside the extracted folder, run

```powershell
$env:PIKARAOKE_SONGS = 'D:\Family Music\Karaoke'
& '.\Install Windows.cmd'
```

On Linux, use a command like

```sh
PIKARAOKE_SONGS="/media/party/Karaoke" bash "Install Linux.sh"
```

For persistent launch options create `launch-args.txt` inside the Club installation folder in the table. Use one argument per line without quotes. For a manual TV window use `--headless`. Leave profile, song and backup paths to the launcher. To change the default port, set `PIKARAOKE_PORT` for setup, launch and updates.

## Hosting and privacy

- Scan the code on your own TV or open the address it shows. Join the same local network. On the host phone, sign in under **Menu → Settings → Admin**, then open **Home → Party readiness**.
- Run on a trusted private network. The default server uses HTTP. Do not expose it to the internet or forward its port. Use a unique host password. Keep credentials and API keys off shared phones.
- **Home → Backstage** opens shared controls. Choose the locked option if you want the host to control the stage. **Party Break** holds the queue for games. [See what each person can do](../FAMILY-STAGE.md#sharing-a-phone).
- Open guest selfies and videos separately. Only share media with permission. The host reviews submissions before TV use. Video transfers continue across Club pages in the same tab. Keep the phone awake. [Video limits, retries and deletion](../FAMILY-STAGE.md#guest-video-uploads)
- Host uploads and Drive imports can retain sound. Guest video copies are silent. Anyone on the karaoke network can access an entire shared file, even when you select a shorter interval. Keep `Karaoke Club Videos` separate from your songs. Close uploads and review or delete outstanding submissions after a party.
- [Geek Mode](../FAMILY-STAGE.md#geek-mode) is optional per solo. It uses the TV browser’s local microphone and estimates vocal features without saving audio. An AUX cable from the computer to a karaoke machine supplies no return microphone signal. Ask before enabling room audio.

## Optional tools

| Feature | Setup |
| --- | --- |
| Local song search | Python handles incremental changes on all platforms. The [Mac installer](../mac/README.md#local-library-search) also attempts a native Blood worker on Apple Silicon with macOS 15+ and Xcode Command Line Tools. A compatible POSIX worker can be selected with an absolute path in `PIKARAOKE_BLOOD_SEARCH`. Set it to `off` to use Python. Check Party readiness for the active engine. |
| Online search | Requires internet access. A supported JavaScript runtime such as Deno may be needed for the download provider. Keep a local queue ready for offline use. |
| Family videos | Direct uploads and downloadable Drive links work from the phone. Use [Mac Drive setup](../mac/README.md#restricted-google-drive-links) for restricted links or upload a copy you have permission to use. |
| Emcee | Local scripts and games work without an account. Browser voices vary. **Connect ChatGPT** is optional on Mac and Linux. [Account setup and data handling](../mac/README.md#optional-chatgpt-connection) uses a local browser sign-in. On Linux the launcher is in Applications. A separate server environment variable, `OPENAI_API_KEY`, enables optional paid drafts on all platforms. Review drafts before publishing. |

## Updates and rollback

### Upgrade from Alpha 1.1 or the Alpha 1.2 prerelease

1. Back up your songs and settings. Connect the drive containing your library and use your usual account. Stop the server with Ctrl+C in its terminal.
2. Open **Update Karaoke Club**. Look on the desktop on Mac and Windows, or in Applications on Linux. Leave the window open until the update completes.
3. Open **Start Karaoke Club**. Reload the TV and phone pages. Sign in as host and look under **Remote → TV graphics → TV benchmark** for **Benchmark all scenes**.

The Alpha 1.1 shortcut already uses `main`. The original Alpha 1.2 shortcut visits `alpha-1.2` once to install the updater that follows `main`. The version label may still read Alpha 1.2. Keep using the same shortcut when you want new updates. Your profile is copied and songs stay in place.

If the shortcut is missing, [download the main ZIP](https://github.com/chuckwilliams37/pikaraoke/archive/refs/heads/main.zip), extract it and run the installer for your platform inside `pikaraoke-main`.

### Roll back

To undo a Club update, stop the server and open **Roll Back Karaoke Club**, then start again. You get the previous program and its profile, including its settings and history as of that update. Later changes stay in the other profile. Songs and shared video files are outside the rollback. You can also stop the Club and launch the original PiKaraoke installation.

## Quick fixes

| Symptom | Try first |
| --- | --- |
| Phone cannot connect | Open [Home](http://127.0.0.1:5555/) on the host. If it works, rescan the TV code and check Wi-Fi, network isolation and the host firewall. A phone needs the TV’s network address. |
| TV plays but controls stop | Check the host terminal and **Party readiness**. Use **Retry now** on a phone. Confirm the queue before repeating a command. |
| Upload failed or stuck at 100% | Leave time for the silent copy. Tap the upload bar. Check the host inbox before retrying, check free space and wait for one of three upload slots. Keep the tab open. |
| No sound | Select the computer’s intended sound output after connecting HDMI. Run **Backstage → AUX sound check** and check the karaoke machine’s input and volume. |
| Missing song drive or port in use | Mount the drive at the original path or stop the other server. Run the launcher again. |
| Need help with a test build | Share the OS, browser, which installer you used, the step and any error text. Remove private names, media, QR codes, network addresses and credentials first. |

The [original PiKaraoke project](https://github.com/vicwomg/pikaraoke) maintains its own distribution. For this edition, use the Club ZIP and launchers above. [Developer setup](development.md) · [License](LICENSE)
