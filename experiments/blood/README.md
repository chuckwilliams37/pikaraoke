# Blood performance trial for Karaoke Club

This is a separate benchmark of [the Club release at bd1eff1](https://github.com/chuckwilliams37/pikaraoke/tree/bd1eff18e9ea57e47d60ba9e90b7097e46dce229). The installed app, Mac updater, TV bundle and song database stay unchanged. The experiment uses generated names, disposable bytes, silent test video and the Club's own concert scene. It needs no party credentials, API keys or media directory.

[Measured results](RESULTS.md) · [Original acceptance criteria](../../docs/blood-plan.md)

## Repeat on a Mac or Linux development machine

Use a separate checkout, outside the running karaoke installation. Check [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) and its [target requirements](https://github.com/anomalyco/blood/blob/v0.0.30/docs/targets.md) first. The Mac trial targets Apple Silicon on macOS 15 or newer. Use the compiler's required Clang toolchain, FFmpeg and ffprobe with libx264, and uv with Python 3.12. The script checks for the pinned compiler on PATH. It does not install it.

```sh
git clone --single-branch --branch experiment/blood-karaoke https://github.com/chuckwilliams37/pikaraoke.git club-blood-lab
cd club-blood-lab
uv sync --frozen --python 3.12
./experiments/blood/run.sh
```

That runs native tests, search, memory, the phone endpoint, local storage and CPU video. It prints a fresh temporary output directory with the measurements in JSON. The default run needs no GPU. Avoid other heavy work while measuring.

To compare hardware video encoding, select a GPU supported by your local FFmpeg build. Setting `LONG_CLIP=1` adds a 60-second test after the 10-second test. Every mode runs six times including warm-up, so allow several minutes. On Mac use the following command with the h264_videotoolbox encoder available. The Apple path uses software decoding and scaling. It still needs a real Mac test.

```sh
GPU=apple LONG_CLIP=1 ./experiments/blood/run.sh
```

The corresponding Linux setting is `GPU=nvidia`. It requires NVENC, CUDA decode and the scale_cuda filter. Unsupported modes fail visibly.

### Include the browser and save an MP4

This optional step also needs wasm-ld, Node 24, and a Chromium browser with WebGL 2 and H.264 playback. Use a temporary directory for the Puppeteer driver. The browser opens a fresh headless profile and a local test page. Replace the executable path as appropriate.

```sh
npm ci --no-audit --no-fund
driver="$(mktemp -d)"
npm install --prefix "$driver" --no-audit --no-fund puppeteer-core@26.3.0
export NODE_PATH="$driver/node_modules"
export CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
GPU=apple ./experiments/blood/run.sh
```

Check the reported renderer for software fallback. Headless rendering and a physical television can have different pacing. The MP4 is a five-second silent background with the original characters and effects. The player UI, titles and scores are separate overlays in the app.

## What is being tested

- [Native index](native/index.blood) and [Python comparison](library.py). A long-lived Blood process stores ordered rows and a 64-bit character mask. False positives from mask collisions get a full substring check. The Python host owns Unicode folding, pinyin sorting, paths, folder IDs and the ordered insertion position. Snapshot, insert, remove, commit and query travel over pipes. The host checks generations and ID bounds. The test suite compares ordered results for accents, punctuation, multiple terms, Han characters, empty searches, duplicate titles, folder scope and 100 edits. Worker loss and stale replies trigger a separate fallback test. Timed runs fail on worker errors. There is no search port or application-side daemon.
- [Memory](memory.py). Each candidate builds the same generated list in a fresh interpreter. RSS includes Python dependencies and cached allocations. Host and worker are sampled separately after warm-up.
- [Phone finder](phones.py). Twelve Flask sessions with distinct cookies join the party and issue simultaneous requests to the real `POST /api/party/phone` finder. The trial verifies guest restrictions and returned titles. The standard route asks for every match before slicing to 15. Two extra variants stop at 15 in the index. The harness serializes access to each search engine under the same lock. Host state and song data are fixtures.
- [Transfer and storage](native/media.blood). The only HTTP source is a fixed loopback fixture supplied by [the driver](media.py). It sends a known HTTP/1.0 header and body. The driver checks SHA-256 after each write, truncates a response, checks cleanup and tests refusal to replace an existing destination. The inventory probe counts regular MP4s and logical bytes, excluding links, directories and staging files. It uses a single flat directory. The driver gives each run an exclusive temporary workspace. Never use this fixture protocol for an arbitrary URL or a live download folder.
- [Video](media.py). Compare Python directly launching FFmpeg with Blood supervising the same command, including process startup and final rename. Validate codec, dimensions, frame count, missing input cleanup, file size and sample PSNR. Hardware work is performed by FFmpeg. The tests separate CPU scaling and encoding, CPU scaling plus NVENC, and CUDA decoding and scaling plus NVENC.
- [Concert](stage/concert.blood). A Blood WebAssembly module computes transforms for 64 bars and up to 420 pieces of confetti. [The browser harness](screen.mjs) instruments [the actual stage](../../graphics/stage.js) in memory. The same scene, seeded pieces, camera, lighting and WebGL renderer are used with the original Three.js updates, [direct JavaScript](effects.js) and Blood. The harness checks instance counts and every active matrix at 20 time and intensity combinations. It fixes the viewport and quality, disables automatic scheduling, times synchronized renders, captures JPEGs, encodes MP4 and plays the Blood variant through a full-screen video element.

## Limits before a pilot

These are isolated experiments. The delta indexes assume single-owner, distinct edits and existing sort order for ties. The app can rebuild equal-name ordering after set changes. A production adapter needs ordered snapshot reconciliation, duplicate-event handling, cancellation, bounded IPC, race and restart testing, and fallback on edits as well as reads. The current index also builds A–Z browsing data that these search-only candidates skip.

The phone trial excludes the actual gevent server, network, Wi-Fi reconnect, video uploads, TV playback and remote command contention. The transfer benchmark excludes TLS, OAuth, Drive, yt-dlp, codec validation, free-space checks, the disk threadpool and durable sync. Keep those safeguards in the real app. The earlier upload interruption still needs a separate reproduction. The graphics test accelerates a subset of the concert, with Three.js and the browser still responsible for the GPU, presentation and playback.
