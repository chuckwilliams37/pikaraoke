"""Sample resident memory for each 50k catalog in its own fresh interpreter."""

import gc
import json
import subprocess
import sys

import psutil
from library import NAMES, TERMS, Delta, current


def sample(kind, binary):
    paths = [
        f"/fixtures/{NAMES[i % len(NAMES)]} - Set {i:06d}.mp4" for i in range(50000)
    ]
    db = (
        current(paths)
        if kind == "app"
        else Delta(paths, binary if kind == "blood" else None)
    )
    try:
        for q in TERMS:
            db.search(q)
        gc.collect()
        host = psutil.Process().memory_info().rss
        helper = (
            psutil.Process(db.worker.proc.pid).memory_info().rss
            if kind == "blood"
            else 0
        )
        return {
            "host_mib": round(host / 2**20, 1),
            "helper_mib": round(helper / 2**20, 1),
        }
    finally:
        if kind != "app":
            db.close()


if __name__ == "__main__":
    if len(sys.argv) == 3:
        print(json.dumps(sample(sys.argv[2], sys.argv[1])))
    else:
        print(
            json.dumps(
                {
                    k: json.loads(
                        subprocess.check_output(
                            [sys.executable, __file__, sys.argv[1], k], timeout=60
                        )
                    )
                    for k in ("app", "python", "blood")
                },
                indent=2,
            )
        )
