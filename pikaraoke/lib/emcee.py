"""Build a local running order and optionally request anonymous, host-reviewed copy."""

import json
import os
import random

import requests

from pikaraoke.lib.queue_manager import PLACEHOLDER_SINGERS

BANTER = [
    "The stage is open. The couch has had enough of your greatest hits.",
    "Our smoke machine is a toaster. Please clap before the alarm goes off.",
    "Tonight’s dress code is whatever you wore to get snacks.",
    "The band demands a bigger dressing room. It’s currently a laundry basket.",
    "Grab a duet partner. Split the high notes and share the legal fees.",
    "Our drummer has two wooden spoons and absolutely no supervision.",
    "The mic is free. The emotional support tambourine requires a deposit.",
    "Please silence your phones. Whoever brought a kazoo, we need to talk.",
    "Tonight’s sponsor is the one person who knows the second verse.",
    "The audience is electric. Somebody ground the carpet.",
]

PRIZES = [
    ("Golden Hairbrush", "The bathroom tour has officially sold out."),
    ("Glitter Permit", "Authorized to sparkle within a three-couch radius."),
    ("Main Character Energy", "Even the credits stuck around for the encore."),
    ("The Velvet Rope", "Your fan club has a waitlist. It’s mostly houseplants."),
    ("Mic Drop Insurance", "Full coverage. The floor still has questions."),
    ("The Snack Rider", "One bowl of chips, sorted by crunch. Entirely reasonable."),
    ("The High Note Hotline", "Our operators are standing by with a tiny ladder."),
    (
        "Stadium Starter Kit",
        "Includes one flashlight and a very optimistic extension cord.",
    ),
    ("The Platinum Pajamas", "The first world tour with a strict bedtime."),
    ("The Confetti Cannon", "The vacuum has requested a transfer."),
]


def awards(history, session_id, winners):
    """One spotlight per completed singer, plus all tied audience favorites."""
    rows = (
        history.get_singers(session_uuid=session_id, completed_only=True)
        if session_id
        else []
    )
    rows = [row for row in rows if row["performer"].lower() not in PLACEHOLDER_SINGERS]
    cards = []
    prizes = random.sample(PRIZES, len(PRIZES))
    for index, row in enumerate(rows):
        count = row["play_count"]
        title, line = prizes[index % len(prizes)]
        if (
            index == 0
            and count > 1
            and (len(rows) == 1 or count > rows[1]["play_count"])
        ):
            title, line = "Encore Machine", "The mic has filed for joint custody."
        cards.append(
            {"name": row["performer"], "title": title, "count": count, "line": line}
        )
    for name in winners:
        cards.append(
            {
                "name": name,
                "title": "Air Guitar Hero",
                "count": 0,
                "line": "Six invisible strings. One very real noise complaint.",
            }
        )
    if cards:
        cards.append(
            {
                "name": "The whole room",
                "title": "Standing Ovation",
                "count": 0,
                "line": "Give it up for the backup dancers, snack crew and reluctant roadies!",
            }
        )
    return cards


def ai_copy(cards):
    """No user-provided text, paths, voice, names or images leave the server."""
    fields = {
        "banter": {"type": "array", "items": {"type": "string"}},
        "lines": {"type": "array", "items": {"type": "string"}},
    }
    response = requests.post(
        "https://api.openai.com/v1/responses",
        headers={"Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]},
        json={
            "model": os.getenv("PIKARAOKE_EMCEE_MODEL", "gpt-5.4-mini"),
            "store": False,
            "max_output_tokens": 2400,
            "instructions": (
                "You are a quick-witted family karaoke emcee. Write 6 different funny lobby "
                "invitations in banter and one celebratory punchline per award in lines, in order. "
                "Each is a single sentence under 95 characters. No names, lyrics or quotes. "
                "PG-13 maximum and kid-safe. No profanity, sex, substances, stereotypes, cruelty, "
                "appearance jokes, or claims to hear or see performers. Roast the imaginary "
                "stage crew and dramatic household objects, never the people. Zero means a "
                "special prize with no song count. Do not mention counts."
            ),
            "input": json.dumps([[c["title"], c["count"]] for c in cards]),
            "text": {
                "format": {
                    "type": "json_schema",
                    "name": "karaoke",
                    "strict": True,
                    "schema": {
                        "type": "object",
                        "properties": fields,
                        "required": list(fields),
                        "additionalProperties": False,
                    },
                }
            },
        },
        timeout=(4, 25),
    )
    response.raise_for_status()
    payload = response.json()
    result = json.loads(
        next(
            part["text"]
            for item in payload["output"]
            for part in item.get("content", [])
            if part["type"] == "output_text"
        )
    )
    lines, banter = result["lines"], result["banter"]
    if len(lines) != len(cards) or not 1 <= len(banter) <= 10:
        raise ValueError("Incomplete running order")
    if any(
        not isinstance(s, str) or not 1 <= len(s.strip()) <= 120 for s in lines + banter
    ):
        raise ValueError("Invalid copy")
    return [dict(card, line=line) for card, line in zip(cards, lines)], banter
