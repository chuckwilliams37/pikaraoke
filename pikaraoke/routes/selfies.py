"""An opt-in, short-lived guest photo queue for a single PiKaraoke process."""

from io import BytesIO
from threading import Timer
from time import monotonic
from uuid import uuid4

import gevent
from flask import Response, abort, current_app, jsonify, request
from flask_smorest import Blueprint
from PIL import Image, ImageOps

from pikaraoke.lib.auth import public
from pikaraoke.lib.current_app import (
    get_admin_auth,
    get_karaoke_instance,
    is_admin,
    notify_media_change,
)
from pikaraoke.lib.party_album import configured_folder, scan_album

selfies_bp = Blueprint("selfies", __name__, url_prefix="/api/selfies")
LIFETIME = 4 * 3600
CAPACITY = 32


def _session():
    session = get_karaoke_instance().play_history.get_current_session()
    return session["uuid"] if session else None


def _close():
    room = current_app.extensions.pop("party_photos", None)
    if room:
        room["watch"] = None
        room["timer"].cancel()
        room["photos"].clear()


def _room():
    room = current_app.extensions.get("party_photos")
    if room:
        session = _session()
        if (
            not get_admin_auth().is_password_set()
            or monotonic() >= room["expires"]
            or (room["session"] and session != room["session"])
        ):
            _close()
            return None
        room["session"] = session
    return room


def _check_post():
    if request.headers.get("X-Party-Photo") != "1":
        abort(403)


def _watch_album(room, token):
    """Only the host starts a watcher. Revocation also invalidates in-flight imports."""
    while room.get("watch") == token and monotonic() < room["expires"]:
        available = CAPACITY - len(room["photos"])
        if available:
            batch, error = gevent.get_hub().threadpool.apply(
                scan_album,
                (configured_folder(), room["seen"].copy(), min(available, 4)),
            )
            if room.get("watch") != token or monotonic() >= room["expires"]:
                break
            room["album_error"] = error
            for stamp, jpeg in batch:
                if len(room["photos"]) >= CAPACITY:
                    break
                room["photos"][uuid4().hex] = (jpeg, False)
                room["seen"].add(stamp)
        gevent.sleep(12)


@selfies_bp.after_request
def no_cache(response):
    response.cache_control.no_store = True
    return response


@selfies_bp.route("")
@public
def gallery():
    """Guests see only approved IDs. Hosts can also see the review queue."""
    room = _room()
    photos = room["photos"] if room else {}
    data = {
        "enabled": bool(room),
        "approved": [key for key, (_, ok) in photos.items() if ok],
    }
    if is_admin():
        if room:
            data["watching"] = bool(room.get("watch"))
            data["album_error"] = room.get("album_error", "")
            data["full"] = len(photos) >= CAPACITY
        data["protected"] = get_admin_auth().is_password_set()
        data["pending"] = [key for key, (_, ok) in photos.items() if not ok]
    return jsonify(data)


@selfies_bp.route("/manage", methods=["POST"])
def manage():
    """The standard admin gate protects this route."""
    _check_post()
    if not get_admin_auth().is_password_set():
        abort(403)
    request.max_content_length = 1024
    body = request.get_json()
    if not isinstance(body, dict):
        abort(400)
    action = body.get("action")
    room = _room()
    if action == "close":
        _close()
    elif action == "open":
        if not room:
            photos = {}
            timer = Timer(LIFETIME, photos.clear)
            timer.daemon = True
            current_app.extensions["party_photos"] = {
                "photos": photos,
                "seen": set(),
                "expires": monotonic() + LIFETIME,
                "timer": timer,
                "session": _session(),
            }
            timer.start()
    elif room and action in ("watch", "unwatch"):
        room["album_error"] = ""
        if action == "watch" and not room.get("watch"):
            room["watch"] = uuid4().hex
            gevent.spawn(_watch_album, room, room["watch"])
        elif action == "unwatch":
            room["watch"] = None
    else:
        key = str(body.get("id"))
        if not room or key not in room["photos"]:
            abort(404)
        if action == "approve":
            room["photos"][key] = (room["photos"][key][0], True)
        elif action == "remove":
            del room["photos"][key]
        else:
            abort(400)
    notify_media_change("gallery_change")
    return gallery()


@selfies_bp.route("/submit", methods=["POST"])
@public
def submit():
    """Accept one small JPEG and re-encode from pixels only."""
    _check_post()
    room = _room()
    if not room:
        abort(403)
    if len(room["photos"]) >= CAPACITY:
        abort(409)
    request.max_content_length = 1024 * 1024
    if request.mimetype != "image/jpeg":
        abort(415)
    try:
        with Image.open(BytesIO(request.get_data()), formats=["JPEG"]) as image:
            if max(image.size) > 1600:
                abort(413)
            pixels = ImageOps.exif_transpose(image).convert("RGB")
            pixels.thumbnail((1024, 1024))
            pixels.info.clear()
            output = BytesIO()
            pixels.save(output, "JPEG", quality=83)
    except (OSError, ValueError, Image.DecompressionBombError):
        abort(400)
    if room is not _room() or len(room["photos"]) >= CAPACITY:
        abort(409)
    room["photos"][uuid4().hex] = (output.getvalue(), False)
    notify_media_change("gallery_change")
    return jsonify(submitted=True), 201


@selfies_bp.route("/<key>")
@public
def photo(key):
    room = _room()
    entry = room["photos"].get(key) if room else None
    if not entry or not (entry[1] or is_admin()):
        abort(404)
    return Response(entry[0], mimetype="image/jpeg")
