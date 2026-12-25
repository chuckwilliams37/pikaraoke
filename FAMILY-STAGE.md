# Family Stage

Open [party-preview.html](party-preview.html) locally for a silent demo with sample names and titles. It uses the files in this checkout. The preview skips the drum roll.

## On the karaoke machine

1. Start this branch of PiKaraoke with the usual song directory and settings. With uv installed, run `uv run pikaraoke` from this folder with your normal arguments.
2. On the TV browser, add `?party=1` to the usual `/splash` address (or append `&party=1` if it already has options). Keep the overlay enabled. This replaces the central idle logo and session title until playback starts. The existing screensaver still takes over after its configured delay.
3. Press **P** in the TV tab to pick JPEG, PNG or WebP photos. On a Mac you can export a curated album to JPEG first. **Shift+P** clears the selection. Refreshing also clears it. Photos use temporary browser URLs and stay in the tab.
4. In Settings, uncheck **Disable the score screen after each song** to play the random draw with applause. Clear old custom phrases to use all 24 new defaults, or enter your own, one per line. The new score design applies to regular and party displays.

## What guests see

Cards change every ten seconds during idle time. The queue supplies the next singer's display name. When nobody is next, the TV alternates group games and song ideas. A selected photo gets every third turn. The TV samples up to eight titles about once per idle minute and when returning from longer playback. Newly indexed songs become eligible automatically. A refresh of the TV is unnecessary. Title selection is random, so a new addition may take several rounds to appear.

The public song ideas endpoint returns display titles from the same library guests can browse. Review filenames and queue nicknames before family nights. There is no automatic content filter. The display uses no microphone, automatic camera access or personal photo service. The optional AI drafting feature is described below. Scores are random and measure no aspect of anyone's voice. Reduced motion follows the TV browser's system preference.

## When the queue is empty

Leave the QR code visible to show **Scan to sing** and instructions for joining Wi-Fi, choosing a name and adding a song. A singing family, a rotating mirror ball and a moving keyboard take turns above the invitation. Set the screensaver timeout to zero for continuous scenes. Use PiKaraoke’s background music preference and volume for sound. No new soundtrack is bundled.

## Party selfies

1. Set an admin password in PiKaraoke and sign in as host. Without one, everyone would have host rights, so uploads stay disabled.
2. On the phone app’s home page, expand **Party selfies** and select **Open uploads for 4 hours**. Guests see the panel within a few seconds. The empty-queue TV guide also invites guests to share.
3. Guests choose or take a photo using the phone’s image picker, preview it, then tap **Send for review**. Ask everyone in a picture before sharing. Only the host can review pending photos. Tap **Approve for TV** or **Remove**.
4. Approved photos join every third card, alternating with local photos if present. **Remove** takes a photo out of rotation on the next TV refresh (about five seconds). **Close and clear all** ends uploads and clears guest photos. Use **Shift+P** separately for local photos.

Use this on a trusted network. Anyone who can reach the server can fetch approved photos and submit to an open gallery. A phone or viewer could save a copy. The browser sends a resized JPEG to the karaoke server. The server checks and re-encodes it without metadata, and holds up to 32 photos in memory in one process. Restarting clears them. Uploads expire after four hours or when a change to the active karaoke session is detected. Close and clear at the end of the party.

## Backstage on the phone

Sign in as host with an admin password. From **Home → Backstage**, tap **Open Backstage**. Guests set a singer name using **Join in**, then choose **Join the party**. Keep Home visible to stay on the roster. A phone drops off after 90 seconds without a check-in. Backstage runs for up to four hours and resets when the active session changes or the server restarts. Use **Close Backstage** at the end. Guest photos have their own clearing control.

- **Nominate** suggests a song from the local library to another connected guest. **Ask for duet** puts both names on the invitation. Neither adds a song until the recipient taps **Accept & queue**. **Pass** dismisses it privately. An invite expires after five minutes or when someone drops off the roster. The normal queue limits apply. Duets use one combined performer name of up to 30 characters including the separator.
- **Start air guitar round** lets volunteers tap **I’ll perform**. Give each player a few seconds, then ask everyone to vote. One vote per browser, no self-votes. **Finish voting** names all tied favorites. The latest round supplies the Air Guitar Hero awards. A new round clears the previous winners and draft. This is a party game, and clearing cookies can reset a browser’s identity.

## Emcee and nightly awards

1. Start with **Preview local script**. Edit the one-liners and **Publish lobby jokes**. The TV mixes them into idle cards and next-singer introductions. This is an on-screen emcee with no voice recording or speech playback.
2. For optional paid drafts, set `OPENAI_API_KEY` in the karaoke server process environment and restart before the party. Keep it out of the repository and phone browser. **Draft with AI** uses one OpenAI Responses request per click with a one-minute cooldown. The default is `gpt-5.4-mini`. Override with `PIKARAOKE_EMCEE_MODEL` if needed. Only fixed award categories and song counts accompany the writing instructions. Names, titles, photos, audio and votes stay local. The server requests `store: false`. Review every line for your audience. The local script works without an API key and remains available if a request fails.
3. Finish the final song and any voting **before ending the karaoke session**. Preview a fresh script to include the latest results. Every completed performer gets a card, excluding system singers. Most prize titles are playful draws. A sole leader with multiple songs gets Encore Machine. Air Guitar Hero comes from the vote. The whole room takes the final bow.
4. Choose an approved selfie by number for each card with permission. Use the last card for a group shot. There is no automatic face matching. Select **Air jokes & start awards**. An empty queue starts the show on each party TV. Cards run for ten seconds each and pause for playback. **Clear awards** removes the running order, including from newly opened screens. Remove a selfie through **Party selfies** to withdraw it from all cards.

For a silent demonstration without a server, open the local preview and click **Nightly awards**.
