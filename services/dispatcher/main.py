"""A single bounded dispatch. Use a systemd timer for recurring checks."""

import fcntl, os, time, json, sys, signal
from google_mcp import Colab, ConnectorError
from state import D, state, stamp, status
from gallery import fetch, retry
from runtime import check, release, drive


def tick(c):
    if state.exists():
        release(c, json.loads(state.read_text()))
        return
    delay = json.loads(stamp.read_text()) if stamp.exists() else {}
    held = delay.get("until", 0) > time.time()
    q = fetch(delay["note"] if held else "")
    if q["state"] != "ready":
        stamp.unlink(missing_ok=True)
        return status(q["state"])
    if held:
        return status(delay["note"])
    check(c)
    q = fetch("setup")
    if q["state"] != "ready":
        return status(q["state"])
    status("setup")
    drive(c, q)
    stamp.unlink(missing_ok=True)


def stop(*_):
    raise SystemExit(0)


def main():
    os.umask(0o077)
    with (D / "sync.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            print("locked")
            return 2
        signal.signal(signal.SIGTERM, stop)
        c = Colab()
        try:
            if sys.argv[1:] == ["--check"]:
                check(c)
                print(
                    "Pro tier confirmed, eligible for L4, GPU idle. Queue",
                    fetch()["state"],
                )
            elif sys.argv[1:] == ["--reap"]:
                if state.exists():
                    release(c, json.loads(state.read_text()))
            elif len(sys.argv) == 1:
                tick(c)
            else:
                return 2
        except Exception as e:
            code = (
                str(e)
                if isinstance(e, ConnectorError)
                and str(e)
                in ("account", "auth", "capacity", "busy", "approval", "release")
                else "plugin"
            )
            print("failure", code, type(e).__name__, flush=True)
            if len(sys.argv) == 1:
                retry(
                    "release" if state.exists() else code,
                    900 if code in ("capacity", "busy", "plugin") else 1800,
                )
            return 1
        finally:
            c.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
