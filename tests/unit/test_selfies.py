"""Exercise the host gate, image normalization and session lifetime."""

from io import BytesIO
from unittest.mock import MagicMock, patch

import pytest
from flask import Flask
from flask_babel import Babel
from PIL import Image

from pikaraoke.lib.auth import install_auth_gate
from pikaraoke.routes.selfies import selfies_bp
from tests.conftest import StubAdminAuth

API = "/api/selfies"
HEADERS = {"X-Party-Photo": "1"}


@pytest.fixture
def room():
    app = Flask(__name__)
    app.secret_key = "test"
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    Babel(app)
    app.register_blueprint(selfies_bp)
    install_auth_gate(app)
    guest = app.test_client()
    host = app.test_client()
    with host.session_transaction() as session:
        session["admin"] = app.config["ADMIN_AUTH"].session_token
    history = MagicMock()
    history.get_current_session.return_value = {"uuid": "night"}
    with patch("pikaraoke.routes.selfies.get_karaoke_instance") as karaoke:
        karaoke.return_value.play_history = history
        yield host, guest, history
        manage(host, "close")


def manage(client, action, key=None):
    return client.post(
        API + "/manage", json={"action": action, "id": key}, headers=HEADERS
    )


def upload(client, data):
    return client.post(
        API + "/submit", data=data, content_type="image/jpeg", headers=HEADERS
    )


def jpeg():
    output = BytesIO()
    exif = Image.Exif()
    exif[270] = "private description"
    Image.new("RGB", (1200, 600), "orange").save(output, "JPEG", exif=exif)
    return output.getvalue()


def test_moderation(room):
    host, guest, _ = room
    assert manage(guest, "open").status_code == 403
    assert upload(guest, jpeg()).status_code == 403
    assert manage(host, "open").json["enabled"]
    assert upload(guest, b"invalid").status_code == 400
    assert upload(guest, b"x" * 1048577).status_code == 413
    assert upload(guest, jpeg()).status_code == 201
    (key,) = host.get(API).json["pending"]
    url = API + "/" + key
    assert key not in guest.get(API).text
    assert guest.get(url).status_code == 404
    assert manage(guest, "approve", key).status_code == 403
    assert manage(host, "approve", key).json["approved"] == [key]
    response = guest.get(url)
    assert response.cache_control.no_store
    with Image.open(BytesIO(response.data)) as image:
        assert image.size == (1024, 512)
        assert not image.getexif()
    manage(host, "remove", key)
    assert guest.get(url).status_code == 404


def test_cleanup(room):
    host, guest, history = room
    manage(host, "open")
    upload(guest, jpeg())
    history.get_current_session.return_value = None
    assert not guest.get(API).json["enabled"]
    assert manage(host, "open").json["pending"] == []
    with patch("pikaraoke.routes.selfies.monotonic", return_value=float("inf")):
        assert not guest.get(API).json["enabled"]
    host.application.config["ADMIN_AUTH"] = StubAdminAuth(True)
    assert manage(host, "open").status_code == 403


def test_album_import_is_opt_in_moderated_and_deduplicated(room, tmp_path, monkeypatch):
    import gevent

    from pikaraoke.lib.party_album import scan_album

    host, guest, _ = room
    monkeypatch.setenv("PIKARAOKE_PARTY_ALBUM", str(tmp_path))
    (tmp_path / "image.jpeg").write_bytes(jpeg())
    (tmp_path / "not-a-photo.png").write_bytes(b"invalid")
    (tmp_path / "link.jpg").symlink_to(tmp_path / "image.jpeg")
    (tmp_path / "private").mkdir()
    (tmp_path / "private" / "photo.jpeg").write_bytes(jpeg())
    manage(host, "open")
    assert manage(guest, "watch").status_code == 403
    assert host.get(API).json["pending"] == []
    assert manage(host, "watch").json["watching"]
    for _ in range(80):
        gevent.sleep(0.02)
        if host.get(API).json["pending"]:
            break
    (key,) = host.get(API).json["pending"]
    assert guest.get(API + "/" + key).status_code == 404
    assert not manage(host, "unwatch").json["watching"]
    seen = host.application.extensions["party_photos"]["seen"]
    assert scan_album(tmp_path, seen, 4) == ([], "")
    assert manage(host, "approve", key).json["approved"] == [key]
    image = Image.open(BytesIO(guest.get(API + "/" + key).data))
    assert not image.getexif()
    assert max(image.size) == 1024
    manage(host, "remove", key)
    assert (tmp_path / "image.jpeg").exists()
