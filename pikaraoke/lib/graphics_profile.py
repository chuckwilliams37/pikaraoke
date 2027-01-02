"""Validated TV timings and Auto selections for this installation's profile."""

import json
import logging
import math
from pathlib import Path
from tempfile import TemporaryDirectory

from pikaraoke.lib.get_platform import get_data_directory

logger = logging.getLogger(__name__)

ORBIT = 8
SCENES = range(10)
HEIGHTS = (360, 720, 1080)
ENGINES = ("gl", "blood", "gpu", "cherry_gl", "cherry_gpu")
STAGE_ENGINES = ("gl", "cherry_gl", "cherry_gpu")
GPU = ("blood", "gpu", "cherry_gpu")
KEYS = {f"{scene}:{height}": scene for scene in SCENES for height in HEIGHTS}


def engines(scene):
    return ENGINES if scene == ORBIT else STAGE_ENGINES


def measurement(scene, data):
    """Use the same allowlist on the wire and when reading a saved file."""
    if not isinstance(data, dict):
        raise TypeError
    rows = data.get("results")
    if not isinstance(rows, dict) or not rows.keys() <= set(engines(scene)):
        raise ValueError
    for row in rows.values():
        if (
            not isinstance(row, dict)
            or set(row) != {"fps", "p95", "first"}
            or not all(
                type(n) in (int, float) and 0 <= n <= 120000 and math.isfinite(n)
                for n in row.values()
            )
            or row["fps"] <= 0
            or row["p95"] <= 0
        ):
            raise ValueError
    # Older TVs only flag the whole pass. In that case skip all WebGPU entries.
    fallback = data.get("fallback") is True
    skipped = data.get("software", [])
    if fallback and skipped == []:
        skipped = [k for k in rows if k in GPU]
    if (
        not isinstance(skipped, list)
        or len(skipped) > len(GPU)
        or any(k not in GPU or k not in rows for k in skipped)
    ):
        raise ValueError
    return {"results": rows, "fallback": fallback or bool(skipped), "software": skipped}


def best(entry):
    """Prefer smooth playback, then a quick start when differences are small."""
    rows = entry["results"]
    candidates = [key for key in rows if key not in entry["software"]]
    if not candidates:
        return None
    fastest = max(rows[key]["fps"] for key in candidates)
    close = [key for key in candidates if rows[key]["fps"] >= fastest * 0.97]
    smoothest = min(rows[key]["p95"] for key in close)
    return min(
        (key for key in close if rows[key]["p95"] <= smoothest + 1.5),
        key=lambda key: (rows[key]["first"], rows[key]["p95"], -rows[key]["fps"], key),
    )


def empty():
    return {"version": 1, "history": {}, "sources": {}, "height": 720}


def choices(profile):
    return {
        scene: best(profile["history"][key])
        for scene, key in profile["sources"].items()
    }


def updated(profile, height, measurements):
    """Build a fresh snapshot so an interrupted batch never changes Auto."""
    history = profile["history"].copy()
    sources = profile["sources"].copy()
    for scene, entry in measurements.items():
        key = f"{scene}:{height}"
        if best(entry):
            sources[str(scene)] = key
        elif sources.get(str(scene)) == key:
            # Keep the working measurement if a retest only found software.
            continue
        history[key] = entry
    return {"version": 1, "history": history, "sources": sources, "height": height}


def _path():
    return Path(get_data_directory()) / "graphics.json"


def load():
    try:
        path = _path()
        if path.stat().st_size > 65536:
            raise ValueError
        raw = json.loads(path.read_text("utf-8"))
        if not isinstance(raw, dict) or raw.get("version") != 1:
            raise ValueError
        profile = empty()
        if type(raw.get("height")) is int and raw["height"] in HEIGHTS:
            profile["height"] = raw["height"]
        for key, scene in KEYS.items():
            if key in raw["history"]:
                entry = measurement(scene, raw["history"][key])
                if entry["results"]:
                    profile["history"][key] = entry
        for scene in map(str, SCENES):
            key = raw["sources"].get(scene)
            if (
                key in profile["history"]
                and str(KEYS[key]) == scene
                and best(profile["history"][key])
            ):
                profile["sources"][scene] = key
        return profile
    except FileNotFoundError:
        pass
    except (OSError, ValueError, KeyError, TypeError, AttributeError, RecursionError):
        logger.warning("Unable to read TV graphics settings. Using defaults.")
    return empty()


def save(profile):
    """Replace the whole profile in one operation, including on Windows."""
    path = _path()
    with TemporaryDirectory(dir=path.parent) as directory:
        temp = Path(directory) / path.name
        temp.write_text(json.dumps(profile, allow_nan=False), encoding="utf-8")
        temp.replace(path)
