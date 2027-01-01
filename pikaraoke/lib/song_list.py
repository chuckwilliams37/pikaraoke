"""Efficient song list data structure for PiKaraoke."""

import logging
import os
import threading
import unicodedata
from bisect import bisect_left
from collections import deque
from collections.abc import Iterator

from gevent import get_hub, monkey

from pikaraoke.lib.pinyin import han_to_pinyin


def build_snapshot(fn, paths):
    """Move bulk CPU work off the HTTP loop when running under gevent."""
    if len(paths) >= 2000 and monkey.is_module_patched("threading"):
        return get_hub().threadpool.apply(fn, (paths,))
    return fn(paths)


# An edit is an insertion at an ordered position, or a deletion if the path is None.
Edit = tuple[int, str | None]


class SongList:
    """A hybrid data structure for efficient song list management.

    Uses a set for O(1) membership checks and add/remove operations,
    with a lazily-generated sorted list cache for iteration and display.

    This is more efficient than a plain list when:
    - Membership checks are frequent (e.g., checking if song exists)
    - Add/remove operations happen incrementally
    - The sorted list is accessed less frequently than modifications

    Performance characteristics:
    - Membership check (`in`): O(1) average
    - Add/remove: O(1) before sorting, O(n) list shift while indexed
    - Iteration/indexing: O(n log n) on first access after a full refresh, O(1) thereafter
    - Length: O(1)
    """

    # Supported song file extensions
    VALID_EXTENSIONS = {".mp4", ".mp3", ".zip", ".mkv", ".avi", ".webm", ".mov"}

    def __init__(self, sort_key=None):
        """Initialize an empty SongList.

        Args:
            sort_key: Optional function to extract sort key from items.
                      Defaults to lowercase basename.
        """
        self._songs: set[str] = set()
        self._sorted_cache: list[str] | None = None
        # Tie equal basenames across folders consistently, even after a set resize.
        self._sort_key = sort_key or (lambda f: (self._normalize_sort_key(f), f))
        self._edits: deque[list[Edit]] = deque(maxlen=128)
        self._lock = threading.Lock()
        self._version = 0

    @staticmethod
    def _normalize_sort_key(file_path: str) -> tuple[str, str]:
        """Generate a sort key that sorts by sound, not by code point.

        Uses Unicode NFD normalization to decompose characters (e.g. e + accent),
        then strips combining marks so "Celine" sorts next to "ce" not after "z".
        Han characters are transliterated to pinyin, so a Chinese title files with
        the Latin titles that share its pronunciation.

        The second element is the folded name, not part of the reading: homophones
        such as 十年 and 拾年 transliterate alike, and without a tiebreaker their
        order would follow set iteration and reshuffle on every restart.
        """
        name = os.path.basename(file_path).lower()
        decomposed = unicodedata.normalize("NFD", name)
        folded = "".join(c for c in decomposed if unicodedata.category(c) != "Mn")
        return han_to_pinyin(folded), folded

    def _record(self, old: str | None, new: str | None) -> None:
        """Called under the membership lock. Rename is one atomic generation."""
        self._version += 1
        rows = self._sorted_cache
        if rows is None:
            self._edits.clear()
            return
        self._edits.append(self._splice(rows, old, new))

    def _splice(self, rows, old, new):
        edits = []
        if old is not None:
            pos = bisect_left(rows, self._sort_key(old), key=self._sort_key)
            # Custom keys can compare equal.
            if pos >= len(rows) or rows[pos] != old:
                pos = rows.index(old)
            rows.pop(pos)
            edits.append((pos, None))
        if new is not None:
            pos = bisect_left(rows, self._sort_key(new), key=self._sort_key)
            rows.insert(pos, new)
            edits.append((pos, new))
        return edits

    def changes_since(
        self, version: int | None
    ) -> tuple[int, list[str] | None, list[Edit]]:
        """Return a consistent version and either a full snapshot or ordered edits."""
        with self._lock:
            if version is not None and 0 <= self._version - version <= len(self._edits):
                start = len(self._edits) - (self._version - version)
                return (
                    self._version,
                    None,
                    [e for batch in list(self._edits)[start:] for e in batch],
                )
            generation = self._version
            if self._sorted_cache is not None:
                return generation, self._sorted_cache.copy(), []
            paths = self._songs.copy()
        # Never hold the membership lock across a background sort. A racing
        # writer leaves this snapshot valid only for its original generation.
        ordered = build_snapshot(self._sorted, paths)
        with self._lock:
            if generation == self._version:
                self._sorted_cache = ordered.copy()
        return generation, ordered, []

    def _sorted(self, paths):
        return sorted(paths, key=self._sort_key)

    @property
    def version(self) -> int:
        """Monotonic counter bumped on every mutation; lets callers cache derived data."""
        with self._lock:
            return self._version

    def _ensure_sorted(self) -> list[str]:
        """Ensure the sorted cache is up to date and return it."""
        if self._sorted_cache is None:
            self._sorted_cache = build_snapshot(self._sorted, self._songs)
        return self._sorted_cache

    def add(self, song_path: str) -> None:
        """Add a song, retaining any existing ordered index."""
        with self._lock:
            if song_path not in self._songs:
                self._songs.add(song_path)
                self._record(None, song_path)

    def remove(self, song_path: str) -> None:
        """Remove a song, retaining any existing ordered index."""
        with self._lock:
            try:
                self._songs.remove(song_path)
                self._record(song_path, None)
            except KeyError:
                logging.warning(f"Song not found in list: {song_path}")

    def update(self, songs: list[str]) -> None:
        """Replace all songs with a new list."""
        with self._lock:
            fresh = set(songs)
            rows = self._sorted_cache
            self._version += 1
            # The scanner submits a complete path list even after one small edit.
            if rows is not None and len(fresh ^ self._songs) <= 32:
                edits = []
                for path in self._songs - fresh:
                    edits.extend(self._splice(rows, path, None))
                for path in fresh - self._songs:
                    edits.extend(self._splice(rows, None, path))
                self._edits.append(edits)
            else:
                self._sorted_cache = None
                self._edits.clear()
            self._songs = fresh

    def is_valid_song(self, file_path: str) -> bool:
        """Check if a file path is a valid song file.

        Args:
            file_path: Path to check.

        Returns:
            True if the file exists and has a valid extension.
        """
        ext = os.path.splitext(file_path)[1].lower()
        return ext in self.VALID_EXTENSIONS and os.path.isfile(file_path)

    def add_if_valid(self, song_path: str) -> bool:
        """Add a song only if it's a valid song file and exists.

        Validates that the file exists and has a valid extension before adding.

        Args:
            song_path: Full path to the song file.

        Returns:
            True if the song was added, False if validation failed.
        """

        if os.path.exists(song_path) and self.is_valid_song(song_path):
            self.add(song_path)
            logging.debug(f"Added song to list: {song_path}")
            return True

        logging.debug(
            f"Song not added to list because it doesn't exist or is invalid: {song_path}"
        )
        return False

    def rename(self, old_path: str, new_path: str) -> bool:
        """Update a song's path after a file rename.

        Validates the new path then swaps atomically under a single lock
        so other threads never see the song as absent.

        Args:
            old_path: Current path of the song file.
            new_path: New path of the song file.

        Returns:
            True if successful, False if new path is invalid.
        """
        if not self.is_valid_song(new_path):
            return False
        with self._lock:
            old = old_path if old_path in self._songs else None
            self._songs.discard(old_path)
            new = new_path if new_path not in self._songs else None
            self._songs.add(new_path)
            self._record(old, new)
        return True

    def find_by_id(self, directory: str, video_id: str) -> str | None:
        """Efficiently find a song by its YouTube ID in a directory (non-recursive).

        Args:
            directory: The directory to search in.
            video_id: The YouTube ID to match (searches for "---ID.").

        Returns:
            The full path to the found song, or None if not found.
        """
        id_pattern = f"---{video_id}."
        try:
            with os.scandir(directory) as it:
                for entry in it:
                    if entry.is_file() and id_pattern in entry.name:
                        file_path = entry.path
                        if self.is_valid_song(file_path):
                            return file_path
        except OSError as e:
            logging.error(
                f"Error searching for song by ID {video_id} in {directory}: {e}"
            )
        return None

    def __contains__(self, song_path: str) -> bool:
        """Check if a song is in the list. O(1) average."""
        with self._lock:
            return song_path in self._songs

    def __len__(self) -> int:
        """Return the number of songs. O(1)."""
        with self._lock:
            return len(self._songs)

    def __iter__(self) -> Iterator[str]:
        """Iterate over songs in sorted order. Returns iterator over a snapshot."""
        with self._lock:
            return iter(list(self._ensure_sorted()))

    def __getitem__(self, index: int | slice) -> str | list[str]:
        """Get song(s) by index or slice from sorted list."""
        with self._lock:
            return self._ensure_sorted()[index]

    def __bool__(self) -> bool:
        """Return True if there are any songs."""
        with self._lock:
            return bool(self._songs)
