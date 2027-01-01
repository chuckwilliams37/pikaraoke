"""Fixture-only comparison of SongManager, a Python delta index and a Blood worker."""

import argparse
import gc
import json
import os
import select
import struct
import subprocess
import sys
from array import array
from bisect import bisect_right
from math import ceil
from operator import itemgetter
from statistics import median
from time import perf_counter as clock

from pikaraoke.lib.metadata_parser import normalize_for_comparison, remove_accents
from pikaraoke.lib.song_list import SongList
from pikaraoke.lib.song_manager import SongManager

NAMES = ["Luz del día", "A-B test", "First Light", "星空", "Fiesta"]
TERMS = ["luz dia", "A B", "light", "星空", "fiesta", "missing"]
EXTRA = "/fixtures/Luz del día - Encore.mp4"


def normalize(value):
    return normalize_for_comparison(remove_accents(value))


class Worker:
    """Synchronous, single-owner IPC for this benchmark. Check every reply."""

    def __init__(self, executable):
        self.proc = subprocess.Popen(
            [executable], stdin=subprocess.PIPE, stdout=subprocess.PIPE, bufsize=0
        )
        os.set_blocking(self.proc.stdin.fileno(), False)
        self.pipe = self.proc.stdout.fileno()
        self.generation = 0
        self.ids = {}

    def close(self):
        self.proc.stdin.close()
        try:
            self.proc.wait(timeout=2)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
        self.proc.stdout.close()

    def receive(self, size, until):
        result = bytearray()
        while len(result) < size:
            if not select.select([self.pipe], [], [], max(0, until - clock()))[0]:
                raise TimeoutError("worker stalled")
            chunk = os.read(self.pipe, size - len(result))
            if not chunk:
                raise EOFError("worker closed")
            result.extend(chunk)
        return result

    def send(self, message):
        data = memoryview(message.encode())
        until = clock() + 5
        while data:
            if not select.select([], [self.proc.stdin], [], max(0, until - clock()))[1]:
                raise TimeoutError("worker not reading")
            written = self.proc.stdin.write(data)
            if written is None:
                continue
            if not written:
                raise BrokenPipeError
            data = data[written:]

    def read(self):
        until = clock() + 2
        version, size = struct.unpack("<QQ", self.receive(16, until))
        if version != self.generation or size % 4 or size > 4 * len(self.ids):
            raise ValueError("outdated or invalid reply")
        ids = array("I")
        ids.frombytes(self.receive(size, until))
        if sys.byteorder != "little":
            ids.byteswap()
        return [self.ids[i] for i in ids]

    def commit(self, changes):
        self.generation += 1
        self.send(changes + f"commit\t{self.generation}\n")
        if self.read():
            raise ValueError("invalid acknowledgment")

    def put(self, pos, row):
        _, key, folder, path, uid = row
        self.ids[uid] = path
        return f"put\t{pos}\t{uid}\t{folder}\t{key}\n"

    def find(self, key, folder, top=False):
        action = "top" if top else "find"
        self.send(f"{action}\t{self.generation}\t{folder}\t{key}\n")
        return self.read()


class Delta:
    """Both candidates pay for the app's filename cleaning and pinyin ordering."""

    def __init__(self, paths, executable=None):
        self.worker = None
        self.folders = {}
        self.serial = 0
        self.rows = sorted((self.row(p) for p in set(paths)), key=itemgetter(0))
        if executable:
            self.worker = Worker(executable)
            try:
                self.worker.commit(
                    "".join(self.worker.put(i, r) for i, r in enumerate(self.rows))
                )
            except BaseException:
                self.worker.close()
                raise

    def row(self, path):
        self.serial += 1
        folder = os.path.dirname(path).removeprefix("/fixtures").lstrip("/")
        return (
            SongList._normalize_sort_key(path),
            normalize(SongManager.filename_from_path(path, tidy=False)),
            self.folders.setdefault(folder, len(self.folders) + 1),
            path,
            self.serial,
        )

    def add(self, path):
        row = self.row(path)
        pos = bisect_right(self.rows, row[0], key=itemgetter(0))
        self.rows.insert(pos, row)
        if self.worker:
            self.worker.commit(self.worker.put(pos, row))

    def remove(self, path):
        pos = next(i for i, row in enumerate(self.rows) if row[3] == path)
        removed = self.rows.pop(pos)
        if self.worker:
            del self.worker.ids[removed[4]]
            self.worker.commit(f"del\t{pos}\n")

    def recoverable_search(self, query):
        # Exercise fallback separately. A timed trial must fail if Blood fails.
        try:
            return self.search(query)
        except (OSError, EOFError, KeyError, ValueError):
            if not self.worker:
                raise
            self.worker.close()
            self.worker = None
            return self.search(query)

    def first_page(self, query):
        key = normalize(query)
        if self.worker:
            return self.worker.find(key, 0, top=True)
        terms = key.split()
        matches = []
        for _, title, _, path, _ in self.rows:
            if len(terms) == 1:
                hit = key in title
            elif len(terms) == 2:
                hit = terms[0] in title and terms[1] in title
            else:
                hit = all(t in title for t in terms)
            if hit:
                matches.append(path)
                if len(matches) == 15:
                    break
        return matches

    def search(self, query, folder=None):
        key = normalize(query)
        fid = 0 if folder is None else self.folders.get(folder, -1)
        if fid == -1:
            return []
        if self.worker:
            return self.worker.find(key, fid)
        rows = self.rows if not fid else [r for r in self.rows if r[2] == fid]
        terms = key.split()
        if len(terms) == 2:
            a, b = terms
            return [r[3] for r in rows if a in r[1] and b in r[1]]
        if len(terms) == 1:
            return [r[3] for r in rows if key in r[1]]
        return [r[3] for r in rows if all(t in r[1] for t in terms)]

    def close(self):
        if self.worker:
            self.worker.close()


def current(paths):
    manager = SongManager("/fixtures", db=None, events=None)
    manager.songs.update(paths)
    return manager


def validate(binary):
    paths = [
        f"/fixtures/{p}.mp4"
        for p in (
            "A-B test",
            "Luz del día",
            "星空",
            "007",
            "Pop/Luz del día",
            "Pop/K,J",
            "Rock/S&T",
        )
    ]
    baseline = current(paths)
    for executable in [None, binary]:
        candidate = Delta(paths, executable)
        try:
            for folder in (None, "", "Pop", "Rock"):
                for term in TERMS + ["", "007", "S&T", "K/J", "DÍA luz", "xk", "¿?"]:
                    assert baseline.search(term, folder) == candidate.search(
                        term, folder
                    ), (folder, term)
        finally:
            candidate.close()
    # Fresh fixture without sort-key ties for edit trials.
    paths = paths[1:4]
    baseline = current(paths)
    candidates = [Delta(paths), Delta(paths, binary)]
    try:
        for i in range(25):
            path = f"/fixtures/Pop/Fiesta {i}.mp4"
            new = f"/fixtures/Rock/星空 {i}.mp4"
            for op, target in [
                ("add", path),
                ("remove", path),
                ("add", new),
                ("remove", new),
            ]:
                getattr(baseline.songs, op)(target)
                for candidate in candidates:
                    getattr(candidate, op)(target)
                    assert baseline.search("") == candidate.search("")
        candidates[1].worker.proc.kill()
        candidates[1].worker.proc.wait()
        assert candidates[1].recoverable_search("luz") == baseline.search("luz")
        assert candidates[1].worker is None
        stale = Delta(paths, binary)
        candidates.append(stale)
        stale.worker.generation += 1
        assert stale.recoverable_search("星空") == baseline.search("星空")
        assert stale.worker is None
    finally:
        for candidate in candidates:
            candidate.close()


def trial(kind, paths, binary, reference):
    gc.collect()
    before = clock()
    if kind == "app":
        db = current(paths)
    else:
        db = Delta(paths, binary if kind == "blood" else None)
    try:
        first = db.search("luz dia")
        cold = (clock() - before) * 1000
        assert first == reference["luz dia"]
        timings = []
        for q in TERMS * 20:
            before = clock()
            result = db.search(q)
            timings.append((clock() - before) * 1000)
            assert result == reference[q], (kind, q)
        before = clock()
        (db.songs if kind == "app" else db).add(EXTRA)
        result = db.search("luz dia")
        added = (clock() - before) * 1000
        assert result == reference["after"]
        return {
            "cold": cold,
            "warm_p50": median(timings),
            "warm_p95": sorted(timings)[ceil(len(timings) * 0.95) - 1],
            "add": added,
        }
    finally:
        if kind != "app":
            db.close()


def bench(binary, size, runs):
    paths = [
        f"/fixtures/{NAMES[i % len(NAMES)]} - Set {i:06d}.mp4" for i in range(size)
    ]
    db = current(paths)
    reference = {q: db.search(q) for q in TERMS}
    db.songs.add(EXTRA)
    reference["after"] = db.search("luz dia")
    del db
    samples = {k: [] for k in ("app", "python", "blood")}
    for i in range(runs):
        order = list(samples)
        for kind in order[i % 3 :] + order[: i % 3]:
            record = trial(kind, paths, binary, reference)
            samples[kind].append(record)
            print(
                size,
                i,
                kind,
                {k: round(v, 3) for k, v in record.items()},
                file=sys.stderr,
            )
    return {
        kind: {k: round(median(s[k] for s in values), 4) for k in values[0]}
        for kind, values in samples.items()
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary")
    parser.add_argument("--runs", type=int, default=5)
    parser.add_argument("--sizes", nargs="+", type=int, default=[2500, 10000, 50000])
    args = parser.parse_args()
    if args.runs < 1 or min(args.sizes) < 1:
        parser.error("Use positive sizes and runs")
    validate(args.binary)
    print(
        json.dumps({n: bench(args.binary, n, args.runs) for n in args.sizes}, indent=2)
    )
