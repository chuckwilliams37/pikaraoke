"""Build the Club's platform ZIPs from committed files and check their contents."""

import argparse
import hashlib
import io
import stat
import subprocess
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

REPO = Path(__file__).resolve().parents[1]
VERSION = "1.2"
INSTALLERS = {
    "macOS": "Install Mac.command",
    "Windows": "Install Windows.cmd",
    "Linux": "Install Linux.sh",
}
DIRECTIONS = {
    "macOS": """Open Terminal. Type cd followed by a space, drag the extracted folder
onto Terminal and press Return. Then run

    bash "Install Mac.command"

Install Chrome for automatic TV playback. Setup can use Homebrew for
missing tools. Without Homebrew, install uv and FFmpeg with ffprobe first.
After setup, open Start Karaoke Club on your desktop.""",
    "Windows": """In File Explorer use Extract All, open the extracted folder and
double-click Install Windows.cmd. Setup uses WinGet for missing tools.
If asked, close the window and rerun setup to pick up the new PATH.
Without WinGet, install uv and FFmpeg with ffprobe on PATH first.
Use Chrome or Edge for TV playback. Allow private network access.
After setup, open Start Karaoke Club on your desktop.""",
    "Linux": """Open a terminal in the extracted folder. As your regular user run

    bash "Install Linux.sh"

Use a desktop with Chrome or Chromium, curl and tar. The installer can
help with FFmpeg and uv on x86-64 and ARM64 GNU/Linux. This is also the
installer for 64-bit Raspberry Pi OS with a desktop. Rehearse on your Pi.
After setup, open Start Karaoke Club from your Applications menu.""",
}
COMMON = {
    "README.md",
    "FAMILY-STAGE.md",
    "docs/LICENSE",
    "graphics/THREE-LICENSE.txt",
    "uv.lock",
    "pyproject.toml",
    "package.json",
    "package-lock.json",
    "mac/copy_profile.py",
    "mac/README.md",
    "party-preview.html",
    "pikaraoke/lib/graphics_profile.py",
    "pikaraoke/static/graphics-phone.js",
    "pikaraoke/static/graphics-tv.js",
    "pikaraoke/static/concert.js",
    "pikaraoke/static/renderers/cherry/sdk/cherry3d-web.wasm",
    "pikaraoke/static/renderers/blood/app.wasm",
    "pikaraoke/blood/club-orbit.mp4",
}


def introduction(platform):
    return f"""Chuck & Deborah's Karaoke Club  |  Alpha {VERSION}  |  {platform}

INSTALL OR UPGRADE

Extract the entire ZIP on the TV computer. Connect your song drive and
back up your library. Stop PiKaraoke or the Club with Ctrl+C first.
Use your normal account. You need internet access during setup.
Setup copies the existing profile and uses songs in their current folder.
Check the song path and set a host password. A blank password gives all
guests admin access.

{DIRECTIONS[platform]}

START THE PARTY

Keep the terminal open. If the TV does not open, visit
http://127.0.0.1:5555/splash on the host computer. Guests scan the TV
code on the same trusted Wi-Fi. Keep the server off the public internet.

On your phone sign in under Menu > Settings > Admin. Check Home > Party
readiness. For optional TV tuning, leave one local TV open and idle.
Choose Remote > TV graphics > TV benchmark > 720p > Benchmark all scenes.
Auto remembers its picks for all ten scenes. Songs take priority.

UPDATE OR ROLL BACK

Stop the server first. Update Karaoke Club follows the alpha-{VERSION} branch.
Roll Back Karaoke Club restores the previous Club app and profile.
Both versions share media files. Keep backups of your songs and videos.
Relaunch with Start Karaoke Club after switching.

Setup guide     docs/README.md
Party guide     FAMILY-STAGE.md
TV settings     docs/graphics.md
Source code     https://github.com/chuckwilliams37/pikaraoke/tree/club-alpha-{VERSION}

Built on PiKaraoke by Vic Wong and contributors. See docs/LICENSE.
"""


def build(destination, platform):
    """Ship one entry point per ZIP. Keep executable bits and Windows line endings."""
    installer = INSTALLERS[platform]
    folder = f"Karaoke-Club-{VERSION}-{platform}"
    package = destination / (folder + ".zip")
    directories = (
        "pikaraoke/",
        "graphics/",
        "docs/",
        "mac/" if platform == "macOS" else "install/",
    )
    required = COMMON | {installer}
    if platform == "macOS":
        required.update(
            {
                "mac/Install or Update.command",
                "mac/Start.command",
                "mac/build-search.sh",
            }
        )
    else:
        required.add("install/club.py")

    snapshot = subprocess.check_output(
        ["git", "-c", "core.autocrlf=false", "archive", "--format=zip", "HEAD"],
        cwd=REPO,
    )
    with ZipFile(io.BytesIO(snapshot)) as source, ZipFile(package, "w") as kit:
        stamp = source.getinfo(installer).date_time

        def add(name, contents, executable=False):
            member = ZipInfo(f"{folder}/{name}", stamp)
            member.create_system = 3
            member.external_attr = (
                stat.S_IFREG | (0o755 if executable else 0o644)
            ) << 16
            kit.writestr(member, contents, compress_type=ZIP_DEFLATED)

        intro = introduction(platform)
        if platform == "Windows":
            intro = intro.replace("\n", "\r\n")
        add("START HERE.txt", intro.encode())
        for item in source.infolist():
            name = item.filename
            if item.is_dir() or not (name in required or name.startswith(directories)):
                continue
            data = source.read(item)
            if name.endswith(".cmd"):
                data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
            add(name, data, (item.external_attr >> 16) & 0o111)

    with ZipFile(package) as kit:
        files = {name.split("/", 1)[1] for name in kit.namelist()}
        if not required <= files or kit.testzip() is not None:
            raise RuntimeError(f"Incomplete or damaged installer {package.name}")
        if {name for name in files if name.startswith("Install ")} != {installer}:
            raise RuntimeError("Unexpected installer entry points")
    return package


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    destination = parser.parse_args().destination
    destination.mkdir(parents=True, exist_ok=True)
    checks = []
    for platform in INSTALLERS:
        package = build(destination, platform)
        checksum = hashlib.sha256(package.read_bytes()).hexdigest()
        checks.append(f"{checksum}  {package.name}\n")
        print(package.name, package.stat().st_size, flush=True)
    (destination / "SHA256SUMS.txt").write_bytes("".join(checks).encode())


if __name__ == "__main__":
    main()
