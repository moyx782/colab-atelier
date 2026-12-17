"""Build one self-contained worker, hash it, and send only that pinned code to Colab."""

from pathlib import Path
from urllib.parse import urlsplit
import argparse
import hashlib
import re

ROOT = Path(__file__).resolve().parents[1]
MODULES = (
    "environment",
    "progress",
    "transport",
    "bootstrap",
    "graph",
    "renderer",
    "loop",
)


def build(url):
    parsed = urlsplit(url)
    if not (
        parsed.scheme == "https"
        and parsed.hostname
        and not parsed.username
        and not parsed.query
        and not parsed.fragment
        and re.fullmatch(r"/[A-Za-z0-9/_-]*/", parsed.path)
    ):
        raise ValueError("Expected an HTTPS gallery URL ending with a slash")
    # Preserve the audited bundle's section boundaries and SHA on rebuild.
    source = "\n".join(
        (ROOT / "services" / "engine" / (name + ".py")).read_text()
        + ("\n" if name in {"environment", "graph"} else "")
        for name in MODULES
    )
    source = source.replace("API = None", "API = " + repr(url + "api/generate/"), 1)
    compile(source, "gallery-runner", "exec")
    return source.encode("utf-8")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("url")
    p.add_argument("--out", type=Path, default=ROOT / "services/gallery/runner.py")
    args = p.parse_args()
    raw = build(args.url)
    args.out.write_bytes(raw)
    print(hashlib.sha256(raw).hexdigest())
