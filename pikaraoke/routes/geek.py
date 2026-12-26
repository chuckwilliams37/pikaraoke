"""One live, consented Geek Mode turn. No audio transport or result history."""

from time import monotonic
from uuid import uuid4

from flask import abort, current_app, jsonify, request, session

from pikaraoke.lib.current_app import get_admin_auth, get_karaoke_instance
from pikaraoke.lib.singer_manager import normalize_name


def _send(target, run, event, **fields):
    if target:
        current_app.extensions["socketio"].emit(
            "geek", {"id": run["id"], "event": event, **fields}, to=target
        )


def stop():
    run = current_app.extensions.pop("geek_turn", None)
    if run:
        _send(run["tv"], run, "stop")
        _send(run.get("phone"), run, "stop")


def close():
    """Also withdraw a pending or already visible card during the drum roll."""
    stop()
    for target in tuple(current_app.extensions.get("geek_screens", {})):
        current_app.extensions["socketio"].emit("geek_clear", to=target)


def _current(state, player):
    run = current_app.extensions.get("geek_turn")
    if run and (
        not state.get("geek")
        or state["expires"] <= monotonic()
        or run["until"] <= monotonic()
        or not get_admin_auth().is_password_set()
        or run["play"] != player.playback_id
        or run["singer"] != player.now_playing_user
        or run["device"] != player.queue_phone
    ):
        stop()
        return None
    return run


def _owner(player, name):
    return bool(
        name
        and player.playback_id
        and player.now_playing
        and player.queue_phone
        and player.queue_phone == session.get("party_id")
        and normalize_name(player.now_playing_user or "").casefold() == name.casefold()
    )


def status(state, name):
    player = get_karaoke_instance().playback_controller
    ready = bool(current_app.extensions.get("geek_screens"))
    run = _current(state, player)
    own = state.get("geek") and _owner(player, name)
    return {
        "enabled": bool(state.get("geek")),
        "ready": ready,
        "mine": player.playback_id if own else None,
        "busy": bool(own and run),
    }


def authorize(state, name, data):
    """The signed HTTP session proves queue ownership. Never trust a socket's nickname."""
    player = get_karaoke_instance().playback_controller
    if not state.get("geek") or not _owner(player, name) or data.get("acting_as") != name:
        abort(403)
    if data.get("play") != player.playback_id or player.is_paused:
        return jsonify(error="Wait for your song to play."), 409
    if type(data.get("show")) is not bool or data.get("language") not in ("en", "es"):
        abort(400)
    screens = current_app.extensions.get("geek_screens", {})
    if not screens or _current(state, player):
        return jsonify(error="The TV is busy or unavailable. Try again."), 409
    # A single-use ticket binds the return path to the opting-in socket. Never
    # accept a destination supplied by a phone or reveal its address to the TV.
    run = current_app.extensions["geek_turn"] = {
        "id": uuid4().hex,
        "play": player.playback_id,
        "device": player.queue_phone,
        "singer": player.now_playing_user,
        "show": data["show"],
        "language": data["language"],
        "tv": next(iter(screens)),
        "until": monotonic() + 6,
    }
    return jsonify(id=run["id"])


def disconnect(sid):
    screens = current_app.extensions.get("geek_screens", {})
    if screens.pop(sid, None):
        current_app.extensions["socketio"].emit("party_change", {})
    run = current_app.extensions.get("geek_turn")
    if run and sid in (run["tv"], run.get("phone")):
        stop()


def _summary(data):
    # Only bounded integers. Never relay arbitrary strings, arrays or extra keys.
    if not isinstance(data, dict) or set(data) != {
        "low",
        "high",
        "favorite",
        "count",
        "hold",
        "total",
    }:
        return None
    if not all(type(n) is int for n in data.values()):
        return None
    if (
        30 <= data["low"] <= data["favorite"] <= data["high"] <= 86
        and 1 <= data["count"] <= data["high"] - data["low"] + 1
        and 2 <= data["hold"] <= data["total"] <= 864000
    ):
        return data
    return None


def signal(data, splash):
    sid = request.sid
    if not isinstance(data, dict):
        return False
    event = data.get("event")
    if event == "ready":
        if not splash or request.remote_addr not in (
            "127.0.0.1",
            "::1",
            "::ffff:127.0.0.1",
        ):
            return False
        if data.get("visible") is True:
            screens = current_app.extensions.setdefault("geek_screens", {})
            if sid not in screens:
                screens[sid] = True
                current_app.extensions["socketio"].emit("party_change", {})
        else:
            disconnect(sid)
        return True
    state = current_app.extensions.get("family_stage", {})
    run = _current(state, get_karaoke_instance().playback_controller)
    if not run or data.get("id") != run["id"]:
        return False
    if event == "begin" and "phone" not in run and not splash:
        run["phone"] = sid
        _send(
            run["tv"],
            run,
            "begin",
            play=run["play"],
            singer=run["singer"],
            show=run["show"],
            language=run["language"],
        )
        return True
    if sid == run.get("phone"):
        if event == "beat":
            run["until"] = monotonic() + 6
            _send(run["tv"], run, "beat")
            return True
        if event == "stop":
            stop()
            return True
    if sid != run["tv"] or "phone" not in run:
        return False
    if event in ("live", "paused", "prompt"):
        _send(run["phone"], run, event)
        return True
    if event in ("result", "blocked", "quiet", "stop"):
        result = _summary(data.get("stats")) if event == "result" else None
        if event == "result" and not result:
            stop()
            return False
        current_app.extensions.pop("geek_turn", None)
        _send(
            run["phone"],
            run,
            event,
            stats=result,
            shown=bool(result and run["show"] and data.get("points") is True),
        )
        return True
    return False
