"""Replay the Club's actual party finder using independent in-process clients."""

import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from math import ceil
from secrets import token_hex
from statistics import median
from threading import Barrier, Lock
from time import perf_counter
from types import SimpleNamespace
from unittest.mock import MagicMock

from flask import Flask
from flask_babel import Babel
from flask_socketio import SocketIO
from library import NAMES, TERMS, Delta, current

from pikaraoke.lib.auth import install_auth_gate
from pikaraoke.lib.song_manager import SongManager
from pikaraoke.routes.party import party_bp

PHONES = 12


def send(client, action, **data):
    endpoint = "host" if action == "open" else "phone"
    return client.post(
        "/api/party/" + endpoint,
        headers={"X-Party": "1"},
        json={"action": action, **data},
    )


def room():
    # Use Flask test clients, with no network listener, real admin login or database.
    app = Flask(__name__)
    app.config.update(TESTING=True, SECRET_KEY=token_hex())
    SocketIO(app, async_mode="threading")
    Babel(app)
    app.register_blueprint(party_bp)
    install_auth_gate(app)
    auth = SimpleNamespace(is_password_set=lambda: True, session_token=token_hex())
    app.config["ADMIN_AUTH"] = auth
    karaoke = app.config["KARAOKE_INSTANCE"] = MagicMock()
    karaoke.play_history.get_current_session.return_value = {"uuid": "trial"}
    host = app.test_client()
    with host.session_transaction() as session:
        session["admin"] = auth.session_token
    assert send(host, "open").status_code == 200
    clients = [app.test_client() for _ in range(PHONES)]
    for i, client in enumerate(clients):
        assert send(client, "open").status_code == 403
        client.set_cookie("user", f"Test{i}")
        assert send(client, "join").status_code == 200
    return karaoke, clients


class Finder:
    """Serialize the shared pipe and compare under the same lock on every path."""

    filename_from_path = staticmethod(SongManager.filename_from_path)

    def __init__(self, fn):
        self.lock = Lock()
        self.fn = fn

    def search(self, query):
        with self.lock:
            return self.fn(query)


def benchmark(binary, rounds, size):
    paths = [
        f"/fixtures/{NAMES[i % len(NAMES)]} - Set {i:06d}.mp4" for i in range(size)
    ]
    app = current(paths)
    expected = {
        query: sorted(app.filename_from_path(p) for p in app.search(query)[:15])
        for query in TERMS
    }
    python = Delta(paths)
    worker = Delta(paths, binary)
    try:
        karaoke, clients = room()
        choices = {
            "app": Finder(app.search),
            "python": Finder(python.search),
            "blood": Finder(worker.search),
            "python_top15": Finder(python.first_page),
            "blood_top15": Finder(worker.first_page),
        }
        records = {k: [] for k in choices}
        keys = list(choices)
        with ThreadPoolExecutor(max_workers=PHONES) as pool:

            def post(index, barrier, wave, start):
                query = TERMS[(index + wave) % len(TERMS)]
                barrier.wait(timeout=10)
                response = send(clients[index], "find", query=query)
                elapsed = (perf_counter() - start[0]) * 1000
                assert response.status_code == 200
                assert sorted(response.json["matches"].values()) == expected[query]
                return elapsed

            for wave in range(-1, rounds):
                pos = wave % len(keys)
                for key in keys[pos:] + keys[:pos]:
                    karaoke.song_manager = choices[key]
                    # All requests in a wave share one start, including GIL queue time.
                    start = []
                    barrier = Barrier(
                        PHONES, action=lambda start=start: start.append(perf_counter())
                    )
                    tasks = [
                        pool.submit(post, i, barrier, wave, start)
                        for i in range(PHONES)
                    ]
                    times = [task.result() for task in tasks]
                    if wave >= 0:
                        records[key].extend(times)
        return {
            key: {
                "requests": len(samples),
                "median_ms": round(median(samples), 3),
                "p95_ms": round(sorted(samples)[ceil(len(samples) * 0.95) - 1], 3),
            }
            for key, samples in records.items()
        }
    finally:
        worker.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("binary")
    parser.add_argument("--rounds", type=int, default=24)
    parser.add_argument("--size", type=int, default=50000)
    args = parser.parse_args()
    if args.rounds < 1 or args.size < 1:
        parser.error("Use positive rounds and size")
    print(json.dumps(benchmark(args.binary, args.rounds, args.size), indent=2))
