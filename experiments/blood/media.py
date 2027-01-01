"""Synthetic transfers, inventory and silent FFmpeg renders in a private temp dir."""

import argparse
import hashlib
import json
import os
import re
import stat
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from statistics import median
from tempfile import TemporaryDirectory
from time import perf_counter as clock

import requests

SIZE = 32 * 1024 * 1024
PAYLOAD = bytes(range(256)) * (SIZE // 256)
DIGEST = hashlib.sha256(PAYLOAD).digest()
SCALE = "scale=1280:720:flags=bilinear"


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/fixture":
            self.send_error(404)
            return
        self.send_response_only(200)
        self.send_header("Content-Length", str(SIZE))
        self.end_headers()
        self.wfile.write(memoryview(PAYLOAD)[: self.server.limit])


def run(*cmd, timeout_seconds=150):
    return subprocess.run(cmd, check=True, timeout=timeout_seconds, capture_output=True)


def alternate(methods, runs, verify):
    samples = {key: [] for key in methods}
    names = list(methods)
    for i in range(-1, runs):
        offset = i % len(names)
        for key in names[offset:] + names[:offset]:
            start = clock()
            result = methods[key]()
            ms = (clock() - start) * 1000
            verify(key, result)
            if i >= 0:
                samples[key].append(ms)
    print({k: round(median(v), 2) for k, v in samples.items()}, file=sys.stderr)
    return {key: round(median(times), 3) for key, times in samples.items()}


def transfer(worker, runs):
    partial = Path("download.part")
    dest = Path("download.bin")
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    server.limit = SIZE
    port = server.server_port
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    def python():
        if dest.exists() or partial.exists():
            raise FileExistsError(dest)
        try:
            with requests.Session() as session:
                session.trust_env = False
                with session.get(
                    f"http://127.0.0.1:{port}/fixture",
                    stream=True,
                    allow_redirects=False,
                    timeout=10,
                ) as response:
                    response.raise_for_status()
                    with partial.open("xb") as handle:
                        for chunk in response.iter_content(524288):
                            handle.write(chunk)
                        if handle.tell() != SIZE:
                            raise ValueError("incomplete download")
            partial.rename(dest)
        finally:
            partial.unlink(missing_ok=True)

    def blood():
        return run(worker, "fetch", str(port), str(SIZE), timeout_seconds=20)

    def verify(_key, _result):
        assert not partial.exists()
        with dest.open("rb") as f:
            assert hashlib.file_digest(f, "sha256").digest() == DIGEST
        dest.unlink()

    try:
        methods = {"requests": python, "blood": blood}
        timings = alternate(methods, runs, verify)
        server.limit = SIZE // 4
        for method in methods.values():
            try:
                method()
            except (
                requests.RequestException,
                ValueError,
                subprocess.CalledProcessError,
            ):
                assert not dest.exists() and not partial.exists()
            else:
                raise AssertionError("accepted an interrupted transfer")
        server.limit = SIZE
        dest.write_bytes(b"original")
        for method in methods.values():
            try:
                method()
            except (FileExistsError, subprocess.CalledProcessError):
                assert dest.read_bytes() == b"original" and not partial.exists()
            else:
                raise AssertionError("overwrote the existing file")
        return timings
    finally:
        server.shutdown()
        thread.join()
        server.server_close()


def inventory(worker, runs):
    folder = Path("media")
    folder.mkdir()
    count = 5000
    for i in range(count):
        (folder / f"Track {i}.mp4").write_bytes(b"test")
    (folder / "pending.part").touch()
    (folder / "folder.mp4").mkdir()
    (folder / "link.mp4").symlink_to("Track 0.mp4")

    def python():
        total = n = 0
        with os.scandir(folder) as entries:
            for entry in sorted(entries, key=lambda e: e.name):
                if entry.name.endswith(".mp4"):
                    meta = entry.stat(follow_symlinks=False)
                    if stat.S_ISREG(meta.st_mode):
                        n += 1
                        total += meta.st_size
        return n, total

    def blood():
        return tuple(map(int, run(worker, "usage").stdout.split()))

    def verify(_key, result):
        assert result == (count, count * 4), result

    return alternate({"python": python, "blood": blood}, runs, verify)


def video(worker, runs, modes, frames):
    run(
        "ffmpeg",
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "testsrc2=size=1920x1080:rate=30",
        "-frames:v",
        str(frames),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-pix_fmt",
        "yuv420p",
        "-an",
        "input.mp4",
    )
    dest = Path("stage.mp4")
    partial = Path("stage.part.mp4")

    def direct(mode):
        flags = (
            ["-hwaccel", "cuda", "-hwaccel_output_format", "cuda"]
            if mode == "cuda"
            else []
        )
        scale = (
            "scale_cuda=w=1280:h=720:interp_algo=bilinear" if mode == "cuda" else SCALE
        )
        codecs = {
            "cpu": ["libx264", "-preset", "veryfast"],
            "apple": ["h264_videotoolbox"],
            "nvenc": ["h264_nvenc", "-preset", "p4"],
            "cuda": ["h264_nvenc", "-preset", "p4"],
        }
        run(
            "ffmpeg",
            "-nostdin",
            "-n",
            "-loglevel",
            "error",
            *flags,
            "-i",
            "input.mp4",
            "-an",
            "-vf",
            scale,
            "-c:v",
            *codecs[mode],
            "-b:v",
            "6M",
            partial,
        )
        partial.rename(dest)

    methods = {}
    stats = {}
    for mode in modes:
        methods["direct_" + mode] = lambda m=mode: direct(m)
        methods["blood_" + mode] = lambda m=mode: run(worker, "render", m)

    def verify(key, _result):
        assert dest.is_file() and not partial.exists()
        info = json.loads(
            run(
                "ffprobe",
                "-v",
                "error",
                "-count_frames",
                "-show_entries",
                "stream=codec_name,width,height,nb_read_frames",
                "-of",
                "json",
                dest,
            ).stdout
        )["streams"]
        assert info == [
            {
                "codec_name": "h264",
                "width": 1280,
                "height": 720,
                "nb_read_frames": str(frames),
            }
        ], info
        if key not in stats:
            metric = run(
                "ffmpeg",
                "-i",
                "input.mp4",
                "-i",
                dest,
                "-filter_complex",
                f"[0:v]{SCALE}[ref];[1:v][ref]psnr",
                "-f",
                "null",
                "-",
            )
            psnr = re.search(rb"average:([0-9.]+)", metric.stderr)
            stats[key] = {
                "bytes": dest.stat().st_size,
                "psnr_db": round(float(psnr[1]), 2),
            }
        dest.unlink()

    timings = alternate(methods, runs, verify)
    Path("input.mp4").unlink()
    try:
        run(worker, "render", "cpu")
    except subprocess.CalledProcessError:
        assert not dest.exists() and not partial.exists()
    else:
        raise AssertionError("missing input accepted")
    return {"median_ms": timings, "sample": stats}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary", type=Path)
    parser.add_argument("--runs", type=int, default=5)
    parser.add_argument(
        "--modes", choices=["cpu", "cuda", "nvenc", "apple"], nargs="+", default=["cpu"]
    )
    parser.add_argument("--frames", type=int, default=300)
    parser.add_argument("--video-only", action="store_true")
    args = parser.parse_args()
    if args.runs < 1 or not 1 <= args.frames <= 3600:
        parser.error("Use positive runs and 1 to 3600 frames")
    binary = args.binary.resolve(strict=True)
    origin = Path.cwd()
    with TemporaryDirectory(prefix="club-media-") as tmp:
        try:
            os.chdir(tmp)
            Path(".club-fixture").touch()
            report = {}
            if not args.video_only:
                report["32mib_ms"] = transfer(binary, args.runs)
                report["5000_files_ms"] = inventory(binary, args.runs)
            report[f"video_{args.frames}_frames"] = video(
                binary, args.runs, args.modes, args.frames
            )
            print(json.dumps(report, indent=2))
        except subprocess.CalledProcessError as error:
            print(error.stderr.decode(errors="replace")[:1200], file=sys.stderr)
            raise
        finally:
            os.chdir(origin)
