# What gets faster with Blood?

**Pilot incremental search first.** The biggest delay was rebuilding the whole catalog after a song arrived. Incremental Python removes nearly all of that delay. The Blood worker offers a further speedup when many people search at once. It costs more memory and takes longer to build the first index. Keep the current installer, browser renderer, transfer safeguards and FFmpeg integration while testing on the host Mac.

[Run the trial](README.md) · [Reference Club code](https://github.com/chuckwilliams37/pikaraoke/tree/bd1eff18e9ea57e47d60ba9e90b7097e46dce229) · [Machine-readable measurements](results)

## Setup

Linux x86-64, Intel Core i5-14400F, NVIDIA GeForce RTX 4060, Python 3.12.3, [Blood 0.0.30](https://github.com/anomalyco/blood/releases/tag/v0.0.30) release builds, FFmpeg 6.1.1, Node 24.23 and headless Brave with WebGL 2. Measurements are elapsed wall time on one machine. The Mac, the real catalog and the home network remain unmeasured. Treat small differences as noise.

## Library and phone search

[Search results](results/library.json) show the median of five runs per engine, rotating execution order. Each starts from generated paths, builds an index and searches for “luz dia”. The next 120 searches mix broad hits in three languages, two-term queries and misses. The last column includes adding a path and returning the first two-term result after the edit. All three engines had to return the same ordered paths. The shared pinyin tables were already initialized.

| Songs | Engine | Build + first search | Warm p95 | Add + search |
| ---: | --- | ---: | ---: | ---: |
| 2,500 | Club | 20.6 ms | 0.437 ms | 20.53 ms |
| | Python incremental | 22.4 ms | 0.065 ms | 0.090 ms |
| | Blood + Python | 23.5 ms | 0.036 ms | 0.085 ms |
| 10,000 | Club | 193.8 ms | 1.861 ms | 193.01 ms |
| | Python incremental | 218.5 ms | 0.313 ms | 0.345 ms |
| | Blood + Python | 224.4 ms | 0.195 ms | 0.206 ms |
| 50,000 | Club | 973.6 ms | 10.327 ms | 953.95 ms |
| | Python incremental | 1,101.4 ms | 3.674 ms | 2.503 ms |
| | Blood + Python | 1,124.4 ms | 0.829 ms | 0.883 ms |

At 50,000 tracks, the Blood path cleared the [proposed search thresholds](../../docs/blood-plan.md) here. It took about 65% less time than incremental Python after one addition, a saving of 1.6 ms. Its initial build cost about 151 ms more than the Club's. [Sampled RSS](results/memory.json) was 116.6 MiB for the Club, 118.5 MiB for incremental Python and 130.0 MiB for the Blood host plus 4.8 MiB for its worker. RSS can double count shared pages. These figures include dependencies. They exclude peak construction memory.

The comparison includes IPC and mapping IDs to paths. Python still cleans names and sorts them in the hybrid. Blood uses an extra character mask to reject impossible matches. Changes in data structures and algorithms contribute to the results. This test covers in-memory indexing from a list of paths. Disk discovery, metadata and SQLite ingestion are separate work.

### Party song finder with 12 simultaneous guests

The [phone replay](results/phones.json) made 24 waves of 12 requests per variant on the 50,000-track catalog, after one warm-up wave. All 1,440 measured responses returned the expected titles. Times include waiting for other requests in the same wave, routing and JSON generation. The tests use in-process Flask clients. Real devices will also spend time in the server, network and browser.

| Finder | Median | p95 |
| --- | ---: | ---: |
| Club | 56.3 ms | 118.0 ms |
| Incremental Python | 49.2 ms | 87.8 ms |
| Blood worker | 12.7 ms | 32.6 ms |
| Python stopping at 15 | 47.6 ms | 99.3 ms |
| Blood stopping at 15 | 10.1 ms | 31.7 ms |

The first run showed little additional benefit from early stopping. The [repeat](results/repeat/phones.json) showed a larger benefit, with p95 of 112.4 ms for the Club, 48.7 ms for full Blood and 29.0 ms for Blood stopping at 15. A miss still scans the entire index. The p95 here applies to the finder only. Playback controls during uploads and disconnects still need a mixed-load test.

## Transfer and storage

[Five-run medians](results/media.json) include starting a new Blood process for each operation. Python was already running. The 32 MiB loopback transfer to a staging file and rename took **15.97 ms with requests and 12.04 ms with Blood**. Inventory of 5,000 tiny MP4 placeholders took **9.35 ms in Python and 7.32 ms in Blood**. Cache effects, a fixed HTTP header and localhost bandwidth limit the interpretation. Both implementations verified all bytes and rejected incomplete transfers and pre-existing destinations. A few milliseconds here offer little evidence for changing real Drive or phone uploads.

## Video preprocessing and encoding

[10 seconds](results/media.json) and [60 seconds](results/long.json) of generated 1080p30 motion were decoded, bilinearly scaled to 720p and encoded to silent H.264 at a target 6 Mb/s. Each number is the median of five timed renders after one warm-up. Validation and PSNR checks were outside the timer. Both launchers produced identical frame counts, sample sizes and sample PSNR for each mode.

| Pipeline | 10 s direct | 10 s Blood | 60 s direct | 60 s Blood | 60 s sample PSNR |
| --- | ---: | ---: | ---: | ---: | ---: |
| CPU scale + x264 veryfast | 605 ms | 604 ms | 2.814 s | 2.910 s | 53.77 dB |
| CPU scale + NVENC p4 | 666 ms | 709 ms | 2.090 s | 2.145 s | 54.42 dB |
| CUDA decode + scale + NVENC p4 | 696 ms | 739 ms | 2.440 s | 2.420 s | 47.91 dB |

On this GPU the shortest clip favored CPU processing. On the longer clip direct NVENC with CPU scaling saved about 26% over direct CPU encoding. Blood had no consistent advantage as a launcher. The CPU-scaled source serves as the PSNR reference, so the CUDA figure also reflects differences in resampling. Quality and size vary across encoders at the same target bitrate. The Mac trial must compare VideoToolbox with the Mac's own CPU.

## Full-screen concert and offline rendering

[Browser results](results/screen.json) use the same 1920 × 1080 Lucky Points scene at full intensity. Matrix testing averaged 150 animation updates per batch over 36 timed batches. Live testing recorded 120 GPU-synchronized frames per variant in rotating order. Each complete frame includes a one-pixel readback. The normal TV scheduler and adaptive quality were disabled. The measured times are render costs, separate from the TV's refresh rate.

| Implementation | Median transform batch per frame | Median whole frame | Whole frame p95 | 5 s offline MP4 |
| --- | ---: | ---: | ---: | ---: |
| Club Three.js | 0.064 ms | 1.5 ms | 2.6 ms | 6.191 s |
| Direct JavaScript | 0.053 ms | 1.5 ms | 2.3 ms | 6.319 s |
| Blood WebAssembly | 0.027 ms | 1.4 ms | 2.3 ms | 6.276 s |

Blood cut transform time by about 57%. This saves only 0.037 ms of a 33.3 ms frame budget at 30 fps. The complete scene showed a 0.1 ms median difference. One offline export per variant includes JPEG capture, browser transfer and software H.264 encoding. Those costs dominate the transforms. The Blood clip replayed in browser full-screen mode with 150 frames and zero reported drops. These results give little reason to replace Three.js or the browser video element.

## Repeatability

A [second complete run](results/repeat) with the CPU video path and browser enabled reproduced the direction of the main findings. At 50,000 songs, adding and searching took 965 ms for the Club, 3.01 ms for incremental Python and 0.73 ms for the worker. The original and Blood renderers both measured 1.3 ms per complete frame, with 2.0 ms p95 and zero dropped replay frames. Export took 6.83 s for the original and 6.26 s for Blood. The ordering reversed between the two offline trials, so the data do not establish a consistent export advantage.

## Decision for the Mac

1. Compare incremental Python with the optional Blood worker using the actual Mac and its expected catalog size. Keep a Python fallback, test simultaneous edits and measure total memory.
2. Check a full party with a playing TV, simultaneous upload, pause, retry and reconnect. Require accurate queue state, guest permissions and responsive controls before any release.
3. Compare VideoToolbox on longer local videos. Keep original files and stage any rendered derivatives off the playback path. Defer a renderer port unless a real frame budget is missed.
