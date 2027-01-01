"""Measure the Club search path on generated names without opening a library."""

from math import ceil
from time import perf_counter

from pikaraoke.lib.song_manager import SongManager


def measure(count):
    library = SongManager("/fixtures", db=None, events=None)
    names = ["Luz del día", "A-B test", "First Light", "星空", "Fiesta"]
    library.songs.update(
        [f"/fixtures/{names[i % len(names)]} - Set {i:06d}.mp4" for i in range(count)]
    )

    def query(term):
        start = perf_counter()
        result = library.search(term)
        return (perf_counter() - start) * 1000, len(result)

    cold, hits = query("luz dia")
    assert hits == count // len(names)
    terms = ("luz dia", "A B", "light", "星空", "fiesta", "missing")
    times = sorted(query(term)[0] for _ in range(20) for term in terms)
    library.songs.add("/fixtures/Luz del día - Encore.mp4")
    rebuild, added = query("luz dia")
    assert added == hits + 1
    p95 = times[ceil(len(times) * 0.95) - 1]
    print(
        f"{count:>6} songs | first {cold:8.1f} ms | warm p95 {p95:6.2f} ms "
        f"| after add {rebuild:8.1f} ms"
    )


if __name__ == "__main__":
    for size in (2500, 10000, 50000):
        measure(size)
