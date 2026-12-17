"""Talk to the gallery over loopback or TLS. Redirections are forbidden."""

from pathlib import Path
import contextlib, os, json, re, time, urllib.request
from urllib.parse import urlsplit
from state import status, record, stamp


class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def config():
    base = os.environ["GALLERY_URL"]
    url = os.getenv("QUEUE_URL", base)
    pin = os.environ["RUNNER_SHA256"]
    for address in (base, url):
        parsed = urlsplit(address)
        if not (
            parsed.hostname
            and address.endswith("/")
            and not parsed.query
            and not parsed.fragment
            and not parsed.username
        ):
            raise ValueError("url")
        if parsed.scheme != "https" and not (
            address != base
            and parsed.scheme == "http"
            and parsed.hostname in ("127.0.0.1", "::1")
        ):
            raise ValueError("transport")
    if not re.fullmatch("[a-f0-9]{64}", pin):
        raise ValueError("digest")
    return base, url, pin


def fetch(note=""):
    _, url, _ = config()
    secret = (
        (Path(os.environ["CREDENTIALS_DIRECTORY"]) / "sync.key").read_text().strip()
    )
    req = urllib.request.Request(
        url + "api/generate/dispatch",
        data=b"",
        headers={
            "User-Agent": "Shiguang/1.0",
            "Authorization": "Bearer " + secret,
            "X-Health": note,
            "X-Include-Queued": "1" if note in ("running", "setup") else "0",
        },
    )
    with urllib.request.build_opener(urllib.request.ProxyHandler({}), Direct).open(
        req, timeout=14
    ) as r:
        val = json.loads(r.read(512))
    if val["v"] != 1 or val["state"] not in ("ready", "idle", "running"):
        raise ValueError()
    if val["state"] == "ready":
        if (
            not re.fullmatch("[0-9a-f]{64}", val["ticket"])
            or not 0 < val["expires"] - time.time() * 1000 < 6000000
        ):
            raise ValueError()
    return val


def report(note):
    status(note)
    with contextlib.suppress(Exception):
        fetch(note)


def retry(note, delay=900):
    record(stamp, dict(until=time.time() + delay, note=note))
    report(note)
