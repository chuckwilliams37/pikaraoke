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
| Auto | ThreeBlood WebGPU → Three.js GL | cherry3d GL → Three.js GL |
| Three.js GL | Three.js WebGL2 | Original Three.js WebGL2 stage |
| cherry3d GL | cherry3d WebGL2 → Three.js GL | cherry3d WebGL2 → Three.js GL |
| cherry3d GPU | cherry3d WebGPU → cherry3d GL → Three.js GL | cherry3d WebGPU → cherry3d GL → Three.js GL |
| ThreeBlood | Same as Auto, more frequent Orbit in the mixed rotation | Original Three.js stage |
| Three.js GPU | Three.js WebGPU → Three.js GL | Original Three.js stage |

The last two buttons appear when you select Orbit. A mode applies across the rotation, even after you close the remote. The scene picker only changes what you preview or test. Sky theater with a real film and the original surprise visitor command retain their Three.js rigs. The silent Orbit video in the playlist is independent.

![Lucky Points with the cherry3d dancers and fireworks during a simulated score reveal](images/club/cherry-lucky.png)

## Compare from the host phone

Sign in through **Menu → Settings → Admin** with an admin password. In **TV graphics**, choose the scene, expand **TV benchmark**, choose **360p**, **720p** or **1080p**, and tap **Run on TV**. You can close the remote, browse songs and come back. **Stop** restores the stage. A singer, game, photo, video or award ceremony can interrupt a test.

| Scene picker | Test content |
| --- | --- |
| Saturn Stage, Vinyl Disco, Gold Star | Dancing robots, stage lights, animated centerpiece |
| Morning Lake, Sunset Lake, Aurora Lake | Mountains, water, birds, ducks and forest in three lighting conditions |
| Sunrise Islands, Moonlit Islands | Floating islands, balloons, waterfalls and flying rays |
| Lucky Points | High-tier celebration, dancers, confetti and fireworks with identical sample points |
| Club Orbit | Planet, nebula, stars and rings, plus the two Orbit-only renderers |

Each scene gets three passes per supported renderer, with a rotating order. The nine new comparisons check nine passes each. Orbit checks fifteen. The last complete result for each scene and resolution is available to signed-in hosts until the server restarts. Select the same pair to read it again. A stopped or failed run leaves the previous result intact. Tests keep the live preference unchanged.

<p align="center"><img src="images/club/orbit-remote.png" width="330" alt="Phone remote with scene selector and three renderer results"></p>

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

The warmup check samples the rendered scenery locally. Only scene and engine IDs, aggregate timings, resolution, status and a fallback flag go to the server. No pixels, adapter names, singer details or recordings are sent.
