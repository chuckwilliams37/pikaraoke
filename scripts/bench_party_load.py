"""Local gevent + Socket.IO rehearsal. The server runs in a separate interpreter."""

import json
import os
import sys
from contextlib import contextmanager
from pathlib import Path

PHONES = 12
UPLOADED = {"X-Club-Reels": "1"}


def serve():
    from gevent import monkey

    monkey.patch_all()
    from secrets import token_hex
    from types import SimpleNamespace

    from flask import Flask
    from flask_babel import Babel
    from flask_socketio import SocketIO
    from gevent.pywsgi import WSGIServer

    from pikaraoke.lib.auth import install_auth_gate
    from pikaraoke.lib.song_manager import SongManager
    from pikaraoke.routes.party import party_bp
    from pikaraoke.routes.reels import reels_bp

    class Player:
        now_playing = "Synthetic"
        playback_id = 7
        is_paused = False

        def pause(self):
            self.is_paused = not self.is_paused

    app = Flask(__name__)
    app.secret_key = token_hex()
    SocketIO(app, async_mode="gevent")
    Babel(app)
    app.register_blueprint(party_bp)
    app.register_blueprint(reels_bp)
    install_auth_gate(app)
    auth = SimpleNamespace(session_token=token_hex(), is_password_set=lambda: True)
    app.config["ADMIN_AUTH"] = auth
    manager = SongManager("/fixtures", None, None)
    manager.songs.update(
        [f"/fixtures/Fiesta - Luz del día {i}.mp4" for i in range(50000)]
    )
    if not os.getenv("CLUB_TEST_COLD"):
        assert len(manager.search("dia", limit=15)) == 15
    app.config["KARAOKE_INSTANCE"] = SimpleNamespace(
        play_history=SimpleNamespace(get_current_session=lambda: {"uuid": "rehearsal"}),
        song_manager=manager,
        playback_controller=Player(),
        party_break=False,
    )

    @app.after_request
    def measure(response):
        response.headers["X-Test-Active"] = str(
            len(app.extensions.get("reel_upload", {}))
        )
        response.headers["X-Test-Index"] = (
            "Blood" if manager._blood.process else "Python"
        )
        return response

    # Mint test sessions locally. No login endpoint, real cookies or password store.
    cookies = []
    for _ in range(4):
        phone = app.test_client()
        with phone.session_transaction() as state:
            state["admin"] = auth.session_token
            state["party_id"] = token_hex()
        cookies.append(phone.get_cookie("session").value)
    server = WSGIServer(("127.0.0.1", 0), app, log=None)
    server.start()
    print(json.dumps([server.server_port, cookies]), flush=True)
    server.serve_forever()


@contextmanager
def tv_receiver(url):
    """Keep the Python-only rehearsal available alongside the bundled JS client."""
    import subprocess
    from threading import Event, Thread

    events = []
    if os.getenv("CLUB_TEST_BROWSER"):
        ready = Event()
        with subprocess.Popen(
            ["node", Path(__file__).with_name("bench_tv.mjs"), url],
            stdout=subprocess.PIPE,
            text=True,
        ) as client:

            def read():
                for line in client.stdout:
                    if line.strip() == "ready":
                        ready.set()
                    else:
                        events.append(line.strip())

            listener = Thread(target=read, daemon=True)
            listener.start()
            try:
                if not ready.wait(10):
                    raise RuntimeError("TV client did not start. Run npm ci first.")
                yield events
                assert client.poll() is None, "TV client disconnected"
            finally:
                client.terminate()
                listener.join(timeout=3)
        return

    import socketio

    tv = socketio.Client(reconnection=False)
    tv.on("family_remote", lambda cmd: events.append(cmd))
    tv.on("pause", lambda: events.append("pause"))
    tv.on("play", lambda: events.append("play"))
    tv.connect(url, transports=["polling"], wait_timeout=5)
    try:
        yield events
    finally:
        tv.disconnect()


def exercise(url, cookies, folder, movie, events):
    import hashlib
    import socket
    import time
    from collections import Counter
    from concurrent.futures import ThreadPoolExecutor
    from math import ceil
    from statistics import median

    import requests

    def client(name, cookie=None):
        c = requests.Session()
        c.trust_env = False
        c.cookies.set("user", name)
        if cookie:
            c.cookies.set("session", cookie, domain="127.0.0.1")
        return c

    def post(c, action, expected=200, host=False, **kw):
        path = "host" if host else "phone"
        r = c.post(
            f"{url}/api/party/{path}",
            headers={"X-Party": "1"},
            json=dict(action=action, **kw),
            timeout=8,
        )
        assert r.status_code == expected, (r.status_code, r.text[:120])
        return r

    hosts = [client(f"Host{i}", cookie) for i, cookie in enumerate(cookies)]
    guests = [client(f"Guest{i}") for i in range(PHONES)]
    post(hosts[-1], "open", host=True)
    for guest in guests:
        post(guest, "join")
    reels = url + "/api/reels/"
    dest = reels + "upload?name=sample.mp4"
    assert guests[0].post(dest, data=b"denied", headers=UPLOADED).status_code == 403
    guest_uploads = bool(os.getenv("CLUB_TEST_GUESTS"))
    senders = hosts[:3]
    if guest_uploads:
        assert (
            hosts[-1]
            .post(
                reels + "guests", headers=UPLOADED, json={"action": "open"}, timeout=3
            )
            .json()["enabled"]
        )
        senders = [client(f"Uploader{i}") for i in range(3)]
        assert senders[0].get(reels + "guests", timeout=3).json() == {"enabled": True}
    commands = [
        "cheer",
        "visitor",
        "photos",
        "score",
        "next",
        "music",
        "nature",
        "jazz",
    ]
    durations = []
    in_flight = []
    expected = []
    engines = set()

    def control(index, i):
        c = guests[index]
        cmd = commands[(index + i) % len(commands)] if index else "play"
        data = {"turn": {"id": 7, "paused": bool(i % 2)}} if not index else {}
        start = time.monotonic()
        r = post(c, "remote", command=cmd, **data)
        durations.append((time.monotonic() - start) * 1000)
        expected.append(cmd if index else ("play" if i % 2 else "pause"))
        in_flight.append(int(r.headers["X-Test-Active"]))
        if (index + i) % 3 == 0:
            found = post(c, "find", query="Día luz")
            assert len(found.json()["matches"]) == 15
            engines.add(found.headers["X-Test-Index"])

    class Stream:
        def __len__(self):
            return len(movie)

        def __iter__(self):
            for i in range(0, len(movie), 128 * 1024):
                time.sleep(0.018)
                yield movie[i : i + 128 * 1024]

    def batch(phone):
        saved = []
        for _ in range(2):
            target = reels + "submit?format=mp4" if guest_uploads else dest
            r = phone.post(target, headers=UPLOADED, data=Stream(), timeout=20)
            assert r.status_code == (201 if guest_uploads else 200), (
                r.status_code,
                r.text[:200],
            )
            if guest_uploads:
                assert set(r.json()) == {"submitted", "receipt"}
            saved.append(r.json())
        return saved

    with ThreadPoolExecutor(max_workers=PHONES + 3) as pool:
        jobs = [pool.submit(batch, c) for c in senders]
        for _ in range(150):
            status = hosts[-1].get(reels + "edit", timeout=3)
            if status.headers["X-Test-Active"] == "3":
                break
            time.sleep(0.01)
        else:
            raise AssertionError("No three-way overlap")
        assert (
            hosts[-1].post(dest, headers=UPLOADED, data=movie[:32]).status_code == 409
        )
        progress = []
        for i in range(20):
            if i % 4 == 0:
                snapshot = hosts[-1].get(reels + "guests", timeout=3).json()
                for j in snapshot["transfers"]:
                    assert j["guest"] == guest_uploads
                    assert j["total"] == len(movie)
                    progress.append(j["received"])
            tasks = [pool.submit(control, j, i) for j in range(PHONES)]
            for t in tasks:
                t.result()
            time.sleep(0.035)
        post(
            guests[1],
            "remote",
            command="play",
            turn={"id": 6, "paused": False},
            expected=409,
        )
        post(hosts[-1], "lock", host=True)
        post(guests[1], "remote", command="next", expected=403)
        post(hosts[-1], "share", host=True)
        saved = [item for job in jobs for item in job.result()]
    for _ in range(100):
        if len(events) >= len(expected):
            break
        time.sleep(0.02)
    assert Counter(events) == Counter(expected), (Counter(events), Counter(expected))
    assert max(in_flight) == 3 and len(saved) == 6
    assert any(0 < n < len(movie) for n in progress)
    if guest_uploads:
        inbox = hosts[-1].get(reels + "guests", timeout=3).json()["pending"]
        assert len(inbox) == 6
        assert {v[6:12] for v in inbox.values()} == {r["receipt"] for r in saved}
        assert len(list((folder / ".guest-review").iterdir())) == len(inbox)
        assert not hosts[-1].get(reels + "edit", timeout=3).json()["files"]
        assert not guests[0].get(reels.rstrip("/"), timeout=3).json()["clips"]
        saved = [{"name": ".guest-review/" + v, "key": k} for k, v in inbox.items()]
    if os.getenv("PIKARAOKE_BLOOD_SEARCH") not in (None, "", "off"):
        assert engines == {"Blood"}, engines

    # Drop a real connection in the middle of a body. The retry must get a new slot.
    port = int(url.rsplit(":", 1)[1])
    with socket.create_connection(("127.0.0.1", port), timeout=3) as sock:
        request = (
            f"POST /api/reels/upload?name=cut.mp4 HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\n"
            f"Cookie: session={cookies[0]}\r\nX-Club-Reels: 1\r\nContent-Length: {len(movie)}\r\n\r\n"
        )
        sock.sendall(request.encode() + movie[:700000])
        time.sleep(0.05)
    for _ in range(80):
        if hosts[-1].get(reels + "edit", timeout=3).headers["X-Test-Active"] == "0":
            break
        time.sleep(0.02)
    retry = hosts[0].post(dest, headers=UPLOADED, data=movie, timeout=15)
    assert retry.status_code == 200
    saved.append(retry.json())
    assert len(list(folder.iterdir())) == (2 if guest_uploads else len(saved))
    for item in saved[-1:] if guest_uploads else saved:
        assert (
            hashlib.sha256((folder / item["name"]).read_bytes()).digest()
            == hashlib.sha256(movie).digest()
        )
    key = saved[0]["key"]
    assert guests[0].get(reels + "media/" + key).status_code == 404
    assert guests[0].get(reels + "preview/" + key).status_code == 403
    peek = hosts[0].get(reels + "preview/" + key, headers={"Range": "bytes=0-63"})
    assert peek.status_code == 206 and peek.content[4:8] == b"ftyp"
    if not guest_uploads:
        assert peek.content == movie[:64]
    assert len(durations) == 240
    return {
        "receiver": "browser" if os.getenv("CLUB_TEST_BROWSER") else "Python",
        "guest_uploads": guest_uploads,
        "engine": sorted(engines),
        "phones": PHONES,
        "controls": len(events),
        "during_upload": sum(bool(n) for n in in_flight),
        "peak": max(in_flight),
        "concurrent_with_three": in_flight.count(3),
        "saved": len(saved),
        "bytes_each": len(movie),
        "median_ms": round(median(durations), 2),
        "p95_ms": round(sorted(durations)[ceil(len(durations) * 0.95) - 1], 2),
        "worst_ms": round(max(durations), 2),
    }


def run():
    import subprocess
    import tempfile

    with tempfile.TemporaryDirectory() as root:
        folder = Path(root) / "movies"
        movie = Path(root) / "synthetic.mp4"
        subprocess.run(
            [
                "ffmpeg",
                "-v",
                "error",
                "-nostdin",
                "-f",
                "lavfi",
                "-i",
                "testsrc2=size=1920x1080:rate=30",
                "-frames:v",
                "240",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-an",
                movie,
            ],
            check=True,
            timeout=30,
        )
        with subprocess.Popen(
            [sys.executable, __file__, "--serve"],
            stdout=subprocess.PIPE,
            env=dict(os.environ, PIKARAOKE_DATA_DIR=root, PIKARAOKE_VIDEOS=str(folder)),
        ) as server:
            try:
                port, cookies = json.loads(server.stdout.readline())
                url = f"http://127.0.0.1:{port}"
                with tv_receiver(url) as events:
                    results = exercise(url, cookies, folder, movie.read_bytes(), events)
                print(json.dumps(results, indent=2))
            finally:
                server.terminate()
                server.wait(timeout=5)


if __name__ == "__main__":
    if sys.argv[1:] == ["--serve"]:
        serve()
    else:
        run()
