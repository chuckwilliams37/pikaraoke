"""Exercise the distributed entry points under a disposable home, never a live library."""

import hashlib
import json
import os
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.request
import zipfile
from contextlib import closing
from pathlib import Path

WINDOWS = sys.platform == "win32"
MAC = sys.platform == "darwin"
REPO = Path(__file__).resolve().parents[1]


def alpha11(folder, platform):
    """Verify the published Alpha 1.1 ZIP before running its unmodified installer."""
    expected = {
        "macOS": "ab830e25c242d9b84df78c23ea2439c52d1ef3f182e290d0d5a682081f3283cb",
        "Linux": "1a6d40ff2d62392814c2d13b20f24d8657da4e3510da7d4221cae8158d83dc29",
        "Windows": "2656439d40c7e4e48a3de1152ca3bdc9fe8576567851d4d32e79d44b8fd8a68f",
    }
    package = folder / f"Karaoke-Club-1.1-{platform}.zip"
    url = (
        "https://github.com/chuckwilliams37/pikaraoke/releases/download/club-alpha-1.1/"
    )
    with urllib.request.urlopen(url + package.name, timeout=180) as response:
        package.write_bytes(response.read())
    if hashlib.sha256(package.read_bytes()).hexdigest() != expected[platform]:
        raise SystemExit("Unexpected Alpha 1.1 installer checksum.")
    with zipfile.ZipFile(package) as archive:
        archive.extractall(folder)
    return folder / package.stem


def exercise(home, previous=None):
    source = previous or REPO
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    songs = home / "Music" / "Canciones de Sofía"
    songs.mkdir(parents=True)
    original = songs / "keep.txt"
    original.write_bytes(b"unchanged")
    env = dict(os.environ)
    for key in (
        "PIKARAOKE_SOURCE_CONFIG",
        "PIKARAOKE_DATA_DIR",
        "PIKARAOKE_SOURCE_DATA",
        "PYTHONPATH",
        "OPENAI_API_KEY",
    ):
        env.pop(key, None)
    env.update(
        HOME=str(home),
        USERPROFILE=str(home),
        APPDATA=str(home / "Roaming"),
        LOCALAPPDATA=str(home / "Local"),
        XDG_DATA_HOME=str(home / ".local/share"),
        PIKARAOKE_PORT=port,
        PIKARAOKE_SONGS=str(songs),
        PIKARAOKE_BLOOD_SEARCH="off",
        CLUB_NO_PAUSE="1",
        CLUB_TEST_DESKTOP=str(home / "Desktop"),
    )
    if WINDOWS:
        base = home / "Local/Karaoke Club"
        setup = [str(source / "Install Windows.cmd")]

        def launcher(name):
            return [str(base / (name + ".cmd"))]
    elif MAC:
        base = home / "Library/Application Support/Karaoke Club"
        setup = ["bash", str(source / "Install Mac.command")]

        def launcher(name):
            return ["bash", str(home / "Desktop" / (name + ".command"))]
    else:
        base = home / ".local/share/karaoke-club"
        setup = ["bash", str(source / "Install Linux.sh")]

        def launcher(name):
            return ["bash", str(base / (name + ".sh"))]

    def current():
        return (
            base / "releases" / (base / "current").read_text(encoding="utf-8").strip()
        )

    subprocess.run(
        setup, env=env, input=b"temporary-smoke-test\n", check=True, timeout=400
    )
    first = current()
    graphics = first / "data/graphics.json"
    graphics.write_text(
        '{"version":1,"height":1080,"sources":{"9":"9:1080"},"history":'
        '{"9:1080":{"results":{"gl":{"fps":59,"p95":19,"first":110}}}}}'
    )
    settings = first / "data/reels.json"
    settings.write_text('{"enabled":false,"gap":12,"clips":[]}')
    with closing(sqlite3.connect(first / "data/pikaraoke.db")) as db:
        db.execute("INSERT INTO singers(name) VALUES(?)", ("Sofía",))
        db.commit()
    del env["PIKARAOKE_SONGS"]
    if previous:
        # Invoke the same shortcut that a user of 1.1 already has, with no
        # new installer or local source path available to that shortcut.
        assert not (first / "app/pikaraoke/lib/graphics_profile.py").exists()
        subprocess.run(
            launcher("Update Karaoke Club"),
            cwd=home,
            env=env,
            input=b"",
            check=True,
            timeout=400,
        )
    elif MAC:
        # Model the installed updater still being read by Bash during replacement.
        updater = base / "Update.command"
        previous_script = updater.read_bytes() + b"\n# prior build\n"
        updater.write_bytes(previous_script)
        with updater.open("rb") as running:
            subprocess.run(setup, env=env, input=b"", check=True, timeout=200)
            assert running.read() == previous_script
        assert (
            updater.read_bytes()
            == (REPO / "mac/Install or Update.command").read_bytes()
        )
    else:
        subprocess.run(setup, env=env, input=b"", check=True, timeout=200)
    second = current()
    assert first != second
    if previous:
        if MAC:
            assert "refs/heads/main" in (base / "Update.command").read_text()
        else:
            assert 'CHANNEL = "main"' in (second / "app/install/club.py").read_text(
                "utf-8"
            )
        assert (second / "app/pikaraoke/lib/graphics_profile.py").exists()
        print("PASS Alpha 1.1 shortcut upgraded via main and kept the main updater")
    assert graphics.read_bytes() == (second / "data/graphics.json").read_bytes()
    assert settings.read_bytes() == (second / "data/reels.json").read_bytes()
    assert (second / "data/club-songs.txt").read_text(encoding="utf-8").strip() == str(
        songs
    )
    with closing(sqlite3.connect(second / "data/pikaraoke.db")) as db:
        assert db.execute("SELECT name FROM singers").fetchone()[0] == "Sofía"
    log = home / "host.log"
    with log.open("wb") as out:
        runner = subprocess.Popen(
            [
                *launcher("Start Karaoke Club"),
                "--headless",
                "--url",
                "http://127.0.0.1:" + port,
            ],
            env=env,
            cwd=home,
            stdout=out,
            stderr=subprocess.STDOUT,
            start_new_session=not WINDOWS,
        )
        try:
            for _ in range(90):
                if runner.poll() is not None:
                    raise RuntimeError("Club exited during startup")
                try:
                    with urllib.request.urlopen(
                        "http://127.0.0.1:" + port + "/", timeout=3
                    ) as response:
                        assert b"upload-details" in response.read()
                    break
                except OSError:
                    time.sleep(0.5)
            else:
                raise RuntimeError("Server startup timed out")
            for url, text in [
                ("/browse", b"family-strip"),
                ("/splash", b"html"),
                ("/static/uploads.js", b"createClubUploads"),
                ("/static/renderers/cherry/sdk/cherry3d-web.wasm", b"\x00asm"),
                ("/static/renderers/cherry/sdk/wgsl/cull.wgsl", b"@compute"),
                ("/static/renderers/cherry/sdk/wgsl/hiz.wgsl", b"@compute"),
                ("/static/graphics-scenes.js", b"Lucky Points"),
                ("/static/renderers/cherry/worlds.js", b"function world("),
                ("/static/renderers/cherry/models.js", b"function models("),
                ("/static/renderers/cherry/scenery.js", b"vec3 scenery"),
                ("/static/renderers/stage/main.js", b"createStagePass"),
                ("/static/renderers/stage-pass.js", b"window.LuckyShow"),
                ("/static/concert.js", b"createStagePass"),
                ("/static/graphics-tv.js", b"createClubGraphics"),
                ("/static/graphics-phone.js", b"createGraphicsPhone"),
                ("/static/renderers/blood/app.wasm", b"\x00asm"),
                ("/static/renderers/three/main.js", b"WebGPURenderer"),
                ("/api/reels/guests", b"false"),
            ]:
                with urllib.request.urlopen(
                    "http://127.0.0.1:" + port + url, timeout=5
                ) as response:
                    assert text in response.read(), url
            with urllib.request.urlopen(
                "http://127.0.0.1:" + port + "/api/party/stage", timeout=5
            ) as response:
                assert json.load(response)["autoRenderers"] == {"9": "gl"}
        except Exception:
            print(log.read_text(encoding="utf-8", errors="replace"))
            raise
        finally:
            if runner.poll() is None:
                if WINDOWS:
                    subprocess.run(
                        ["taskkill", "/T", "/F", "/PID", str(runner.pid)], check=True
                    )
                else:
                    os.killpg(runner.pid, signal.SIGTERM)
                runner.wait(timeout=15)
    subprocess.run(launcher("Roll Back Karaoke Club"), env=env, check=True, timeout=30)
    assert current() == first and original.read_bytes() == b"unchanged"
    print(
        "PASS setup, upgrade, Unicode song path, profile, Auto picks, server, uploads interface, TV, rollback"
    )


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        platform = "macOS" if MAC else "Windows" if WINDOWS else "Linux"
        previous = None
        if "--from-alpha-1.1" in sys.argv:
            previous = alpha11(Path(folder), platform)
        elif "--packaged" in sys.argv:
            from package_club import build

            package = build(Path(folder), platform)
            with zipfile.ZipFile(package) as archive:
                archive.extractall(folder)
            REPO = Path(folder) / package.stem
        exercise(Path(folder) / "Club Test", previous)
