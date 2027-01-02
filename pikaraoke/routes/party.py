"""Short-lived, opt-in phone activities and a host-controlled TV running order."""

import os
from collections import Counter
from time import monotonic
from uuid import uuid4

import requests
from flask import abort, current_app, jsonify, request, session
from flask_smorest import Blueprint
from socketio.exceptions import TimeoutError as SocketTimeout

from pikaraoke.lib import chatgpt_plan, emcee, game_night
from pikaraoke.lib.auth import public
from pikaraoke.lib.current_app import (
    broadcast_event,
    current_singer_name,
    get_admin_auth,
    get_karaoke_instance,
    get_stage_season,
    get_wipe_ms,
    is_admin,
    queue_phone,
)
from pikaraoke.lib.singer_manager import SINGER_NAME_MAX_LENGTH, normalize_name
from pikaraoke.routes import controller, geek, graphics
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
        if state and state.get("geek"):
            geek.close()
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
            "reactions": True,
            "cheers": {},
            "phones": {},
            "winners": [],
            "draft": None,
            "show": None,
            "banter": [],
            "voice": emcee.DEFAULT_VOICE.copy(),
            "script_language": "en",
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


def _game_view(state, device=None, name=""):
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
    elif player.now_playing or player.now_playing_filename or (
        k.queue_manager.queue and k.party_break is not True
    ):
        pause = "song"
    if game["kind"] == "wheel":
        return {**game_night.wheel_view(game, device, name), "pause": pause}
    return {**{k: v for k, v in game.items() if k != "deck"}, "pause": pause}


def _game_move(state, data):
    night = _night(state)
    game = night["game"]
    move = data.get("move")
    volunteer = move in ("volunteer", "withdraw") and game and game["kind"] == "wheel"
    if move != "pick" and not volunteer and not (is_admin() or state["shared"]):
        abort(403)
    # Simultaneous volunteers can join the same wheel even when another
    # phone's tap has already advanced the display revision.
    same_wheel = volunteer and data.get("wheel") == game["wheel"]
    if not same_wheel and data.get("id") != (game["id"] if game else None):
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
    elif not game or (_game_view(state)["pause"] and not volunteer):
        return _error("Game paused. / Juego en pausa.")
    elif game["kind"] == "wheel":
        name = normalize_name(current_singer_name() or "")
        if volunteer and (
            not name or len(name) > SINGER_NAME_MAX_LENGTH or "<" in name or ">" in name
            or name != normalize_name(str(data.get("acting_as", "")))
        ):
            return _error("Check your selected singer. / Revisa el nombre.")
        problem = game_night.wheel_move(game, move, data.get("mode"), queue_phone(), name)
        if problem:
            return _error(problem)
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
        **graphics.preferences(),
        wipe_ms=get_wipe_ms(),
        game=_game_view(state),
        voice=state["voice"],
        script_language=state["script_language"],
    )


def _readiness(state):
    """Host-only snapshot. No filesystem walks, playback changes or mic access."""
    k = get_karaoke_instance()
    store = current_app.extensions
    visible = store.get("club_speakers", {})
    return {
        "screens": len(visible),
        "local": len(visible.keys() & store.get("local_players", {}).keys()),
        "phones": len(state["phones"]),
        "singers": len(state["people"]),
        "songs": len(k.song_manager.songs),
        "search": str(k.song_manager.search_backend),
        "uploading": len(store.get("reel_upload", {})),
        "alerts": len(k.alerts.active()),
        "queue": len(k.queue_manager.queue),
        "autoplay": k.autoplay is True,
        "delay": int(k.splash_delay),
        "fair": k.enable_fair_queue is True,
        "score": not k.disable_score,
        "awake": k.keep_awake is True,
        "qr": not (k.hide_overlay or k.hide_qr_code),
        "screensaver": int(k.screensaver_timeout),
        "break": k.party_break is True,
    }


def _reaction(state, data):
    """Send only an approved icon and the current turn ID to registered displays."""
    if not state["active"] or not state["reactions"]:
        return _error("Cheers paused. / Pausa.")
    kind = data.get("kind")
    if kind not in ("heart", "clap", "fire", "star", "guitar", "alien"):
        abort(400)
    player = get_karaoke_instance().playback_controller
    if not player.now_playing or not player.playback_id or data.get("play") != player.playback_id:
        return _error("Wait for the next song. / Espera la próxima canción.")
    now = monotonic()
    device = queue_phone()
    # One per browser and at most twelve across the whole room in a second.
    recent = {key: t for key, t in state["cheers"].items() if now - t < 1}
    if device in recent or len(recent) >= 12:
        return jsonify(error="One second! / ¡Un segundo!"), 429
    recent[device] = now
    state["cheers"] = recent
    current_app.extensions["socketio"].emit(
        "club_reaction", {"kind": kind, "play": player.playback_id}, to="club_tvs"
    )
    return jsonify(ok=True)


def _soundcheck(state):
    player = get_karaoke_instance().playback_controller
    if player.now_playing or player.now_playing_filename:
        return _error("Wait until the song finishes.")
    if _game_view(state) or state["show"] or state["voting"]:
        return _error("Finish games, awards or voting first.")
    store = current_app.extensions
    local = store.get("local_players", {})
    if not local:
        return _error("Open the Club TV window on the host computer first.")
    # The speaker list contains visible TVs. A plain splash with Party mode
    # disabled can still play the test and checks its own visibility.
    target = next((sid for sid in local if sid in store.get("club_speakers", {})), next(iter(local)))
    if monotonic() < store.get("soundcheck_after", 0):
        return _error("Wait for the previous sound check to finish.")
    store["soundcheck_after"] = monotonic() + 3
    try:
        reply = store["socketio"].call("club_soundcheck", {}, to=target, timeout=3)
    except SocketTimeout:
        return _error("No reply from the host computer. Reload its TV screen and try again.")
    if reply == "busy":
        return _error("Keep the TV screen visible and wait for a break.")
    if reply != "playing":
        return _error("Check audio permissions on the host computer. Click the TV window and retry.")
    return jsonify(ok=True)


@party_bp.route("/host", methods=["POST"])
def host():
    if not get_admin_auth().is_password_set():
        abort(403)
    data = _body()
    action = data.get("action")
    state = _state()
    if action in ("break_on", "break_off"):
        # A break is independent of Backstage. Closing the guest roster must
        # never start music while the host is away from the room.
        get_karaoke_instance().set_party_break(action == "break_on")
        broadcast_event("family_game", {})
        return jsonify(ok=True)
    if action in ("graphics_start", "graphics_all", "graphics_stop"):
        if action != "graphics_stop":
            error = graphics.start(
                data.get("height"),
                data.get("scene", graphics.ORBIT),
                batch=action == "graphics_all",
            )
            if error:
                return _error(error)
        else:
            graphics.stop()
        return jsonify(graphics.summary(True))
    if action == "soundcheck":
        return _soundcheck(state)
    if action in ("open", "open_locked"):
        if not state["active"]:
            state["expires"] = monotonic() + 14400
        state["active"] = True
        state["shared"] = action == "open"
    elif action in ("lock", "share") and state["active"]:
        state["shared"] = action == "share"
    elif action == "close":
        current_app.extensions["socketio"].emit("club_reaction", {}, to="club_tvs")
        geek.close()
        current_app.extensions.pop("family_stage", None)
        current_app.extensions.pop("family_night", None)
        broadcast_event("emcee_update", {"stop": True})
        broadcast_event("family_game", {})
    elif not state["active"]:
        return _error("Open the party first.")
    elif action in ("reactions_on", "reactions_off"):
        state["reactions"] = action == "reactions_on"
        if not state["reactions"]:
            current_app.extensions["socketio"].emit("club_reaction", {}, to="club_tvs")
        broadcast_event("party_change", {})
    elif action in ("geek_on", "geek_off"):
        state["geek"] = action == "geek_on"
        if not state["geek"]:
            geek.close()
        broadcast_event("party_change", {})
    elif action in ("voice", "voice_test"):
        options = data.get("options")
        if (
            not isinstance(options, dict)
            or set(options) != set(emcee.DEFAULT_VOICE)
            or not isinstance(options["style"], str)
            or options["style"] not in emcee.STYLES
            or not isinstance(options["language"], str)
            or options["language"] not in emcee.LANGUAGES
            or not isinstance(options["enabled"], bool)
            or not isinstance(options["names"], bool)
            or type(options["volume"]) is not int
            or not 1 <= options["volume"] <= 100
        ):
            abort(400)
        if action == "voice_test":
            if _game_view(state) or state["show"] or state["voting"]:
                return _error("Finish games, voting or awards before the voice test.")
            broadcast_event("emcee_test", options)
        else:
            state["voice"] = options
            broadcast_event("emcee_update", {"stop": True})
    elif action == "silence":
        state["voice"]["enabled"] = False
        broadcast_event("emcee_update", {"stop": True})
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
    elif action in ("draft", "ai", "chatgpt"):
        cards = emcee.awards(
            get_karaoke_instance().play_history, state["sid"], state["winners"]
        )
        style, language = state["voice"]["style"], state["voice"]["language"]
        cards, banter = emcee.local_script(cards, style, language)
        if action in ("ai", "chatgpt"):
            if action == "chatgpt" and not chatgpt_plan.connected():
                return _error(
                    "Run Connect ChatGPT on Mac or Linux first or use the local script."
                )
            if action == "ai" and not os.getenv("OPENAI_API_KEY"):
                return _error("No API key configured. Use the local script.")
            if len(cards) > 40:
                return _error("Use the local script for more than 40 award cards.")
            if monotonic() < current_app.extensions.get("emcee_next_ai", 0):
                return _error("Wait a minute between AI drafts.")
            current_app.extensions["emcee_next_ai"] = monotonic() + 60
            previous_draft = state["draft"]
            try:
                cards, banter = emcee.ai_copy(
                    cards, style, language, use_plan=action == "chatgpt"
                )
            except chatgpt_plan.PlanError as exc:
                return _error(str(exc))
            except (
                requests.RequestException,
                OSError,
                ImportError,
                ValueError,
                KeyError,
                TypeError,
                AttributeError,
                StopIteration,
            ):
                return _error(
                    "AI draft unavailable. Use the local script or try again later."
                )
            if (
                state["draft"] is not previous_draft
                or state["voice"]["style"] != style
                or state["voice"]["language"] != language
            ):
                return _error(
                    "The host changed the script or voice during this request. Preview again."
                )
        if _state() is not state:
            return _error("Session changed. Start a new draft.")
        closing = emcee.recap(cards, _night(state)["stars"], language)
        state["draft"] = {
            "id": uuid4().hex,
            "cards": cards,
            "banter": banter,
            "language": language,
            "recap": closing,
        }
        return jsonify(**state["draft"], photos=_photos())
    elif action == "suggest":
        draft = state["draft"]
        if not draft or draft["id"] != data.get("id"):
            return _error("Please preview a fresh script.")
        index = data.get("index")
        if type(index) is not int or not 0 <= index < 10:
            abort(400)
        language = emcee.language_at(draft["language"], index)
        return jsonify(idea=emcee.song_idea(get_karaoke_instance(), language))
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
            recap = data.get("recap", "")
            if not isinstance(recap, str) or len(recap) > 120:
                return _error("The recap needs to fit in 120 characters.")
            if recap.strip():
                spanish = draft["language"] == "es"
                cards.append(
                    {
                        "title": "Resumen de la noche"
                        if spanish
                        else "Tonight’s recap",
                        "name": "¡Qué noche!" if spanish else "What a night!",
                        "line": recap.strip(),
                        "count": 0,
                        "photo": None,
                        "lang": "es" if spanish else "en",
                        "recap": True,
                    }
                )
            state["show"] = {"id": uuid4().hex, "cards": cards}
        state["script_language"] = draft["language"]
        state["banter"] = banter
        broadcast_event("emcee_update", {"stop": False})
    elif action == "stop":
        state["show"] = None
        broadcast_event("emcee_update", {"stop": True})
    else:
        abort(400)
    if action in ("open", "open_locked", "lock", "share", "contest", "finish"):
        broadcast_event("party_change", {})
        if action in ("contest", "finish"):
            broadcast_event("family_game", {})
    return jsonify(ok=True)


@party_bp.route("/phone", methods=["POST"])
@public
def interact():
    data = _body()
    action = data.get("action")
    state = _state()
    device = session.get("party_id")
    people, invites = state["people"], state["invitations"]
    seats = state["seats"]
    name = normalize_name(current_singer_name() or "")
    me = seats.get((device, name.casefold()))
    if action == "react":
        return _reaction(state, data)
    if action == "geek_start":
        return geek.authorize(state, name, data)
    if action == "game":
        return _game_move(state, data)
    if action == "forget":
        profile = data.get("profile")
        if not isinstance(profile, str):
            abort(400)
        name = normalize_name(profile)
        token = seats.get((device, name.casefold()))
        game = _night(state)["game"]
        if game and game["kind"] == "wheel" and not game_night.wheel_move(
            game, "withdraw", None, device, name
        ):
            broadcast_event("family_game", {})
        if people.pop(token, None):
            broadcast_event("party_change", {})
        return jsonify(ok=True)
    if action == "graphics":
        if not (is_admin() or state["shared"]):
            abort(403)
        return jsonify(graphics.summary(is_admin() and get_admin_auth().is_password_set()))
    if action == "status":
        permitted = is_admin()
        protected = get_admin_auth().is_password_set()
        admin = permitted and protected
        if protected:
            # Count recent browsers, never the number of names on a shared device.
            now = monotonic()
            state["phones"] = {
                key: t for key, t in state["phones"].items() if now - t < 45
            }
            device = queue_phone()
            state["phones"][device] = now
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
            "remote": permitted or state["shared"],
            "season": get_stage_season(),
            "wipe_ms": get_wipe_ms(),
            "seasons": SEASONS,
            "game": _game_view(state, device, name),
            "reactions": state["active"] and state["reactions"],
            "geek": geek.status(state, name),
            "stars": _night(state)["stars"],
            "shared": state["shared"],
            "videos": protected and playlist()["enabled"],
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
        if result["remote"]:
            result["graphics"] = graphics.summary(admin)
        if admin:
            result.update(
                ready=_readiness(state),
                passthrough=get_karaoke_instance().enable_mic_passthrough is True,
                ai=bool(os.getenv("OPENAI_API_KEY")),
                chatgpt=chatgpt_plan.connected(),
                showing=bool(state["show"]),
                voice=state["voice"],
                speaker=current_app.extensions.get("club_speakers", {}).get(
                    current_app.extensions.get("club_speaker")
                ),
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
        return _remote(data.get("command"), data.get("turn"))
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
        broadcast_event("party_change", {})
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
        matches = manager.search(query, limit=15)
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
            response = _do_enqueue(invite["path"], name, duet=invite["duet"])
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
    # Notify phones without sharing names, titles, votes or invitation data.
    # Each browser then refreshes only the status of its own signed session.
    broadcast_event("party_change", {})
    return jsonify(ok=True)


def _remote(command, turn=None):
    """A shared transport can never invoke arbitrary routes or change saved preferences."""
    k = get_karaoke_instance()
    player = k.playback_controller
    # Older phones omit the turn. New ones identify exactly what the singer saw
    # before a confirmation dialog or Wi-Fi delay. Never replay a stale toggle.
    if turn is not None and command in ("play", "skip", "restart", "higher", "lower"):
        if player.now_playing:
            expected = {"id": player.playback_id, "paused": player.is_paused}
        elif not player.now_playing_filename and k.queue_manager.queue:
            head = k.queue_manager.queue[0]
            expected = {"file": head["file"], "singer": head["user"]}
        else:
            expected = None
        if turn != expected:
            return _error("Playback changed. Check the singer and try again.")
    if command in ("play", "skip") and k.party_break is True and not player.now_playing:
        return _error("Party break. The host can resume the queue on Home.")
    if isinstance(command, str) and command.startswith("renderer:"):
        value, sep, scene = command.removeprefix("renderer:").partition(":")
        if sep and scene not in {str(i) for i in graphics.SCENES}:
            return _error("Unknown scene.")
        error = graphics.select(value)
        if error:
            return _error(error)
        broadcast_event("family_remote", command)
    elif command in ("wipe:0", "wipe:750", "wipe:1500", "wipe:2000"):
        current_app.extensions["club_wipe_ms"] = int(command.removeprefix("wipe:"))
        broadcast_event("family_remote", command)
    elif isinstance(command, str) and command.startswith("season:"):
        season = command.removeprefix("season:")
        if season not in SEASONS:
            return _error("That seasonal theme is unavailable.")
        current_app.extensions["family_season"] = season
        broadcast_event("family_remote", command)
    elif command in (
        "wake",
        "wipe_preview",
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
        if player.now_playing_filename:
            return _error("A song is already starting.")
        head = k.queue_manager.queue[0]
        player.request_start((head["file"], head["user"]))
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
