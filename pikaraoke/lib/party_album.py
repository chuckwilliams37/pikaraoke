"""Read only a dedicated synced directory, never credentials or a general photo library."""

import os
from io import BytesIO
from pathlib import Path
from stat import S_ISREG

from PIL import Image, ImageOps

MAX_BYTES = 16 * 1024 * 1024


def configured_folder():
    path = os.getenv("PIKARAOKE_PARTY_ALBUM")
    return (
        Path(path).expanduser()
        if path
        else Path.home() / "Pictures" / "PiKaraoke Party"
    )


def scan_album(folder, seen, limit):
    """Return a small batch of normalized JPEGs. Runs off the playback thread."""
    if folder.is_symlink() or not folder.is_dir():
        return [], "Album folder unavailable."
    found = []
    try:
        for entry in folder.iterdir():
            if len(found) >= limit or len(seen) >= 4096:
                break
            if entry.name.startswith(".") or entry.suffix.lower() not in {
                ".jpg",
                ".jpeg",
                ".png",
                ".webp",
            }:
                continue
            try:
                info = entry.lstat()
                stamp = (entry.name, info.st_mtime_ns, info.st_size)
                if (
                    stamp in seen
                    or not S_ISREG(info.st_mode)
                    or not 0 < info.st_size <= MAX_BYTES
                ):
                    continue
                fd = os.open(
                    entry,
                    os.O_RDONLY
                    | getattr(os, "O_NOFOLLOW", 0)
                    | getattr(os, "O_BINARY", 0),
                )
                with os.fdopen(fd, "rb") as source:
                    actual = os.fstat(source.fileno())
                    if not S_ISREG(actual.st_mode) or not os.path.samestat(
                        info, actual
                    ):
                        continue
                    with Image.open(source, formats=["JPEG", "PNG", "WEBP"]) as image:
                        if (
                            image.width * image.height > 25000000
                            or max(image.size) > 10000
                        ):
                            continue
                        image.thumbnail((1024, 1024))
                        clean = ImageOps.exif_transpose(image).convert("RGB")
                        clean.info.clear()
                        buf = BytesIO()
                        clean.save(buf, "JPEG", quality=83)
                        found.append((stamp, buf.getvalue()))
            except (OSError, ValueError, Image.DecompressionBombError):
                continue
    except OSError:
        return [], "Could not read the synced folder."
    return found, ""
