from unittest.mock import MagicMock

import gevent
import pytest
from flask import Flask
from flask_babel import Babel

from pikaraoke.lib import drive_video as drive
from pikaraoke.lib.auth import install_auth_gate
from pikaraoke.routes.reels import reels_bp
from tests.conftest import StubAdminAuth

ID = "Abcde_1234567890"
URL = f"https://drive.google.com/file/d/{ID}/view?usp=sharing&resourcekey=xyz"
HEADERS = {"X-Club-Reels": "1"}


@pytest.mark.parametrize(
    "url",
    [
        "http://drive.google.com/open?id=" + ID,
        "https://drive.google.com@localhost/open?id=" + ID,
        "https://drive.google.com.fake/open?id=" + ID,
        "https://drive.google.com/drive/folders/" + ID,
        "https://drive.google.com/open?id=../../other",
        "https://drive.google.com/open?id=" + ID + "&resourcekey=%0d%0a",
        None,
    ],
)
def test_invalid_link(url):
    with pytest.raises(drive.DriveError):
        drive.parse_link(url)


def response(status=200, payload=b"video", mime="video/mp4", data=None):
    r = MagicMock(
        status_code=status,
        headers={"Content-Type": mime, "Content-Length": str(len(payload))},
    )
    r.__enter__.return_value = r
    r.iter_content.return_value = iter([payload])
    r.json.return_value = data
    return r


@pytest.fixture
def google(monkeypatch, tmp_path):
    monkeypatch.setenv("HOME", str(tmp_path))
    session = MagicMock()
    monkeypatch.setattr(drive.requests, "Session", lambda: session)
    session.__enter__.return_value = session
    return session


def test_public_confirmation_and_cleanup(google, tmp_path, monkeypatch):
    form = b'<form id="download-form" action="https://drive.usercontent.google.com/download"><input name="confirm" value="t"><input name="id" value="bad"></form>'
    google.get.side_effect = [response(payload=form, mime="text/html"), response()]
    monkeypatch.setattr(drive, "check_video", lambda p: ".mp4")
    job = {}
    file = drive.download(drive.parse_link(URL), tmp_path, job)
    assert file.read_bytes() == b"video"
    assert job == {"received": 5, "total": 5}
    assert google.get.call_args.args == (drive.PUBLIC,)
    assert google.get.call_args.kwargs["params"] == {
        "id": ID, "resourcekey": "xyz", "export": "download", "confirm": "t"
    }
    assert not google.get.call_args.kwargs["allow_redirects"]
    google.get.side_effect = [
        response(302),
        response(payload=b"login", mime="text/html"),
        response(),
    ]
    monkeypatch.setattr(drive, "MAX_SIZE", 1)
    for _ in range(3):
        with pytest.raises(drive.DriveError):
            drive.download(drive.parse_link(URL), tmp_path, {})
    assert list(tmp_path.iterdir()) == [file]


def test_account(google, tmp_path, monkeypatch):
    token = drive.credentials()
    token.parent.mkdir(parents=True)
    token.write_text(
        '{"refresh_token":"test","client_id":"test","client_secret":"test"}'
    )
    google.post.return_value = response(data={"access_token": "sample"})
    google.get.side_effect = [
        response(data={"capabilities": {"canDownload": False}}),
        response(
            data={
                "capabilities": {"canDownload": True},
                "mimeType": "video/mp4",
                "name": "Party.mp4",
            }
        ),
        response(),
    ]
    with pytest.raises(drive.DriveError):
        drive.download(drive.parse_link(URL), tmp_path, {})
    monkeypatch.setattr(drive, "check_video", lambda p: ".mp4")
    dest = drive.download(drive.parse_link(URL), tmp_path, {})
    assert dest.name.startswith("Party-")
    assert google.get.call_args.args[0] == drive.API + ID
    assert (
        google.get.call_args.kwargs["headers"]["X-Goog-Drive-Resource-Keys"]
        == ID + "/xyz"
    )


def test_host_import(tmp_path, monkeypatch, google):
    monkeypatch.setenv("PIKARAOKE_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("PIKARAOKE_VIDEOS", str(tmp_path / "video"))
    app = Flask(__name__)
    app.secret_key = "test"
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    Babel(app)
    app.register_blueprint(reels_bp)
    install_auth_gate(app)
    guest, host = app.test_client(), app.test_client()
    with host.session_transaction() as session:
        session["admin"] = app.config["ADMIN_AUTH"].session_token
    url = "/api/reels/drive"
    data = {"url": URL, "version": host.get("/api/reels/edit").json["version"]}
    assert guest.get(url).status_code == 403
    assert guest.post(url, json=data, headers=HEADERS).status_code == 403
    assert host.post(url, json=data).status_code == 403
    monkeypatch.setattr(drive, "check_video", lambda p: ".mp4")
    google.get.return_value = response()
    assert host.post(url, json=data, headers=HEADERS).status_code == 202
    assert host.post(url, json=data, headers=HEADERS).status_code == 409
    gevent.sleep(0.01)
    status = host.get(url).json
    edit = host.get("/api/reels/edit").json
    assert not status["running"] and status["name"] in edit["files"].values()
    assert not edit["enabled"] and edit["clips"] == []
    assert status["key"] in edit["files"]
    assert ID not in str(edit)
    assert host.post(url, json={**data, "version": "stale"}, headers=HEADERS).status_code == 409
