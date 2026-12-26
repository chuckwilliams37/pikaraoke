"""One cooperative board per room. No profiles, sensor data or external services."""

import random
from uuid import uuid4

KINDS = ("quest", "bingo", "freeze", "mystery")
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
    _round(game)
    return game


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
