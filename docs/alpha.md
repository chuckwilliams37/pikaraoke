# Chuck & Deborah’s Karaoke Club · Alpha 1.2

[Download installers](https://github.com/chuckwilliams37/pikaraoke/releases/tag/club-alpha-1.2) · [Install or upgrade](README.md) · [Party guide](../FAMILY-STAGE.md) · [Automated checks](https://github.com/chuckwilliams37/pikaraoke/actions/workflows/club.yml)

Alpha 1.2 adds [scene previews and TV benchmarks](graphics.md). Use **Benchmark all scenes** on the host phone to tune Auto for this computer. It saves the picks across restarts and upgrades. Compare cherry3d WebGL2 and WebGPU with the original Three.js stage for eight worlds and Lucky Points. Club Orbit also offers ThreeBlood and Three.js WebGPU. The classic stage can switch to lighter graphics during WebGL loss and resume after recovery. If the TV loses its graphics device during Lucky Points, the score and message stay on screen while the renderer changes.

The TV now shares one socket connection across its controls and avoids duplicate connections when its tab becomes active again. The installer tests exercise each platform ZIP through setup, upgrade, launch and rollback.

## Upgrade to Alpha 1.2

**Alpha 1.1 and Alpha 1.2 users can keep their existing shortcut.** Back up your songs, stop the Club with Ctrl+C, open **Update Karaoke Club**, then open **Start Karaoke Club** after the update finishes. Your updater copies your profile and reuses your library. The first update from the Alpha 1.2 prerelease switches the shortcut to `main` for all subsequent updates. [Update steps](README.md#updates-and-rollback)

**Roll Back Karaoke Club** restores the previous program and profile. Both versions share media files.

## Previous release

[Alpha 1.1](https://github.com/chuckwilliams37/pikaraoke/releases/tag/club-alpha-1.1) builds directly on the [Family Stage guest-video build](https://github.com/chuckwilliams37/pikaraoke/commit/d59b803343b38a874456dae085d686b661fbfc9a). The default branch is `main`. Some earlier Mac launchers follow `family-stage`. The older `master` history remains available.

## Mac updater fix

Alpha 1.1 fixes a legacy Mac updater that could replace its own script while it was running. If an earlier update ended with a shell syntax error, stop the server, extract the latest ZIP and run `bash "Install Mac.command"` in the new folder. The installer copies the current profile and keeps the existing song folder.

## Included from Alpha 1.1

- One download for macOS, Windows, Linux and 64-bit Raspberry Pi OS, with per-user launchers, profile migration and rollback.
- A persistent progress bar on the phone and inside Remote. Send videos and selfies while browsing, check receipts and retry a single failed file. The host can stop the rest of a batch by closing submissions.
- A shortcut to current transfers in **What can I do now?** and host instructions that work across desktop platforms.
- Optional Blood search and incremental updates, with automatic Python fallback. [See the measurements](blood-plan.md) and the [ThreeBlood intermission](../graphics/threeblood/README.md).

## Family Stage rehearsal

Use this checklist with a second phone before inviting a crowd. The links lead to the full controls and permissions.

| Try this | Check the result |
| --- | --- |
| [Share a phone](../FAMILY-STAGE.md#sharing-a-phone), queue a favorite and switch singers | Operator, selected singer, On stage and Up next show the right people. The intended singer can start a held turn. |
| [Use the TV remote](../FAMILY-STAGE.md#shared-tv-remote) from the songbook | Check pause, resume, volume, key, music, scenes and fireworks. Lock the remote as host and check guest access again. |
| [Compare graphics](graphics.md) | Tap **Benchmark all scenes**, browse the library, then check **Auto picks**. Restart the Club and confirm the picks. Retest Lucky Points with **Run on TV**. |
| [Open Backstage](../FAMILY-STAGE.md#backstage-on-the-phone) | Accept a duet or a nomination. Vote on air guitar. Try [audience reactions](../FAMILY-STAGE.md#audience-reactions) during a song. |
| [Hold the queue](../FAMILY-STAGE.md#party-readiness-and-party-break) | Start [Critter Quest, Picture Bingo, Freeze Dance, Mystery Challenge or Wheel of Destiny](../FAMILY-STAGE.md#family-game-night). Try English + Español, earn stars and resume the same queue. |
| [Review selfies](../FAMILY-STAGE.md#party-selfies) and [videos](../FAMILY-STAGE.md#guest-video-uploads) | Preview privately. Approve and save a short section. Confirm the rotation resumes, try full screen and skip a clip. |
| [Change the intermission](../FAMILY-STAGE.md#visuals-and-surprises) | Check the 3D landscapes, music, surprise visitors, star transitions and [Christmas decorations](../FAMILY-STAGE.md#seasonal-decorations). |
| [Offer Geek Mode](../FAMILY-STAGE.md#geek-mode) for one solo | Try phone-only highlights. For a second solo, opt in to TV results with Lucky Points. The random score is independent of the microphone. |
| [Review an emcee script and nightly awards](../FAMILY-STAGE.md#emcee-and-nightly-awards) | Try a local script, check pronunciation and confirm permission to use names and photos. AI drafts are optional. |

## Scope of testing

The [installer rehearsal](../scripts/verify_club_install.py) uses disposable accounts and data paths on GitHub-hosted Windows, macOS and Ubuntu runners with uv and FFmpeg available. It runs the installer twice, checks a Unicode song path, singer and rotation settings, starts a headless server, requests the phone and TV pages and rolls back. The test uses Python search. Separate [local tests](blood-plan.md) exercise Blood and simultaneous uploads.

Allow time to check the actual TV, graphics, sound, Wi-Fi, browser permissions and large files. Account connections, physical Raspberry Pi hardware and fresh system package installation need local verification. Keep a backup. Browser uploads need the same tab awake. A lost connection may require resending a file.
