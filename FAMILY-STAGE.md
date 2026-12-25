# Family Stage

Open [party-preview.html](party-preview.html) locally for a silent demo with sample names and titles. It uses the files in this checkout. The preview skips the drum roll.

## On the karaoke machine

1. Start this branch of PiKaraoke with the usual song directory and settings. With uv installed, run `uv run pikaraoke` from this folder with your normal arguments.
2. On the TV browser, add `?party=1` to the usual `/splash` address (or append `&party=1` if it already has options). Keep the overlay enabled. This replaces the central idle logo and session title until playback starts. The existing screensaver still takes over after its configured delay.
3. Press **P** in the TV tab to pick JPEG, PNG or WebP photos. On a Mac you can export a curated album to JPEG first. **Shift+P** clears the selection. Refreshing also clears it. Photos use temporary browser URLs and stay in the tab.
4. In Settings, uncheck **Disable the score screen after each song** to play the random draw with applause. Clear old custom phrases to use all 24 new defaults, or enter your own, one per line. The new score design applies to regular and party displays.

## What guests see

Cards change every ten seconds during idle time. The queue supplies the next singer's display name. When nobody is next, the TV alternates group games and song ideas. A selected photo gets every third turn. The TV samples up to eight titles about once per idle minute and when returning from longer playback. Newly indexed songs become eligible automatically. A refresh of the TV is unnecessary. Title selection is random, so a new addition may take several rounds to appear.

The public song ideas endpoint returns display titles from the same library guests can browse. Review filenames and queue nicknames before family nights. There is no automatic content filter. The display uses no microphone, camera, external AI, or personal photo service. Scores are random and measure no aspect of anyone's voice. Reduced motion follows the TV browser's system preference.
