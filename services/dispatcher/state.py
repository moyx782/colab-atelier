"""Atomic, private journal for interrupted allocations. No tokens in state."""

from pathlib import Path
import json, os, time

D = Path(os.getenv("STATE_DIRECTORY", ".")).resolve()
state = D / "runtime.json"
stamp = D / "backoff"


def record(p, obj):
    tmp = p.with_suffix(".partial")
    with tmp.open("w") as f:
        json.dump(obj, f)
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(p)
    fd = os.open(p.parent, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def status(note):
    record(D / "status", {"at": int(time.time()), "state": note})
    if note != "idle":
        print(note, flush=True)
