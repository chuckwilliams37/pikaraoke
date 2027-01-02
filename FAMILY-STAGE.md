# Chuck & Deborah’s Karaoke Club · Family Stage party guide

[Install or update on any platform](docs/README.md) · [Mac migration](mac/README.md) · [What’s in Alpha 1.2](docs/alpha.md)

**Start here.** Sign in under **Menu → Settings → Admin** on the host phone. Go to **Home → Party readiness**, then open **What can I do now?** on a guest phone to see the controls that are available right now. The examples below use a Mac. On Windows and Linux, use the computer running the TV player for the same steps. See the [platform notes](docs/README.md#optional-tools) for account connections.

Open [party-preview.html](party-preview.html) locally for a demo that starts muted with sample names and titles. It uses the files in this checkout. The preview skips the drum roll. Tap Jazz for music, again for bossa nova and again for silence. Try Your videos with local clips. **Geek Mode demo** uses sample results and never opens a mic.

## Sharing a phone

1. Tap **Using phone** and choose or add the person holding it. A handoff sets both labels to that name. Tap **Selected singer** to add another stage name. Up to 20 names stay on this browser. Pick unique nicknames the whole room can see.
2. Tap a name shortcut to change the selected singer while keeping the operator. Favorites, individual playback controls, Backstage invitations and votes follow that singer. Save edits before switching. Active uploads stay with the phone tab, even when the selected singer changes.
3. With multiple names, adding a song asks **Who’s singing this one?** Check the title and tap **Queue for** with the right name. This choice is for one song and leaves both labels alone. A filled host **Queue for singer** field overrides the picker. Clear that field to return to family choices.
4. Check **On stage** and **Up next** across phone pages. Tap the turn banner for Home. With Autoplay off, select the waiting singer and tap **Start**. If a different singer on this phone is up, Home offers **Switch to** with their name. Switching keeps the operator and waits for a separate Start tap. If someone changes the queue before Start reaches the player, check the updated turn and tap again when ready. Either joined partner of an accepted Backstage duet can start it. The host can start any song. Lock the shared TV remote if guests should only start their own turns.
5. In **Home → Backstage**, join individually or tap **Join all**. An envelope on a name means an invitation is waiting. Switch to that singer to accept or decline. **Home → What can I do now?** explains available actions during the show.

These labels are for coordination. Anyone using the browser can switch names and read invitations. Sign out of host mode before handing the phone to a guest. **Forget** removes the shortcut and leaves the roster, preserving songs, history and favorites. Use **Edit active singer** only to rename a singer.

Under **Settings → Queue**, Autoplay defaults to on. **Settings → Playback and audio → Delay before the next song (seconds)** accepts 0–99 seconds and defaults to 2. With Autoplay off, the next song waits for Start.

## Finding controls on a phone

**Remote** stays beside **Selected singer** while you browse, search or check the queue. Tap it for the full remote. Close it with the × to pick up where you left off. On Home the [main controls](#shared-tv-remote) are already visible when you have access.

Open **Home → What can I do now?** Search for a word like “duet”, “transition”, “Español”, “selfie” or “recap”. Tap a result to open that panel. This leaves all controls untouched. Use the search field’s clear button to restore the list. The guide follows the selected singer, current queue, active game, remote permissions and host sign-in. Hosts can search for a draft’s editing actions while the draft is open.

If your phone loses its connection, check the party Wi-Fi and tap **Retry now**. Only status checks repeat automatically. Check the queue or TV before trying a command again. Keep Home visible to receive invitations.

When adding a feature, include its current options in the phone guide and test the guest, host and locked states. Label new game types in `ClubGames.kinds`. The guide reads remote command labels, game actions and host desk buttons from the rendered controls. Add a guide entry for a new panel, including the permission checks and the destination to open. Tests live in `tests/js/club-features.test.js`.

## On the karaoke machine

1. Start this branch of PiKaraoke with the usual song directory and settings. With uv installed, run `uv run pikaraoke` from this folder with your normal arguments.
2. Open the usual `/splash` address. Family Stage now starts by default. Use `?party=0` to opt out on a particular TV. Set the server environment variable `PIKARAOKE_CLUB_NAME` to change the name on the TV and phones. Keep the overlay enabled. This replaces the central idle logo and session title until playback starts. The existing screensaver still takes over after its configured delay.
3. Use **Party selfies** on a phone for shared photos. Optionally press **P** in the TV tab to pick JPEG, PNG or WebP photos. On a Mac you can export a curated album to JPEG first. **Shift+P** clears the selection. Refreshing also clears it. Photos use temporary browser URLs and stay in the tab.
4. In Settings, uncheck **Disable the score screen after each song** to play the random draw with applause. Clear old custom phrases to use all 24 new defaults, or enter your own, one per line. The new score design applies to regular and party displays.

## What guests see

Cards change every ten seconds during idle time. The queue supplies the next singer's display name. When nobody is next, the TV alternates group games and song ideas. A selected photo gets every third turn. The TV samples up to eight titles about once per idle minute and when returning from longer playback. Newly indexed songs become eligible automatically. A refresh of the TV is unnecessary. Title selection is random, so a new addition may take several rounds to appear.

The public song ideas endpoint returns display titles from the same library guests can browse. Review filenames and queue nicknames before family nights. There is no automatic content filter. The TV only asks for a microphone for a singer’s optional [Geek Mode](#geek-mode) turn. It never opens the camera or connects automatically to a personal photo service. The optional AI drafting feature is described below. Scores are random and measure no aspect of anyone's voice. Reduced motion follows the TV browser's system preference.

## When the queue is empty

Leave the QR code visible to show **Scan to sing** and instructions for joining Wi-Fi, choosing a name and adding a song. The TV alternates three concert scenes with three mountain lake scenes and two floating island scenes. On devices without WebGL2 the lighter animated trio, disco ball and piano take over. Set the screensaver timeout to zero for continuous scenes. Use PiKaraoke’s background music preference and volume for sound. The TV remote offers Lounge jazz (Moonlift), Bossa nova (Palm Deck) and Shuffle music. The two new instrumental tracks were generated with Sound. Music plays while waiting with an empty queue or for a manual start. Automatic countdowns stay quiet.

## Party selfies

1. Set an admin password in PiKaraoke and sign in as host. Without one, everyone would have host rights, so uploads stay disabled.
2. On the phone app’s home page, expand **Party selfies** and select **Open uploads for 4 hours**. Guests see the panel within a few seconds. The empty-queue TV guide also invites guests to share.
3. Guests choose or take a photo using the phone’s image picker, preview it, then tap **Send for review**. Ask everyone in a picture before sharing. Only the host can review pending photos. Tap **Approve for TV** or **Remove**.
4. Approved photos join every third card, alternating with local photos if present. **Remove** takes a photo out of rotation on the next TV refresh (about five seconds). **Close and clear all** ends uploads and clears guest photos. Use **Shift+P** separately for local photos.

Use this on a trusted network. Anyone who can reach the server can fetch approved photos and submit to an open gallery. A phone or viewer could save a copy. The browser sends a resized JPEG to the karaoke server. The server checks and re-encodes it without metadata, and holds up to 32 photos in memory in one process. Restarting clears them. Uploads expire after four hours or when a change to the active karaoke session is detected. Close and clear at the end of the party.

## Backstage on the phone

Sign in as host with an admin password. From **Home → Backstage**, tap **Open Backstage** to share controls or **Open with remote locked** to keep control of playback and games. Guests set a singer name using **Join in**, then choose **Join the party**. Keep Home visible to stay on the roster. Shared phones also check in while browsing with multiple saved singers. A phone drops off after 90 seconds without a check-in. Backstage runs for up to four hours and resets when the active session changes or the server restarts. Use **Close Backstage** at the end. Guest photos have their own clearing control.

- **Nominate** suggests a song from the local library to another connected guest. **Ask for duet** puts both names on the invitation. Neither adds a song until the recipient taps **Accept & queue**. **Pass** dismisses it privately. An invite expires after five minutes or when someone drops off the roster. The normal queue limits apply. Duets use one combined performer name of up to 30 characters including the separator.
- **Start air guitar round** lets volunteers tap **I’ll perform**. Give each player a few seconds, then ask everyone to vote. One vote per joined singer, no self-votes. **Finish voting** names all tied favorites. The latest round supplies the Air Guitar Hero awards. A new round clears the previous winners and draft. This is a party game, and clearing cookies can reset a browser’s identity.

## Party readiness and Party Break

Sign in on the host phone using **Menu → Settings → Admin**. Open **Home → Party readiness**. It works before opening Backstage. **Check again** refreshes the status. The dashboard shows visible Club TV players on the server computer, the indexed song count, queue, active alerts, QR and sleep settings, Autoplay, saved Lucky Points setting, and Backstage access. The TV remote can temporarily override the saved Points setting. Recent connections count browsers that checked in within the last 45 seconds, including this browser. Several singers can share a phone. Check the separate Backstage roster count for joined singers.

Use **AUX sound check** to open the speaker test. The dashboard cannot hear your speakers or verify every song on a removable drive. Listen for applause at the machine, play a local song, and try each external mic over the song.

Tap **Start Party Break** to hold the queue immediately between songs. During a performance tap **Break after this song**. The current song and Lucky Points finish normally. Choose **Cancel Party Break** if plans change. Guests can keep adding songs and the usual queue rules apply. The break never removes or shuffles entries. Guests cannot start or skip a held song with the TV remote. The host can still edit the queue.

Use **Home → Family Game Night** while the queue is held. Tap **End game** when done, or leave the game paused for the next break. On the host phone, choose **Party readiness → Resume queue**. Autoplay starts a fresh countdown. With Autoplay off, the singer or host taps Start. The hold survives a phone refresh and closing Backstage. It lasts until the host resumes or the server restarts.

## Audience reactions

Open Backstage with either remote setting. During a song and its Lucky Points reveal, anyone on **Home** can tap Love, Clap, Fire, Rock, Star or UFO. The bilingual buttons work without a roster entry. Silent icons appear briefly along the sides of visible Club TVs with overlays enabled. Reduced motion shows still badges. Only the icon and current playback ID go to the displays. Reactions have no effect on scores or awards. There is no reaction history.

The host can **Pause audience reactions** or **Allow audience reactions** in **Party readiness**, independently of locking the TV remote. Closing Backstage stops cheers. Each browser gets one cheer per second, with up to twelve per second across the room. Extra taps are dropped.

## Family Game Night

Open **Home → Family Game Night** on a phone with TV remote access. Turn on **English + Español** for side-by-side clues and bilingual call and response. Leave **Challenge** off to start with picture matching, or switch it on for riddles, a bigger Critter Quest board and extra dance or acting challenges. Tap a game to start. End the game to change options or pick another game.

One phone can run the entire evening. Children can call out numbers, point or act out prompts. A parent taps on behalf of the team. Anyone on Home can answer picture clues while a game is running. Use **Backstage → Lock remote** to keep starting, passing, advancing and ending rounds with the host. No personal profiles, camera, microphone or AI credits are needed for the games.

| Game | How to play |
| --- | --- |
| Critter Quest · Busca el animal | Find the picture on the numbered board. The person holding the phone taps the team's answer. Try again without losing stars. |
| Picture Bingo · Bingo de dibujos | Find each clue on the shared card. Tap **Next clue** after a match. Three across, down or diagonally earn a star. |
| Freeze Dance · Estatuas | Follow the move standing or seated. The leader taps **Freeze now** to show the stop cue and mute any playing lobby music. Tap **We did it!** to give the team a star and restore the music. |
| Mystery Challenge · Reto sorpresa | Act out the prompt together. In bilingual mode the group can trade lines such as “Encore!” and “¡Otra!” Tap **We did it!** or **Pass**. |

Every five team stars brings fireworks when motion is enabled. Participation is voluntary. The game uses a shared score and never grades a child's performance. Stars carry across games until Backstage closes, the karaoke session changes, the server restarts or no game moves are made for an hour.

Games run with an empty queue or during Party Break. Playback, air guitar voting and awards take priority. Outside a break, adding a song pauses the game. Clear the awards show to resume the game. The TV pauses intermission videos for games and resumes from the bookmark afterward.

**En familia.** Abre **Family Game Night** y activa **English + Español**. Una sola persona puede manejar el teléfono. Los demás dicen el número del dibujo, señalan la respuesta o participan en el reto. Cada cinco estrellas hay fuegos artificiales. Si hay canciones en la cola, el anfitrión puede tocar **Party readiness → Start Party Break** para jugar sin perder los turnos.

### Wheel of Destiny · Ruleta del destino

Select **English + Español** if desired, then **Wheel of Destiny**. On any phone, open the wheel in **Family Game Night**, select your stage name and tap **Volunteer** to appear on the shared wheel. Ask permission before adding anyone on a shared phone. Switch **Selected singer** and repeat for each willing player. To withdraw, use the same phone and name, then tap **Withdraw**. The wheel accepts up to 20 unique names and clears them when the game ends. Backstage guests with a locked remote can still volunteer.

The leader can spin for a solo, a duet with two distinct volunteers, or a team challenge with no volunteers needed. All screens share the same result. The wheel offers an invitation. Anyone can pass. If the chosen singers want to perform, add a song normally or propose a duet through Backstage. Nothing gets queued automatically. Select **End game** to clear the wheel.

## Emcee and nightly awards

**Talking emcee** is off by default. Open **Home → Backstage → Talking emcee** on the signed-in host phone. Choose the club host, sports desk or space captain. Choose English, Spanish or alternating lines and set the volume. With an empty queue and no movie, game, vote or awards playing, select **Test on TV**. It plays a short sample without enabling speech for the night. Turn on **Speak introductions, published jokes and awards** and select **Apply settings**. Ask first before enabling stage names. Review your own edits for names too. **Mute now** stops the voice and keeps the text.

The TV browser supplies the voice. One visible TV speaks at a time and only voices the browser identifies as local are used. Check the reported languages on the host phone. If a voice is missing or blocked, text remains available. Enable audio on the TV and try the test again. Introductions play when Autoplay is off and the next singer is waiting for Start. Music quiets while the voice speaks. A song takes priority over speech. The emcee never records, watches or grades anyone.

1. Tap **Preview local script** for a ready-made running joke in your chosen style. **Suggest a song** offers a title from the local library, favoring songs people have finished. Check each line and tap **Publish lobby jokes**. Local drafts and TV speech need no OpenAI account.
2. For optional AI writing, see [Connect ChatGPT on your Mac](mac/README.md#optional-chatgpt-connection). **Draft with ChatGPT** uses the authorized plan. Alternatively, set `OPENAI_API_KEY` in the server environment before starting the app. **Draft with API credits** uses separate API billing and defaults to `gpt-5.4-mini`, configurable via `PIKARAOKE_EMCEE_MODEL`. Each request sends fixed writing directions, award types and counts. Names, library titles, photos and audio stay local. Both routes request `store: false` and share a one-minute cooldown. No automatic switch between the two. The host reviews the draft before anything is shown.
3. Finish the final song and any voting **before ending the karaoke session**. Preview a fresh script to include the latest results. Every completed performer gets a card, excluding system singers. Most prize titles are playful draws. A sole leader with multiple songs gets Encore Machine. Air Guitar Hero comes from the vote. The whole room takes the final bow.
4. Choose an approved selfie by number for each card with permission. Use the whole-room card for a group shot. Edit the final recap of completed songs and team stars or clear that field to omit it. There is no automatic face matching. Select **Air jokes & start awards**. An empty queue starts the show on each party TV. Cards run for ten seconds each and pause for playback. **Clear awards** removes the running order, including from newly opened screens. Remove a selfie through **Party selfies** to withdraw it from all cards.

For a silent demonstration without a server, open the local preview and click **Nightly awards**.

## Shared TV remote

On **Home**, the remote sits below the current song. The host can use it before opening Backstage. Without an admin password, everyone has host access. On a password-protected system the host chooses **Backstage → Open Backstage** to share controls, or **Open with remote locked** to lead. **Share remote** and **Lock remote** switch modes during the party. Closing Backstage also ends sharing.

Open **Remote → TV graphics** or **All controls → TV graphics**. Pick a scene and tap **Preview** while the lobby is clear. You can try any of the eight worlds, Club Orbit or a silent Lucky Points sample. The renderer buttons set the shared preference. **Auto** remembers the TV’s pick for each scene. With no saved pick, it starts with cherry3d GL for the eight worlds and Lucky Points or ThreeBlood for Club Orbit. If cherry3d fails, the original Three.js stage takes over. Club Orbit keeps its ThreeBlood option. GL means WebGL2. GPU means WebGPU.

The signed-in host can open **TV benchmark** and tap **Benchmark all scenes**. Leave the TV visible and feel free to close the phone remote. Finishing switches to Auto. Tap any entry under **Auto picks** to check its measurements. **Run on TV** updates one scene. The TV computer keeps the picks and results across restarts. **Stop** keeps the previous picks. A queued singer takes priority unless Party Break is on. [Graphics setup and results](docs/graphics.md)

| TV state | Main controls |
| --- | --- |
| Empty queue or a break between songs | **Next scene**, **Music on / off**, **Fireworks** |
| Waiting with Autoplay off | Check the singer and title, then tap **Start**. **Skip** drops this turn after confirmation. |
| Loading or starting automatically | Wait for the song to begin. Playback controls activate once it starts. |
| Singing | **Restart**, **Pause** or **Resume**, **Skip**. With Autoplay off, Restart returns to the waiting state. |

The volume buttons change the player in 10% steps. Check the percentage between them. A host can make smaller changes under **Audio settings → Fine volume** while a song is playing. For a locked guest the shared panel disappears. The active singer still has controls for their own turn on Home.

Tap **All controls** or **Remote** beside the singer to adjust key, toggle Lucky Points, wake the TV, show a photo, change music or switch scenes. Video controls appear when video sharing is enabled. Choose **Nature only** or **All scenes**. Songs and awards take priority over lobby effects. Use Settings for lasting changes. On a TV that blocks autoplay, click the player once.

If another phone changes the turn before a command arrives, check the new singer and title before tapping again. After reconnecting, the app refreshes status without repeating a command.

### Star transitions

Choose **Remote → Star transitions**. Set Off, 0.75 s, 1.5 s (default) or 2 s. Try **Preview transition** on an idle party TV with motion enabled. The gold star, microphones and Chuck & Deborah’s crest appear on handoffs between songs, Lucky Points, games, awards and video turns. Close handoffs share one animation. It stops early as soon as playback starts. The control changes no playback delay. The selection follows all TVs until server restart. The local preview has a speed menu and **Star transition** button.

## Optional synced album on a Mac

1. Make an empty, dedicated folder for this event in Google Drive. Invite contributors to that folder. Sign in to [Drive for desktop](https://support.google.com/drive/answer/13401938) on the karaoke Mac and keep the folder available offline. Other sync clients work if they expose ordinary files. Keep personal libraries separate.
2. Set the karaoke server environment variable `PIKARAOKE_PARTY_ALBUM` to that folder’s absolute path before starting PiKaraoke. Without that setting the folder is `~/Pictures/PiKaraoke Party`. The app does not collect cloud passwords or connect directly to Google Photos or Amazon Photos.
3. On a host phone, open **Party selfies → Open uploads for 4 hours → Watch synced album**. New JPEG, PNG and WebP files enter the same private review queue as phone uploads. Approve the ones you want. The watcher checks the top level every 12 seconds and imports up to four at a time, with a total gallery limit of 32. Files over 16 MiB or 25 megapixels and symbolic links are skipped. Export HEIC as JPEG first.
4. **Pause album imports** stops the watcher. **Close and clear all** also clears party copies. Removing an original in the cloud does not withdraw the party copy. Remove it from Party selfies too. The app never deletes originals. Use a new folder each night to avoid reimporting previous events.

## Seasonal decorations

On a phone open **Remote → Seasonal decorations**. Tap **Christmas** to decorate every party TV. Tap **Off** to restore the regular scenes. The check mark shows the current choice. Anyone with the shared remote can switch it. Use **Backstage → Lock remote** to keep control with the host.

The server starts with decorations off. The selection survives a TV refresh and closing Backstage, and resets when the server restarts. There is no automatic calendar schedule. Each change leaves the current song, queue, video position, music and awards running order alone.

- The concert robots don Santa hats. Look for the ornament planet, vinyl wreath, star lights and gift boxes during Lucky Points.
- All three lake scenes get gently falling snow, lighted firs and a pair of festive ducks.
- Both floating island scenes get strings of lights and presents carried by balloons. Sky theater adds bows at the screen corners. Full-screen films stay clear.
- Selfies, awards and reduced-motion screens get static hanging ornaments. Try **Christmas** and **Next scene** in the local preview.

### Plan for future holidays

Christmas is the first optional theme. For each new scene, include attachment points for decorations when building the scenery, then check the original view and every supported theme before release. Keep holiday visuals independent of the songbook, guest profiles, games, emcee and scores.

To add another holiday, register its ID and label in `SEASONS` in `pikaraoke/routes/party.py`. The phone builds its choices from that list. Register the matching module in `graphics/seasons.js`. Its concert, valley and skyway functions use `attach(parent)` for removable props and return a frame callback. Draw only inside these groups or override colors and poses that the base scene resets every frame. Add a static fallback in `score.css`, expose the new option in the standalone preview, and rebuild with `npm run build:stage`. Check the TV guide, singer cues, video, scores and reduced motion with each new theme.

## Karaoke machine and external microphones

For a one-cable audio setup, connect Mac headphone out to **AUX IN** on the machine and use the machine for mic volume and echo. On a signed-in host phone choose **Home → Backstage → AUX sound check** to play two seconds of applause on the idle Mac player. This never opens the microphone. Listen for applause, then test each mic during a song. See the [Mac setup guide](mac/README.md#separate-karaoke-machine-over-aux) for cable options and troubleshooting.

## Geek Mode

**Off by default.** The host offers it for the current Backstage session. Each solo singer chooses separately for each song. Lucky Points always come from the same random draw. Neither the points nor the emcee use the estimates.

1. Choose the singing microphone as the Mac browser’s default input. A direct USB mic or an isolated vocal input works best. Use the Club’s local TV window on the Mac. In a separate browser use [the local player](http://127.0.0.1:5555/splash) and keep it visible. Use one TV window for this feature.
2. Sign in as host on the phone and open **Home → Backstage → Open Backstage** or **Open with remote locked**. Tap **Offer Geek Mode**. This makes the choice available without opening the mic.
3. Queue a solo. On the same phone and browser select the singer who is on stage. When the song plays, open **Home → Geek Mode** or search for “Geek” in **What can I do now?** Pick English or Español. Ask the singer and anyone near the mic before starting. On a shared phone, confirm with the named singer.
4. Leave the TV box unchecked for phone-only results. To share the three highlights and badge, check **Also show my highlights on TV with Lucky Points**. Tap **Start for** with the singer’s name. Approve the Mac browser and system microphone prompt if asked. Keep Home visible and the screen awake.
5. Check the mic indicator on the TV. Pause releases the mic until the song resumes. **Stop & discard**, clicking the indicator, switching singers, leaving Home, locking the phone, losing contact, skipping or restarting cancels analysis. If the phone silently loses contact, the TV stops after about six seconds. A host can turn Geek Mode off for everyone.
6. When the song ends, tap **Reveal for** on the phone to see private results. A shared phone has no individual PINs. Anyone holding it can tap Reveal. Tap **Clear** before handing it over. Results disappear after 90 seconds or sooner when another song starts or you leave. With Lucky Points off, only the phone gets results. Accepted duets, automatic random songs and requests without an originating phone are excluded.

### What the numbers mean

The TV estimates the pitch of steady sounds in short windows and counts holds of about a quarter second or more. With less than 1.2 seconds of steady tones it skips the badge. A band, another singer or a nearby speaker can change the estimates. No reference melody is used, so this cannot judge tuning, lyrics, singing quality or a person’s full vocal range.

| On the phone | How to read it |
| --- | --- |
| Note range | Lowest to highest stable note detected during this turn |
| Longest hold | Longest stretch near a single pitch |
| Signature note | Note with the most total steady time, including repeats |
| Different notes | Number of distinct stable pitches rounded to semitones |
| Steady tones | Combined time in steady holds |
| Semitone span | Distance between low and high notes. Twelve is one octave |

The first three can appear with the fireworks. Badges include **Octave explorer** for a span of at least twelve semitones and **Note collector** for eight or more distinct notes. The card shows one badge per turn.

**Privacy.** The TV browser analyzes live sound on the Mac. The app saves no recording, transcript or sequence of notes. It relays six final numbers through the local karaoke server to the requesting phone tab. It keeps no result history and sends nothing to AI. Use your trusted Wi-Fi. The indicators show when the mic is active even if results are private. This feature uses the default browser input independently of PiKaraoke’s optional microphone passthrough.

## Visuals and surprises

Lucky Points are random. The five tiers begin at 0, 30, 60, 80 and 95. Higher scores bring faster dancing, more confetti and denser firework volleys. Reduced motion turns off the 3D and fireworks. Keep an eye on the tree line when the party is quiet.

<details><summary>Host secret</summary>

Tap the little star under the phone remote three times quickly during an empty queue. In the standalone preview press the question mark key. A different visitor takes a turn each time. WebGL2 and motion must be enabled.

</details>

Developers can run `npm ci` and `npm run build:stage` to rebuild the offline bundle from `graphics/`. The display never downloads models or scripts from a CDN.

## Intermission videos

1. Set a host password, sign in and open **Home → Intermission videos**. Use **Add videos** for MP4, M4V or WebM files up to 2 GiB each. H.264 MP4 is the safest choice across phones and TVs. For Google Drive, choose **Drive link**, paste a single file link and tap **Download for review**. See [restricted links](mac/README.md#restricted-google-drive-links) for private files. Large videos can also be copied to **Karaoke Club Videos** in your Mac home folder, separate from the karaoke library.
2. Choose **Refresh** to see files from other phones. **Preview** plays privately. **Approve** adds a section to your draft. **Set aside** hides an unused file without deleting it. Open **Set aside → Restore** to bring it back. Try **Club Orbit** for an eight-second trip through a colorful nebula. A new video stays private until a signed-in host includes it in a saved, enabled rotation. Saving can make the entire file available on the karaoke network, including audio and material outside your selected segment. Use only videos you have permission to share.
3. Choose a start, stop and time per turn in seconds, minutes:seconds or hours:minutes:seconds. Leave Start blank to begin at zero, Stop blank for the end of the video, and Per turn blank to keep playing until the section ends. Select **Full screen** to show the whole frame without captions or QR while the queue is empty. Otherwise the TV crops and dims the video behind the normal cards and selfies. Next-singer prompts take priority.
4. Choose **Sky theater** for a floating screen, full screen for an unobstructed view, or neither for a background. Set the gap to zero with multiple sections to see the club crest sweep between turns while idle. Add more sections, order them with Earlier and Later, and set the time for normal scenes between turns (zero for continuous videos). Check **Play videos between songs** and tap **Save rotation**. Allow about five seconds for the TV to update. Keep the overlay enabled. Set the screensaver timeout to zero for uninterrupted lobby playback.
5. Use **Remote → Intermission video** to skip to the next video, pause/resume the rotation or switch the current turn between full screen and background. Guests get these controls when the host shares the remote. To stop sharing, uncheck **Play videos between songs** and save.

### Guest video uploads

The host opens video uploads separately from **Party selfies**. The switch starts off. It works without Backstage and with the remote locked.

1. Sign in on the host phone. Choose **Home → Intermission videos → Open guest uploads for 4 hours**. Anyone who can reach the server can submit during this window. Use a trusted network.
2. On a guest phone, choose **Home → Share a video → Choose videos**. Check the filenames and sizes, then tap **Send for review**. No sign-in or singer name is needed. Ask everyone in the video first. Each video batch sends one file at a time. Keep the tab open and the phone awake. You can browse songs or use Remote while files upload.
3. Tap the progress bar on any Club page or in **Remote** for file names, bytes, percentages, receipts, Cancel and Retry. At 100% the Mac still has to prepare the silent copy. Wait for **In review** and the six-character receipt. Give that code to the host to identify your clip. Guests cannot browse pending videos or other phones’ progress.
4. The host sees incoming transfers in **Party readiness** and **Intermission videos**. New submissions appear automatically above the other videos without overwriting section edits. Tap **Preview** to watch privately. Choose **Delete** to permanently discard a pending copy, or **Approve** to add it to the draft. Select **Play videos between songs** and **Save rotation** to share it.
5. **Close guest uploads** stops new and unfinished submissions. The window also closes after four hours, a session change or a server restart. Completed submissions stay on the Mac in the video folder’s hidden `.guest-review` directory until approved and saved or deleted. Saving moves approved copies into the regular video folder. Remove all sections and save to take a shared video off the network.

The Mac receives the original file temporarily. It uses FFprobe and FFmpeg to keep only the main video stream, discard audio and standard metadata and assign a random filename. An enabled rotation makes the **entire silent copy** accessible to the network. The start and stop controls only affect TV playback. Keep the folder separate from your song library and cloud sync. Files added through the signed-in host uploader or Drive still retain their original audio.

Guest submissions support H.264 and HEVC in MP4, M4V and MOV, and VP8 or VP9 in WebM. HEVC playback depends on the phone and TV browser. Use H.264 MP4 for the widest compatibility. Each file can be up to 2 GiB. The guest inbox has space for 24 pending videos or 4 GiB, including space reserved for incoming copies. Leave room on disk for both the temporary original and the silent copy.

### If a phone upload stops

Stay in the same tab and keep the phone awake until the server confirms the save. The upload bar follows you through the songbook, queue and remote. Refreshing the page, closing the tab, locking the screen or switching apps can interrupt transfers. The browser keeps the files in memory for retry until you leave. Each video batch sends one file at a time. Up to three phones can upload together across hosts and guests. A fourth must retry after a slot opens. The app reserves room for the remaining data and leaves 512 MiB free. A Drive download uses the transfer slots exclusively.

One failed file does not stop the batch. **Retry** resends just that file. **Clear** drops the failed row. **Cancel upload** stops the active file and pauses the remaining selections for individual retry. Completed videos stay in review. If the connection dropped just before the save finished, use **Refresh** to check for a completed copy before retrying. Save any draft edits first. If Wi-Fi is busy, copy long videos to the Mac folder directly. For the signed-in host uploader, export iPhone MOV videos as H.264 MP4 first. Guests can send MOV directly. If a guest loses the connection near the end, check with the host before retrying.

### Drive imports

The server downloads one video at a time and checks it with FFprobe. You can leave the phone page and reopen it to check progress. Keep the Mac awake and the app running. Even when the TV rotation is already on, a completed import waits for private review. Select **Approve**, set the section times and tap **Save rotation** to share.

Use an individual video link from Drive’s **Copy link** action. Imports support H.264 MP4 and VP8/VP9 WebM up to 8 GiB each, with a two-hour timeout. The Mac needs space for the file plus 512 MiB. The app saves a local copy. Editing or revoking a Drive link later does not change that copy. To withdraw a clip, remove all of its sections, save, then delete the local file on the Mac if desired. With a custom `PIKARAOKE_VIDEOS` directory, downloads go there and may sync to other devices. Use a trusted network, since the phone sends the link to the karaoke server.

### Example for a 22-minute family film

For a continuous loop use one section with all three times blank and zero scene time. To mix it with the show, try a 45-second turn and 15 seconds of regular scenes. If a song starts 12 seconds in, those 12 seconds count toward the turn. After the song and scoring, the film resumes with 33 seconds left in that turn. To skip certain parts, add the same file twice, for example 0:30–4:10 and 12:00–18:45. Each distinct range has its own bookmark and loops back to its start after reaching its end.

The TV browser stores progress locally for each file and range. Use the same browser profile and address. Clearing browser storage or replacing a file resets its bookmark. The Mac launcher keeps the Club TV browser profile across updates. A different TV has independent timing. Videos are muted and do not change background music.

**Privacy** — Anyone who can reach the karaoke server can retrieve the entire enabled file, including audio and footage outside the chosen ranges. Trim private material out of the source file before sharing. Removing a section leaves the original file on disk. Video sharing persists across restarts until disabled. Use only a trusted network.

## Rehearsal checklist and future ideas

The [Blood evaluation plan](docs/blood-plan.md) covers the search benchmark and criteria for a safe trial with a growing song library.

1. **Family Game Night** is the first priority for ages 7–16. Four cooperative games and Wheel of Destiny are ready for rehearsal. Future ideas include spotting visitors inside the 3D landscape and optional in-app secret missions.
2. **Talking emcee** is ready for a Mac rehearsal. Verify the installed voices, permission to say names and the optional OpenAI connection before the party.
3. **Geek Mode** is ready for a Mac rehearsal. Test the chosen input with a solo before the party, including a pause and a private result.
