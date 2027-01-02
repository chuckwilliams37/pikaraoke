# TV graphics and scene benchmarks

[Alpha 1.2 preview](alpha.md) · [Install the branch ZIP](README.md) · [Shared remote](../FAMILY-STAGE.md#shared-tv-remote) · [ThreeBlood build](../graphics/threeblood/README.md) · [cherry3d build](../graphics/cherry3d/README.md)

Use a phone to preview a world or compare renderers. The TV computer does the drawing. There is no API key, compiler or extra app to install.

## Try a scene

1. Open [the local TV](http://127.0.0.1:5555/splash) on the karaoke computer at the configured port. Leave just one TV tab visible. WebGPU needs a secure browser context. Loopback works even when phones join by the regular Wi-Fi address.
2. Open **Remote → TV graphics** beside the selected singer, **Home → All controls**, or **What can I do now?** Anyone with remote access can use the scene picker and renderer buttons.
3. Choose a scene and tap **Preview** during an idle intermission. The regular rotation resumes after about ten seconds. **Lucky Points** previews a silent sample of 96 with fireworks. It never submits a score, accesses the microphone or advances the queue.
4. Tap a renderer to change the shared TV preference and preview the selected scene. The highlighted button shows the preference for that scene. **On TV** and the renderer label tell you what is actually playing. Tap the mode again to retry after a fallback.

| Selection | Club Orbit | Eight worlds and Lucky Points |
| --- | --- | --- |
| Auto | Saved pick or ThreeBlood WebGPU, with Three.js GL backup | Saved pick or cherry3d GL, with Three.js GL backup |
| Three.js GL | Three.js WebGL2 | Original Three.js WebGL2 stage |
| cherry3d GL | cherry3d WebGL2 → Three.js GL | cherry3d WebGL2 → Three.js GL |
| cherry3d GPU | cherry3d WebGPU → cherry3d GL → Three.js GL | cherry3d WebGPU → cherry3d GL → Three.js GL |
| ThreeBlood | ThreeBlood WebGPU → Three.js GL, more frequent Orbit in the mixed rotation | Original Three.js stage |
| Three.js GPU | Three.js WebGPU → Three.js GL | Original Three.js stage |

The last two buttons appear when you select Orbit. A mode applies across the rotation, even after you close the remote. The scene picker only changes what you preview or test. Sky theater with a real film and the original surprise visitor command retain their Three.js rigs. The silent Orbit video in the playlist is independent.

![Lucky Points with the cherry3d dancers and fireworks during a simulated score reveal](images/club/cherry-lucky.png)

## Compare from the host phone

1. Sign in through **Menu → Settings → Admin**. On the host phone open **Remote → TV graphics → TV benchmark** while the TV is idle.
2. Start with **720p**, the usual live 3D resolution on a large screen. **360p** and **1080p** are also available.
3. Tap **Benchmark all scenes** and keep the TV tab visible for a few minutes. The phone and TV show the current scene. Close the remote or browse songs as you like. Automatic intermission videos wait for the test to end.
4. After a successful run, the TV switches to **Auto**. Open **Auto picks** and tap a scene for its results. A star marks the renderer and resolution used for that pick. The live renderer may change if a device fails.
5. To tune just one scene, select it and tap **Run on TV**. This updates only that scene’s Auto pick and leaves any manual mode active. Tap **Auto** to resume automatic choices.

**Stop** restores the stage. An incoming song, game, photo or award ceremony can interrupt testing. A stopped or interrupted run leaves all previous picks intact. Use **Party Break** if a waiting singer should stay in the queue during the test.

| Scene picker | Test content |
| --- | --- |
| Saturn Stage, Vinyl Disco, Gold Star | Dancing robots, stage lights, animated centerpiece |
| Morning Lake, Sunset Lake, Aurora Lake | Mountains, water, birds, ducks and forest in three lighting conditions |
| Sunrise Islands, Moonlit Islands | Floating islands, balloons, waterfalls and flying rays |
| Lucky Points | High-tier celebration, dancers, confetti and fireworks with identical sample points |
| Club Orbit | Planet, nebula, stars and rings, plus the two Orbit-only renderers |

Each scene gets three passes per supported renderer, with a rotating order. Nine scenes check nine passes each. Orbit checks fifteen. The total of 96 includes skipped passes on unsupported renderers.

## How Auto makes its picks

Auto uses the most recent valid test for each scene at the resolution you chose. It excludes incomplete measurements and software WebGPU adapters. Within 3% of the highest FPS, it prefers the lowest p95 frame interval. If those intervals are within 1.5 ms, faster startup wins. Scenes without eligible results keep their previous picks or the defaults. Manual renderer buttons override Auto for the current session without erasing results.

The TV computer stores the picks and up to 30 sets of timings locally in the Club profile’s `graphics.json`. Only signed-in hosts can see the timings. The app starts in Auto after a restart. The installer carries the file forward during upgrades. Run the test again after changing computers, browsers or graphics hardware. If the remote reports a save error, the current picks work for this session. Check that the Club profile folder is writable and repeat the test.

<p align="center">
  <img src="images/club/benchmark-all.png" width="285" alt="Host phone tracking progress through ten scenes with a Stop button">
  <img src="images/club/orbit-remote.png" width="285" alt="Auto pick and saved renderer results on the phone">
</p>

## Reading the results

- **FPS** measures completed frames per second. Higher is smoother, up to the display's refresh limit.
- **p95** is the interval that 95 percent of frames meet or beat. Lower means fewer noticeable pauses.
- **Start** measures time to the first completed frame, including scene loading. Lower is better.
- A **dash** means the renderer was unavailable or failed to finish all three valid passes. A fallback adapter warning means the browser may be using software for WebGPU.

Use the same TV, resolution and seasonal setting. Each pass starts a new rendering frame, skips six warmup frames and times 36 intervals. The test waits for submitted WebGPU work or polls a WebGL2 fence. It rejects unexpected backend changes, blank canvases and incorrectly sized output. The phone shows medians for each metric. Browser scheduling, screen refresh and caching all affect results. The ports have different meshes, shaders and effects, so compare the whole scene as it appears on your TV. The live stage targets 30 FPS and can lower resolution. The benchmark resolution only affects tests.

## If the test is unavailable

- Use a local TV on the host computer. A TV opened by IP can show a scene, but only a local TV can submit measurements. After reloading, allow up to 12 seconds for the previous TV to disappear.
- Wait for an idle stage. Use **Party Break** to hold the queue and pause intermission videos. Reduced motion disables animation previews and tests.
- If a renderer loses its device, stalls, produces blank frames or stays slow, the live stage tries the next option. The original stage can also fall back to a lighter canvas. If the TV disconnects or moves to the background, bring it back and start another run.

The warmup check samples the rendered scenery locally. The server receives scene and renderer IDs, aggregate timings, resolution, test progress and fallback flags. No pixels, adapter names, singer details or recordings are sent.
