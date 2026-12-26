"""Check cooperative round rules without a server or microphone."""

import pytest

from pikaraoke.lib.game_night import LINES, PROMPTS, play, start


def test_bingo_requires_line_and_rejects_duplicates():
    game = start("bingo", True, False, 4)
    for i in range(9):
        tile = game["board"].index(game["target"])
        assert play(game, "pick", tile) == "ok"
        assert play(game, "pick", tile) == "invalid"
        assert len(set(game["marks"])) == i + 1
        won = any(
            all(game["board"][x] in game["marks"] for x in line) for line in LINES
        )
        assert (game["phase"] == "won") == won
        if won:
            break
        assert game["stars"] == 4
        assert play(game, "next") == "ok"
    assert game["stars"] == 5
    assert play(game, "next") == "ok"
    assert not game["marks"] and game["stars"] == 5


@pytest.mark.parametrize("kind", ["freeze", "mystery"])
def test_challenges_no_repeats_until_deck_exhausted(kind):
    game = start(kind, False, True, 0)
    seen = set()
    for _ in range(PROMPTS):
        seen.add(game["target"])
        if kind == "freeze":
            assert play(game, "done") == "invalid"
            assert play(game, "freeze") == "ok"
        assert play(game, "done") == "ok"
        assert play(game, "done") == "invalid"
        assert play(game, "next") == "ok"
    assert game["stars"] == PROMPTS
    assert len(seen) == PROMPTS
    assert play(game, "skip") == "ok"
    assert game["stars"] == PROMPTS
