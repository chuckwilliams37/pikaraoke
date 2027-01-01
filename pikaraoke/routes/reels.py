"""Host-curated, local intermission videos with seekable byte ranges."""

import errno
import hashlib
import json
import os
import shutil
import subprocess
from math import ceil
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock
from time import monotonic
from uuid import uuid4

import gevent
import requests
from flask import abort, current_app, jsonify, request, send_file
from flask_smorest import Blueprint
from werkzeug.exceptions import ClientDisconnected, RequestEntityTooLarge
from werkzeug.utils import secure_filename

from pikaraoke.lib import drive_video, guest_video
from pikaraoke.lib.auth import public
from pikaraoke.lib.current_app import get_admin_auth, is_admin, notify_media_change
from pikaraoke.lib.get_platform import get_data_directory
from pikaraoke.routes.selfies import LIFETIME, _session

reels_bp = Blueprint("reels", __name__, url_prefix="/api/reels")
TYPES = {".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm"}


def folder():
    return Path(os.getenv("PIKARAOKE_VIDEOS", "~/Karaoke Club Videos")).expanduser()


def config():
    return Path(get_data_directory()) / "reels.json"


def _shelved():
    try:
        return set(
            json.loads(config().with_name("reels-review.json").read_text("utf8"))
        )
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


def _guest_room():
    store = current_app.extensions
    room = store.get("reel_guests")
    if room:
        auth = get_admin_auth()
        session = _session()
        if (
            monotonic() >= room["expires"]
            or not auth.is_password_set()
            or room["token"] != auth.session_token
            or (room["session"] and room["session"] != session)
        ):
            store.pop("reel_guests", None)
            return None
        room["session"] = session
    return room


def _pending():
    return {file_key(p): p for p in guest_video.pending(folder())}


def _transfer_progress():
    return [
        {
            "guest": job["guest"],
            "received": job["received"],
            "total": job["total"],
            "checking": job["checking"],
        }
        for job in current_app.extensions.get("reel_upload", {}).values()
    ]


def _guest_status(room):
    pending = _pending()
    return {
        "minutes": max(1, ceil((room["expires"] - monotonic()) / 60)) if room else 0,
        "pending": {k: p.name for k, p in pending.items()},
        "used": sum(p.stat().st_size for p in pending.values()),
        "transfers": _transfer_progress(),
    }


@reels_bp.route("/guests")
@public
def guest_status():
    """No filenames, keys, counts or other phones' progress for guests."""
    room = _guest_room()
    private = (
        _guest_status(room) if get_admin_auth().is_password_set() and is_admin() else {}
    )
    return jsonify(enabled=bool(room), **private)


@reels_bp.route("/guests", methods=["POST"])
def manage_guests():
    host()
    request.max_content_length = 1024
    body = request.get_json()
    if not isinstance(body, dict):
        abort(400)
    with current_app.extensions.setdefault("reel_edit_lock", Lock()):
        action = body.get("action")
        if action == "open":
            if not _guest_room():
                current_app.extensions["reel_guests"] = {
                    "session": _session(),
                    "expires": monotonic() + LIFETIME,
                    "token": get_admin_auth().session_token,
                }
        elif action == "close":
            current_app.extensions.pop("reel_guests", None)
        elif action == "discard":
            key = body.get("file")
            if not isinstance(key, str):
                abort(400)
            pending = _pending()
            if key not in pending:
                return jsonify(error="Already reviewed. Refresh the review list."), 409
            pending[key].unlink()
        else:
            abort(400)
    notify_media_change("video_inbox")
    return guest_status()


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
        sample={ORBIT_KEY: "Club Orbit · ThreeBlood · 8s"}
        if ORBIT_FILE.is_file()
        else {},
        shelved=sorted(_shelved()),
        folder=str(folder()),
        guests=_guest_status(_guest_room()),
    )


@reels_bp.route("/preview/<key>")
def preview(key):
    """Private, seekable host preview, including files not yet in the rotation."""
    host()
    path = _available().get(key) or _pending().get(key)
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
            return jsonify(
                error="This video is in the saved rotation. Remove its sections first."
            ), 409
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
    pending = _pending()
    files = _available() | pending
    known = {c["file"] for c in playlist()["clips"]}
    for clip in clips:
        if not isinstance(clip, dict):
            abort(400)
        key = clip.get("file")
        if isinstance(key, str) and key in shelved:
            return jsonify(
                error="A host set this video aside. Restore it before saving."
            ), 409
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
    # Validated, host-saved clips keep the same key when moved into the library.
    # Never expose guest staging files from the public media route.
    promoted = {c["file"] for c in clean["clips"]}.intersection(pending)
    moves = {pending[key]: folder() / pending[key].name for key in promoted}
    if any(dest.exists() or dest.is_symlink() for dest in moves.values()):
        return jsonify(error="A video with that name already exists."), 409
    moved = []
    try:
        for path, dest in moves.items():
            path.rename(dest)
            moved.append((path, dest))
        write_playlist(clean)
    except OSError:
        for path, dest in moved:
            dest.rename(path)
        return jsonify(
            error="Could not save the rotation. Check space and permissions on the host computer."
        ), 500
    notify_media_change("reels_change")
    if promoted:
        notify_media_change("video_inbox")
    return jsonify(ok=True, version=version(clean))


def version(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def write_playlist(clean):
    target = config()
    with NamedTemporaryFile(mode="w", dir=target.parent, delete=False) as temp:
        try:
            json.dump(clean, temp)
            temp.close()
            os.replace(temp.name, target)
        finally:
            Path(temp.name).unlink(missing_ok=True)


# Keep the player and remote responsive during video uploads.
# Each phone sends one at a time. Reserve the outstanding bytes across
# phones, and leave Drive imports exclusive because their size can be unknown.
MAX_TRANSFERS = 3
UPLOAD_MAX = 2 * 1024**3
NO_SPACE = "Free up space on the host computer. Leave at least 512 MiB free after uploading."
TOO_LARGE = "Over 2 GiB. Copy the file into Karaoke Club Videos on the host computer instead."
BAD_FORMAT = "Use MP4, M4V or WebM. Export other formats as H.264 MP4 first."


def _read_chunk(stream, size):
    with gevent.Timeout(90, TimeoutError()):
        return stream.read(size)


GUEST_CLOSED = "Guest video uploads are closed. Ask the host to open them."
GUEST_FULL = "Guest inbox full. Ask the host to review videos, then retry."


def _receive_upload(filename, slots, ticket, room):
    job = slots[ticket]
    name = secure_filename(filename.stem) or "Video"
    ext = filename.suffix.lower()
    total = request.content_length
    if room and (not total or total <= 12):
        return jsonify(error="Choose a complete video with a known size."), 400
    if ext not in TYPES and not (room and ext == ".mov"):
        return jsonify(error=guest_video.BAD_VIDEO if room else BAD_FORMAT), 400
    if total is not None and total > UPLOAD_MAX:
        return jsonify(error=TOO_LARGE), 413
    directory = guest_video.inbox(folder()) if room else folder()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Reserve the whole length before reading. Unknown lengths use the full cap.
    with current_app.extensions["reel_slots_lock"]:
        free = shutil.disk_usage(directory).free - drive_video.RESERVE
        free -= sum(s["reserved"] for s in slots.values())
        required = UPLOAD_MAX if total is None else max(total, 12)
        if room:
            pending = _pending().values()
            incoming = [s for s in slots.values() if s["guest"]]
            used = sum(p.stat().st_size for p in pending)
            used += sum(s["copy"] for s in incoming)
            limit = guest_video.copy_limit(total)
            if (
                len(pending) + len(incoming) > guest_video.MAX_FILES
                or used + limit > guest_video.MAX_BYTES
            ):
                return jsonify(error=GUEST_FULL), 409
            job["copy"] = limit
            required += limit
        if free < required:
            return jsonify(error=NO_SPACE), 507
        job["reserved"] = required
    stream = request.stream
    header = _read_chunk(stream, 12)
    valid = (
        header.startswith(b"\x1aE\xdf\xa3")
        if ext == ".webm"
        else header[4:8] == b"ftyp"
    )
    if len(header) != 12 or not valid:
        return jsonify(error=guest_video.BAD_VIDEO if room else BAD_FORMAT), 400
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
                    job["reserved"] -= len(chunk)
                    job["received"] = received
                if room and (
                    current_app.extensions.get("reel_guests") is not room
                    or monotonic() >= room["expires"]
                ):
                    return jsonify(error=GUEST_CLOSED), 403
            if received == len(header) or (total is not None and received != total):
                return jsonify(error="Incomplete video. Choose the file again."), 400
            disk_io(temp.close)
            if room:
                job["checking"] = True
                try:
                    copy, target = guest_video.prepare(
                        path, uuid4().hex[:16], job["copy"]
                    )
                except (
                    drive_video.DriveError,
                    KeyError,
                    ValueError,
                    TypeError,
                    subprocess.SubprocessError,
                ):
                    return jsonify(error=guest_video.BAD_VIDEO), 400
                try:
                    with current_app.extensions.setdefault("reel_edit_lock", Lock()):
                        if _guest_room() is not room:
                            return jsonify(error=GUEST_CLOSED), 403
                        os.replace(copy, target)
                    return jsonify(submitted=True, receipt=target.stem[6:12]), 201
                finally:
                    copy.unlink(missing_ok=True)
            os.replace(path, dest)
        finally:
            path.unlink(missing_ok=True)
    return jsonify(name=dest.name, key=file_key(dest))


@reels_bp.route("/upload", methods=["POST"])
def upload():
    host()
    return _transfer(Path(request.args.get("name", "")))


@reels_bp.route("/submit", methods=["POST"])
@public
def submit():
    if request.headers.get("X-Club-Reels") != "1":
        abort(403)
    room = _guest_room()
    if not room:
        return jsonify(error=GUEST_CLOSED), 403
    # The phone sends only the extension. No identifying names in access logs.
    ext = request.args.get("format", "").lower()
    if ext not in {"mov", "mp4", "m4v", "webm"}:
        return jsonify(error=guest_video.BAD_VIDEO), 400
    return _transfer(Path("guest." + ext), room)


def _transfer(filename, room=None):
    store = current_app.extensions
    ticket = object()
    lock = store.setdefault("reel_slots_lock", Lock())
    with lock:
        if store.get("drive_video", {}).get("running"):
            return jsonify(error="Wait for the Drive download to finish."), 409
        slots = store.setdefault("reel_upload", {})
        if not isinstance(slots, dict) or len(slots) >= MAX_TRANSFERS:
            return jsonify(
                error="Three phones are uploading. Retry when one finishes."
            ), 409
        slots[ticket] = {
            "guest": bool(room),
            "total": request.content_length,
            "received": 0,
            "reserved": 0,
            "copy": 0,
            "checking": False,
        }
    try:
        notify_media_change("video_transfer")
        return _receive_upload(filename, slots, ticket, room)
    except RequestEntityTooLarge:
        return jsonify(error=TOO_LARGE), 413
    except (TimeoutError, ClientDisconnected):
        return jsonify(
            error="Upload interrupted. Keep Home open and choose the file again."
        ), 408
    except OSError as exc:
        if exc.errno in (errno.ENOSPC, errno.EDQUOT):
            return jsonify(error=NO_SPACE), 507
        current_app.logger.warning("Video upload interrupted (errno %s)", exc.errno)
        return jsonify(
            error="Upload failed. Check Wi-Fi and write access to the video folder."
        ), 500
    finally:
        with lock:
            del slots[ticket]
            if not slots:
                store.pop("reel_upload", None)
        notify_media_change("video_transfer")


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
                "Could not import. Check the server’s connection, disk space and FFprobe."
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
        if app.extensions.get("reel_upload") or app.extensions.get(
            "drive_video", {}
        ).get("running"):
            return jsonify(
                error="A video transfer is already running. Wait for it to finish."
            ), 409
        if body.get("version") != version(playlist()):
            return jsonify(
                error="The rotation changed. Refresh Home and try again."
            ), 409
        job = {"running": True, "received": 0, "total": 0}
        app.extensions["drive_video"] = job
    gevent.spawn(_import_video, app, link, job)
    return jsonify(job), 202


@reels_bp.route("/drive")
def drive_status():
    host()
    return jsonify(current_app.extensions.get("drive_video"))
