# Should Karaoke Club move to Blood?

See the [isolated Blood trial and results](../experiments/blood/RESULTS.md) on this experiment branch.

**Recommendation** — Keep the existing Mac app and browser interfaces. Evaluate Blood on a single measurable library operation first. The release requires no Blood compiler, extra service or data migration.

Blood can compile native executables and WebAssembly. Its [README](https://github.com/anomalyco/blood#readme) describes early pre-alpha development and breaking changes before 1.0. The [target matrix](https://github.com/anomalyco/blood/blob/dev/docs/targets.md) lists Apple Silicon on macOS 15+ as tested. Intel Mac support is cross-compilation only. Confirm the host Mac model and OS before a native trial.

## 1. Establish the baseline

The [library search](../pikaraoke/lib/song_manager.py) sorts and normalizes names, caches the index and rebuilds it when the song list changes. Run the same measurements against a growing, generated library from the checkout.

```sh
uv run python -m scripts.bench_library
```

One Linux x86-64 run under Python 3.12 gave these times. All filenames were generated in memory. Each row times the first search, the 95th percentile of 120 subsequent queries and the next query after inserting one song. The smallest run also pays one-time initialization costs.

| Songs | First search | Warm p95 | First search after add |
| ---: | ---: | ---: | ---: |
| 2,500 | 189 ms | 0.46 ms | 21 ms |
| 10,000 | 217 ms | 1.72 ms | 190 ms |
| 50,000 | 948 ms | 9.43 ms | 941 ms |

This measures library work alone. It excludes scanning disks, HTTP, Wi-Fi and rendering. It gives no evidence that Blood would have prevented the earlier upload interruption. Repeat on the target Mac and record the median of five runs. Profile the first search after a change separately from steady-state queries.

## 2. Compare two reversible prototypes

1. Try updating just changed rows in Python. Keep the existing ordering and the version check that handles a song arriving during a rebuild.
2. In an isolated development branch, pin a Blood release. Build one long-lived local search worker for the same test cases. Exchange generated IDs and filename stems over standard input and output. No network listener, host sessions, database credentials, photos or recordings are needed.
3. Define requests for a full snapshot, add, rename, remove and query. Include the library version with each request and result. Return ordered IDs. The Python app remains the owner of paths and playback. Discard stale or unknown IDs and fall back on timeout, malformed output or worker exit.
4. Compare exact ordered matches with the current implementation for Spanish accents, punctuation, case, numeric names, Chinese initials, duplicate titles, folders and rapid edits. Include process startup, memory, serialization and recovery costs. Measure the time from typing on a phone to seeing results.

## 3. Decide using the party experience

Proposed acceptance criteria for an optional Mac pilot:

- All reference results match. The worker can be stopped mid-search while playback and queue edits continue.
- At 50,000 songs, the median first search after an addition takes under 200 ms and is at least twice as fast as the simpler Python prototype. Warm p95 stays within 10% of the best alternative.
- With a playing TV and 12 connected phones, test concurrent searches, a video upload, cancel and retry, Wi-Fi interruption, guest lock and reconnect. Target p95 under 200 ms for phone control acknowledgments on the same LAN. Require zero duplicated commands, lost turns or unauthorized actions.
- Installation and rollback work with an existing Mac library, favorites and history. Keep the Python path as the default until the target hardware passes and use it automatically on unsupported machines.

If the Python change meets the party goals, stop there. If Blood provides a meaningful advantage, ship only the measured component behind an opt-in switch. A broader port would require separate results for SQLite migration, FFmpeg and yt-dlp management, HTTP range delivery, Socket.IO compatibility, permissions, emcee integration and recovery after interrupted updates. Continue using the browser UI and 3D scenes throughout.
