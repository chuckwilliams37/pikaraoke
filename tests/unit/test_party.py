"""Exercise Backstage with independent phone sessions and a simulated AI response."""

import json
from unittest.mock import MagicMock, patch

import pytest
from flask import Flask
from flask_babel import Babel
from flask_socketio import SocketIO

from pikaraoke.lib.auth import install_auth_gate
from pikaraoke.routes.controller import controller_bp
from pikaraoke.routes.party import party_bp
from pikaraoke.routes.selfies import selfies_bp
from tests.conftest import StubAdminAuth
from tests.unit.test_selfies import jpeg, manage, upload


def send(client, action, host=False, **data):
    return client.post(
        "/api/party/" + ("host" if host else "phone"),
        headers={"X-Party": "1"},
        json={"action": action, **data},
    )


@pytest.fixture
def room(tmp_path, monkeypatch):
    monkeypatch.setenv("PIKARAOKE_DATA_DIR", str(tmp_path))
    app = Flask(__name__)
    app.secret_key = "test"
    SocketIO(app, async_mode="threading")
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    k = app.config["KARAOKE_INSTANCE"] = MagicMock()
    k.play_history.get_current_session.return_value = {"uuid": "night"}
    k.play_history.get_singers.return_value = [
        {"performer": "Secret Name", "play_count": 2}
    ]
    k.song_manager.search.return_value = k.song_manager.songs = ["/music/private.mp4"]
    k.song_manager.filename_from_path.return_value = "Secret title"
    k.song_manager.display_name_from_path.return_value = "Secret title"
    k.singer_manager.merged_into_name.return_value = None
    k.singer_manager.get_saved_key.return_value = 0
    k.queue_manager.enqueue.return_value = [True, "queued"]
    Babel(app)
    app.register_blueprint(controller_bp)
    app.register_blueprint(party_bp)
    app.register_blueprint(selfies_bp)
    install_auth_gate(app)
    host, a, b, c = [app.test_client() for _ in range(4)]
    with host.session_transaction() as session:
        session["admin"] = app.config["ADMIN_AUTH"].session_token
    assert send(a, "open", True).status_code == 403
    assert send(host, "open", True).status_code == 200
    for client, name in [(a, "Alice"), (b, "Bob"), (c, "Cam")]:
        client.set_cookie("user", name)
        assert send(client, "join").status_code == 200
    yield host, a, b, c, k
    manage(host, "close")


@pytest.mark.parametrize("duet", [True, False])
@patch("pikaraoke.routes.queue_api.broadcast_event")
def test_private_invite(broadcast, room, duet):
    _host, a, b, c, k = room
    recipient = next(
        key for key, name in send(a, "status").json["others"].items() if name == "Bob"
    )
    song = next(iter(send(a, "find", query="secret").json["matches"]))
    for answer in ("decline", "accept"):
        assert send(a, "invite", id=recipient, song=song, duet=duet).status_code == 200
        (invite,) = send(b, "status").json["inbox"]
        assert not send(c, "status").json["inbox"]
        assert send(c, "accept", id=invite["id"]).status_code == 409
        k.queue_manager.enqueue.assert_not_called()
        assert send(b, answer, id=invite["id"]).status_code == 200
        assert send(b, "accept", id=invite["id"]).status_code == 409
    with b.session_transaction() as browser:
        device = browser["party_id"]
    k.queue_manager.enqueue.assert_called_once_with(
        "/music/private.mp4", "Alice & Bob" if duet else "Bob", semitones=0, phone=None if duet else device
    )
    broadcast.assert_called_once()


def test_tie_and_reset(room):
    host, a, b, c, k = room
    send(host, "contest", True)
    for client in [a, b]:
        send(client, "enter")
    ids = {v: k for k, v in send(c, "status").json["entrants"].items()}
    assert send(a, "vote", id=ids["Alice"]).status_code == 409
    assert send(a, "vote", id=ids["Bob"]).status_code == 200
    assert send(a, "vote", id=ids["Bob"]).status_code == 409
    assert send(b, "vote", id=ids["Alice"]).status_code == 200
    send(host, "finish", True)
    assert set(send(c, "status").json["winners"]) == {"Alice", "Bob"}
    cards = send(host, "draft", True).json["cards"]
    assert sum(card["title"] == "Air Guitar Hero" for card in cards) == 2
    k.play_history.get_current_session.return_value = {"uuid": "tomorrow"}
    assert not send(c, "status").json["active"]


def test_review_and_revoke(room):
    host, a, _b, _c, k = room
    manage(host, "open")
    upload(a, jpeg())
    (key,) = host.get("/api/selfies").json["pending"]
    draft = send(host, "draft", True).json
    k.play_history.get_singers.assert_called_once_with(
        session_uuid="night", completed_only=True
    )
    assert draft["photos"] == []
    args = {
        "id": draft["id"],
        "banter": ["hello"],
        "edits": [{"line": "wow", "photo": key}, {"line": "yay"}],
    }
    assert send(host, "start", True, **args).status_code == 409
    manage(host, "approve", key)
    assert send(host, "start", True, **args).status_code == 200
    stage = "/api/party/stage"
    assert a.get(stage).json["show"]["cards"][0]["photo"] == key
    manage(host, "remove", key)
    assert a.get(stage).json["show"]["cards"][0]["photo"] is None
    send(host, "stop", True)
    assert a.get(stage).json["show"] is None


@patch.dict("os.environ", {"OPENAI_API_KEY": "test-only"})
@patch("pikaraoke.lib.emcee.requests.post")
def test_ai_private_until_published(post, room):
    host, a, _b, _c, _k = room
    result = json.dumps({"banter": ["Hello!"], "lines": ["First", "Second"]})
    post.return_value.json.return_value = {
        "output": [{"content": [{"type": "output_text", "text": result}]}]
    }
    assert send(a, "ai", True).status_code == 403
    draft = send(host, "ai", True).json
    assert draft["cards"][0]["line"] == "First"
    body = post.call_args.kwargs["json"]
    assert json.loads(body["input"]) == [["Encore Machine", 2], ["Standing Ovation", 0]]
    assert "Secret" not in str(body)
    assert not a.get("/api/party/stage").json["banter"]
    assert send(host, "ai", True).status_code == 409
    send(host, "publish", True, id=draft["id"], banter=["Edited"])
    assert a.get("/api/party/stage").json["banter"] == ["Edited"]
    post.assert_called_once()


@patch.dict("os.environ", {"OPENAI_API_KEY": "test-only"})
@patch("pikaraoke.lib.emcee.requests.post")
def test_bad_ai_response(post, room):
    host, *_ = room
    post.return_value.json.return_value = {"output": []}
    assert send(host, "ai", True).status_code == 409
    assert send(host, "draft", True).json["banter"]


@patch("pikaraoke.routes.controller.broadcast_event")
@patch("pikaraoke.routes.party.broadcast_event")
def test_shared_remote_without_roster_and_host_lock(broadcast, transport, room):
    host, _a, _b, _c, k = room
    guest = host.application.test_client()
    assert send(guest, "status").json["remote"]
    assert send(guest, "remote", command="cheer").status_code == 200
    broadcast.assert_called_with("family_remote", "cheer")
    assert send(guest, "remote", command="clear_local").status_code == 403
    assert send(guest, "remote", command="approve").status_code == 409
    assert send(guest, "remote", command="skip").status_code == 200
    k.skip.assert_called_once()
    transport.assert_called_once_with("skip", "user command")
    assert send(guest, "lock", True).status_code == 403
    assert send(host, "lock", True).status_code == 200
    assert not send(guest, "status").json["remote"]
    assert send(guest, "remote", command="skip").status_code == 403
    assert send(host, "remote", command="wake").status_code == 200
    assert send(host, "share", True).status_code == 200
    assert send(guest, "remote", command="wake").status_code == 200
    assert send(host, "close", True).status_code == 200
    assert send(guest, "remote", command="wake").status_code == 403


@patch("pikaraoke.routes.queue_api.broadcast_event")
def test_family_phone_separate_seats(broadcast, room):
    host, a, b, _, k = room
    assert send(a, "join_family", names=["Alice", "Bob"]).status_code == 409
    assert send(a, "join_family", names=["Alice", "Jo"]).status_code == 200
    joined = send(a, "status").json
    jo = next(token for token, name in joined["others"].items() if name == "Jo")
    song = next(iter(send(a, "find", query="secret").json["matches"]))
    assert send(a, "invite", id=jo, song=song, duet=True).status_code == 200
    signed = send(a, "status").json
    assert signed["family_inbox"] == {"Jo": 1} and not signed["inbox"]
    assert send(b, "status").json["family_inbox"] == {}
    a.set_cookie("user", "Jo")
    assert send(a, "status").json["joined"]
    invite = send(a, "status").json["inbox"][0]
    assert send(a, "accept", id=invite["id"], acting_as="Alice").status_code == 409
    assert send(a, "accept", id=invite["id"], acting_as="Jo").status_code == 200
    k.queue_manager.enqueue.assert_called_once_with(
        "/music/private.mp4", "Alice & Jo", semitones=0, phone=None
    )
    k.queue_manager.queue = [{"user": "Alice & Jo"}]
    assert a.post("/api/play").status_code == 200
    assert b.post("/api/play").status_code == 403
    k.queue_manager.queue = [{"user": "Bob & Jo"}]
    assert a.post("/api/play").status_code == 403
    send(host, "contest", True)
    send(a, "enter")
    a.set_cookie("user", "Alice")
    assert send(a, "vote", id=jo).status_code == 200
    send(a, "enter")
    a.set_cookie("user", "Jo")
    entrants = send(a, "status").json["entrants"]
    alice = next(t for t, n in entrants.items() if n == "Alice")
    assert send(a, "vote", id=alice).status_code == 200
    assert send(a, "leave").status_code == 200
    assert send(a, "join").status_code == 200
    assert send(a, "vote", id=alice).status_code == 409
    send(b, "forget", profile="Jo")
    assert send(a, "status").json["joined"]
    send(a, "forget", profile="Jo")
    assert not send(a, "status").json["joined"]
    a.set_cookie("user", "Alice")
    assert send(a, "status").json["joined"]


@patch("pikaraoke.routes.party.broadcast_event")
def test_season_shared_between_remotes_and_reloaded_tvs(broadcast, room):
    host, guest, other, _, _ = room
    tv = host.application.test_client()
    assert tv.get("/api/party/stage").json["season"] == "off"
    assert send(guest, "remote", command="season:winter").status_code == 409
    broadcast.assert_not_called()
    assert send(guest, "remote", command="season:christmas").status_code == 200
    broadcast.assert_called_once_with("family_remote", "season:christmas")
    assert send(other, "status").json["season"] == "christmas"
    assert send(host, "lock", True).status_code == 200
    assert send(guest, "remote", command="season:off").status_code == 403
    assert send(host, "close", True).status_code == 200
    assert tv.get("/api/party/stage").json["season"] == "christmas"
    assert send(host, "remote", command="season:off").status_code == 200
    assert tv.get("/api/party/stage").json["season"] == "off"


@patch("pikaraoke.routes.party.broadcast_event")
def test_team_game_guest_answer_lock_and_resume(broadcast, room):
    host, a, b, _, k = room
    k.queue_manager.queue = []
    k.playback_controller.now_playing = None
    k.playback_controller.now_playing_filename = None
    stage = "/api/party/stage"
    send(host, "lock", True)
    assert send(a, "game", move="start", kind="quest").status_code == 403
    assert (
        send(
            host, "game", move="start", kind="quest", bilingual=True, challenge=True
        ).status_code
        == 200
    )
    broadcast.assert_called_with("family_game", {})
    game = a.get(stage).json["game"]
    assert game == send(b, "status").json["game"]
    assert game["bilingual"] and len(game["board"]) == 20
    assert game["board"].count(game["target"]) == 1
    correct = game["board"].index(game["target"])
    pick = {"move": "pick", "tile": correct, "id": game["id"]}
    assert send(a, "game", move="end", id=game["id"]).status_code == 403
    assert send(a, "game", **{**pick, "tile": -1}).status_code == 409
    assert send(a, "game", **{**pick, "tile": (correct + 1) % 20}).json["retry"]
    k.queue_manager.queue = [{"user": "Jo"}]
    assert a.get(stage).json["game"]["pause"] == "song"
    assert send(b, "game", **pick).status_code == 409
    k.queue_manager.queue = []
    k.playback_controller.now_playing_filename = "sample"
    assert send(b, "game", **pick).status_code == 409
    k.playback_controller.now_playing_filename = None
    send(host, "contest", True)
    assert a.get(stage).json["game"]["pause"] == "vote"
    send(host, "finish", True)
    assert a.get(stage).json["game"] == game
    assert send(a, "game", **pick).status_code == 200
    assert send(b, "game", **pick).status_code == 409
    winner = a.get(stage).json["game"]
    assert winner["phase"] == "won" and winner["stars"] == 1
    send(host, "game", move="end", id=winner["id"])
    assert a.get(stage).json["game"] is None
    send(host, "share", True)
    assert send(b, "game", move="start", kind="freeze").status_code == 200
    assert a.get(stage).json["game"]["stars"] == 1
    send(host, "close", True)
    assert a.get(stage).json["game"] is None
    assert send(a, "status").json["stars"] == 0


@patch("pikaraoke.routes.party.broadcast_event")
def test_host_emcee_privacy_and_session_reset(broadcast, room):
    host, guest, *_ = room
    stage = "/api/party/stage"
    baseline = guest.get(stage).json["voice"]
    assert not baseline["enabled"] and not baseline["names"]
    assert "speaker" not in send(guest, "status").json
    options = dict(baseline, style="sports", language="duo", enabled=True)
    for action in ("voice", "voice_test", "silence"):
        assert send(guest, action, True, options=options).status_code == 403
    for change in (
        {"style": "bad"},
        {"names": 1},
        {"volume": 0},
        {"volume": True},
        {"language": "bad"},
        {"text": "arbitrary"},
    ):
        assert (
            send(host, "voice", True, options={**options, **change}).status_code == 400
        )
    assert send(host, "voice_test", True, options=options).status_code == 200
    broadcast.assert_called_with("emcee_test", options)
    assert guest.get(stage).json["voice"] == baseline
    assert send(host, "voice", True, options=options).status_code == 200
    assert guest.get(stage).json["voice"] == options
    draft = send(host, "draft", True).json
    assert "finals" in draft["banter"][0]
    assert "control" in draft["banter"][1]
    assert draft["cards"][1]["lang"] == "es"
    assert draft["cards"][1]["name"] == "Toda la sala"
    assert send(guest, "suggest", True, id=draft["id"], index=0).status_code == 403
    assert (
        "Secret title"
        in send(host, "suggest", True, id=draft["id"], index=1).json["idea"]
    )
    assert "Secret title" not in str(guest.get(stage).json)
    assert (
        send(
            host,
            "start",
            True,
            id=draft["id"],
            banter=draft["banter"],
            edits=draft["cards"],
            recap=draft["recap"],
        ).status_code
        == 200
    )
    assert guest.get(stage).json["show"]["cards"][-1]["recap"]
    assert send(host, "voice_test", True, options=options).status_code == 409
    assert send(host, "silence", True).status_code == 200
    assert not guest.get(stage).json["voice"]["enabled"]
    assert send(host, "close", True).status_code == 200
    assert guest.get(stage).json["voice"] == baseline


@patch("pikaraoke.routes.party.broadcast_event")
def test_shared_star_transition_speed(broadcast, room):
    host, a, b, *_ = room
    assert send(a, "status").json["wipe_ms"] == 1500
    for ms in (750, 1500, 2000, 0):
        assert send(a, "remote", command=f"wipe:{ms}").status_code == 200
        broadcast.assert_called_with("family_remote", f"wipe:{ms}")
        assert (
            send(b, "status").json["wipe_ms"]
            == b.get("/api/party/stage").json["wipe_ms"]
            == ms
        )
    assert send(a, "remote", command="wipe:8000").status_code == 409
    send(host, "lock", True)
    assert send(a, "remote", command="wipe:750").status_code == 403
    assert send(a, "remote", command="wipe_preview").status_code == 403
    send(host, "close", True)
    assert send(host, "status").json["wipe_ms"] == 0


@patch.dict("os.environ", {"OPENAI_API_KEY": "test-only"})
@patch("pikaraoke.lib.emcee.requests.post")
@patch("pikaraoke.lib.chatgpt_plan.connected", return_value=True)
@patch("pikaraoke.lib.chatgpt_plan.draft")
def test_plan_is_explicit_and_no_paid_fallback(draft, connected, api, room):
    host, a, *_ = room
    assert send(host, "status").json["chatgpt"]
    assert "chatgpt" not in send(a, "status").json
    assert send(a, "chatgpt", True).status_code == 403
    draft.return_value = json.dumps(
        {"lines": ["One", "Two"], "banter": ["Sports desk"]}
    )
    response = send(host, "chatgpt", True)
    assert response.json["banter"] == ["Sports desk"]
    assert "Secret" not in str(draft.call_args)
    send(host, "close", True)
    send(host, "open", True)
    assert send(host, "ai", True).status_code == 409
    assert not a.get("/api/party/stage").json["banter"]
    api.assert_not_called()


def test_open_locked_allows_participation_without_granting_remote(room):
    host, a, *_ = room
    assert send(host, "close", True).status_code == 200
    assert send(a, "open_locked", True).status_code == 403
    assert send(host, "open_locked", True).status_code == 200
    assert send(a, "join").status_code == 200
    assert send(a, "status").json["joined"]
    assert not send(a, "status").json["remote"]
    assert send(a, "remote", command="play").status_code == 403
    assert send(host, "remote", command="wake").status_code == 200


def test_aux_check_is_host_only_uses_one_local_tv_and_needs_no_mic(room):
    host, guest, _, _, k = room
    store = host.application.extensions
    k.playback_controller.now_playing = None
    k.playback_controller.now_playing_filename = None
    assert send(host, "close", True).status_code == 200
    assert send(guest, "soundcheck", True).status_code == 403
    assert send(host, "soundcheck", True).status_code == 409
    store["local_players"] = {"hidden": True, "visible": True}
    store["club_speakers"] = {"remote": {}, "visible": {}}
    with patch.object(store["socketio"], "call", return_value="playing") as check:
        assert send(host, "soundcheck", True).status_code == 200
        assert send(host, "soundcheck", True).status_code == 409
        check.assert_called_once_with("club_soundcheck", {}, to="visible", timeout=3)
    assert not k.sound_manager.method_calls
    assert "geek_turn" not in store


def test_aux_check_skips_live_music_and_reports_playback_failures(room):
    from socketio.exceptions import TimeoutError as SocketTimeout

    host, _guest, _, _, k = room
    store = host.application.extensions
    store["local_players"] = {"tv": True}
    with patch.object(store["socketio"], "call", return_value="blocked") as check:
        k.playback_controller.now_playing_filename = "loading.mp4"
        assert send(host, "soundcheck", True).status_code == 409
        check.assert_not_called()
        k.playback_controller.now_playing = None
        k.playback_controller.now_playing_filename = None
        assert "permissions" in send(host, "soundcheck", True).json["error"]
        store.pop("soundcheck_after")
        check.side_effect = SocketTimeout
        assert "No reply" in send(host, "soundcheck", True).json["error"]


def test_reactions_are_anonymous_turn_scoped_and_independent_of_remote(room):
    host, a, b, _, k = room
    phone = host.application.test_client()
    socket = host.application.extensions["socketio"]
    player = k.playback_controller
    player.now_playing, player.playback_id = "Song", "turn1"
    send(host, "lock", True)
    assert send(phone, "status").json["reactions"]
    assert send(a, "reactions_off", True).status_code == 403
    with patch.object(socket, "emit") as emit:
        assert send(phone, "react", kind=["heart"], play="turn1").status_code == 400
        assert send(a, "react", kind="heart", play="old").status_code == 409
        emit.assert_not_called()
        assert send(phone, "react", kind="clap", play="turn1", text="<hi>").status_code == 200
        emit.assert_called_once_with(
            "club_reaction", {"kind": "clap", "play": "turn1"}, to="club_tvs"
        )
        assert send(phone, "react", kind="fire", play="turn1").status_code == 429
        assert send(b, "react", kind="guitar", play="turn1").status_code == 200
        assert send(host, "reactions_off", True).status_code == 200
        assert not send(b, "status").json["reactions"]
        assert send(a, "react", kind="heart", play="turn1").status_code == 409
        send(host, "reactions_on", True)
        player.now_playing = None
        assert send(a, "react", kind="heart", play="turn1").status_code == 409
        send(host, "close", True)
        player.now_playing = "Song"
        assert send(a, "react", kind="heart", play="turn1").status_code == 409


def test_reaction_capacity_drops_room_bursts(room):
    host, *_, k = room
    k.playback_controller.playback_id = "now"
    with patch("pikaraoke.routes.party.monotonic", return_value=10) as clock:
        for i in range(13):
            client = host.application.test_client()
            r = send(client, "react", kind="star", play="now")
            assert r.status_code == (200 if i < 12 else 429)
        clock.return_value = 11.1
        assert send(client, "react", kind="star", play="now").status_code == 200


def test_readiness_only_for_host_counts_phones_without_disclosing_names(room):
    host, a, b, _, k = room
    store = host.application.extensions
    store["local_players"] = {"local": True, "hidden": True}
    store["club_speakers"] = {"local": {"en": True}, "other": {"en": False}}
    with patch("pikaraoke.routes.party.monotonic", return_value=1) as clock:
        assert "ready" not in send(a, "status").json
        send(b, "status")
        send(a, "status")
        ready = send(host, "status").json["ready"]
        assert ready["phones"] == 3 and ready["singers"] == 3
        assert ready["screens"] == 2 and ready["local"] == 1
        assert ready["songs"] == 1
        assert "private.mp4" not in str(ready) and "Alice" not in str(ready)
        k.song_manager.songs.append("another")
        clock.return_value = 47
        ready = send(host, "status").json["ready"]
        assert ready["phones"] == 1 and ready["songs"] == 2
        assert "ready" not in a.get("/api/party/stage").json


def test_party_break_blocks_start_and_skip_but_games_can_use_a_held_queue(room):
    host, a, _, _, k = room
    k.queue_manager.queue = [{"user": "Alice", "title": "Hold me"}]
    player = k.playback_controller
    player.is_playing = False
    player.now_playing = player.now_playing_filename = None
    assert send(a, "break_on", True).status_code == 403
    assert send(host, "break_on", True).status_code == 200
    k.set_party_break.assert_called_once_with(True)
    k.party_break = True
    for path in ("play", "skip"):
        assert host.post("/api/" + path).status_code == 409
        assert send(a, "remote", command=path).status_code == 409
    assert a.post("/api/play").status_code == 409
    player.request_start.assert_not_called()
    k.skip.assert_not_called()
    send(host, "game", move="start", kind="quest")
    assert send(a, "status").json["game"]["pause"] is None
    player.now_playing = "Still singing"
    assert send(a, "status").json["game"]["pause"] == "song"
    send(host, "close", True)
    assert send(host, "break_off", True).status_code == 200
    k.set_party_break.assert_called_with(False)


def test_wheel_concurrent_volunteers_and_shared_phone_withdrawal(room):
    host, a, b, _, k = room
    k.queue_manager.queue = []
    k.playback_controller.now_playing = k.playback_controller.now_playing_filename = None
    send(host, "lock", True)
    send(host, "game", move="start", kind="wheel", bilingual=True)
    view = lambda: a.get("/api/party/stage").json["game"]
    game = view()
    assert game["names"] == []
    fields = {"move": "volunteer", "id": game["id"], "wheel": game["wheel"]}
    assert send(a, "game", **fields, acting_as="Bob").status_code == 409
    assert send(a, "game", **fields, acting_as="Alice").status_code == 200
    assert send(b, "game", **fields, acting_as="Bob").status_code == 200
    a.set_cookie("user", "Jo")
    assert send(a, "game", **fields, acting_as="Jo").status_code == 200
    game = view()
    assert game["names"] == ["Alice", "Bob", "Jo"]
    assert "entries" not in game and "until" not in game
    assert send(a, "status").json["game"]["joined"]
    spin = {"move": "spin", "mode": "duet", "id": game["id"]}
    assert send(b, "game", **spin).status_code == 403
    assert send(host, "game", **spin).status_code == 200
    assert send(host, "game", **spin).status_code == 409
    result = view()
    assert len(set(result["winners"])) == 2 and result["remaining"] > 0
    assert result["winners"] == send(b, "status").json["game"]["winners"]
    assert send(host, "game", move="spin", id=result["id"], mode="solo").status_code == 409
    b.set_cookie("user", "Jo")
    withdraw = {"move": "withdraw", "id": result["id"], "acting_as": "Jo"}
    assert send(b, "game", **withdraw).status_code == 409
    assert send(a, "game", **withdraw).status_code == 200
    assert not view()["winners"] and view()["names"] == ["Alice", "Bob"]
    k.queue_manager.enqueue.assert_not_called()
    send(host, "game", move="end", id=view()["id"])
    assert view() is None
    send(host, "game", move="start", kind="wheel")
    assert send(b, "game", **fields, acting_as="Jo").status_code == 409
    assert view()["names"] == []


@patch("pikaraoke.routes.controller.broadcast_event")
def test_phone_remote_rejects_stale_song_or_pause_state(broadcast, room):
    _host, guest, _b, _c, k = room
    player = k.playback_controller
    player.now_playing = "First Light"
    player.playback_id = "current"
    player.is_paused = False
    for command in ("play", "skip", "restart", "higher", "lower"):
        stale = {"id": "old", "paused": False}
        assert send(guest, "remote", command=command, turn=stale).status_code == 409
    turn = {"id": "current", "paused": True}
    assert send(guest, "remote", command="play", turn=turn).status_code == 409
    player.pause.assert_not_called()
    k.skip.assert_not_called()
    broadcast.assert_not_called()
    turn["paused"] = False
    assert send(guest, "remote", command="play", turn=turn).status_code == 200
    player.pause.assert_called_once()


def test_phone_remote_only_starts_the_displayed_singer(room):
    _host, guest, _b, _c, k = room
    player = k.playback_controller
    player.now_playing = player.now_playing_filename = None
    k.queue_manager.queue = [{"file": "song.mp4", "user": "Jo"}]
    turn = {"file": "song.mp4", "singer": "Sam"}
    assert send(guest, "remote", command="play", turn=turn).status_code == 409
    assert send(guest, "remote", command="skip", turn=turn).status_code == 409
    player.request_start.assert_not_called()
    k.skip.assert_not_called()
    turn["singer"] = "Jo"
    k.party_break = True
    assert send(guest, "remote", command="play", turn=turn).status_code == 409
    k.party_break = False
    assert send(guest, "remote", command="play", turn=turn).status_code == 200
    player.request_start.assert_called_once_with(("song.mp4", "Jo"))


@patch("pikaraoke.routes.party.broadcast_event")
def test_orbit_remote_access(broadcast, room):
    host, guest, other, *_ = room
    assert send(guest, "graphics").json["mode"] == "auto"
    assert send(guest, "remote", command="renderer:script").status_code == 409
    broadcast.assert_not_called()
    assert send(guest, "remote", command="renderer:blood").status_code == 200
    broadcast.assert_called_once_with("family_remote", "renderer:blood")
    assert send(other, "status").json["graphics"]["mode"] == "blood"
    assert host.get("/api/party/stage").json["renderer"] == "blood"
    assert send(guest, "graphics_start", True, height=360).status_code == 403
    assert send(guest, "graphics_stop", True).status_code == 403
    assert send(host, "lock", True).status_code == 200
    assert send(guest, "graphics").status_code == 403
    assert "graphics" not in send(guest, "status").json
    assert send(guest, "remote", command="renderer:auto").status_code == 403
    assert send(host, "remote", command="renderer:three").status_code == 200
    for mode in ("gpu", "cherry_gl", "cherry_gpu"):
        assert send(host, "remote", command="renderer:" + mode).status_code == 200
        assert host.get("/api/party/stage").json["renderer"] == mode


@pytest.fixture
def graphics_room(room):
    from pikaraoke.routes import graphics

    host, guest, _, _, k = room
    k.playback_controller.now_playing = None
    k.playback_controller.now_playing_filename = None
    k.party_break = False
    k.queue_manager.queue = []
    app = host.application
    app.extensions["local_players"] = {"tv": True, "other": True}
    screen = {"engine": "stage", "reason": "none", "visible": True, "idle": True}
    with app.app_context():
        graphics.receive("tv", screen)
        yield host, guest, k, screen, graphics


def test_benchmark_only_on_one_idle_local_tv(graphics_room):
    host, _, k, screen, graphics = graphics_room

    def start(height=720):
        return send(host, "graphics_start", True, height=height).status_code

    graphics.receive("guest", screen)
    assert send(host, "graphics").json["screens"] == 1
    for height in (None, "720", 360.0, True, 4096):
        assert start(height) == 409
    graphics.receive("other", screen)
    assert start() == 409
    graphics.receive("other", dict(screen, visible=False))
    graphics.receive("tv", dict(screen, idle=False))
    assert start() == 409
    graphics.receive("tv", screen)
    k.playback_controller.now_playing = "Song"
    assert start() == 409
    k.playback_controller.now_playing = None
    k.playback_controller.now_playing_filename = "song.mp4"
    assert start() == 409
    k.playback_controller.now_playing_filename = None
    k.queue_manager.queue = [{"file": "song.mp4"}]
    assert start() == 409
    k.party_break = True
    assert start() == 200
    assert start() == 409
    assert send(host, "remote", command="renderer:auto").status_code == 409
    assert send(host, "graphics_stop", True).json["test"]["status"] == "stopped"
    graphics.disconnect("tv")
    assert start() == 409


def test_closed_polling_tv_stops_blocking_a_benchmark(graphics_room):
    host, _, _, screen, graphics = graphics_room
    with patch.object(graphics, "monotonic", return_value=100) as clock:
        graphics.receive("tv", screen)
        graphics.receive("other", screen)
        assert send(host, "graphics").json["screens"] == 2
        clock.return_value += graphics.TV_TIMEOUT + 1
        graphics.receive("tv", screen)
        assert send(host, "graphics").json["screens"] == 1
        assert send(host, "graphics_start", True, height=720).status_code == 200


def test_benchmark_bound_to_socket_and_run(graphics_room):
    host, guest, _, _, graphics = graphics_room
    store = host.application.extensions
    with patch.object(store["socketio"], "emit") as emit:
        assert send(host, "graphics_start", True, height=1080).status_code == 200
        token = store["graphics_job"]["id"]
        emit.assert_called_once_with(
            "graphics_start", {"id": token, "height": 1080, "scene": 8}, to="tv"
        )
    assert send(guest, "graphics").json["testing"]
    assert "test" not in send(guest, "graphics").json
    rows = {
        engine: {"first": 300, "fps": 53.5, "p95": 23}
        for engine in ("gl", "gpu", "blood", "cherry_gl", "cherry_gpu")
    }
    result = {"id": token, "status": "complete", "steps": 15, "results": rows}
    graphics.receive("tv", {"id": token, "status": "running", "steps": 4})
    graphics.receive("tv", {"id": token, "status": "running", "steps": 3})
    graphics.receive("guest", result)
    graphics.receive("other", result)
    graphics.receive("tv", dict(result, id="stale"))
    report = send(host, "graphics").json["test"]
    assert report["steps"] == 4 and report["status"] == "running"
    graphics.receive("tv", result)
    graphics.receive("tv", dict(result, status="stopped"))
    report = send(host, "graphics").json["test"]
    assert report["total"] == report["steps"] == 15
    assert report["status"] == "complete" and report["results"] == rows
    assert "test" not in send(guest, "status").json["graphics"]


def test_benchmark_limits_and_recovery(graphics_room):
    host, _, _, _, graphics = graphics_room

    def start():
        assert send(host, "graphics_start", True, height=360).status_code == 200
        return host.application.extensions["graphics_job"]

    for row in [
        None,
        {"name": "private"},
        {"fps": float("inf"), "p95": 40, "first": 1},
    ]:
        job = start()
        graphics.receive(
            "tv",
            {"id": job["id"], "status": "complete", "steps": 15, "results": {"gl": row}},
        )
        assert job["status"] == "unsupported" and not job["results"]
    job = start()
    job["until"] = 0
    assert send(host, "graphics").json["test"]["status"] == "timeout"
    job = start()
    graphics.disconnect("tv")
    assert job["status"] == "offline"


@pytest.mark.parametrize("bad", (-1, 10, True, "0", 2.0, None))
def test_benchmark_rejects_invalid_scene(graphics_room, bad):
    host, _, _, _, _ = graphics_room
    response = send(host, "graphics_start", True, scene=bad, height=720)
    assert response.status_code == 409
    assert not send(host, "graphics").json["testing"]


def test_graphics_history_is_private_and_separate_per_scene_and_size(graphics_room):
    host, guest, _, _, graphics = graphics_room
    row = {"first": 81, "fps": 59.8, "p95": 21}
    for scene, height in [(0, 360), (9, 720), (0, 1080)]:
        response = send(host, "graphics_start", True, scene=scene, height=height)
        assert response.json["test"]["total"] == 9
        assert response.json["test"]["scene"] == scene
        token = host.application.extensions["graphics_job"]["id"]
        graphics.receive(
            "tv",
            {
                "id": token,
                "status": "complete",
                "steps": 9,
                "results": {"cherry_gl": row},
            },
        )
    history = send(host, "graphics").json["history"]
    assert set(history) == {"0:360", "9:720", "0:1080"}
    assert history["9:720"]["results"] == {"cherry_gl": row}
    assert "history" not in send(guest, "graphics").json
    assert "history" not in send(guest, "status").json["graphics"]
    # An Orbit-only engine cannot supply a Lucky Points score.
    send(host, "graphics_start", True, scene=9, height=720)
    token = host.application.extensions["graphics_job"]["id"]
    graphics.receive(
        "tv",
        {"id": token, "status": "complete", "steps": 9, "results": {"blood": row}},
    )
    data = send(host, "graphics").json
    assert data["test"]["status"] == "unsupported"
    assert data["history"] == history


def test_preview_only_accepts_known_scenes_and_remotes(graphics_room):
    host, guest, _, _, _ = graphics_room
    assert send(guest, "remote", command="renderer:cherry_gl:3").status_code == 200
    for scene in ("-1", "00", "10", "3:4", "", "9&actual=1"):
        command = f"renderer:cherry_gpu:{scene}"
        assert send(host, "remote", command=command).status_code == 409
    assert send(host, "graphics").json["mode"] == "cherry_gl"
    send(host, "lock", True)
    assert send(guest, "remote", command="renderer:cherry_gl:9").status_code == 403


def _batch(guest, host, graphics):
    assert send(guest, "graphics_all", True, height=720).status_code == 403
    with patch.object(host.application.extensions["socketio"], "emit") as emit:
        result = send(host, "graphics_all", True, height=720).json["test"]
        assert result["total"] == 96 and result["all"] and result["scene"] == 0
        token = host.application.extensions["graphics_job"]["id"]
        emit.assert_called_once_with(
            "graphics_start",
            {"id": token, "height": 720, "scene": 0, "all": True},
            to="tv",
        )
    assert send(host, "graphics_start", True, height=360).status_code == 409
    for step, scene in [(9, 1), (72, 8), (86, 8), (87, 9)]:
        graphics.receive("tv", {"id": token, "status": "running", "steps": step})
        assert send(host, "graphics").json["test"]["scene"] == scene
    return {"id": token, "status": "complete", "steps": 96}


def test_auto_selects_on_the_server_and_survives_restart(graphics_room, tmp_path):
    host, guest, _, _, graphics = graphics_room
    assert send(host, "remote", command="renderer:three").status_code == 200
    result = _batch(guest, host, graphics)
    row = {"first": 100, "fps": 60, "p95": 20}
    result["batch"] = [{"results": {"gl": row}} for _ in range(10)]
    # A small FPS difference is noise. Check smoothness, then startup.
    result["batch"][1] = {
        "results": {"gl": row, "cherry_gl": dict(row, fps=59, first=70)}
    }
    result["batch"][2] = {
        "results": {"gl": row, "cherry_gl": dict(row, p95=25, first=10)}
    }
    result["batch"][3] = {
        "results": {"gl": row, "cherry_gl": dict(row, fps=52, first=5)}
    }
    result["batch"][4] = {"results": {"cherry_gpu": row, "gl": dict(row, fps=30)}}
    result["batch"][8] = {
        "results": {"blood": row, "gpu": dict(row, fps=80), "gl": dict(row, fps=31)},
        "software": ["gpu"],
        "fallback": True,
    }
    result["batch"][9] = {
        "results": {"cherry_gpu": row, "gl": dict(row, fps=30)},
        "fallback": True,
    }
    graphics.receive("other", result)
    assert send(host, "graphics").json["testing"]
    graphics.receive("tv", result)
    report = send(host, "graphics").json
    assert report["mode"] == "auto" and report["test"]["count"] == 10
    assert not report["unsaved"]
    picks = dict.fromkeys(map(str, range(10)), "gl")
    picks.update({"1": "cherry_gl", "4": "cherry_gpu", "8": "blood"})
    assert report["autoRenderers"] == picks
    assert "history" not in send(guest, "graphics").json
    assert "sources" not in send(guest, "graphics").json
    assert host.get("/api/party/stage").json["autoRenderers"] == picks
    assert (tmp_path / "graphics.json").exists()
    # A single run only updates that scene. A manual override never replaces Auto.
    send(host, "remote", command="renderer:three")
    send(host, "graphics_start", True, scene=9, height=1080)
    token = host.application.extensions["graphics_job"]["id"]
    graphics.receive(
        "tv",
        {"id": token, "status": "complete", "steps": 9, "results": {"cherry_gl": row}},
    )
    assert send(host, "graphics").json["mode"] == "three"
    with Flask(__name__).app_context():
        restored = graphics.summary(True)
        assert restored["mode"] == "auto"
        assert restored["height"] == 1080
        assert restored["sources"]["9"] == "9:1080"
        assert restored["autoRenderers"] == {**picks, "9": "cherry_gl"}
        assert len(restored["history"]) == 11


def test_batch_rejects_partial_or_invalid_results_and_keeps_old_picks(
    graphics_room, tmp_path
):
    host, guest, _, _, graphics = graphics_room
    row = {"first": 70, "fps": 56, "p95": 22}
    valid = {"results": {"cherry_gl": row}}
    result = _batch(guest, host, graphics)
    graphics.receive("tv", dict(result, batch=[valid] * 10))
    saved = (tmp_path / "graphics.json").read_bytes()
    for bad in (
        [valid] * 9,
        [valid] * 9 + [None],
        [valid] * 9 + [{"results": {"blood": row}}],
    ):
        result = _batch(guest, host, graphics)
        graphics.receive("tv", dict(result, batch=bad))
        assert send(host, "graphics").json["test"]["status"] == "unsupported"
    result = _batch(guest, host, graphics)
    send(host, "graphics_stop", True)
    graphics.receive("tv", dict(result, batch=[{"results": {"gl": row}}] * 10))
    assert (tmp_path / "graphics.json").read_bytes() == saved
    result = _batch(guest, host, graphics)
    graphics.receive(
        "tv",
        dict(
            result,
            batch=[{"results": {"gl": row}}] * 8
            + [
                {"results": {}},
                {"results": {"cherry_gpu": row}, "software": ["cherry_gpu"]},
            ],
        ),
    )
    report = send(host, "graphics").json
    assert report["test"]["count"] == 8
    assert report["autoRenderers"]["0"] == "gl"
    assert report["autoRenderers"]["8"] == report["autoRenderers"]["9"] == "cherry_gl"


def test_bad_graphics_file_or_unwritable_profile_keeps_tv_usable(
    graphics_room, tmp_path
):
    host, guest, _, _, graphics = graphics_room
    (tmp_path / "graphics.json").write_text("not json")
    host.application.extensions.pop("graphics_profile", None)
    assert graphics.preferences() == {"renderer": "auto", "autoRenderers": {}}
    result = _batch(guest, host, graphics)
    row = {"first": 100, "fps": 60, "p95": 20}
    with patch.object(graphics.profile, "save", side_effect=OSError):
        graphics.receive("tv", dict(result, batch=[{"results": {"gl": row}}] * 10))
    report = send(host, "graphics").json
    assert report["unsaved"] and report["autoRenderers"]["8"] == "gl"
    assert "unsaved" not in send(guest, "graphics").json
