"""Download one Drive file from fixed Google endpoints. Never fetch a pasted URL."""

import json
import os
import re
import shutil
import subprocess
from html.parser import HTMLParser
from pathlib import Path
from tempfile import NamedTemporaryFile
from time import monotonic
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import gevent
import requests
from werkzeug.http import parse_options_header
from werkzeug.utils import secure_filename

PUBLIC = "https://drive.usercontent.google.com/download"
API = "https://www.googleapis.com/drive/v3/files/"
MAX_SIZE = 8 * 1024**3
RESERVE = 512 * 1024**2
TIMEOUT = (10, 45)
INVALID = "Paste a Google Drive file link, not a folder or a web page."
DENIED = (
    "Google did not allow the download. Check access and download permissions. "
    "For restricted files, connect Drive on the Mac or upload a downloaded copy."
)
BAD_VIDEO = "Choose a playable H.264 MP4 or VP8/VP9 WebM video."


class DriveError(Exception):
    """Safe to display on the host phone."""


def credentials():
    return Path.home() / "Library/Application Support/Karaoke Club/drive-token.json"


def parse_link(value):
    if not isinstance(value, str) or len(value) > 4096:
        raise DriveError(INVALID)
    try:
        url = urlsplit(value.strip())
    except ValueError:
        raise DriveError(INVALID) from None
    if url.scheme != "https" or url.netloc.lower() != "drive.google.com":
        raise DriveError(INVALID)
    query = parse_qs(url.query)
    match = re.fullmatch(
        r"/file/(?:u/\d+/)?d/([\w-]+)(?:/(?:view|preview|edit))?/?", url.path
    )
    if match:
        ident = match[1]
    elif url.path in ("/open", "/uc"):
        ident = query.get("id", [""])[0]
    else:
        raise DriveError(INVALID)
    key = query.get("resourcekey", [""])[0]
    if not re.fullmatch("[a-zA-Z0-9_-]{10,200}", ident) or not re.fullmatch(
        "[a-zA-Z0-9_-]{0,256}", key
    ):
        raise DriveError(INVALID)
    return ident, key


class Confirmation(HTMLParser):
    """Only accept fields from Google's large-file download form."""

    def __init__(self):
        super().__init__()
        self.inside = False
        self.fields = {}

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == "form":
            self.inside = (
                values.get("id") == "download-form" and values.get("action") == PUBLIC
            )
        if (
            self.inside
            and tag == "input"
            and values.get("name") in {"confirm", "uuid", "at"}
        ):
            self.fields[values["name"]] = values.get("value")

    def handle_endtag(self, tag):
        if tag == "form":
            self.inside = False


def public_video(session, ident, key):
    params = {"id": ident, "export": "download"}
    if key:
        params["resourcekey"] = key
    for attempt in range(2):
        response = session.get(
            PUBLIC, params=params, stream=True, allow_redirects=False, timeout=TIMEOUT
        )
        if (
            response.status_code == 200
            and "text/html" not in response.headers.get("Content-Type", "").lower()
        ):
            return response, None
        with response:
            if attempt or response.status_code != 200:
                raise DriveError(DENIED)
            form = Confirmation()
            form.feed(
                next(response.iter_content(131072), b"").decode("utf8", "replace")
            )
            if not form.fields.get("confirm"):
                raise DriveError(DENIED)
            params.update(form.fields)
    raise DriveError(DENIED)


def private_video(session, ident, key):
    auth = json.loads(credentials().read_text())
    data = {k: auth[k] for k in ("client_id", "client_secret", "refresh_token")}
    with session.post(
        "https://oauth2.googleapis.com/token",
        data={**data, "grant_type": "refresh_token"},
        timeout=TIMEOUT,
        allow_redirects=False,
    ) as token:
        if token.status_code != 200:
            raise DriveError("Reconnect Google Drive on the Mac and try again.")
        headers = {"Authorization": "Bearer " + token.json()["access_token"]}
    if key:
        headers["X-Goog-Drive-Resource-Keys"] = ident + "/" + key
    options = {"headers": headers, "allow_redirects": False, "timeout": TIMEOUT}
    with session.get(
        API + ident,
        params={
            "fields": "name,mimeType,capabilities(canDownload)",
            "supportsAllDrives": "true",
        },
        **options,
    ) as meta:
        if meta.status_code != 200:
            raise DriveError(DENIED)
        details = meta.json()
        if not details.get("capabilities", {}).get("canDownload"):
            raise DriveError(DENIED)
        if not details.get("mimeType", "").startswith("video/"):
            raise DriveError(BAD_VIDEO)
    return session.get(
        API + ident,
        params={"alt": "media", "supportsAllDrives": "true"},
        stream=True,
        **options,
    ), details["name"]


def video_codec(path):
    result = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            "mov,matroska,webm",
            "-select_streams",
            "V:0",
            "-show_entries",
            "stream=codec_name:format=duration",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        timeout=45,
        check=False,
    )
    if result.returncode:
        raise DriveError(BAD_VIDEO)
    details = json.loads(result.stdout)
    streams = details.get("streams")
    if not streams or float(details.get("format", {}).get("duration", 0)) <= 0:
        raise DriveError(BAD_VIDEO)
    return streams[0]["codec_name"]


def check_video(path):
    codec = video_codec(path)
    with path.open("rb") as fp:
        header = fp.read(12)
    if header[4:8] == b"ftyp" and codec == "h264":
        return ".mp4"
    if header.startswith(b"\x1aE\xdf\xa3") and codec in ("vp8", "vp9"):
        return ".webm"
    raise DriveError(BAD_VIDEO)


def download(link, directory, job):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    with requests.Session() as session:
        session.trust_env = False
        fetch = private_video if credentials().is_file() else public_video
        response, name = fetch(session, *link)
        with response:
            if response.status_code != 200:
                raise DriveError(DENIED)
            if not name:
                _, opts = parse_options_header(
                    response.headers.get("Content-Disposition", "")
                )
                name = opts.get("filename", "Drive video")
            stem = secure_filename(Path(name).stem)[:80] or "Drive-video"
            total = int(response.headers.get("Content-Length", 0))
            if total > MAX_SIZE:
                raise DriveError("Drive imports are limited to 8 GiB each.")
            free = shutil.disk_usage(directory).free - RESERVE
            if free < total:
                raise DriveError("Free up space on the host computer before importing.")
            job.update(total=total, received=0)
            deadline = monotonic() + 7200
            # Large writes can otherwise block all phones on the same server.
            disk_io = gevent.get_hub().threadpool.apply
            with NamedTemporaryFile(dir=directory, delete=False) as temp:
                path = Path(temp.name)
                try:
                    for chunk in response.iter_content(512 * 1024):
                        job["received"] += len(chunk)
                        if (
                            job["received"] > min(free, MAX_SIZE)
                            or monotonic() > deadline
                        ):
                            raise DriveError(
                                "Import exceeded the disk, size or two-hour limit."
                            )
                        disk_io(temp.write, (chunk,))
                    disk_io(temp.close)
                    if total and total != job["received"]:
                        raise DriveError("Incomplete download. Try again.")
                    suffix = check_video(path)
                    dest = directory / f"{stem}-{uuid4().hex[:8]}{suffix}"
                    os.replace(path, dest)
                    return dest
                finally:
                    path.unlink(missing_ok=True)
