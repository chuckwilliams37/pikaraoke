"""Private guest inbox. Only the host can promote a silent copy into the library."""

import re
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile

from pikaraoke.lib import drive_video

MAX_FILES = 24
MAX_BYTES = 4 * 1024**3
BAD_VIDEO = "Choose a complete H.264 or HEVC video (MP4, M4V, MOV) or VP8/VP9 WebM."


def inbox(directory: Path) -> Path:
    path = directory / ".guest-review"
    if path.is_symlink():
        raise OSError("Guest inbox must be a local directory")
    return path


def pending(directory: Path) -> list[Path]:
    path = inbox(directory)
    if not path.is_dir():
        return []
    return sorted(
        (
            p
            for p in path.iterdir()
            if re.fullmatch(r"Guest-[0-9a-f]{16}\.(mp4|webm)", p.name)
            and not p.is_symlink()
            and p.is_file()
        ),
        key=lambda p: p.stat().st_mtime_ns,
    )


def copy_limit(size: int) -> int:
    # Container overhead can increase when changing formats.
    return size + max(1024**2, size // 20)


def prepare(source: Path, code: str, limit: int) -> tuple[Path, Path]:
    """Remux without transcoding. Do not publish the original or trust its name."""
    codec = drive_video.video_codec(source)
    if codec in ("h264", "hevc"):
        ext, container = ".mp4", "mp4"
    elif codec in ("vp8", "vp9"):
        ext, container = ".webm", "webm"
    else:
        raise drive_video.DriveError(BAD_VIDEO)
    dest = source.parent / f"Guest-{code}{ext}"
    with NamedTemporaryFile(dir=source.parent, delete=False) as out:
        temp = Path(out.name)
    try:
        result = subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-loglevel",
                "error",
                "-y",
                "-xerror",
                "-protocol_whitelist",
                "file",
                "-format_whitelist",
                "mov,matroska,webm",
                "-i",
                str(source),
                "-map",
                "0:V:0",
                "-c:v",
                "copy",
                "-map_metadata",
                "-1",
                "-map_metadata:s",
                "-1",
                "-map_chapters",
                "-1",
                "-an",
                "-sn",
                "-dn",
                "-fs",
                str(limit),
                *(["-tag:v", "hvc1"] if codec == "hevc" else []),
                "-f",
                container,
                str(temp),
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=120,
            check=False,
        )
        if result.returncode or not 12 < temp.stat().st_size < limit:
            raise drive_video.DriveError(BAD_VIDEO)
        # The caller checks authorization again before this becomes visible.
        return temp, dest
    except BaseException:
        temp.unlink(missing_ok=True)
        raise
