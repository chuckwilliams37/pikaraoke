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


def test_reel_upload_failures_are_retryable_and_leave_no_partial_file(tmp_path, monkeypatch):
    from types import SimpleNamespace

    from pikaraoke.routes import reels

    folder = tmp_path / "videos"
    monkeypatch.setenv("PIKARAOKE_VIDEOS", str(folder))
    monkeypatch.setenv("PIKARAOKE_DATA_DIR", str(tmp_path))
    app = Flask(__name__)
    app.secret_key = "test"
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    app.register_blueprint(reels_bp)
    install_auth_gate(app)
    host = app.test_client()
    with host.session_transaction() as session:
        session["admin"] = app.config["ADMIN_AUTH"].session_token
    data = b"1234ftypisom" + b"data" * 150000

    def upload(filename="video.mp4"):
        return host.post("/api/reels/upload?name=" + filename, data=data, headers={"X-Club-Reels": "1"})

    assert upload("video.mov").status_code == 400
    with monkeypatch.context() as m:
        m.setattr(reels, "UPLOAD_MAX", 32)
        assert upload().status_code == 413
    with monkeypatch.context() as m:
        m.setattr(reels.shutil, "disk_usage", lambda path: SimpleNamespace(free=128))
        assert upload().status_code == 507
    assert not list(folder.iterdir())
    app.extensions["drive_video"] = {"running": True}
    assert upload().status_code == 409
    app.extensions.pop("drive_video")
    app.extensions["reel_upload"] = True
    assert upload().status_code == 409
    assert app.extensions.pop("reel_upload")

    def interrupt(stream, size):
        if stream.tell() > 12:
            raise TimeoutError()
        return stream.read(size)

    with monkeypatch.context() as m:
        m.setattr(reels, "_read_chunk", interrupt)
        assert upload().status_code == 408
        assert not list(folder.iterdir())
        assert "reel_upload" not in app.extensions

    saved = upload()
    assert saved.status_code == 200
    result = saved.get_json()
    assert (folder / result["name"]).read_bytes() == data
    assert reels.catalog() == {result["key"]: folder / result["name"]}
    assert not reels.playlist()["enabled"]


def test_review_is_private_and_setting_aside_is_reversible(tmp_path, monkeypatch):
    monkeypatch.setenv("PIKARAOKE_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("PIKARAOKE_VIDEOS", str(tmp_path / "clips"))
    app = Flask(__name__)
    app.secret_key = "test"
    app.config["ADMIN_AUTH"] = StubAdminAuth(False)
    app.register_blueprint(reels_bp)
    install_auth_gate(app)
    guest, host = app.test_client(), app.test_client()
    with host.session_transaction() as state:
        state["admin"] = app.config["ADMIN_AUTH"].session_token
    api = "/api/reels/"
    headers = {"X-Club-Reels": "1"}
    edit = host.get(api + "edit").json
    key = next(iter(edit["sample"]))
    preview = api + "preview/" + key
    assert guest.get(preview).status_code == 403
    assert guest.get(api + "media/" + key).status_code == 404
    with host.get(preview, headers={"Range": "bytes=4-7"}) as frame:
        assert frame.status_code == 206 and frame.data == b"ftyp"
        assert frame.cache_control.no_store
    body = {"file": key, "shelved": True}
    assert guest.post(api + "review", json=body, headers=headers).status_code == 403
    assert host.post(api + "review", json=body).status_code == 403
    assert host.post(api + "review", json=body, headers=headers).json["shelved"] == [
        key
    ]
    rotation = {
        "enabled": True,
        "gap": 10,
        "clips": [{"file": key, "start": 0, "turn": 8, "full": False, "end": 0}],
    }
    assert host.post(api + "save", json=rotation, headers=headers).status_code == 409
    assert (
        host.post(
            api + "review", json={**body, "shelved": False}, headers=headers
        ).json["shelved"]
        == []
    )
    assert host.post(api + "save", json=rotation, headers=headers).status_code == 200
    assert host.post(api + "review", json=body, headers=headers).status_code == 409
    with guest.get(api + "media/" + key, headers={"Range": "bytes=4-7"}) as frame:
        assert frame.status_code == 206 and frame.data == b"ftyp"
