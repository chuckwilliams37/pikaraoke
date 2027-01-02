"""Per-user Club releases for Windows and Linux. Run through the supplied launchers."""

import os
import re
import shlex
import shutil
import socket
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

WINDOWS = os.name == "nt"
HOME = Path.home()
BASE = (
    Path(os.environ.get("LOCALAPPDATA", HOME / "AppData/Local")) / "Karaoke Club"
    if WINDOWS
    else Path(os.getenv("XDG_DATA_HOME") or HOME / ".local/share") / "karaoke-club"
)
RELEASES = BASE / "releases"
APP_SOURCE = Path(__file__).resolve().parents[1]
CHANNEL = "alpha-1.2"
ARCHIVE = f"https://codeload.github.com/chuckwilliams37/pikaraoke/zip/refs/heads/{CHANNEL}"
CONTENTS = (
    "pyproject.toml",
    "uv.lock",
    "docs",
    "graphics",
    "pikaraoke",
    "install",
    "mac",
    "FAMILY-STAGE.md",
)
MARK = "Karaoke Club managed launcher"


def write(path, text, executable=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        dir=path.parent, mode="w", encoding="utf-8", delete=False
    ) as out:
        temp = Path(out.name)
        out.write(text)
    try:
        if executable and not WINDOWS:
            temp.chmod(0o700)
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def program(app, name):
    return (
        app
        / ".venv"
        / ("Scripts" if WINDOWS else "bin")
        / (name + ".exe" if WINDOWS else name)
    )


def release(which):
    path = BASE / which
    if not path.exists():
        return None
    name = path.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"club-[a-z0-9_-]+", name):
        raise SystemExit(f"Invalid release pointer in {path}. No changes made.")
    root = RELEASES / name
    for item in (
        program(root / "app", "pikaraoke"),
        root / "data/pikaraoke.db",
        root / "data/club-songs.txt",
    ):
        if not item.is_file():
            raise SystemExit(f"Missing {item}. Check the drive before updating.")
    return root


def switch(target, old):
    if old:
        write(BASE / "previous", old.name + "\n")
    write(BASE / "current", target.name + "\n")


def available_port():
    port = int(os.getenv("PIKARAOKE_PORT", "5555"))
    if not 1 <= port <= 65535:
        raise SystemExit("PIKARAOKE_PORT must be between 1 and 65535.")
    with socket.socket() as sock:
        if not WINDOWS:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        try:
            sock.bind(("", port))
        except OSError as exc:
            raise SystemExit(
                f"Port {port} unavailable. Stop the Club and PiKaraoke, then retry."
            ) from exc
    return str(port)


def copy_kit(source, app):
    if not (source / "pikaraoke/static/uploads.js").is_file():
        raise SystemExit(
            "Incomplete Club kit. Extract the whole ZIP before running setup."
        )
    app.mkdir()
    for name in CONTENTS:
        src = source / name
        if src.is_dir():
            shutil.copytree(
                src, app / name, ignore=shutil.ignore_patterns("__pycache__", "*.pyc")
            )
        else:
            shutil.copyfile(src, app / name)


def download(path):
    print("Downloading the Club Alpha 1.2 update from GitHub…", flush=True)
    archive = path / "source.zip"
    with (
        urllib.request.urlopen(ARCHIVE, timeout=90) as response,
        archive.open("wb") as out,
    ):
        if not response.url.startswith("https://codeload.github.com/"):
            raise SystemExit("Unexpected download location.")
        shutil.copyfileobj(response, out)
    with zipfile.ZipFile(archive) as kit:
        for member in kit.infolist():
            parts = member.filename.split("/")
            if (
                parts[0] != f"pikaraoke-{CHANNEL}"
                or ".." in parts
                or any("\\" in p or ":" in p for p in parts)
            ):
                raise SystemExit("Unexpected Club archive layout.")
            if len(parts) > 1 and parts[1] in CONTENTS:
                kit.extract(member, path)
    return path / f"pikaraoke-{CHANNEL}"


def shortcut(path, content):
    if path.is_symlink() or (
        path.exists() and MARK not in path.read_text(encoding="utf-8", errors="replace")
    ):
        print(f"Keeping existing {path}. Club launchers are also in {BASE}.")
        return
    write(path, content, True)


def windows_launcher(action):
    return f"""@echo off
rem {MARK}
setlocal DisableDelayedExpansion
set "PATH=%LOCALAPPDATA%\\Microsoft\\WinGet\\Links;%USERPROFILE%\\.local\\bin;%PATH%"
set "root=%LOCALAPPDATA%\\Karaoke Club"
set /p release=<"%root%\\current"
set "app=%root%\\releases\\%release%\\app"
"%app%\\.venv\\Scripts\\python.exe" -I -X utf8 "%app%\\install\\club.py" {action} %*
set "code=%errorlevel%"
if not defined CLUB_NO_PAUSE pause
exit /b %code%
"""


def linux_launcher(action):
    return f"""#!/bin/bash
# {MARK}
set -eu
export PATH="$HOME/.local/bin:$PATH"
base={shlex.quote(str(BASE))}
read -r release < "$base/current"
app="$base/releases/$release/app"
exec "$app/.venv/bin/python" -I -X utf8 "$app/install/club.py" {action} "$@"
"""


def shortcuts():
    desktop = HOME / "Desktop"
    if os.environ.get("CLUB_TEST_DESKTOP"):
        desktop = Path(os.environ["CLUB_TEST_DESKTOP"])
    elif WINDOWS:
        # Desktop can be relocated to OneDrive or have a localized path.
        import winreg

        try:
            with winreg.OpenKey(
                winreg.HKEY_CURRENT_USER,
                r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders",
            ) as key:
                desktop = Path(
                    os.path.expandvars(winreg.QueryValueEx(key, "Desktop")[0])
                )
        except OSError:
            pass
    actions = {
        "Start Karaoke Club": "start",
        "Update Karaoke Club": "update",
        "Roll Back Karaoke Club": "rollback",
    }
    if not WINDOWS:
        actions["Connect ChatGPT"] = "connect"
    for label, action in actions.items():
        path = BASE / (label + (".cmd" if WINDOWS else ".sh"))
        content = windows_launcher(action) if WINDOWS else linux_launcher(action)
        shortcut(path, content)
        try:
            if WINDOWS:
                shortcut(desktop / path.name, content)
            else:
                escaped = (
                    re.sub(r'(["`$\\])', r"\\\1", str(path))
                    .replace("%", "%%")
                    .replace("\\", "\\\\")
                )
                entry = f"""[Desktop Entry]
# {MARK}
Name={label}
Type=Application
Exec="{escaped}"
Terminal=true
Icon=audio-input-microphone
Categories=AudioVideo;Audio;
"""
                shortcut(
                    BASE.parent / "applications" / f"karaoke-club-{action}.desktop",
                    entry,
                )
        except OSError as error:
            print(
                f"Could not create shortcut for {label} ({error}). Open it from {BASE}."
            )


def check_tools():
    for name in ("ffmpeg", "ffprobe"):
        exe = shutil.which(name)
        if not exe:
            raise SystemExit(f"Missing {name}. Run the installer to set up FFmpeg.")
        subprocess.run(
            [exe, "-version"], stdout=subprocess.DEVNULL, check=True, timeout=20
        )


def install(source, old):
    if not shutil.which("uv"):
        raise SystemExit(
            "Missing uv. Run the installer again to restore the prerequisites."
        )
    target = Path(tempfile.mkdtemp(prefix="club-", dir=RELEASES))
    app = target / "app"
    try:
        print("[1/4] Checking the Club kit and media tools…", flush=True)
        check_tools()
        copy_kit(source, app)
        print("[2/4] Preparing a separate Python 3.12 environment…", flush=True)
        subprocess.run(
            [
                "uv",
                "sync",
                "--no-config",
                "--frozen",
                "--no-dev",
                "--extra",
                "chatgpt",
                "--python",
                "3.12",
            ],
            cwd=app,
            check=True,
        )
        print("[3/4] Verifying your profile and song folder…", flush=True)
        original = (
            Path(os.getenv("APPDATA", HOME)) / "pikaraoke"
            if WINDOWS
            else HOME / ".pikaraoke"
        )
        profile = (
            old / "data"
            if old
            else Path(os.getenv("PIKARAOKE_SOURCE_DATA", original)).expanduser()
        )
        os.environ["PIKARAOKE_DATA_DIR"] = str(target / "data")
        subprocess.run(
            [
                program(app, "python"),
                "-I",
                "-X",
                "utf8",
                app / "mac/copy_profile.py",
                profile,
                target / "data",
            ],
            check=True,
        )
        cli = program(app, "pikaraoke")
        subprocess.run([cli, "--help"], cwd=app, stdout=subprocess.DEVNULL, check=True)
        print("[4/4] Preparing host controls and launchers…", flush=True)
        status = subprocess.run(
            [cli, "set-admin-password", "--status"], cwd=app, check=False
        )
        if status.returncode:
            print(
                "Choose a host password for guest uploads, moderation and party controls. Leaving it blank gives everyone admin access.",
                flush=True,
            )
            subprocess.run([cli, "set-admin-password"], cwd=app, check=True)
        (HOME / "Karaoke Club Videos").mkdir(exist_ok=True)
        shortcuts()
        available_port()
        switch(target, old)
    except BaseException:
        if (
            not (BASE / "current").is_file()
            or (BASE / "current").read_text().strip() != target.name
        ):
            shutil.rmtree(target, ignore_errors=True)
        raise
    where = "your desktop" if WINDOWS else "your applications menu"
    print(f"Ready! Open Start Karaoke Club from {where}.\nLaunchers: {BASE}")
    print("Scan the TV code on the same Wi-Fi. Sign in under Settings > Admin.")


def start(root, extra):
    app, data = root / "app", root / "data"
    os.environ["PIKARAOKE_DATA_DIR"] = str(data)
    os.environ["PIKARAOKE_BROWSER_PROFILE"] = str(BASE / "browser_profile")
    songs = Path((data / "club-songs.txt").read_text(encoding="utf-8").strip())
    if not songs.is_dir() or not os.access(songs, os.R_OK | os.X_OK):
        raise SystemExit(f"Connect the drive containing {songs} and try again.")
    port = available_port()
    check_tools()
    args = BASE / "launch-args.txt"
    flags = (
        [s for s in args.read_text(encoding="utf-8").splitlines() if s]
        if args.exists()
        else []
    )
    print(
        f"Songs: {songs}\nTV: http://127.0.0.1:{port}/splash\nPress Ctrl+C to stop.",
        flush=True,
    )
    command = [
        str(program(app, "pikaraoke")),
        "--download-path",
        str(songs),
        "--port",
        port,
        "--backup-path",
        str(data / "backups"),
        "--skip-ytdl-upgrade",
        *flags,
        *extra,
    ]
    if WINDOWS:
        raise SystemExit(subprocess.call(command, cwd=app))
    os.chdir(app)
    os.execv(command[0], command)


def main():
    os.umask(0o077)
    os.environ["PYTHONUTF8"] = "1"
    for key in ("VIRTUAL_ENV", "PYTHONPATH", "PYTHONHOME", "UV_PROJECT_ENVIRONMENT"):
        os.environ.pop(key, None)
    action = sys.argv[1] if len(sys.argv) > 1 else "install"
    current = release("current")
    if action == "start" and current:
        start(current, sys.argv[2:])
    if action == "connect" and current and not WINDOWS:
        python = str(program(current / "app", "python"))
        os.execv(
            python, [python, "-I", "-m", "pikaraoke.lib.chatgpt_plan", *sys.argv[2:]]
        )
    available_port()
    if action == "rollback":
        previous = release("previous")
        if not previous:
            raise SystemExit("No previous Club version is available.")
        switch(previous, current)
        print(
            "Restored the previous Club version and its profile. Songs stay in place."
        )
        return
    if action not in ("install", "update"):
        raise SystemExit("Run setup before using the Club launchers.")
    RELEASES.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=BASE) as tmp:
        install(download(Path(tmp)) if action == "update" else APP_SOURCE, current)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
    except (
        OSError,
        ValueError,
        subprocess.SubprocessError,
        zipfile.BadZipFile,
    ) as error:
        sys.exit(
            f"Club setup or launch stopped. {error}\nCheck your connection, disk space and prerequisites, then retry."
        )
