"""Only the dedicated runtime named in the local journal may be deleted."""

import time, uuid
import requests
from google_mcp import ConnectorError
from gallery import config, fetch, report
from state import record, status, state

GPU = {"variant": "VARIANT_GPU", "shape": "SHAPE_STANDARD", "accelerator": "L4"}


def runtimes(c):
    data = c.tool("list_runtimes")
    if data.get("nextPageToken"):
        raise ConnectorError("busy")
    return data.get("runtimes", [])


def check(c):
    if c.tool("get_subscription").get("tier") not in (
        "SUBSCRIPTION_TIER_PRO",
        "SUBSCRIPTION_TIER_PRO_PLUS",
    ):
        raise ConnectorError("account")
    if any(
        r.get("runtimeSpec", {}).get("variant") != "VARIANT_CPU" for r in runtimes(c)
    ):
        raise ConnectorError("busy")
    if not any(
        i.get("eligible") and i.get("key") == GPU
        for i in c.tool("list_runtime_specs")["runtimeSpecs"]
    ):
        raise ConnectorError("capacity")


def monitor(c, session, code):
    # Submit once. A dropped SSE stream is not evidence that the worker stopped.
    # The authenticated local queue is authoritative for both claim and release.
    try:
        result = c.tool(
            "execute_code", session=session, code=code, executionId=str(uuid.uuid4())
        )
        if result.get("executionError"):
            raise ConnectorError("execution")
    except (
        requests.RequestException,
        ConnectorError,
        ValueError,
        KeyError,
        TypeError,
    ) as exc:
        if isinstance(exc, ConnectorError) and str(exc) == "execution":
            raise
        print("checking local lease after transport interruption", flush=True)
    start = time.monotonic()
    claimed = False
    failures = 0
    while time.monotonic() - start < 21600:
        try:
            current = fetch("running")["state"]
            failures = 0
        except (OSError, ValueError, KeyError):
            failures += 1
            if failures >= 4:
                raise
            time.sleep(3)
            continue
        if current == "running":
            if not claimed:
                status("running")
            claimed = True
        elif claimed or current == "idle":
            return
        elif time.monotonic() - start > 40:
            raise ConnectorError("execution")
        time.sleep(3 if claimed else 1)
    raise ConnectorError("timeout")


def release(c, job):
    own = "runtimes/atelier-" + uuid.UUID(job["request"]).hex
    if job["runtime"] != own:
        raise ConnectorError("release")
    pending = job["phase"] == "request"
    if not pending:
        record(state, dict(job, phase="release"))
    status("release")
    c.tool("delete_runtime", name=own, allowMissing=True)
    if any(r.get("name") == own for r in runtimes(c)):
        raise ConnectorError("release")
    # A lost CreateRuntime response may mean the resource is still materializing.
    if pending and time.time() - job["created"] < 600:
        raise ConnectorError("release")
    state.unlink(missing_ok=True)
    report("idle")


def allocate(c):
    key = uuid.uuid4()
    rid = "atelier-" + key.hex
    job = dict(
        request=str(key),
        created=int(time.time()),
        runtime="runtimes/" + rid,
        phase="request",
    )
    record(state, job)
    for attempt in range(2):
        try:
            r = c.tool(
                "create_runtime",
                runtime={"runtimeSpec": GPU},
                runtimeId=rid,
                requestId=str(key),
            )
            break
        except (ConnectorError, requests.Timeout) as e:
            if not attempt and str(e) in ("capacity", "auth", "invalid"):
                state.unlink(missing_ok=True)
                raise
            if attempt or (isinstance(e, ConnectorError) and str(e) != "timeout"):
                raise
    if r["name"] != job["runtime"]:
        raise ConnectorError("release")
    job["phase"] = "allocated"
    record(state, job)
    return job, r.get("runtimeSpec")


def drive(c, q):
    base, _, pin = config()
    job, spec = allocate(c)
    try:
        if spec != GPU:
            raise ConnectorError("capacity")
        ticket = fetch("setup")
        if ticket["state"] != "ready" or ticket["ticket"] != q["ticket"]:
            return
        session = c.tool(
            "create_session", parent=job["runtime"], sessionId="gallery-worker"
        )["name"]
        if not session.startswith(job["runtime"] + "/sessions/"):
            raise ValueError()
        # Inputs are a fixed URL, pinned code hash, and a validated single-use hex string only.
        code = """import hashlib, requests, json
if 'worker' not in globals():
    r=requests.get(%r,headers={'User-Agent':'Shiguang/1.0'},timeout=25,allow_redirects=False)
    if r.status_code!=200 or hashlib.sha256(r.content).hexdigest()!=%r:raise ValueError()
    worker={}
    exec(compile(r.content,'gallery-runner','exec'),worker)
print(json.dumps(worker['start'](%r)))""" % (base + "runner.py", pin, ticket["ticket"])
        monitor(c, session, code)
    finally:
        release(c, job)
