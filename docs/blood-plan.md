# Local search and party load testing

[Mac setup and fallback](../mac/README.md#local-library-search) · [Earlier isolated benchmark](https://github.com/chuckwilliams37/pikaraoke/blob/experiment/blood-karaoke/experiments/blood/RESULTS.md) · [ThreeBlood scene](../graphics/threeblood/README.md)

## What runs

The [song list](../pikaraoke/lib/song_list.py) maintains ordered edits for the last 128 revisions, including small disk rescans. [SongManager](../pikaraoke/lib/song_manager.py) keeps a full Python index for search and browsing. It normalizes only changed rows for small edits. A full replacement, large rescan or missed history triggers a fresh snapshot. Sorting and normalization for large snapshots run outside the gevent HTTP loop.

When enabled, the [Blood subprocess](../pikaraoke/blood/index.blood) mirrors ordered keys over local pipes, prefilters character masks and checks every term. It returns positions for a specific generation. The party finder stops at 15 matches. Python checks the version, framing, bounds and ordering before using a result. If the list changed during a query, the app searches the refreshed Python snapshot. IPC errors, stale replies, failed launches and timeouts disable the worker until restart. Normal query replies have a 150 ms budget. Initial setup and edits have separate budgets. Both implementations keep the existing matching and folder rules. Equal folded filenames have a path tie-breaker. Online search, disk scanning, storage and playback remain with the existing app.

## Repeat the load test

Use a development checkout with FFmpeg, libx264, uv, Python 3.12 and the [pinned compiler](https://github.com/anomalyco/blood/releases/tag/v0.0.30). No karaoke installation, profile or personal media is needed.

```sh
uv sync --frozen --extra dev --python 3.12
out="$(mktemp -d)"
(cd pikaraoke/blood && blood test && blood build --release -o "$out/club-search")
CLUB_TEST_WORKER="$out/club-search" .venv/bin/python -m pytest -q tests
export PYTHONPATH=.
.venv/bin/python scripts/bench_party_load.py
PIKARAOKE_BLOOD_SEARCH="$out/club-search" .venv/bin/python scripts/bench_party_load.py
```

Set `CLUB_TEST_COLD=1` to make the first search build the index during uploads. The fixture deliberately interrupts an HTTP request, so one interruption warning is expected.

## Results on Linux

[The test](../scripts/bench_party_load.py) runs a separate loopback gevent server with real Flask routes, sessions, file writes and a Socket.IO receiver. It uses a simulated playback controller, 50,000 generated song paths and silent synthetic H.264 video. Twelve guest sessions sent 240 controls and 80 searches per run. Three signed-in hosts each queued two 15,529,892-byte uploads. The test verified the three-way overlap, a fourth transfer receiving a busy response, a disconnected transfer and successful retry, file hashes, guest restrictions, stale playback protection, lock and unlock, private preview and the expected counts of TV events.

| Index at start | Search engine | Control median | Control p95 | Slowest | TV events |
| --- | --- | ---: | ---: | ---: | ---: |
| Warm | Blood | 5.4 ms | 43.4 ms | 46.1 ms | 240/240 |
| Warm | Python | 7.2 ms | 41.5 ms | 53.2 ms | 240/240 |
| Cold | Blood | 6.5 ms | 43.5 ms | 106.8 ms | 240/240 |
| Cold | Python | 5.2 ms | 43.4 ms | 50.4 ms | 240/240 |

Each row is one rehearsal. Every measured command overlapped all three transfers. The timings cover the HTTP acknowledgment. The TV event counts are a separate check. In an earlier cold trial, bulk index work blocked a control for 993 ms. After moving this work off the request loop, the first retest peaked at 121 ms. The data do not isolate the cause of any previous outage.

The 390- and 320-pixel phone layouts were exercised in Chromium, including a three-file batch, private preview, setting aside and restoring a clip, approval and saving exactly one clip. On the actual Mac, repeat with the TV visible, a real song playing, larger files, independent phones, Wi-Fi disconnect and reconnect. Network congestion, disk exhaustion, real-time media playback, Apple hardware and the full 2 GiB limit are outside these measurements.
