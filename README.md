# Chuck & Deborah’s Karaoke Club

Turn the living room TV into a karaoke stage. Scan the TV code to pick a song, run the show from a phone, or pass the phone around so everyone gets a turn. Between songs, hunt for a hidden animal, spin the wheel for a duet, or let the ducks take over the lake.

**[Get the Club for Mac](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/mac/README.md)** · [Download the Club ZIP](https://github.com/chuckwilliams37/pikaraoke/archive/refs/heads/family-stage.zip) · [Party guide](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/FAMILY-STAGE.md) · [Club source](https://github.com/chuckwilliams37/pikaraoke/tree/family-stage)

![Open mic at the mountain lake with the Club’s scan-to-sing invitation](docs/images/club/lake.png)

The Club edition lives on **`family-stage`**. The Mac updater follows that branch. GitHub’s default **`master`** branch keeps the original PiKaraoke app. Use the Club links above for the version in these screenshots.

## Your phone is the remote

<p align="center">
  <img src="docs/images/club/club-home.png" width="31%" alt="Home between songs with next scene, music, fireworks and volume buttons">
  <img src="docs/images/club/club-singing.png" width="31%" alt="Deborah singing, with playback controls and bilingual cheers on Chuck’s phone">
  <img src="docs/images/club/club-remote.png" width="31%" alt="Full TV remote with sound, scene and holiday controls">
</p>

| When | What to tap |
| --- | --- |
| The stage is free | On **Home**, switch the scene, toggle music or launch fireworks. |
| A singer is ready | Check the singer and title. With Autoplay off, tap **Start**. During the song, restart, pause, resume or skip. |
| You’re finding the next song | Tap **Remote** beside **Selected singer**. Close it to return to the same list or search. |
| Several people share a phone | Set **Using phone** to the person holding it. Pick **Selected singer** for favorites and turns. Confirm **Queue for** when adding the song. |
| You want to try something new | Search **What can I do now?** on Home. The guide follows your singer, the queue and the host’s permissions. |

## Review videos before they go on TV

<p align="center">
  <img src="docs/images/club/club-guest-progress.png" width="31%" alt="Guest phone uploading the first of two videos, with percentage and cancel button">
  <img src="docs/images/club/club-host-progress.png" width="31%" alt="Host phone receiving a guest video and showing the four-hour upload window">
  <img src="docs/images/club/club-guest-inbox.png" width="31%" alt="Private guest video preview with Approve and Delete controls">
</p>

1. **Host** — Sign in and choose **Home → Intermission videos → Open guest uploads for 4 hours**. This is separate from selfies and works with the remote locked.
2. **Guests** — On the same Wi-Fi, open **Home → Share a video → Choose videos → Send for review**. No host login needed. Keep Home open until a receipt appears. Up to three phones can transfer at once.
3. **Host** — Watch incoming progress in **Party readiness** or **Intermission videos**. Tap **Preview** to check a silent copy. **Delete** removes a pending submission. **Approve** adds it to the draft.
4. Set the section, check **Play videos between songs** and **Save rotation**. Anyone on the karaoke network can then access the entire silent copy, including sections outside the chosen range.

Hosts can also add their own files, import a Drive link or try the included **Club Orbit** scene. [Read the video guide](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/FAMILY-STAGE.md#guest-video-uploads) for limits, retries and privacy.

The local song finder updates as the library grows. [Party readiness](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/mac/README.md#local-library-search) shows whether Blood or Python is handling searches. Both work offline.

## Host your first night

1. Follow the [Mac setup guide](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/mac/README.md). The installer copies your profile and uses your existing song folder in place. Set a host password.
2. Run **Start Karaoke Club.command**. On the same Wi-Fi, scan the code on **your TV**. Codes in these screenshots are examples.
3. Sign in on the host phone under **Menu → Settings → Admin**. Open **Home → Party readiness** and check the TV and sound. With an external karaoke machine, connect the Mac’s output to AUX IN and use the machine for microphones.
4. Under **Home → Backstage**, choose **Open Backstage** to share the remote or **Open with remote locked** to keep control. Guests can still manage their own turns and cheer. Use a trusted network.
5. For a game, tap **Party Break** in Party readiness. The current song can finish and the queue stays in order. Tap **Resume queue** when the next singer is ready.

**Already installed?** After the party, stop the server in Terminal with Control-C. Run **Update Karaoke Club.command** on the Mac desktop, then **Start Karaoke Club.command**. The [upgrade guide](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/mac/README.md) covers backups and rollback.

## Give the audience a turn

<p align="center">
  <img src="docs/images/club/critter-quest.png" width="49%" alt="Critter Quest on the TV with clues in English and Spanish">
  <img src="docs/images/club/lucky-points.png" width="49%" alt="Lucky Points with sample Geek Mode mic estimates shown separately">
</p>

- **[Family Game Night](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/FAMILY-STAGE.md#family-game-night)** includes Critter Quest, Picture Bingo, Freeze Dance, Mystery Challenge and Wheel of Destiny. Try English + Español and earn stars together.
- **[Backstage](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/FAMILY-STAGE.md#backstage-on-the-phone)** lets guests invite a duet partner, nominate a song for someone to accept, or vote on air guitar. Send silent hearts, applause and flying saucers to the TV.
- **[Intermission videos](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/FAMILY-STAGE.md#intermission-videos)** resume where they left off. Mix them with approved selfies, 3D scenes and optional Christmas decorations. Share only clips everyone can see in full, including the original audio.
- **[Lucky Points and Geek Mode](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/FAMILY-STAGE.md#geek-mode)** keep the random draw separate from optional, per-song mic estimates. A singer can keep those results private. The Mac needs a microphone input for estimates.
- **[The emcee and awards](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/FAMILY-STAGE.md#emcee-and-nightly-awards)** wrap up the night. The host reviews the jokes before they go live. Karaoke and games work without an AI account.

## About this fork

Built on [PiKaraoke](https://github.com/vicwomg/pikaraoke). See the [original installation and platform guide](docs/README.md), [license](docs/LICENSE) and [Blood and upload test results](https://github.com/chuckwilliams37/pikaraoke/blob/family-stage/docs/blood-plan.md).
