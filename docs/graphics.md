# Club Orbit on the TV

[Alpha 1.2 preview](alpha.md) · [Install the branch ZIP](README.md) · [Shared remote](../FAMILY-STAGE.md#shared-tv-remote) · [ThreeBlood build](../graphics/threeblood/README.md) · [cherry3d build and measurements](../graphics/cherry3d/README.md)

The TV computer renders the scene and runs the test. Any phone with remote access can choose a renderer. Only a signed-in host with an admin password can start or stop tests and see measurements. Graphics preferences and the last test live in memory until the next server restart. There is no API key, compiler or extra app to install.

## Try it from your phone

1. Start the Club and keep one TV tab visible on the host computer. Use [the local TV](http://127.0.0.1:5555/splash) at the configured port. WebGPU needs a secure browser context. Loopback works even when phones join by the regular Wi-Fi address.
2. On your phone, sign in via **Menu → Settings → Admin**. Open **Remote** beside the selected singer, or **Home → All controls**. Look for **Club Orbit**. You can also use **What can I do now?** on Home.
3. Tap a mode to preview it during an idle intermission. The highlighted button is your preference. The label at the top shows what the TV is actually running. **Stage** means one of the original worlds is on screen.
4. Expand **TV benchmark**. Start at **360p**, then try **720p** or **1080p**. Tap **Run on TV**. Leave the TV tab visible. You can close the remote, browse on your phone and come back to the results. **Stop** restores the regular stage.
5. After comparing results at the same resolution, tap the mode you want to keep. Tests leave the current preference alone. Tap a mode again to retry after a graphics problem.

| Selection | What the TV tries for Club Orbit |
| --- | --- |
| Auto | ThreeBlood on WebGPU, then Three.js on WebGL2 |
| ThreeBlood | The same fallback, with Orbit appearing every other world in the mixed rotation |
| Three.js GL | Three.js on WebGL2, skipping WebGPU |
| Three.js GPU | Three.js on WebGPU, then Three.js on WebGL2 |
| cherry3d GL | cherry3d on WebGL2, then Three.js on WebGL2 |
| cherry3d GPU | cherry3d on WebGPU, then cherry3d on WebGL2, then Three.js on WebGL2 |

Only the live **Club Orbit** scene switches engines in this preview. Choose the mixed scene rotation to see it regularly. The other eight worlds, the seasonal stage, video theater and Lucky Points keep their existing renderer. The silent Orbit video in the host’s playlist is independent of this setting.

<p align="center"><img src="images/club/orbit-remote.png" width="330" alt="Phone showing the selected renderer and a completed five-way TV benchmark"></p>

## Reading the results

**FPS** is the number of completed frames per second. Higher is smoother. **p95** is the frame interval that 95 percent of samples meet or beat. Lower times mean fewer noticeable pauses. **Start** is time to the first completed frame, including scene loading. A dash means that backend was unavailable or did not complete all three passes. A fallback adapter warning means the browser may be using software for WebGPU. Compare on the computer and screen you will use for karaoke.

Compare **cherry3d GL** with **Three.js GL** first. If the browser has hardware WebGPU, compare the two **GPU** buttons with **ThreeBlood**. Live previews can switch APIs automatically. Tests skip unavailable modes and reject a silent switch to WebGL2 so fallback frames never count toward a WebGPU score.

Each engine draws the same design at the selected size, including 5,000 stars, a nebula, the planet, 14 rings and bloom. Each pass uses a fresh frame and rendering device. The test rotates the order, skips six warmup frames and times 36 intervals per pass. It waits for submitted WebGPU work or polls a WebGL2 fence. The phone shows the median of three passes per metric. Timings include browser scheduling, display refresh and cache effects. The five modes use different shaders and geometry. For example, cherry3d uses instanced points for the stars and a lower subdivision count for the planet. These results measure the complete Club Orbit implementations. A faster score here may not carry over to other scenes.

The live animation targets 30 FPS and reduces resolution on slow displays. Benchmark resolution only affects the test.

## If the test is unavailable

- Leave one local TV visible. A remote TV opened by IP can show a scene, but the server only accepts measurements from a locally registered TV. Avoid duplicate player tabs. After a reload, allow up to 12 seconds for the previous TV to disappear.
- Wait for the song, game, awards, photo or intermission video to finish. Pause the video rotation if needed. Use **Party Break** to hold an existing queue. A new singer or playback interrupts the test. Reduced motion disables live Orbit and benchmarking.
- If WebGPU fails to initialize, loses its device, stalls or stays slow, Orbit tries WebGL2. If Orbit also fails on WebGL2, the TV resumes the classic stage. The classic stage can use a lighter canvas while WebGL recovers. The QR panel and phone controls stay available.
- If the TV loses its connection or goes into the background, bring it back and start a new run. Check the graphics acceleration setting in the TV browser. You can keep **Three.js GL** selected when WebGPU is unreliable.

The host receives aggregate timings, the test resolution, status and a fallback adapter flag. Browser adapter names, singer details, microphones and camera feeds are not part of the benchmark.
