"""Host-curated, local intermission videos with seekable byte ranges."""

import hashlib
import json
import os
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import uuid4

import gevent
import requests
from flask import abort, current_app, jsonify, request, send_file
from flask_smorest import Blueprint
from werkzeug.utils import secure_filename

from pikaraoke.lib import drive_video
from pikaraoke.lib.auth import public
from pikaraoke.lib.current_app import get_admin_auth, notify_media_change
from pikaraoke.lib.get_platform import get_data_directory

reels_bp = Blueprint("reels", __name__, url_prefix="/api/reels")
TYPES = {".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm"}


def folder():
    return Path(os.getenv("PIKARAOKE_VIDEOS", "~/Karaoke Club Videos")).expanduser()


def config():
    return Path(get_data_directory()) / "reels.json"


def playlist():
    try:
        return json.loads(config().read_text(encoding="utf8"))
    except FileNotFoundError:
        return {"enabled": False, "gap": 10, "clips": []}


def catalog():
    result = {}
    if folder().is_dir():
        for path in folder().iterdir():
            if (
                path.name.startswith(".")
                or path.suffix.lower() not in TYPES
                or path.is_symlink()
                or not path.is_file()
            ):
                continue
            stat = path.stat()
            key = hashlib.sha256(
                f"{path.name}:{stat.st_size}:{stat.st_mtime_ns}".encode()
            ).hexdigest()
            result[key] = path
    return result


def host():
    if not get_admin_auth().is_password_set():
        abort(403)
    if request.method == "POST" and request.headers.get("X-Club-Reels") != "1":
        abort(403)


@reels_bp.after_request
def private(response):
    response.cache_control.no_store = True
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@reels_bp.route("")
@public
def stage():
    if get_admin_auth().is_password_set():
        data = playlist()
        if data["enabled"]:
            return jsonify(data)
    return jsonify(enabled=False, clips=[], gap=0)


@reels_bp.route("/media/<key>")
@public
def media(key):
    data = playlist()
    if (
        not get_admin_auth().is_password_set()
        or not data["enabled"]
        or not any(c["file"] == key for c in data["clips"])
    ):
        abort(404)
    path = catalog().get(key)
    if not path:
        abort(404)
    return send_file(
        path.resolve(),
        mimetype=TYPES[path.suffix.lower()],
        conditional=True,
        download_name="intermission" + path.suffix.lower(),
    )


@reels_bp.route("/edit")
def edit():
    host()
    data = playlist()
    return jsonify(
        **data,
        version=version(data),
        connected=drive_video.credentials().is_file(),
        job=current_app.extensions.get("drive_video"),
        files={k: p.name for k, p in catalog().items()},
        folder=str(folder()),
    )


def seconds(value):
    if type(value) is not int or not 0 <= value <= 604800:
        abort(400)
    return value


@reels_bp.route("/save", methods=["POST"])
def save():
    host()
    request.max_content_length = 65536
    data = request.get_json()
    if not isinstance(data, dict) or type(data.get("enabled")) is not bool:
        abort(400)
    clips = data.get("clips")
    if (
        not isinstance(clips, list)
        or len(clips) > 100
        or (data["enabled"] and not clips)
    ):
        abort(400)
    clean = {"enabled": data["enabled"], "gap": seconds(data.get("gap")), "clips": []}
    files = catalog()
    known = {c["file"] for c in playlist()["clips"]}
    for clip in clips:
        if not isinstance(clip, dict):
            abort(400)
        key = clip.get("file")
        if (
            not isinstance(key, str)
            or (key not in files and key not in known)
            or type(clip.get("full")) is not bool
        ):
            abort(400)
        if type(clip.get("sky", False)) is not bool:
            abort(400)
        start, end, turn = (seconds(clip.get(k)) for k in ("start", "end", "turn"))
        if end and end <= start:
            abort(400)
        clean["clips"].append(
            {
                "file": key,
                "start": start,
                "end": end,
                "turn": turn,
                "full": clip["full"],
                **({"sky": True} if clip.get("sky") else {}),
            }
        )
    if current_app.extensions.get("drive_video", {}).get("running") or (
        "version" in data and data["version"] != version(playlist())
    ):
        return jsonify(
            error="Rotation changed or a download is running. Refresh Home before saving."
        ), 409
    write_playlist(clean)
    return jsonify(ok=True, version=version(clean))


def version(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def write_playlist(clean):
    target = config()
    with NamedTemporaryFile(mode="w", dir=target.parent, delete=False) as temp:
        json.dump(clean, temp)
    os.replace(temp.name, target)
    notify_media_change("reels_change")


@reels_bp.route("/upload", methods=["POST"])
def upload():
    host()
    filename = Path(request.args.get("name", ""))
    name = secure_filename(filename.stem) or "Video"
    ext = filename.suffix.lower()
    if ext not in TYPES:
        abort(400)
    header = request.stream.read(12)
    valid = (
        header.startswith(b"\x1aE\xdf\xa3")
        if ext == ".webm"
        else header[4:8] == b"ftyp"
    )
    if not valid:
        abort(400)
    directory = folder()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    dest = directory / f"{name[:80]}-{uuid4().hex[:8]}{ext}"
    with NamedTemporaryFile(dir=directory, delete=False) as temp:
        try:
            temp.write(header)
            while chunk := request.stream.read(512 * 1024):
                temp.write(chunk)
            temp.close()
            os.replace(temp.name, dest)
        finally:
            Path(temp.name).unlink(missing_ok=True)
    return jsonify(name=dest.name)


def _import_video(app, link, job):
    with app.app_context():
        try:
            path = drive_video.download(link, folder(), job)
            key = next(k for k, p in catalog().items() if p == path)
            data = playlist()
            if not get_admin_auth().is_password_set() or len(data["clips"]) >= 100:
                raise drive_video.DriveError(
                    "File saved. Sign in and check the rotation before adding it."
                )
            data["clips"].append(
                {
                    "file": key,
                    "start": 0,
                    "end": 0,
                    "turn": 30,
                    "full": False,
                    "sky": True,
                }
            )
            write_playlist(data)
            job.update(name=path.name, enabled=data["enabled"])
        except drive_video.DriveError as exc:
            job["error"] = str(exc)
        except (
            OSError,
            ValueError,
            KeyError,
            StopIteration,
            subprocess.SubprocessError,
            requests.RequestException,
        ):
            # A network exception may contain private IDs or OAuth details.
            job["error"] = (
                "Could not import. Check the Mac’s connection, disk space and FFprobe."
            )
        finally:
            job["running"] = False


@reels_bp.route("/drive", methods=["POST"])
def import_video():
    host()
    request.max_content_length = 8192
    body = request.get_json()
    if not isinstance(body, dict):
        abort(400)
    try:
        link = drive_video.parse_link(body.get("url"))
    except drive_video.DriveError as exc:
        return jsonify(error=str(exc)), 400
    app = current_app._get_current_object()
    if app.extensions.get("drive_video", {}).get("running"):
        return jsonify(error="Another Drive download is in progress."), 409
    data = playlist()
    if len(data["clips"]) >= 100:
        return jsonify(error="Remove a section first. The limit is 100."), 409
    if body.get("version") != version(data):
        return jsonify(error="The rotation changed. Refresh Home and try again."), 409
    job = {"running": True, "received": 0, "total": 0}
    app.extensions["drive_video"] = job
    gevent.spawn(_import_video, app, link, job)
    return jsonify(job), 202


@reels_bp.route("/drive")
def drive_status():
    host()
    return jsonify(current_app.extensions.get("drive_video"))
