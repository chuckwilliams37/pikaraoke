from flask import Flask
from flask_babel import Babel

from pikaraoke.lib.auth import install_auth_gate
from pikaraoke.routes.reels import reels_bp
from tests.conftest import StubAdminAuth


def test_reels(tmp_path, monkeypatch):
    monkeypatch.setenv("PIKARAOKE_VIDEOS", str(tmp_path / "videos"))
    monkeypatch.setenv("PIKARAOKE_DATA_DIR", str(tmp_path))
    app = Flask(__name__)
    app.secret_key = "test"
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    Babel(app)
    app.register_blueprint(reels_bp)
    install_auth_gate(app)
    guest = app.test_client()
    host = app.test_client()
    with host.session_transaction() as session:
        session["admin"] = app.config["ADMIN_AUTH"].session_token
    api = "/api/reels"
    headers = {"X-Club-Reels": "1"}
    assert guest.get(api + "/edit").status_code == 403
    data = b"1234ftypisomtest"
    url = api + "/upload?name=family.mp4"
    assert guest.post(url, data=data, headers=headers).status_code == 403
    assert host.post(url, data=data).status_code == 403
    assert host.post(url, data=b"bad", headers=headers).status_code == 400
    assert host.post(url, data=data, headers=headers).status_code == 200
    (tmp_path / "videos" / "link.mp4").symlink_to(
        next((tmp_path / "videos").glob("family-*.mp4"))
    )
    files = host.get(api + "/edit").json["files"]
    (key,) = files
    media = api + "/media/" + key
    assert guest.get(media).status_code == 404
    clip = {"file": key, "start": 90, "end": 60, "turn": 20, "full": True}
    config = {"enabled": True, "clips": [clip], "gap": 10}

    def save():
        return host.post(api + "/save", json=config, headers=headers)

    assert save().status_code == 400
    clip["end"] = 120
    config["clips"].append({**clip, "start": 180, "end": 0})
    assert save().status_code == 200
    assert guest.get(api).json == config
    part = guest.get(media, headers={"Range": "bytes=4-7"})
    assert part.status_code == 206
    assert part.data == b"ftyp"
    part.close()
    config["enabled"] = False
    assert save().status_code == 200
    assert guest.get(media).status_code == 404
    assert not guest.get(api).json["clips"]
