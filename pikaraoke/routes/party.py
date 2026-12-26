"""Short-lived, opt-in phone activities and a host-controlled TV running order."""

import os
from collections import Counter
from time import monotonic
from uuid import uuid4

import requests
from flask import abort, current_app, jsonify, request, session
from flask_smorest import Blueprint

from pikaraoke.lib import emcee, game_night
from pikaraoke.lib.auth import public
from pikaraoke.lib.current_app import (
    broadcast_event,
    current_singer_name,
    get_admin_auth,
    get_karaoke_instance,
    get_stage_season,
    is_admin,
)
from pikaraoke.lib.singer_manager import SINGER_NAME_MAX_LENGTH, normalize_name
from pikaraoke.routes import controller
from pikaraoke.routes.queue_api import _do_enqueue
from pikaraoke.routes.reels import playlist
from pikaraoke.routes.selfies import _room, _session

party_bp = Blueprint("party", __name__, url_prefix="/api/party")


# A display choice shared by all TVs for this server run. It stays independent
# of the expiring guest roster and never changes the host's saved preferences.
SEASONS = {"off": "Off", "christmas": "Christmas"}


def _state():
    sid = _session()
    store = current_app.extensions
    state = store.get("family_stage")
    now = monotonic()
    if (
        not state
        or (state["sid"] and state["sid"] != sid)
        or state["expires"] <= now
        or not get_admin_auth().is_password_set()
    ):
        state = store["family_stage"] = {
            "sid": sid,
            "expires": now + 14400,
            "active": False,
            "shared": False,
            "people": {},
            "seats": {},
            "duets": {},
            "invitations": {},
            "votes": {},
            "entrants": {},
            "voting": False,
            "winners": [],
            "draft": None,
            "show": None,
            "banter": [],
            "next_ai": 0,
        }
    state["sid"] = sid
    for token, person in list(state["people"].items()):
        if person["seen"] < now - 90:
            del state["people"][token]
    for key, invite in list(state["invitations"].items()):
        if (
            invite["until"] < now
            or invite["to"] not in state["people"]
            or invite["sender"] not in state["people"]
        ):
            del state["invitations"][key]
    return state


def _night(state):
    # Standalone display activities also work without a Backstage login. When
    # there is no password, _state() deliberately drops all identity data.
    store = current_app.extensions
    night = store.get("family_night")
    if (
        not night
        or (night["sid"] and night["sid"] != state["sid"])
        or monotonic() >= night["expires"]
    ):
        night = store["family_night"] = {
            "game": None,
            "stars": 0,
            "expires": monotonic() + 3600,
        }
    night["sid"] = state["sid"]
    return night


def _game_view(state):
    game = _night(state)["game"]
    if not game:
        return None
    k = get_karaoke_instance()
    player = k.playback_controller
    pause = None
    if state["show"]:
        pause = "awards"
    elif state["voting"]:
        pause = "vote"
    elif player.now_playing or player.now_playing_filename or k.queue_manager.queue:
        pause = "song"
    return {**{k: v for k, v in game.items() if k != "deck"}, "pause": pause}


def _game_move(state, data):
    night = _night(state)
    game = night["game"]
    move = data.get("move")
    if move != "pick" and not (is_admin() or state["shared"]):
        abort(403)
    if data.get("id") != (game["id"] if game else None):
        return _error("The game changed. / El juego cambió.")
    if move == "start" and not game:
        kind = data.get("kind")
        if kind not in game_night.KINDS:
            abort(400)
        night["game"] = game_night.start(
            kind,
            data.get("bilingual") is True,
            data.get("challenge") is True,
            night["stars"],
        )
    elif move == "end" and game:
        night["game"] = None
    elif not game or _game_view(state)["pause"]:
        return _error("Game paused. / Juego en pausa.")
    else:
        outcome = game_night.play(game, move, data.get("tile"))
        if outcome == "retry":
            return jsonify(retry=True)
        if outcome != "ok":
            return _error("Try another move. / Prueba otra opción.")
        night["stars"] = game["stars"]
    night["expires"] = monotonic() + 3600
    broadcast_event("family_game", {})
    return jsonify(ok=True)


def _photos():
    room = _room()
    return [key for key, (_, ok) in room["photos"].items() if ok] if room else []


def _body():
    if request.headers.get("X-Party") != "1":
        abort(403)
    request.max_content_length = 32768
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    return data


def _error(message):
    return jsonify(error=message), 409


@party_bp.after_request
def no_cache(response):
    response.cache_control.no_store = True
    return response


@party_bp.route("/stage")
@public
def stage():
    state = _state()
    show = state["show"]
    if show:
        allowed = _photos()
        show = {
            "id": show["id"],
            "cards": [
                dict(c, photo=c["photo"] if c["photo"] in allowed else None)
                for c in show["cards"]
            ],
        }
    return jsonify(
        show=show,
        banter=state["banter"],
        voting=state["voting"],
        season=get_stage_season(),
        game=_game_view(state),
    )


@party_bp.route("/host", methods=["POST"])
def host():
    if not get_admin_auth().is_password_set():
        abort(403)
    data = _body()
    action = data.get("action")
    state = _state()
    if action == "open":
        if not state["active"]:
            state["expires"] = monotonic() + 14400
        state["active"] = True
        state["shared"] = True
    elif action in ("lock", "share") and state["active"]:
        state["shared"] = action == "share"
    elif action == "close":
        current_app.extensions.pop("family_stage", None)
        current_app.extensions.pop("family_night", None)
        broadcast_event("family_game", {})
    elif not state["active"]:
        return _error("Open the party first.")
    elif action == "contest":
        state.update(voting=True, entrants={}, votes={}, winners=[], draft=None)
    elif action == "finish":
        if not state["voting"]:
            return _error("The round has already ended.")
        counts = Counter(state["votes"].values())
        state["winners"] = [
            state["entrants"][k] for k in counts if counts[k] == max(counts.values())
        ]
        state["voting"] = False
        state["draft"] = None
    elif action in ("draft", "ai"):
        cards = emcee.awards(
            get_karaoke_instance().play_history, state["sid"], state["winners"]
        )
        banter = emcee.BANTER.copy()
        if action == "ai":
            if not os.getenv("OPENAI_API_KEY"):
                return _error("No API key configured. Use the local script.")
            if len(cards) > 40:
                return _error("Use the local script for more than 40 award cards.")
            if monotonic() < state["next_ai"]:
                return _error("Wait a minute between AI drafts.")
            state["next_ai"] = monotonic() + 60
            try:
                cards, banter = emcee.ai_copy(cards)
            except (
                requests.RequestException,
                ValueError,
                KeyError,
                TypeError,
                StopIteration,
            ):
                return _error(
                    "AI draft unavailable. Use the local script or try again later."
                )
        if _state() is not state:
            return _error("Session changed. Start a new draft.")
        state["draft"] = {"id": uuid4().hex, "cards": cards, "banter": banter}
        return jsonify(**state["draft"], photos=_photos())
    elif action in ("publish", "start"):
        draft = state["draft"]
        if not draft or draft["id"] != data.get("id"):
            return _error("Please preview a fresh script.")
        banter = data.get("banter")
        if (
            not isinstance(banter, list)
            or not 1 <= len(banter) <= 10
            or any(
                not isinstance(s, str) or not 1 <= len(s.strip()) <= 120 for s in banter
            )
        ):
            return _error(
                "Use one to ten short emcee lines, up to 120 characters each."
            )
        if action == "start":
            if state["voting"]:
                return _error("Finish the vote and preview the winners first.")
            edits = data.get("edits")
            allowed = _photos()
            if (
                not isinstance(edits, list)
                or not edits
                or len(edits) != len(draft["cards"])
            ):
                return _error("Preview tonight’s awards first.")
            cards = []
            for card, edit in zip(draft["cards"], edits):
                if not isinstance(edit, dict):
                    abort(400)
                line, photo = edit.get("line"), edit.get("photo")
                if photo and photo not in allowed:
                    return _error(
                        "A photo is no longer approved. Remove it or refresh the draft."
                    )
                if not isinstance(line, str) or not 1 <= len(line.strip()) <= 120:
                    return _error("Each award needs a short punchline.")
                cards.append(dict(card, line=line, photo=photo or None))
            state["show"] = {"id": uuid4().hex, "cards": cards}
        state["banter"] = banter
    elif action == "stop":
        state["show"] = None
    else:
        abort(400)
    return jsonify(ok=True)


@party_bp.route("/phone", methods=["POST"])
@public
def interact():
    data = _body()
    action = data.get("action")
    state = _state()
    admin = is_admin() and get_admin_auth().is_password_set()
    device = session.get("party_id")
    people, invites = state["people"], state["invitations"]
    seats = state["seats"]
    name = normalize_name(current_singer_name() or "")
    me = seats.get((device, name.casefold()))
    if action == "game":
        return _game_move(state, data)
    if action == "forget":
        profile = data.get("profile")
        if not isinstance(profile, str):
            abort(400)
        token = seats.get((device, normalize_name(profile).casefold()))
        people.pop(token, None)
        return jsonify(ok=True)
    if action == "status":
        # Polling on Home keeps all explicitly joined singers on this phone
        # available. Only the active singer receives the invitation contents.
        here = {token: p for token, p in people.items() if p["device"] == device}
        for person in here.values():
            person["seen"] = monotonic()
        counts = Counter(
            here[v["to"]]["name"] for v in invites.values() if v["to"] in here
        )
        result = {
            "active": state["active"],
            "remote": is_admin() or state["shared"],
            "season": get_stage_season(),
            "seasons": SEASONS,
            "game": _game_view(state),
            "stars": _night(state)["stars"],
            "shared": state["shared"],
            "videos": get_admin_auth().is_password_set() and playlist()["enabled"],
            "host": admin,
            "joined": me in people,
            "family_inbox": dict(counts),
            "duets": [
                label
                for label, pair in state["duets"].items()
                if me in pair and me in people
            ],
            "voting": state["voting"],
            "winners": state["winners"],
        }
        if admin:
            result.update(
                ai=bool(os.getenv("OPENAI_API_KEY")), showing=bool(state["show"])
            )
        if me in people:
            result.update(
                name=name,
                others={k: p["name"] for k, p in people.items() if k != me},
                entered=me in state["entrants"],
                voted=me in state["votes"],
                entrants={k: v for k, v in state["entrants"].items() if k != me},
                inbox=[
                    {
                        "id": k,
                        "title": v["title"],
                        "duet": v["duet"],
                        "sender": people[v["sender"]]["name"],
                    }
                    for k, v in invites.items()
                    if v["to"] == me and v["sender"] in people
                ],
            )
        return jsonify(result)
    if action == "remote":
        if not (is_admin() or state["shared"]):
            abort(403)
        return _remote(data.get("command"))
    if not state["active"]:
        return _error("Party closed.")
    if "acting_as" in data and data["acting_as"] != name:
        return _error("The singer changed. Refresh Home and try again.")
    if action in ("join", "join_family"):
        roster = data.get("names") if action == "join_family" else [name]
        if (
            not isinstance(roster, list)
            or not 1 <= len(roster) <= 20
            or not all(isinstance(n, str) for n in roster)
        ):
            return _error("Choose up to 20 singers.")
        roster = [normalize_name(n) for n in roster]
        if (
            not name
            or name not in roster
            or any(
                not n or len(n) > SINGER_NAME_MAX_LENGTH or "<" in n or ">" in n
                for n in roster
            )
        ):
            return _error("Use Family singers to set a nickname first.")
        wanted = {n.casefold() for n in roster}
        if len(wanted) != len(roster) or any(
            p["device"] != device and p["name"].casefold() in wanted
            for p in people.values()
        ):
            return _error("That name is already in the party. Choose another.")
        if not device:
            device = session["party_id"] = uuid4().hex
        for singer in roster:
            token = seats.setdefault((device, singer.casefold()), uuid4().hex)
            person = people.setdefault(token, {})
            person.update(name=singer, seen=monotonic(), device=device)
        return jsonify(ok=True)
    if me not in people:
        return _error("Join the party again.")
    key = str(data.get("id", ""))
    if action == "leave":
        del people[me]
    elif action == "enter" and state["voting"]:
        state["entrants"][me] = name
    elif action == "vote" and state["voting"]:
        if key == me or key not in state["entrants"] or me in state["votes"]:
            return _error("Pick someone else. One vote per singer.")
        state["votes"][me] = key
    elif action == "find":
        query = data.get("query")
        if not isinstance(query, str) or not 2 <= len(query.strip()) <= 100:
            return _error("Type at least two letters of a song title.")
        manager = get_karaoke_instance().song_manager
        matches = manager.search(query)[:15]
        people[me]["matches"] = {uuid4().hex: path for path in matches}
        return jsonify(
            matches={
                k: manager.filename_from_path(path)
                for k, path in people[me]["matches"].items()
            }
        )
    elif action == "invite":
        path = people[me].get("matches", {}).get(str(data.get("song")))
        if key not in people or key == me or not path:
            return _error("Choose a connected guest and a song.")
        if any(v["sender"] == me and v["to"] == key for v in invites.values()):
            return _error("They already have an invitation from you.")
        if sum(v["to"] == key for v in invites.values()) >= 5:
            return _error("Their invitation list is full.")
        title = get_karaoke_instance().song_manager.filename_from_path(path)
        invites[uuid4().hex] = {
            "sender": me,
            "to": key,
            "path": path,
            "title": title,
            "duet": bool(data.get("duet")),
            "until": monotonic() + 300,
        }
    elif action in ("accept", "decline"):
        invite = invites.get(key)
        if not invite or invite["to"] != me:
            return _error("Invitation unavailable.")
        if action == "accept":
            if invite["duet"]:
                name = people[invite["sender"]]["name"] + " & " + name
                if len(name) > SINGER_NAME_MAX_LENGTH:
                    return _error("Duet names together must fit in 30 characters.")
            del invites[key]
            response = _do_enqueue(invite["path"], name)
            payload = (
                response[0] if isinstance(response, tuple) else response
            ).get_json()
            ok, message = payload["success"]
            if not ok:
                invites[key] = invite
                return _error(message)
            if invite["duet"]:
                state["duets"][name] = (invite["sender"], me)
        else:
            del invites[key]
    else:
        return _error("This round is closed.")
    return jsonify(ok=True)


def _remote(command):
    """A shared transport can never invoke arbitrary routes or change saved preferences."""
    k = get_karaoke_instance()
    player = k.playback_controller
    if isinstance(command, str) and command.startswith("season:"):
        season = command.removeprefix("season:")
        if season not in SEASONS:
            return _error("That seasonal theme is unavailable.")
        current_app.extensions["family_season"] = season
        broadcast_event("family_remote", command)
    elif command in (
        "wake",
        "next",
        "photos",
        "score",
        "music",
        "jazz",
        "bossa",
        "rotate_music",
        "cheer",
        "visitor",
        "reel_next",
        "reel_full",
        "reel_pause",
        "nature",
        "mix",
        "clear_local",
    ):
        if command == "clear_local" and not is_admin():
            abort(403)
        broadcast_event("family_remote", command)
    elif command in ("louder", "quieter"):
        return controller.vol_up() if command == "louder" else controller.vol_down()
    elif command == "skip":
        if not player.now_playing and not k.queue_manager.queue:
            return _error("The queue is empty.")
        return controller.skip()
    elif command == "play":
        if player.now_playing:
            return controller.pause_song(k)
        if not k.queue_manager.queue:
            return _error("Choose a song first.")
        player.request_start()
    elif command == "restart" and player.now_playing:
        return controller.restart_song(k)
    elif command in ("higher", "lower") and player.now_playing:
        if not k.is_transpose_enabled:
            return _error("Pitch controls are disabled.")
        pitch = (player.now_playing_transpose or 0) + (1 if command == "higher" else -1)
        if abs(pitch) > 6:
            return _error("Pitch limit reached.")
        broadcast_event("skip", "transpose current")
        k.transpose_current(pitch)
    else:
        return _error("That control is unavailable right now.")
    return jsonify(ok=True)
