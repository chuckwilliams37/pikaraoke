"""One cooperative board per room. No profiles, sensor data or external services."""

import random
from time import monotonic
from uuid import uuid4

KINDS = ("quest", "bingo", "freeze", "mystery", "wheel")
SPIN_SECONDS = 3.2
PICTURES = 12
PROMPTS = 8
LINES = (
    (0, 1, 2),
    (3, 4, 5),
    (6, 7, 8),
    (0, 3, 6),
    (1, 4, 7),
    (2, 5, 8),
    (0, 4, 8),
    (2, 4, 6),
)


def _round(game):
    kind = game["kind"]
    game["phase"] = "play"
    if kind == "bingo":
        if not game["board"]:
            game["board"] = random.sample(range(PICTURES), 9)
        remaining = [n for n in game["board"] if n not in game["marks"]]
        game["target"] = random.choice(
            [n for n in remaining if n != game["target"]] or remaining
        )
    elif kind == "quest":
        # Decoys may repeat on the harder board. Only the target is unique.
        target = random.choice([n for n in range(PICTURES) if n != game["target"]])
        count = 20 if game["challenge"] else 12
        others = [n for n in range(PICTURES) if n != target]
        board = [target, *others, *random.sample(others, count - PICTURES)]
        random.shuffle(board)
        game.update(board=board, target=target)
    else:
        if not game["deck"]:
            game["deck"] = random.sample(range(PROMPTS), PROMPTS)
        game["target"] = game["deck"].pop()


def start(kind, bilingual, challenge, stars):
    game = {
        "id": uuid4().hex,
        "kind": kind,
        "bilingual": bilingual,
        "challenge": challenge,
        "stars": stars,
        "target": None,
        "marks": [],
        "board": [],
        "deck": [],
    }
    if kind == "wheel":
        game.update(wheel=game["id"], entries={}, mode=None, winners=[], until=0)
    else:
        _round(game)
    return game


def wheel_view(game, device=None, name=""):
    """Share only opted-in names, never the browser IDs used for withdrawal."""
    key = name.casefold()
    entries = game["entries"]
    return {
        "kind": "wheel",
        "wheel": game["wheel"],
        "id": game["id"],
        "stars": game["stars"],
        "bilingual": game["bilingual"],
        "names": [label for label, _ in entries.values()],
        "joined": key in entries and entries[key][1] == device,
        "mode": game["mode"],
        "winners": game["winners"],
        "remaining": max(0, round((game["until"] - monotonic()) * 1000)),
    }


def wheel_move(game, move, mode, device, name):
    """One draw for all displays. A withdrawal invalidates a visible result."""
    entries = game["entries"]
    now = monotonic()
    if move in ("volunteer", "withdraw"):
        key = name.casefold()
        if not name or not device:
            return "Select a singer on Home first. / Elige un cantante."
        if move == "withdraw":
            if key not in entries or entries[key][1] != device:
                return "Only the original phone can withdraw this name."
            del entries[key]
        elif key in entries or len(entries) >= 20:
            return "Use a unique nickname. Up to 20 volunteers. / Máximo 20."
        elif now < game["until"]:
            return "Wait for the wheel to stop. / Espera a que pare."
        else:
            entries[key] = (name, device)
        game.update(mode=None, winners=[], until=0)
    elif move == "spin" and mode in ("solo", "duet", "challenge"):
        if now < game["until"]:
            return "Already spinning. / Ya está girando."
        count = 2 if mode == "duet" else 1
        size = PROMPTS if mode == "challenge" else len(entries)
        if size < count:
            return "Invite more volunteers. / Faltan voluntarios."
        choices = list(range(size))
        # Avoid repeating the last solo or challenge on consecutive spins.
        if count == 1 and size > 1 and game["mode"] == mode:
            choices.remove(game["winners"][0])
        game.update(mode=mode, winners=random.sample(choices, count), until=now + SPIN_SECONDS)
    else:
        return "Choose a spin. / Elige un giro."
    game["id"] = uuid4().hex
    return None


def play(game, move, tile=None):
    """Accept one move on the current board. Reject repeat or invalid taps."""
    kind, phase = game["kind"], game["phase"]
    if move == "next" and phase in ("hit", "won"):
        if phase == "won" and kind == "bingo":
            game.update(board=[], marks=[])
        _round(game)
    elif move == "skip" and phase in ("play", "freeze"):
        _round(game)
    elif move == "freeze" and kind == "freeze" and phase == "play":
        game["phase"] = "freeze"
    elif move == "done" and (
        (kind == "mystery" and phase == "play")
        or (kind == "freeze" and phase == "freeze")
    ):
        game["phase"] = "won"
    elif move == "pick" and kind in ("quest", "bingo") and phase == "play":
        if type(tile) is not int or not 0 <= tile < len(game["board"]):
            return "invalid"
        if game["board"][tile] != game["target"]:
            return "retry"
        game["phase"] = "won"
        if kind == "bingo":
            game["marks"].append(game["target"])
            for line in LINES:
                if all(game["board"][i] in game["marks"] for i in line):
                    break
            else:
                game["phase"] = "hit"
    else:
        return "invalid"
    if game["phase"] == "won":
        game["stars"] += 1
    game["id"] = uuid4().hex
    return "ok"
