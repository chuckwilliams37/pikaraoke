"""Splash screen / player display route."""

import random

import flask_babel
from flask import jsonify, render_template, url_for
from flask_smorest import Blueprint

from pikaraoke.karaoke import Karaoke
from pikaraoke.lib.auth import public
from pikaraoke.lib.background_video import video_choices
from pikaraoke.lib.current_app import (
    get_karaoke_instance,
    get_site_name,
    get_stage_season,
    get_wipe_ms,
)
from pikaraoke.routes import graphics

_ = flask_babel.gettext


splash_bp = Blueprint("splash", __name__)


def _default_score_phrases() -> dict[str, list[str]]:
    """Translated built-in phrases, used when the user has not set custom ones."""
    return {
        "low": [
            _("The mic wants another turn with you!"),
            _("You just made the first encore list."),
            _("The couch has started a fan club."),
            _("That deserves a victory snack."),
            _("One more song and we’re going on tour."),
            _("The imaginary judges are asking for autographs."),
            _("You earned the golden hairbrush."),
            _("Take a bow. Make it dramatic."),
        ],
        "mid": [
            _("The kitchen is now a dance floor."),
            _("Your world tour starts in the hallway."),
            _("The back row is doing the wave!"),
            _("Somebody get this star a cape."),
            _("The air guitar department salutes you."),
            _("You just unlocked backup dancers."),
            _("The disco ball wants a duet."),
            _("The neighbors can buy tickets next time."),
        ],
        "high": [
            _("Someone call the confetti department!"),
            _("The moon just held up a ten."),
            _("Your fan club needs a bigger couch."),
            _("A standing ovation from every houseplant!"),
            _("The spotlight has a new favorite."),
            _("That’s going on the family greatest hits."),
            _("The crowd has officially lost its socks."),
            _("The glitter budget is gone. Worth it."),
        ],
    }


@splash_bp.route("/api/splash/song_ideas")
@public
def song_ideas():
    """Sample the current library without sending paths or a full catalog to the TV."""
    manager = get_karaoke_instance().song_manager
    songs = manager.songs
    sample = random.sample(range(len(songs)), min(8, len(songs)))
    response = jsonify([manager.filename_from_path(songs[i]) for i in sample])
    response.cache_control.no_store = True
    return response


def _parse_stored_phrases(stored: str) -> list[str]:
    """Split a stored phrase string on '|' (preferred) or '\\n' (legacy)."""
    sep = "|" if "|" in stored else "\n"
    return [p.strip() for p in stored.split(sep) if p.strip()]


def _get_active_score_phrases(k: Karaoke) -> dict[str, list[str]]:
    """Custom phrases if configured; translated built-in defaults otherwise."""
    defaults = _default_score_phrases()
    result = {}
    for tier in ("low", "mid", "high"):
        stored = getattr(k, f"{tier}_score_phrases")
        result[tier] = (_parse_stored_phrases(stored) if stored else []) or defaults[
            tier
        ]
    return result


@splash_bp.route("/api/splash/score_phrases")
@public
def get_score_phrases():
    """Active score phrases as JSON — translated defaults or user-defined custom phrases."""
    return jsonify(_get_active_score_phrases(get_karaoke_instance()))


@splash_bp.route("/splash")
@public
def splash():
    """Splash screen / player display for TV output."""
    k = get_karaoke_instance()
    site_name = get_site_name()
    network = k.network_info

    bg_videos = video_choices(k.bg_video_path)

    return render_template(
        "splash.html",
        site_title=site_name,
        stage_season=get_stage_season(),
        graphics_preferences=graphics.preferences(),
        wipe_ms=get_wipe_ms(),
        blank_page=True,
        url=k.url,
        hotspot=network.get("hotspot", False),
        hotspot_name=network.get("hotspot_name", ""),
        hotspot_password=network.get("hotspot_password", ""),
        hide_url=k.hide_url,
        hide_qr_code=k.hide_qr_code,
        hide_session_name=k.hide_session_name,
        hide_logo=k.hide_logo,
        show_splash_clock=k.show_splash_clock,
        hide_overlay=k.hide_overlay,
        screensaver_timeout=k.screensaver_timeout,
        splash_scale=k.splash_scale,
        disable_bg_music=k.disable_bg_music,
        disable_bg_video=k.disable_bg_video,
        disable_score=k.disable_score,
        bg_music_volume=k.bg_music_volume,
        bg_video_urls=[
            url_for("stream.stream_bg_video", file=name) for name in bg_videos
        ],
    )
