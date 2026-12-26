"""Build a local running order and optionally request anonymous, host-reviewed copy."""

import json
import os
import random

import requests

from pikaraoke.lib import chatgpt_plan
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


# The model receives only these fixed directions and anonymous award data.
STYLES = {
    "club": "Warm, playful club host. A runaway tambourine keeps making cameos.",
    "sports": "Excited sports announcer. The imaginary replay crew keeps losing the remote.",
    "space": "Delighted space captain. Mission control is run by a very small hamster.",
}
LANGUAGES = {
    "en": "Write in English.",
    "es": "Write in natural, family-friendly Latin American Spanish.",
    "duo": "Alternate English and Spanish by line, starting in English in each list.",
}
DEFAULT_VOICE = {
    "enabled": False,
    "names": False,
    "volume": 65,
    "style": "club",
    "language": "en",
}
SCRIPTS = {
    "club": [
        (
            "The tambourine has asked for a solo. Who wants to sing backup?",
            "La pandereta pidió un solo. ¿Quién quiere hacerle los coros?",
        ),
        (
            "Our stage manager is a pillow. Please direct all complaints to the couch.",
            "Un cojín dirige el espectáculo. Si hay quejas, hablen con el sofá.",
        ),
        (
            "Quick update. The tambourine now has an agent.",
            "Última noticia. La pandereta ya tiene representante.",
        ),
        (
            "Bring a duet partner. One of you might remember the second verse.",
            "Canten a dúo. Tal vez alguien se sepa la segunda estrofa.",
        ),
        (
            "The tambourine signed a record deal. The maracas want a meeting.",
            "La pandereta firmó un contrato. Las maracas quieren una reunión.",
        ),
        (
            "The stage is yours. The couch will save your seat.",
            "El escenario es tuyo. El sofá te guarda el lugar.",
        ),
    ],
    "sports": [
        (
            "Welcome to the living room finals! The couch has home field advantage.",
            "¡Bienvenidos a la gran final! El sofá juega en casa.",
        ),
        (
            "The replay crew lost the remote. We may need another chorus.",
            "Se perdió el control remoto. ¡Habrá que repetir el coro!",
        ),
        (
            "Breaking news! A rookie air guitarist just signed with the snack table.",
            "¡Última hora! La mesa de bocadillos acaba de fichar a un guitarrista de aire.",
        ),
        (
            "The remote is under review. More precisely, under a cushion.",
            "El control está bajo investigación. Más bien, bajo un cojín.",
        ),
        (
            "The crowd is on its feet. Someone just brought out the nachos.",
            "¡El público se pone de pie! Acaban de llegar los nachos.",
        ),
        (
            "They found the remote! It controls the ceiling fan. Back to you.",
            "¡Apareció el control! Es del ventilador. Volvemos al estudio.",
        ),
    ],
    "space": [
        (
            "Welcome aboard. Our flight plan is one small step and a giant chorus.",
            "Bienvenidos a bordo. Un pequeño paso y un coro gigante.",
        ),
        (
            "Mission control is a hamster. Expect a lot of spinning.",
            "Un hámster dirige la misión. ¡Prepárense para dar vueltas!",
        ),
        (
            "Calling all duets. The moon could use a little harmony.",
            "Llamando a los dúos. A la Luna le vendría bien un poco de armonía.",
        ),
        (
            "The hamster requests more fuel. Apparently we run on sunflower seeds.",
            "El hámster pide combustible. Al parecer, usamos semillas de girasol.",
        ),
        (
            "Our next stop is Planet Disco. Please secure all loose dance moves.",
            "Próxima parada, planeta Disco. ¡Abróchense los zapatos de baile!",
        ),
        (
            "The hamster has landed. Repeat, the hamster has landed.",
            "El hámster ha aterrizado. Repito, el hámster ha aterrizado.",
        ),
    ],
}
SPANISH_PRIZES = {
    "Golden Hairbrush": (
        "Cepillo de oro",
        "¡Se agotaron las entradas para la gira del baño!",
    ),
    "Glitter Permit": (
        "Permiso para brillar",
        "Brillo autorizado en un radio de tres sofás.",
    ),
    "Main Character Energy": (
        "Estrella de la película",
        "Hasta los créditos se quedaron para el bis.",
    ),
    "The Velvet Rope": (
        "Alfombra roja",
        "Hay lista de espera en tu club de fans. Casi todos son plantas.",
    ),
    "Mic Drop Insurance": (
        "Seguro de micrófono",
        "Cobertura completa. El piso aún tiene dudas.",
    ),
    "The Snack Rider": (
        "Menú de estrella",
        "Papas ordenadas por nivel de crujido. ¡Claro que sí!",
    ),
    "The High Note Hotline": (
        "Línea de notas altas",
        "Nuestros operadores ya tienen lista la escalera.",
    ),
    "Stadium Starter Kit": (
        "Estadio en casa",
        "Incluye una linterna y un cable lleno de esperanza.",
    ),
    "The Platinum Pajamas": (
        "Pijama de platino",
        "La primera gira mundial con hora de dormir.",
    ),
    "The Confetti Cannon": ("Cañón de confeti", "La aspiradora pidió vacaciones."),
    "Encore Machine": ("Máquina de éxitos", "El micrófono quiere irse a casa contigo."),
    "Air Guitar Hero": (
        "Leyenda de la guitarra de aire",
        "Seis cuerdas invisibles y una ovación muy real.",
    ),
    "Standing Ovation": (
        "Ovación de pie",
        "¡Un aplauso para el equipo, los bailarines y los fans!",
    ),
}


def language_at(language, index):
    return ("en", "es")[index % 2] if language == "duo" else language


def local_script(cards, style, language):
    banter = [
        pair[language_at(language, i) == "es"] for i, pair in enumerate(SCRIPTS[style])
    ]
    if style == "club" and language == "en":
        banter.extend(random.sample(BANTER, 4))
    localized = []
    for i, original in enumerate(cards):
        card = dict(original, lang=language_at(language, i))
        if card["lang"] == "es":
            title, line = SPANISH_PRIZES[card["title"]]
            if card["title"] == "Standing Ovation":
                card["name"] = "Toda la sala"
            card.update(title=title, line=line)
        localized.append(card)
    return localized, banter


def recap(cards, stars, language):
    # Only singer cards carry a nonzero count. A duet is one completed song.
    songs = sum(card["count"] for card in cards)
    if not cards:
        return ""
    if language == "es":
        return f"Canciones completas, {songs}. Estrellas en equipo, {stars}. ¡Un aplauso para toda la familia!"
    return f"Songs completed, {songs}. Team stars, {stars}. One big round of applause for this whole crew!"


def song_idea(karaoke, language):
    """Keep library titles on the host until a suggestion is reviewed."""
    manager = karaoke.song_manager
    songs = manager.songs
    if not songs:
        return ""
    favorites = [
        row["file_path"]
        for row in karaoke.play_history.get_top_songs(limit=8)
        if row.get("file_path") in songs
    ]
    title = manager.filename_from_path(random.choice(favorites or songs))
    if language == "es":
        return f"¿Quién se anima a cantar {title[:78]}?"
    return f"Who wants to take a turn with {title[:78]}?"


def ai_copy(cards, style="club", language="en", *, use_plan=False):
    """No user-provided text, paths, voice, names or images leave the server."""
    fields = {
        "banter": {"type": "array", "items": {"type": "string"}},
        "lines": {"type": "array", "items": {"type": "string"}},
    }
    payload = {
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
            "special prize with no song count. Do not mention counts. "
            "Include a running joke with a setup and payoff. "
            + STYLES[style]
            + " "
            + LANGUAGES[language]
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
    }
    if use_plan:
        raw = chatgpt_plan.draft(payload)
    else:
        response = requests.post(
            "https://api.openai.com/v1/responses",
            headers={"Authorization": "Bearer " + os.environ["OPENAI_API_KEY"]},
            json=payload,
            timeout=(4, 25),
            allow_redirects=False,
        )
        response.raise_for_status()
        raw = next(
            part["text"]
            for item in response.json()["output"]
            for part in item.get("content", [])
            if part["type"] == "output_text"
        )
    result = json.loads(raw)
    lines, banter = result["lines"], result["banter"]
    if (
        not isinstance(lines, list)
        or not isinstance(banter, list)
        or len(lines) != len(cards)
        or not 1 <= len(banter) <= 10
    ):
        raise ValueError("Incomplete running order")
    if any(
        not isinstance(s, str) or not 1 <= len(s.strip()) <= 120 for s in lines + banter
    ):
        raise ValueError("Invalid copy")
    return [dict(card, line=line) for card, line in zip(cards, lines)], banter
