"""Check the actor, transport, opt-in lifetime and small result allowlist together."""

import json
from unittest.mock import MagicMock

import pytest
from flask import Flask
from flask_babel import Babel
from flask_socketio import SocketIO

from pikaraoke.lib.auth import install_auth_gate
from pikaraoke.lib.events import EventSystem
from pikaraoke.lib.queue_manager import QueueManager, SongRequest
from pikaraoke.routes.party import party_bp
from pikaraoke.routes.queue_api import queue_api_bp
from pikaraoke.routes.socket_events import setup_socket_events
from tests.conftest import StubAdminAuth

STATS = {"low": 48, "high": 65, "count": 6, "favorite": 52, "hold": 21, "total": 76}


def action(client, action, *, host=False, **data):
    return client.post(
        "/api/party/" + ("host" if host else "phone"),
        headers={"X-Party": "1"},
        json=dict(action=action, **data),
    )


def signal(client, event, **data):
    return client.emit("geek_signal", dict(event=event, **data), callback=True)


def messages(client):
    return [e["args"][0] for e in client.get_received() if e["name"] == "geek"]


@pytest.fixture
def club():
    app = Flask(__name__)
    app.secret_key = "test"
    Babel(app)
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    k = app.config["KARAOKE_INSTANCE"] = MagicMock()
    k.url = "http://localhost"
    k.network_info = {}
    k.play_history.get_current_session.return_value = {"uuid": "test"}
    k.song_manager.songs = ["solo"]
    k.song_manager.display_name_from_path.return_value = "Solo"
    k.singer_manager.merged_into_name.return_value = None
    k.singer_manager.get_saved_key.return_value = 0
    prefs = MagicMock()
    prefs.get_or_default.return_value = 0
    k.queue_manager = QueueManager(prefs, EventSystem(), filename_from_path=lambda *_: "Solo")
    p = k.playback_controller
    p.now_playing = "Solo"
    p.now_playing_user = "Mia"
    p.playback_id = "p1"
    p.is_paused = False
    app.register_blueprint(party_bp)
    app.register_blueprint(queue_api_bp)
    install_auth_gate(app)
    io = SocketIO(app, async_mode="threading")
    setup_socket_events(io)
    host, owner, other = [app.test_client() for _ in range(3)]
    with host.session_transaction() as session:
        session["admin"] = app.config["ADMIN_AUTH"].session_token
    for client in host, owner, other:
        client.set_cookie("user", "Mia")
    assert action(host, "open_locked", host=True).status_code == 200
    r = owner.post("/api/enqueue", data={"song_to_add": "solo", "song_added_by": "Mia"})
    assert r.json["success"][0]
    with owner.session_transaction() as browser:
        p.queue_phone = browser["party_id"]
    assert k.queue_manager.queue[0].phone == p.queue_phone
    assert p.queue_phone not in other.get("/api/get_queue").text
    k.queue_manager.pop_next()
    tv, phone, guest = [io.test_client(app) for _ in range(3)]
    io.server.environ[tv.eio_sid]["REMOTE_ADDR"] = "127.0.0.1"
    io.server.environ[guest.eio_sid]["REMOTE_ADDR"] = "192.168.10.14"
    tv.emit("register_splash")
    assert signal(tv, "ready", visible=True)
    yield app, p, host, owner, other, tv, phone, guest
    for client in tv, phone, guest:
        if client.is_connected():
            client.disconnect()


def start(owner, **data):
    return action(
        owner,
        "geek_start",
        **{"acting_as": "Mia", "play": "p1", "show": False, "language": "en", **data},
    )


def test_geek_requires_host_offer_matching_browser_singer_and_solo(club):
    app, p, host, owner, other, tv, _phone, _guest = club
    assert start(owner).status_code == 403
    assert action(owner, "geek_on", host=True).status_code == 403
    assert action(host, "geek_on", host=True).status_code == 200
    assert start(host).status_code == start(other).status_code == 403
    assert start(owner, acting_as="Parent").status_code == 403
    assert start(owner, play="old").status_code == 409
    assert start(owner, show="false").status_code == 400
    assert start(owner, language="other").status_code == 400
    owner.set_cookie("user", "Parent")
    assert start(owner).status_code == 403
    owner.set_cookie("user", "Mia")
    p.is_paused = True
    assert start(owner).status_code == 409
    p.is_paused = False
    p.queue_phone = None
    assert start(owner).status_code == 403
    assert not messages(tv)
    assert "geek_turn" not in app.extensions


@pytest.mark.parametrize("show,points", [(False, True), (True, False), (True, True)])
def test_geek_summary_goes_only_to_singer_and_leaves_no_history(club, show, points):
    app, _p, host, owner, other, tv, phone, guest = club
    action(host, "geek_on", host=True)
    guest.emit("register_splash")
    assert not signal(guest, "ready", visible=True)
    assert not signal(phone, "ready", visible=True)
    ticket = start(owner, show=show, language="es").json["id"]
    assert not messages(tv)
    assert start(owner).status_code == 409
    assert action(other, "status").json["geek"]["mine"] is None
    assert action(owner, "status").json["geek"]["mine"] == "p1"
    assert signal(phone, "begin", id=ticket)
    assert not signal(guest, "begin", id=ticket)
    assert not signal(guest, "stop", id=ticket)
    assert not signal(guest, "beat", id=ticket)
    assert not signal(phone, "result", id=ticket, stats=STATS)
    assert not signal(guest, "result", id=ticket, stats=STATS)
    assert signal(phone, "beat", id=ticket)
    assert signal(tv, "live", id=ticket)
    assert signal(tv, "result", id=ticket, stats=STATS, points=points)
    assert not signal(tv, "result", id=ticket, stats=STATS)
    begin, beat = messages(tv)
    assert begin["language"] == "es" and begin["show"] == show
    assert beat["event"] == "beat"
    live, result = messages(phone)
    assert live["event"] == "live"
    assert result["stats"] == STATS and result["shown"] == (show and points)
    assert not messages(guest)
    assert "geek_turn" not in app.extensions
    assert ticket not in action(owner, "status").text
    assert "favorite" not in owner.get("/api/party/stage").text
    action(host, "geek_off", host=True)
    assert "geek_clear" in [e["name"] for e in tv.get_received()]
    assert "geek_clear" not in [e["name"] for e in guest.get_received()]


@pytest.mark.parametrize(
    "change",
    ["stop", "host", "close", "expired", "play", "name", "lost", "missing", "audio", "invalid"],
)
def test_consent_revoked_or_invalid_never_delivers_result(club, change):
    app, p, host, owner, _other, tv, phone, _guest = club
    action(host, "geek_on", host=True)
    ticket = start(owner, show=True).json["id"]
    assert signal(phone, "begin", id=ticket)
    if change == "stop":
        assert signal(phone, "stop", id=ticket)
    elif change == "host":
        action(host, "geek_off", host=True)
    elif change == "close":
        action(host, "close", host=True)
    elif change == "expired":
        app.extensions["geek_turn"]["until"] = 0
    elif change == "play":
        p.playback_id = "p2"
    elif change == "name":
        p.now_playing_user = "Bo"
    elif change == "lost":
        phone.disconnect()
    elif change == "missing":
        signal(tv, "ready", visible=False)
    elif change == "audio":
        assert not signal(tv, "result", id=ticket, stats={**STATS, "audio": [1]})
    else:
        assert not signal(tv, "result", id=ticket, stats={**STATS, "hold": True})
    assert not signal(tv, "result", id=ticket, stats=STATS)
    assert messages(tv)[-1]["event"] == "stop"
    if phone.is_connected():
        assert not any(m.get("stats") for m in messages(phone))
    assert "geek_turn" not in app.extensions


def test_phone_metadata_stays_out_of_public_download_and_queue_json():
    entry = SongRequest({"title": "Solo"}, "private-device")
    assert json.loads(json.dumps(entry)) == {"title": "Solo"}
