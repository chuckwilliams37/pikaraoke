"""Search correctness is independent of helper availability."""

import os
import struct
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import pytest

from pikaraoke.lib.song_manager import SongManager


def catalog(tmp_path):
    db = SongManager(str(tmp_path), None, None)
    db.songs.update([str(tmp_path / f"Fiesta {i:03d}.mp4") for i in range(60)])
    return db


def test_only_changed_rows_are_cleaned(tmp_path, monkeypatch):
    monkeypatch.delenv("PIKARAOKE_BLOOD_SEARCH", raising=False)
    db = catalog(tmp_path)
    first = db._match_index()
    old = str(tmp_path / "Fiesta 002.mp4")
    new = tmp_path / "Luz del día.mp4"
    new.touch()
    with patch.object(db, "_row", wraps=db._row) as row:
        assert db.songs.rename(old, str(new))
        db.songs.add(str(new))
        db.songs.remove(str(tmp_path / "Fiesta 001.mp4"))
        assert db.search("Día luz") == [str(new)]
        assert db.search("fiesta", limit=15) == db.search("fiesta")[:15]
        assert db.songs_by_letter("l") == [str(new)]
        assert row.call_count == 1
        # A complete list from a quick disk rescan can still be a single delta.
        unchanged = list(db.songs)
        db.songs.update([*unchanged, old])
        assert old in db.search("fiesta")
        db.songs.update(unchanged)
        assert old not in db.search("fiesta")
        assert row.call_count == 2
        assert any(item[3] == old for item in first)
        assert len(db._match_index()) == 59
    # Fall behind the bounded edit log, then replace the entire library.
    for i in range(150):
        db.songs.add(str(tmp_path / f"New {i}.mp4"))
    assert db.search("") == list(db.songs)
    db.songs.update([old])
    assert db.search("fiesta") == [old]


def test_racing_edit_rejects_old_positions(tmp_path, monkeypatch):
    db = catalog(tmp_path)
    path = str(tmp_path / "Fiesta 000.mp4")

    def race(*args):
        db.songs.remove(path)
        return [path]

    monkeypatch.setattr(db._blood, "find", race)
    assert db.search("fiesta", limit=15) == list(db.songs)[:15]


def test_missing_binary_is_optional(tmp_path, monkeypatch):
    monkeypatch.setenv("PIKARAOKE_BLOOD_SEARCH", str(tmp_path / "missing"))
    db = catalog(tmp_path)
    assert db.search("fiesta") == list(db.songs)
    assert db.search_backend == "Python"
    db.close()


@pytest.mark.parametrize(
    "reply",
    [
        b"",
        struct.pack("<QQ", 87, 0),
        struct.pack("<QQ", 1, 3),
        struct.pack("<QQ", 1, 0) + struct.pack("<QQI", 1, 4, 90),
        struct.pack("<QQ", 1, 0) + struct.pack("<QQII", 1, 8, 3, 3),
    ],
)
def test_bad_reply_never_publishes_results(tmp_path, monkeypatch, reply):
    db = catalog(tmp_path)
    helper = db._blood
    helper.binary = "fixture"
    monkeypatch.setattr(helper, "_launch", lambda: None)
    monkeypatch.setattr(helper, "_send", lambda *_: None)
    from io import BytesIO

    stream = BytesIO(reply)

    def read(n, deadline):
        data = stream.read(n)
        if len(data) != n:
            raise TimeoutError
        return data

    monkeypatch.setattr(helper, "_read", read)
    assert db.search("fiesta", limit=15) == list(db.songs)[:15]
    assert not helper.binary


def test_compiled_worker_scope_edits_rebase_and_exit(tmp_path, monkeypatch):
    binary = os.getenv("CLUB_TEST_WORKER")
    if not binary:
        pytest.skip("Run with CLUB_TEST_WORKER pointing to the compiled Blood helper")
    assert Path(binary).is_file()
    monkeypatch.setenv("PIKARAOKE_BLOOD_SEARCH", binary)
    db = catalog(tmp_path)
    try:
        key = "Luz - del día.mp4"
        db.songs.add(str(tmp_path / key))
        db.songs.add(str(tmp_path / "Pop" / key))
        assert db.search("LUZ día", folder="") == [str(tmp_path / key)]
        assert db.search("DÍA Luz", folder="Pop") == [str(tmp_path / "Pop" / key)]
        assert db.search("luz", folder="Other") == []
        process = db._blood.process
        new = tmp_path / "星空.mp4"
        new.touch()
        db.songs.rename(str(tmp_path / key), str(new))
        assert db.search("星空") == [str(new)]
        assert db.search("luz") == [str(tmp_path / "Pop" / key)]
        db.songs.remove(str(new))
        assert db.search("星空") == []
        # Browse can advance the Python index more than once between native queries.
        for i in range(2):
            db.songs.add(str(tmp_path / f"Fiesta {i}.mp4"))
            db.songs_by_letter("f")
        want = [p for p in db.songs if "Fiesta" in p][:15]
        with ThreadPoolExecutor(max_workers=8) as pool:
            assert all(
                matches == want
                for matches in pool.map(
                    lambda _: db.search("fiesta", limit=15), range(50)
                )
            )
        assert db.search_backend == "Blood"
        assert db._blood.process is process
        process.kill()
        process.wait(timeout=2)
        assert db.search("fiesta", limit=15) == want
        assert db.search_backend == "Python"
        db.songs.add(str(new))
        assert db.search("星空") == [str(new)]
    finally:
        db.close()
