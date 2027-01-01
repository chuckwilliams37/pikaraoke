"""Keep the user's original profile and media independent of Club upgrades."""

import sqlite3
from contextlib import closing

import pytest

from mac.copy_profile import prepare
from pikaraoke.lib.get_platform import get_data_directory
from pikaraoke.lib.karaoke_database import KaraokeDatabase


def test_separate_profile_survives_upgrade(tmp_path, monkeypatch):
    monkeypatch.delenv("PIKARAOKE_SOURCE_CONFIG", raising=False)
    monkeypatch.delenv("PIKARAOKE_SONGS", raising=False)
    original = tmp_path / "stock"
    original.mkdir()
    songs = tmp_path / "External Volume" / "Songbook"
    songs.mkdir(parents=True)
    clip = songs / "Test.mp4"
    clip.write_bytes(b"original")
    config = original / "config.ini"
    config.write_text("[USERPREFERENCES]\nvolume = 0.42\n")
    db = KaraokeDatabase(str(original / "pikaraoke.db"))
    db.set_metadata("last_scan_directory", str(songs))
    db.close()
    before = (original / "pikaraoke.db").read_bytes()
    first = tmp_path / "first"
    prepare(original, first)
    assert (first / "club-songs.txt").read_text() == str(songs)
    assert (first / "config.ini").read_bytes() == config.read_bytes()
    (first / "config.ini").write_text("[USERPREFERENCES]\nvolume = 0.67\n")
    (first / "reels.json").write_text('{"enabled":false}')
    (first / "reels-review.json").write_text('["orbit"]')
    second = tmp_path / "second"
    prepare(first, second)
    assert (second / "reels-review.json").read_text() == '["orbit"]'
    assert (second / "reels.json").read_text() == '{"enabled":false}'
    assert (second / "config.ini").read_text().endswith("0.67\n")
    assert config.read_text().endswith("0.42\n")
    assert (original / "pikaraoke.db").read_bytes() == before
    assert clip.read_bytes() == b"original"
    monkeypatch.setenv("PIKARAOKE_DATA_DIR", str(second))
    assert get_data_directory() == str(second)
    with closing(sqlite3.connect(second / "pikaraoke.db")) as conn:
        assert conn.execute("PRAGMA quick_check").fetchone()[0] == "ok"
    songs.rename(tmp_path / "disconnected")
    with pytest.raises(SystemExit, match="Song folder unavailable"):
        prepare(second, tmp_path / "third")
    assert not songs.exists()


def test_old_mac_updater_cannot_truncate_the_script_bash_is_reading(
    tmp_path, monkeypatch
):
    from pathlib import Path

    from mac.copy_profile import protect_legacy_updater

    monkeypatch.setattr(Path, "home", lambda: tmp_path)
    club = tmp_path / "Library/Application Support/Karaoke Club"
    target = club / "releases/club-test/data"
    target.mkdir(parents=True)
    script = club / "Update.command"
    old = (
        b"""cp 'mac/Install or Update.command' "$base/Update.command"\n""" + b"#" * 8192
    )
    script.write_bytes(old)
    with script.open("rb") as running:
        protect_legacy_updater(target)
        assert script.read_bytes() == old
        script.write_bytes(b"new version")
        assert running.read() == old
    protect_legacy_updater(target)
    assert script.read_bytes() == b"new version"
