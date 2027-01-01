"""Guest phones can submit a silent clip but never browse the private inbox."""

import json
import shutil
import subprocess
from types import SimpleNamespace

import pytest
from flask import Flask

from pikaraoke.lib import guest_video
from pikaraoke.lib.auth import install_auth_gate
from pikaraoke.routes import reels
from tests.conftest import StubAdminAuth

API = "/api/reels"
HEADERS = {"X-Club-Reels": "1"}
VIDEO = b"1234ftypisom" + b"v" * 4096


@pytest.fixture
def room(tmp_path, monkeypatch):
    monkeypatch.setenv("PIKARAOKE_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("PIKARAOKE_VIDEOS", str(tmp_path / "videos"))
    app = Flask(__name__)
    app.secret_key = "test"
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    app.register_blueprint(reels.reels_bp)
    install_auth_gate(app)
    host = app.test_client()
    with host.session_transaction() as s:
        s["admin"] = app.config["ADMIN_AUTH"].session_token
    history = {"uuid": "night"}
    monkeypatch.setattr(reels, "_session", lambda: history["uuid"])

    def prepare(source, code, limit):
        path = source.with_suffix(".working")
        path.write_bytes(b"silent")
        return path, source.parent / f"Guest-{code}.mp4"

    monkeypatch.setattr(guest_video, "prepare", prepare)
    return SimpleNamespace(app=app, guest=app.test_client(), host=host, history=history)


def manage(client, action, key=None):
    return client.post(
        API + "/guests", headers=HEADERS, json={"action": action, "file": key}
    )


def send(room, data=VIDEO, ext="mov"):
    return room.guest.post(API + "/submit?format=" + ext, data=data, headers=HEADERS)


def test_guest_can_submit_only_when_open(room):
    host, guest = room.host, room.guest
    assert guest.get(API + "/guests").json == {"enabled": False}
    assert send(room).status_code == 403
    assert manage(guest, "open").status_code == 403
    assert host.post(API + "/guests", json={"action": "open"}).status_code == 403
    assert manage(host, "open").json["enabled"]
    assert guest.post(API + "/submit?format=mp4", data=VIDEO).status_code == 403
    assert send(room, b"wrong format!").status_code == 400
    assert send(room, ext="html").status_code == 400
    assert (
        guest.post(
            API + "/upload?name=test.mp4", data=VIDEO, headers=HEADERS
        ).status_code
        == 403
    )
    assert guest.post(API + "/drive", json={}, headers=HEADERS).status_code == 403
    response = send(room)
    assert response.status_code == 201
    assert set(response.json) == {"submitted", "receipt"}
    assert guest.get(API + "/guests").json == {"enabled": True}
    assert not manage(host, "close").json["enabled"]
    assert send(room).status_code == 403
    inbox = host.get(API + "/edit").json
    assert not inbox["files"]
    ((key, name),) = inbox["guests"]["pending"].items()
    assert name.startswith("Guest-" + response.json["receipt"])
    assert guest.get(API + "/edit").status_code == 403
    assert guest.get(API + "/preview/" + key).status_code == 403
    assert guest.get(API + "/media/" + key).status_code == 404
    with host.get(API + "/preview/" + key, headers={"Range": "bytes=0-2"}) as preview:
        assert preview.status_code == 206
        assert preview.data == b"sil"
    assert manage(guest, "discard", key).status_code == 403
    rotation = {
        "enabled": True,
        "gap": 10,
        "clips": [{"file": key, "start": 0, "end": 0, "turn": 30, "full": False}],
    }
    assert guest.post(API + "/save", headers=HEADERS, json=rotation).status_code == 403
    assert (
        host.post(
            API + "/save", headers=HEADERS, json=dict(rotation, version="stale")
        ).status_code
        == 409
    )
    assert host.get(API + "/guests").json["pending"] == {key: name}
    assert host.post(API + "/save", headers=HEADERS, json=rotation).status_code == 200
    assert not host.get(API + "/guests").json["pending"]
    assert manage(host, "discard", key).status_code == 409
    assert host.get(API + "/edit").json["files"] == {key: name}
    with guest.get(API + "/media/" + key) as media:
        assert media.data == b"silent"


def test_guest_limits_and_discard(room, monkeypatch):
    manage(room.host, "open")
    monkeypatch.setattr(guest_video, "MAX_FILES", 1)
    assert send(room).status_code == 201
    assert send(room).status_code == 409
    (key,) = room.host.get(API + "/guests").json["pending"]
    assert not manage(room.host, "discard", key).json["pending"]
    assert not list(guest_video.inbox(reels.folder()).iterdir())
    assert manage(room.host, "discard", "../../other.mp4").status_code == 409
    with monkeypatch.context() as m:
        m.setattr(guest_video, "MAX_BYTES", len(VIDEO))
        assert send(room).status_code == 409
    with monkeypatch.context() as m:
        m.setattr(
            reels.shutil,
            "disk_usage",
            lambda _: SimpleNamespace(free=reels.drive_video.RESERVE + len(VIDEO)),
        )
        assert send(room).status_code == 507
    assert "reel_upload" not in room.app.extensions
    assert send(room).status_code == 201


@pytest.mark.parametrize(
    "reason", ["expired", "session", "password", "reopen", "invalid"]
)
def test_in_flight_revocation_and_cleanup(room, monkeypatch, reason):
    manage(room.host, "open")
    prepare = guest_video.prepare

    def interrupt(*args):
        assert room.guest.get(API + "/guests").json == {"enabled": True}
        (progress,) = room.host.get(API + "/guests").json["transfers"]
        assert progress == {
            "guest": True,
            "received": len(VIDEO),
            "total": len(VIDEO),
            "checking": True,
        }
        if reason == "expired":
            room.app.extensions["reel_guests"]["expires"] = 0
        elif reason == "session":
            room.history["uuid"] = "tomorrow"
        elif reason == "password":
            room.app.config["ADMIN_AUTH"] = StubAdminAuth(True)
        elif reason == "invalid":
            raise guest_video.drive_video.DriveError("invalid")
        else:
            manage(room.host, "close")
            manage(room.host, "open")
        return prepare(*args)

    monkeypatch.setattr(guest_video, "prepare", interrupt)
    assert send(room).status_code == (400 if reason == "invalid" else 403)
    assert "reel_upload" not in room.app.extensions
    assert not list(guest_video.inbox(reels.folder()).iterdir())
    if reason == "password":
        assert manage(room.host, "open").status_code == 403


@pytest.mark.skipif(
    not shutil.which("ffmpeg") or not shutil.which("ffprobe"), reason="requires ffmpeg"
)
def test_guest_copy_excludes_sound_and_container_tags(tmp_path):
    movie = tmp_path / "private.mov"
    subprocess.run(
        [
            "ffmpeg",
            "-v",
            "error",
            "-nostdin",
            "-f",
            "lavfi",
            "-i",
            "color=size=96x96",
            "-f",
            "lavfi",
            "-i",
            "anullsrc",
            "-t",
            "0.5",
            "-c:v",
            "libx264",
            "-c:a",
            "aac",
            "-metadata",
            "title=private",
            "-metadata",
            "location=+40.000-075.000/",
            str(movie),
        ],
        check=True,
        timeout=15,
    )
    path, dest = guest_video.prepare(
        movie, "b" * 16, guest_video.copy_limit(movie.stat().st_size)
    )
    assert dest.name == "Guest-" + "b" * 16 + ".mp4"
    data = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_entries",
                "stream=codec_name:format_tags",
                "-of",
                "json",
                str(path),
            ],
            timeout=15,
        )
    )
    assert [s["codec_name"] for s in data["streams"]] == ["h264"]
    assert "private" not in str(data)
    assert "location" not in str(data)


def test_failed_save_keeps_guest_copy_private(room, monkeypatch):
    manage(room.host, "open")
    assert send(room).status_code == 201
    (key,) = room.host.get(API + "/guests").json["pending"]

    def full(_):
        raise OSError("Full")

    monkeypatch.setattr(reels, "write_playlist", full)
    rotation = {
        "enabled": True,
        "gap": 10,
        "clips": [{"file": key, "start": 0, "end": 0, "turn": 30, "full": False}],
    }
    assert (
        room.host.post(API + "/save", headers=HEADERS, json=rotation).status_code == 500
    )
    assert key in room.host.get(API + "/guests").json["pending"]
    assert room.guest.get(API + "/media/" + key).status_code == 404
    assert not reels.catalog()
