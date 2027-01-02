<p align="center">
  <img src="pikaraoke/static/club-crest.svg" width="215" alt="Chuck and Deborah’s Karaoke Club crest">
</p>

# Chuck & Deborah’s Karaoke Club

[![Club alpha checks](https://github.com/chuckwilliams37/pikaraoke/actions/workflows/club.yml/badge.svg?branch=alpha-1.2)](https://github.com/chuckwilliams37/pikaraoke/actions/workflows/club.yml)
**[Download Alpha 1.2 prerelease](https://github.com/chuckwilliams37/pikaraoke/releases/tag/club-alpha-1.2)** · [Setup and updates](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/README.md) · [Party guide](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/FAMILY-STAGE.md) · [What’s in this alpha](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/alpha.md)

Put karaoke on the TV and pass the mic around. Guests scan a QR code, pick songs and run the show from their phone. Kids can share a parent’s phone, play bilingual games between turns and send a flying saucer across the stage.

![Sunset Lake on the TV with a duet prompt and the scan-to-sing invitation](docs/images/club/cherry-lake.png)

## Get Alpha 1.2

The screenshots and download links below cover the **Alpha 1.2 prerelease**. The `main` branch still runs [Alpha 1.1](https://github.com/chuckwilliams37/pikaraoke/releases/tag/club-alpha-1.1). [Browse the Alpha 1.2 source](https://github.com/chuckwilliams37/pikaraoke/tree/club-alpha-1.2)

Download **one ZIP on the computer connected to the TV**. Extract the entire folder and open **START HERE.txt**. Setup needs internet access to install dependencies. Bring your own songs. Phones just need a browser on the same Wi-Fi.

| Download | Run in the extracted folder | Setup guide |
| --- | --- | --- |
| [**Mac**](https://github.com/chuckwilliams37/pikaraoke/releases/download/club-alpha-1.2/Karaoke-Club-1.2-macOS.zip) | In Terminal, run `bash "Install Mac.command"` | [macOS](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/mac/README.md) |
| [**Windows**](https://github.com/chuckwilliams37/pikaraoke/releases/download/club-alpha-1.2/Karaoke-Club-1.2-Windows.zip) | Double-click **Install Windows.cmd** | [Windows](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/README.md#windows) |
| [**Linux**](https://github.com/chuckwilliams37/pikaraoke/releases/download/club-alpha-1.2/Karaoke-Club-1.2-Linux.zip) | In a terminal, run `bash "Install Linux.sh"` | [Linux and 64-bit Raspberry Pi OS](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/README.md#linux-and-raspberry-pi) |

**Upgrading from Family Stage or Alpha 1.1?** Back up your music, stop the server with Ctrl+C and run the new installer once. It copies your profile and uses your songs in place. Open **Start Karaoke Club**. The new **Update Karaoke Club** follows the `alpha-1.2` branch. [Migration and rollback](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/README.md#existing-libraries) · [Release notes and checksums](https://github.com/chuckwilliams37/pikaraoke/releases/tag/club-alpha-1.2)

## Host your first night

1. Set a host password during setup. Start the Club and scan the code on **your TV**. The screenshots here show a demo.
2. On the host phone, sign in under **Menu → Settings → Admin**. Open **Home → Party readiness** to check the TV, sound and library. For an external karaoke machine, connect the computer’s audio output to AUX IN and use the machine for microphones.
3. Open **Home → Backstage**. Choose **Open Backstage** to share the remote or **Open with remote locked** to keep control. Guests can still cheer and manage their own turns.
4. Choose a song. For a game between turns, tap **Party Break** in Party readiness. The current song can finish. Tap **Resume queue** when everyone is ready.

## Your phone is the remote

<p align="center">
  <img src="docs/images/club/club-home.png" width="31%" alt="Home between songs with next scene, music, fireworks and volume buttons">
  <img src="docs/images/club/club-singing.png" width="31%" alt="Deborah singing, with playback controls and bilingual cheers on Chuck’s phone">
  <img src="docs/images/club/club-remote.png" width="31%" alt="Phone remote showing the saved Auto pick for Sunset Lake, music and Christmas controls">
</p>

| When | What to tap |
| --- | --- |
| The stage is free | On **Home**, switch the scene, toggle music or launch fireworks. |
| A singer is ready | Check the singer and title. With Autoplay off, tap **Start**. During the song, restart, pause, resume or skip. |
| You’re finding the next song | Tap **Remote** beside **Selected singer**. Close it to return to the same list or search. |
| Several people share a phone | Set **Using phone** to the person holding it. Pick **Selected singer** for favorites and turns. Confirm **Queue for** when adding the song. |
| You want to try something new | Search **What can I do now?** on Home. The guide follows your singer, the queue and the host’s permissions. |

## Try the TV graphics from your phone

Open **Remote → TV graphics**. Pick one of eight worlds, Club Orbit or Lucky Points and tap **Preview**. Try Sunset Lake, fly through Moonlit Islands or launch a silent fireworks sample. **Auto** uses the best measured renderer for each scene on your TV computer. Before the first test, it tries [cherry3d WebGL2](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/graphics/cherry3d/README.md) for the eight worlds and Lucky Points, and ThreeBlood for Club Orbit. Three.js remains available as the backup and as a direct choice.

As host, open **TV benchmark**, choose **720p** and tap **Benchmark all scenes**. The TV works through all ten while you browse songs. A completed run switches to Auto and saves the picks across restarts and upgrades. Tap a scene under **Auto picks** for its results or use **Run on TV** to retest just one. Songs take priority. [Compare renderers on your TV](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/graphics.md)

<p align="center">
  <img src="docs/images/club/benchmark-720.png" width="31%" alt="Choose a resolution and tap Benchmark all scenes on the host phone">
  <img src="docs/images/club/benchmark-all.png" width="31%" alt="Progress on the first of ten scenes with a Stop button">
  <img src="docs/images/club/auto-picks.png" width="31%" alt="Auto picks for each scene on the demo TV">
</p>

*Screenshots show a demo TV at different resolutions. Your TV computer makes its own picks.*

## Give the audience a turn

<p align="center">
  <img src="docs/images/club/critter-quest.png" width="49%" alt="Critter Quest on the TV with clues in English and Spanish">
  <img src="docs/images/club/cherry-lucky.png" width="49%" alt="Lucky Points with robot dancers and fireworks during a demo of the random draw">
</p>

- **[Family Game Night](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/FAMILY-STAGE.md#family-game-night)** includes Critter Quest, Picture Bingo, Freeze Dance, Mystery Challenge and Wheel of Destiny. Try English + Español and earn stars together.
- **[Backstage](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/FAMILY-STAGE.md#backstage-on-the-phone)** lets guests invite a duet partner, nominate a song for someone to accept, or vote on air guitar. Send silent hearts, applause and flying saucers to the TV.
- **[Intermission videos](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/FAMILY-STAGE.md#intermission-videos)** resume where they left off. Mix them with approved selfies, 3D scenes and optional Christmas decorations. A host upload can include the original audio.
- **[Lucky Points and Geek Mode](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/FAMILY-STAGE.md#geek-mode)** keep the random draw separate from optional, per-song mic estimates. A singer can keep those results private. The TV computer needs a microphone input for estimates.
- **[The emcee and awards](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/FAMILY-STAGE.md#emcee-and-nightly-awards)** wrap up the night. The host reviews the jokes before they go live. Karaoke and games work without an AI account.

## Keep browsing while a video uploads

<p align="center">
  <img src="docs/images/club/club-upload-songs.png" width="31%" alt="Browsing the songbook while the first of two guest videos uploads">
  <img src="docs/images/club/club-upload-detail.png" width="31%" alt="Upload details with bytes sent, cancel button and the next video waiting">
  <img src="docs/images/club/club-upload-remote.png" width="31%" alt="The same upload still progressing inside the icon-based TV remote">
</p>

Guests can browse songs, open the queue or use **Remote** while videos and selfies upload. Tap the progress bar for details, receipts and retries. Keep the tab open and the phone awake. Reloading, locking the screen or switching apps can interrupt the transfer.

1. **Host** — Sign in and choose **Home → Intermission videos → Open guest uploads for 4 hours**. This is separate from selfies and works with the remote locked.
2. **Guests** — On the same Wi-Fi, open **Home → Share a video → Choose videos → Send for review**. No host login needed. Up to three phones can transfer at once.
3. **Host** — Watch incoming progress in **Party readiness** or **Intermission videos**. Tap **Preview** to check a silent copy. **Delete** removes a pending submission. **Approve** adds it to the draft.
4. Set the section, check **Play videos between songs** and **Save rotation**. Anyone on the karaoke network can then access the entire silent copy, including sections outside the chosen range.

Hosts can also add their own files, import a Drive link or try the included **Club Orbit** scene. [Read the video guide](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/FAMILY-STAGE.md#guest-video-uploads) for limits, retries and privacy.

[See the host review screen](docs/images/club/club-guest-inbox.png) · [See live host progress](docs/images/club/club-host-progress.png)

## What runs locally

Local songs, games, TV scenes and the phone remote work on a trusted home network without a cloud account. Keep the server off the public internet. Open guest submissions only for people you trust and get permission before sharing photos or clips. [Host controls and privacy](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/README.md#hosting-and-privacy)

The song finder updates as your library grows. **Party readiness** shows whether the optional [Blood search helper](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/blood-plan.md) or Python is running. Both support incremental indexing. The Mac installer tries Blood on supported Apple Silicon systems. Windows and Linux default to Python. The [Club Orbit scene](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/graphics/threeblood/README.md) includes its own browser runtime and a separate silent video for the intermission playlist.

## About this project

This is a family edition of [PiKaraoke by Vic Wong and contributors](https://github.com/vicwomg/pikaraoke). We retain the PiKaraoke package name, database and command for compatibility. [GPLv3](docs/LICENSE) · [Three.js license](graphics/THREE-LICENSE.txt) · [Development and tests](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/development.md) · [Performance measurements](https://github.com/chuckwilliams37/pikaraoke/blob/club-alpha-1.2/docs/blood-plan.md)
