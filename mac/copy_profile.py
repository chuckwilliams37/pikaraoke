"""Prepare an independent Club profile, preserving the previous install and its songs."""

import configparser
import os
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from pikaraoke.lib.karaoke_database import _SCHEMA_VERSION, KaraokeDatabase


def check_folder(folder):
    if (
        not folder.is_absolute()
        or not folder.is_dir()
        or not os.access(folder, os.R_OK | os.X_OK)
    ):
        raise SystemExit(
            f"Song folder unavailable: {folder}\nMount the drive first, or set PIKARAOKE_SONGS to the right folder."
        )
    if folder.resolve() in (Path(folder.resolve().anchor), Path.home().resolve()):
        raise SystemExit(
            "Choose a dedicated song folder, not the entire home directory."
        )


def prepare(source, target):
    target.mkdir(mode=0o700, parents=True, exist_ok=False)
    config = source / "config.ini"
    if (
        os.environ.get("PIKARAOKE_SOURCE_CONFIG")
        and not (source / "club-songs.txt").exists()
    ):
        config = (
            Path(os.environ["PIKARAOKE_SOURCE_CONFIG"])
            .expanduser()
            .resolve(strict=True)
        )
    if (
        not config.exists()
        and source == Path.home() / ".pikaraoke"
        and (Path.home() / "config.ini").is_file()
    ):
        config = Path.home() / "config.ini"
    prefs = configparser.ConfigParser(interpolation=None)
    if config.is_file():
        shutil.copyfile(config, target / "config.ini")
        prefs.read(target / "config.ini", encoding="utf-8")
        print("Copied preferences from", config)
    for file in ("reels.json", "reels-review.json", "graphics.json"):
        if (source / file).is_file():
            shutil.copyfile(source / file, target / file)
    previous = source / "pikaraoke.db"
    db = target / "pikaraoke.db"
    last = None
    if previous.is_file():
        with (
            closing(
                sqlite3.connect(previous.resolve().as_uri() + "?mode=ro", uri=True)
            ) as src,
            closing(sqlite3.connect(db)) as dst,
        ):
            if src.execute("PRAGMA user_version").fetchone()[0] > _SCHEMA_VERSION:
                raise SystemExit(
                    "Your current database is newer than this Club release. No switch was made."
                )
            src.backup(dst)
            if dst.execute("PRAGMA quick_check").fetchone()[0] != "ok":
                raise SystemExit("SQLite check failed. No switch was made.")
            if dst.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name='metadata'"
            ).fetchone():
                row = dst.execute(
                    "SELECT value FROM metadata WHERE key='last_scan_directory'"
                ).fetchone()
                if row:
                    last = row[0]
        print("Verified SQLite snapshot from", previous)
    # Migrate only the new copy. A migration failure leaves the active version untouched.
    library = KaraokeDatabase(str(db))
    library.close()
    remembered = source / "club-songs.txt"
    path = (
        os.getenv("PIKARAOKE_SONGS")
        or (
            remembered.read_text(encoding="utf-8").strip()
            if remembered.exists()
            else None
        )
        or last
        or prefs.get("USERPREFERENCES", "download_path", fallback=None)
    )
    if not path:
        options = [
            p
            for p in [
                Path.home() / "pikaraoke-songs",
                Path.home() / "pikaraoke" / "songs",
            ]
            if p.is_dir()
        ]
        if len(options) == 1:
            path = str(options[0])
        else:
            default = Path.home() / "pikaraoke-songs"
            fresh = not previous.exists() and not config.exists() and not options
            if sys.stdin.isatty():
                hint = f" or press Enter to create {default}" if fresh else ""
                path = (
                    input(f"Enter the full path to your song folder{hint}: ")
                    .strip()
                    .strip('"')
                )
            if fresh and not path:
                default.mkdir(mode=0o700, exist_ok=True)
                path = str(default)
            if not path:
                raise SystemExit("Set PIKARAOKE_SONGS to your existing song directory.")
    if not path or "\n" in path:
        raise SystemExit("No usable song folder supplied.")
    songs = Path(path).expanduser()
    check_folder(songs)
    (target / "club-songs.txt").write_text(str(songs), encoding="utf-8")
    with closing(sqlite3.connect(db)) as conn:
        count = conn.execute("SELECT count(*) FROM songs").fetchone()[0]
        sample = conn.execute("SELECT file_path FROM songs LIMIT 100").fetchall()
    if sample and not any(
        Path(row[0]).is_relative_to(songs) and Path(row[0]).is_file() for row in sample
    ):
        raise SystemExit(
            "No indexed files found in this folder. Check the mount and existing library before switching."
        )
    print(f"Using songs in place: {songs} ({count} indexed before rescan)")


def protect_legacy_updater(target):
    """Keep an old Mac updater's open script intact through its final in-place cp."""
    base = Path.home() / "Library/Application Support/Karaoke Club"
    script = base / "Update.command"
    if (
        target.parent.parent != base / "releases"
        or script.is_symlink()
        or not script.is_file()
    ):
        return
    original = script.read_bytes()
    if b"cp 'mac/Install or Update.command' " not in original:
        return
    # Legacy launchers call this helper before copying over their own pathname.
    # Detach that pathname from the file Bash is still reading, preserving its bytes.
    with tempfile.TemporaryDirectory(dir=base) as folder:
        copy = Path(folder) / script.name
        copy.write_bytes(original)
        copy.chmod(0o700)
        copy.replace(script)


if __name__ == "__main__":
    destination = Path(sys.argv[2])
    prepare(Path(sys.argv[1]), destination)
    protect_legacy_updater(destination)
