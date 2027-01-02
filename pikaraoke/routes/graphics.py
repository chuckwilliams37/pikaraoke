"""Display preferences and one bounded, host-started TV benchmark per server."""

import math
from functools import wraps
from threading import Lock
from time import monotonic
from uuid import uuid4

from flask import current_app

from pikaraoke.lib.current_app import get_karaoke_instance

MODES = ("auto", "three", "blood", "gpu", "cherry_gl", "cherry_gpu")
ENGINES = ("gl", "blood", "gpu", "cherry_gl", "cherry_gpu")
ORBIT = 8
LUCKY = 9
SCENES = range(LUCKY + 1)
STAGE_ENGINES = ("gl", "cherry_gl", "cherry_gpu")
TV_TIMEOUT = 12  # Three missed status reports from a visible TV.
ACTIVE = (
    "stage",
    *ENGINES,
    "starting",
    "flat",
    "idle",
    "reduced",
    "testing",
)
REASONS = ("none", "blank", "unavailable", "lost", "slow", "timeout", "failed", "webgl")
STOPS = ("stopped", "interrupted", "timeout", "offline", "unsupported")


# HTTP commands and Socket.IO reports can race. Keep the
# check and reservation of a TV atomic. No handler waits for the GPU.
_lock = Lock()


def _serialized(fn):
    @wraps(fn)
    def call(*args, **kwargs):
        with _lock:
            return fn(*args, **kwargs)

    return call


def mode():
    return current_app.extensions.get("club_renderer", "auto")


def _local():
    store = current_app.extensions
    screens = store.get("graphics_screens", {})
    cutoff = monotonic() - TV_TIMEOUT
    return [
        sid
        for sid in tuple(store.get("local_players", {}))
        if screens.get(sid, {}).get("visible") and screens[sid]["seen"] >= cutoff
    ]


def _end(reason):
    store = current_app.extensions
    job = store.get("graphics_job")
    if job and job["status"] == "running":
        job["status"] = reason
        if reason != "offline":
            store["socketio"].emit("graphics_stop", job["id"], to=job["sid"])


def _job():
    job = current_app.extensions.get("graphics_job")
    if job and job["status"] == "running" and monotonic() > job["until"]:
        _end("timeout")
    return job


@_serialized
def summary(host):
    store = current_app.extensions
    tvs = _local()
    tv = store["graphics_screens"][tvs[0]] if len(tvs) == 1 else {}
    result = {
        "mode": mode(),
        "idle": bool(tv.get("idle")),
        "screens": len(tvs),
        "engine": tv.get("engine"),
        "scene": tv.get("scene"),
        "reason": tv.get("reason"),
    }
    job = _job()
    result["testing"] = bool(job and job["status"] == "running")
    if host:
        # One entry per scene and resolution, at most 30 sets of medians.
        result["history"] = dict(store.get("graphics_history", {}))
        result["available"] = bool(tv.get("idle")) and not result["testing"]
        if job:
            result["test"] = {
                key: job[key]
                for key in (
                    "scene",
                    "height",
                    "status",
                    "steps",
                    "total",
                    "results",
                    "fallback",
                )
            }
    return result


@_serialized
def select(value):
    if value not in MODES:
        return "Unknown renderer."
    job = _job()
    if job and job["status"] == "running":
        return "Wait for the graphics test to finish or ask the host to stop it."
    current_app.extensions["club_renderer"] = value
    return None


@_serialized
def start(height, scene=ORBIT):
    if type(scene) is not int or scene not in SCENES:
        return "Choose a scene from the list."
    if type(height) is not int or height not in (360, 720, 1080):
        return "Choose 360p, 720p or 1080p."
    store = current_app.extensions
    job = _job()
    if job and job["status"] == "running":
        return "A graphics test is already running."
    tvs = _local()
    if len(tvs) != 1:
        return "Keep exactly one local TV player visible."
    tv = tvs[0]
    club = get_karaoke_instance()
    player = club.playback_controller
    if (
        player.now_playing
        or player.now_playing_filename
        or (club.queue_manager.queue and not club.party_break)
        or not store["graphics_screens"][tv]["idle"]
    ):
        return "Wait for an idle TV or use Party Break. Close active games or videos first."
    job = store["graphics_job"] = {
        "id": uuid4().hex,
        "sid": tv,
        "height": height,
        "scene": scene,
        "engines": ENGINES if scene == ORBIT else STAGE_ENGINES,
        "status": "running",
        "steps": 0,
        "total": 3 * len(ENGINES if scene == ORBIT else STAGE_ENGINES),
        "results": {},
        "fallback": False,
        "acknowledged": False,
        "until": monotonic() + 10,
    }
    store["socketio"].emit(
        "graphics_start", {"id": job["id"], "height": height, "scene": scene}, to=tv
    )
    return None


@_serialized
def stop():
    _end("stopped")


@_serialized
def disconnect(sid):
    store = current_app.extensions
    store.get("graphics_screens", {}).pop(sid, None)
    if store.get("graphics_job", {}).get("sid") == sid:
        _end("offline")


@_serialized
def receive(sid, data):
    """Only loopback splash sockets may report. Never relay free text or adapter IDs."""
    store = current_app.extensions
    if sid not in store.get("local_players", {}) or not isinstance(data, dict):
        return
    if "id" not in data:
        if data.get("engine") not in ACTIVE or data.get("reason") not in REASONS:
            return
        scene = data.get("scene")
        if scene is not None and (type(scene) is not int or scene not in SCENES):
            return
        store.setdefault("graphics_screens", {})[sid] = {
            "scene": scene,
            "seen": monotonic(),
            "engine": data["engine"],
            "reason": data["reason"],
            "visible": data.get("visible") is True,
            "idle": data.get("idle") is True,
        }
        return
    job = _job()
    if (
        not job
        or job["sid"] != sid
        or data["id"] != job["id"]
        or job["status"] != "running"
    ):
        return
    status = data.get("status")
    if status in STOPS:
        _end(status)
        return
    steps = data.get("steps")
    if type(steps) is not int or not job["steps"] <= steps <= job["total"]:
        return
    if status == "complete" and steps == job["total"]:
        rows = data.get("results")
        if (
            not isinstance(rows, dict)
            or not rows
            or not rows.keys() <= set(job["engines"])
        ):
            _end("unsupported")
            return
        for row in rows.values():
            if (
                not isinstance(row, dict)
                or set(row) != {"fps", "p95", "first"}
                or not all(
                    type(n) in (int, float) and 0 <= n <= 120000 and math.isfinite(n)
                    for n in row.values()
                )
            ):
                _end("unsupported")
                return
        job.update(
            status="complete",
            steps=job["total"],
            results=rows,
            fallback=data.get("fallback") is True,
        )
        key = f"{job['scene']}:{job['height']}"
        store.setdefault("graphics_history", {})[key] = {
            "results": rows,
            "fallback": job["fallback"],
        }
    elif status == "running" and (not job["acknowledged"] or steps > job["steps"]):
        job.update(steps=steps, acknowledged=True, until=monotonic() + 65)
