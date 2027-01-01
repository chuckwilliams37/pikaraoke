"""Host-curated, local intermission videos with seekable byte ranges."""

import errno
import hashlib
import json
import os
import shutil
import subprocess
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from uuid import uuid4

import gevent
import requests
from flask import abort, current_app, jsonify, request, send_file
from flask_smorest import Blueprint
from werkzeug.exceptions import ClientDisconnected, RequestEntityTooLarge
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


def _shelved():
    try:
        return set(json.loads(config().with_name("reels-review.json").read_text("utf8")))
    except FileNotFoundError:
        return set()


def playlist():
    try:
        return json.loads(config().read_text(encoding="utf8"))
    except FileNotFoundError:
        return {"enabled": False, "gap": 10, "clips": []}


def file_key(path):
    stat = path.stat()
    return hashlib.sha256(
        f"{path.name}:{stat.st_size}:{stat.st_mtime_ns}".encode()
    ).hexdigest()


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
            result[file_key(path)] = path
    return result


ORBIT_KEY = "club-orbit-v1"
ORBIT_FILE = Path(__file__).resolve().parents[1] / "blood" / "club-orbit.mp4"


def _available():
    files = catalog()
    if ORBIT_FILE.is_file():
        files[ORBIT_KEY] = ORBIT_FILE
    return files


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
    path = _available().get(key)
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
        sample={ORBIT_KEY: "Club Orbit · ThreeBlood · 8s"} if ORBIT_FILE.is_file() else {},
        shelved=sorted(_shelved()),
        folder=str(folder()),
    )


@reels_bp.route("/preview/<key>")
def preview(key):
    """Private, seekable host preview, including files not yet in the rotation."""
    host()
    path = _available().get(key)
    if path is None:
        abort(404)
    return send_file(path, mimetype=TYPES[path.suffix.lower()], conditional=True)


@reels_bp.route("/review", methods=["POST"])
def review():
    """Put an unused file aside or restore it. Never delete family media."""
    host()
    request.max_content_length = 1024
    body = request.get_json()
    if not isinstance(body, dict) or type(body.get("shelved")) is not bool:
        abort(400)
    key = body.get("file")
    with current_app.extensions.setdefault("reel_edit_lock", Lock()):
        files = _available()
        if not isinstance(key, str) or key not in files:
            abort(404)
        if any(c["file"] == key for c in playlist()["clips"]):
            return jsonify(error="This video is in the saved rotation. Remove its sections first."), 409
        shelved = _shelved().intersection(files)
        if body["shelved"]:
            shelved.add(key)
        else:
            shelved.discard(key)
        target = config().with_name("reels-review.json")
        with NamedTemporaryFile(mode="w", dir=target.parent, delete=False) as temp:
            json.dump(sorted(shelved), temp)
        os.replace(temp.name, target)
        return jsonify(shelved=sorted(shelved))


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
    with current_app.extensions.setdefault("reel_edit_lock", Lock()):
        return _save_rotation(data, clips)


def _save_rotation(data, clips):
    shelved = _shelved()
    clean = {"enabled": data["enabled"], "gap": seconds(data.get("gap")), "clips": []}
    files = _available()
    known = {c["file"] for c in playlist()["clips"]}
    for clip in clips:
        if not isinstance(clip, dict):
            abort(400)
        key = clip.get("file")
        if isinstance(key, str) and key in shelved:
            return jsonify(error="A host set this video aside. Restore it before saving."), 409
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


# Keep the player and remote responsive while a host copies a large movie.
# Each host phone sends one at a time. Reserve the outstanding bytes across
# phones, and leave Drive imports exclusive because their size can be unknown.
MAX_TRANSFERS = 3
UPLOAD_MAX = 2 * 1024**3
NO_SPACE = "Free up space on the Mac. Leave at least 512 MiB free after uploading."
TOO_LARGE = "Over 2 GiB. Copy the file into Karaoke Club Videos on the Mac instead."
BAD_FORMAT = "Use MP4, M4V or WebM. Export other formats as H.264 MP4 first."


def _read_chunk(stream, size):
    with gevent.Timeout(90, TimeoutError()):
        return stream.read(size)


def _receive_upload(filename, slots, ticket):
    name = secure_filename(filename.stem) or "Video"
    ext = filename.suffix.lower()
    total = request.content_length
    if ext not in TYPES:
        return jsonify(error=BAD_FORMAT), 400
    if total is not None and total > UPLOAD_MAX:
        return jsonify(error=TOO_LARGE), 413
    directory = folder()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Reserve the whole length before reading. Unknown lengths use the full cap.
    with current_app.extensions["reel_slots_lock"]:
        free = shutil.disk_usage(directory).free - drive_video.RESERVE - sum(slots.values())
        required = UPLOAD_MAX if total is None else max(total, 12)
        if free < required:
            return jsonify(error=NO_SPACE), 507
        slots[ticket] = required
    stream = request.stream
    header = _read_chunk(stream, 12)
    valid = (
        header.startswith(b"\x1aE\xdf\xa3")
        if ext == ".webm"
        else header[4:8] == b"ftyp"
    )
    if len(header) != 12 or not valid:
        return jsonify(error=BAD_FORMAT), 400
    dest = directory / f"{name[:80]}-{uuid4().hex[:8]}{ext}"
    # A slow disk write must not block the event loop serving the whole party.
    disk_io = gevent.get_hub().threadpool.apply
    with NamedTemporaryFile(dir=directory, delete=False) as temp:
        path = Path(temp.name)
        try:
            received = len(header)
            temp.write(header)
            while chunk := _read_chunk(stream, 512 * 1024):
                received += len(chunk)
                if received > UPLOAD_MAX:
                    return jsonify(error=TOO_LARGE), 413
                if received > free:
                    return jsonify(error=NO_SPACE), 507
                disk_io(temp.write, (chunk,))
                # Keep the buffered header reserved until close.
                with current_app.extensions["reel_slots_lock"]:
                    slots[ticket] -= len(chunk)
            if received == len(header) or (total is not None and received != total):
                return jsonify(error="Incomplete video. Choose the file again."), 400
            disk_io(temp.close)
            os.replace(path, dest)
        finally:
            path.unlink(missing_ok=True)
    return jsonify(name=dest.name, key=file_key(dest))


@reels_bp.route("/upload", methods=["POST"])
def upload():
    host()
    store = current_app.extensions
    ticket = object()
    lock = store.setdefault("reel_slots_lock", Lock())
    with lock:
        if store.get("drive_video", {}).get("running"):
            return jsonify(error="Wait for the Drive download to finish."), 409
        slots = store.setdefault("reel_upload", {})
        if not isinstance(slots, dict) or len(slots) >= MAX_TRANSFERS:
            return jsonify(error="Three phones are uploading. Retry when one finishes."), 409
        slots[ticket] = 0
    try:
        return _receive_upload(Path(request.args.get("name", "")), slots, ticket)
    except RequestEntityTooLarge:
        return jsonify(error=TOO_LARGE), 413
    except (TimeoutError, ClientDisconnected):
        return jsonify(error="Upload interrupted. Keep Home open and choose the file again."), 408
    except OSError as exc:
        if exc.errno in (errno.ENOSPC, errno.EDQUOT):
            return jsonify(error=NO_SPACE), 507
        current_app.logger.warning("Video upload interrupted (errno %s)", exc.errno)
        return jsonify(error="Upload failed. Check Wi-Fi and write access to the Mac video folder."), 500
    finally:
        with lock:
            del slots[ticket]
            if not slots:
                store.pop("reel_upload", None)


def _import_video(app, link, job):
    with app.app_context():
        try:
            path = drive_video.download(link, folder(), job)
            # An import finishes in the background. Publishing requires a separate
            # signed-in host action, even if the rotation is already enabled.
            job.update(name=path.name, key=file_key(path))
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
    with app.extensions.setdefault("reel_slots_lock", Lock()):
        if app.extensions.get("reel_upload") or app.extensions.get("drive_video", {}).get("running"):
            return jsonify(error="A video transfer is already running. Wait for it to finish."), 409
        if body.get("version") != version(playlist()):
            return jsonify(error="The rotation changed. Refresh Home and try again."), 409
        job = {"running": True, "received": 0, "total": 0}
        app.extensions["drive_video"] = job
    gevent.spawn(_import_video, app, link, job)
    return jsonify(job), 202


@reels_bp.route("/drive")
def drive_status():
    host()
    return jsonify(current_app.extensions.get("drive_video"))
