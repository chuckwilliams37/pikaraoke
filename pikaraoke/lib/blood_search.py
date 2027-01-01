"""Optional single-owner subprocess. Only normalized text and integers cross the pipe."""

import logging
import os
import select
import struct
import subprocess
import sys
from array import array
from time import monotonic

logger = logging.getLogger(__name__)


class BloodSearch:
    """Owned by SongManager's index lock. Any IPC error trips fallback until restart."""

    def __init__(self):
        self.binary = os.environ.get("PIKARAOKE_BLOOD_SEARCH", "")
        self.process = None
        self.version = None
        self.folders = {}
        if os.name != "posix" or not os.path.isabs(self.binary):
            self.binary = ""

    def close(self):
        child, self.process = self.process, None
        self.version = None
        self.folders.clear()
        if child is not None:
            try:
                if child.poll() is None:
                    child.kill()
                child.wait(timeout=0.25)
            except (OSError, subprocess.TimeoutExpired):
                logger.warning("Search helper did not exit cleanly")
            finally:
                child.stdin.close()
                child.stdout.close()

    def _launch(self):
        self.process = subprocess.Popen(
            [self.binary],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            bufsize=0,
            env={"LANG": "C"},
            close_fds=True,
        )
        for pipe in (self.process.stdin, self.process.stdout):
            os.set_blocking(pipe.fileno(), False)

    def _send(self, data, deadline):
        fd = self.process.stdin.fileno()
        view = memoryview(data)
        while view:
            if not select.select([], [fd], [], max(0, deadline - monotonic()))[1]:
                raise TimeoutError
            try:
                n = os.write(fd, view)
            except BlockingIOError:
                continue
            if not n:
                raise BrokenPipeError
            view = view[n:]

    def _read(self, size, deadline):
        fd = self.process.stdout.fileno()
        data = bytearray()
        while len(data) < size:
            if not select.select([fd], [], [], max(0, deadline - monotonic()))[0]:
                raise TimeoutError
            try:
                buf = os.read(fd, size - len(data))
            except BlockingIOError:
                continue
            if not buf:
                raise BrokenPipeError
            data.extend(buf)
        return data

    def _header(self, version, maximum, deadline):
        generation, size = struct.unpack("<QQ", self._read(16, deadline))
        if generation != version or size % 4 or size > maximum * 4:
            raise ValueError("invalid index reply")
        return size

    def _sync(self, rows, version, previous, changes):
        reset = self.version is None or previous != self.version or changes is None
        deadline = monotonic() + (5 if reset else 0.25)
        batch = bytearray()
        if reset:
            batch.extend(b"reset\n")
            self.folders.clear()
            changes = enumerate(rows)
        for pos, row in changes:
            if row is None:
                batch.extend(f"del\t{pos}\n".encode())
            else:
                folder = os.path.dirname(os.path.normpath(row[3]))
                fid = self.folders.setdefault(folder, len(self.folders) + 1)
                batch.extend(f"put\t{pos}\t{fid}\t{row[1]}\n".encode())
            if len(batch) >= 65536:
                self._send(batch, deadline)
                batch.clear()
        batch.extend(f"commit\t{version}\t{len(rows)}\n".encode())
        self._send(batch, deadline)
        self._header(version, 0, deadline)
        self.version = version

    def find(self, rows, version, previous, changes, key, folder, limit):
        """None asks the caller to search its current immutable Python snapshot."""
        if not self.binary or len(key) > 4096 or not rows:
            return None
        try:
            if self.process is None:
                self._launch()
            if self.version != version:
                self._sync(rows, version, previous, changes)
            scope = 0 if folder is None else self.folders.get(folder)
            if scope is None:
                return []
            deadline = monotonic() + 0.15
            verb = "top" if limit == 15 else "find"
            self._send(f"{verb}\t{version}\t{scope}\t{key}\n".encode(), deadline)
            count = min(15, len(rows)) if verb == "top" else len(rows)
            size = self._header(version, count, deadline)
            indexes = array("I")
            indexes.frombytes(self._read(size, deadline))
            if sys.byteorder != "little":
                indexes.byteswap()
            result = []
            last = -1
            for index in indexes:
                if index <= last or index >= len(rows):
                    raise ValueError("invalid position")
                result.append(rows[index][3])
                last = index
            return result[:limit] if limit is not None else result
        except (OSError, ValueError, OverflowError, subprocess.SubprocessError):
            logger.warning(
                "Search helper unavailable. Using the local Python index until restart."
            )
            self.binary = ""
            self.close()
            return None
