"""Offline integration tests. Simulate Google at the HTTP boundary, including SSE."""

import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
import time

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "services/dispatcher"))
import google_mcp, runtime, main, state, gallery
from requests import Response, Timeout


class Dispatch(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.dir = Path(self.tmp.name)

        def patcher(p):
            p.start()
            self.addCleanup(p.stop)

        for module in [main, runtime, state]:
            patcher(patch.object(module, "state", self.dir / "runtime.json"))
        for module in [main, gallery]:
            patcher(patch.object(module, "stamp", self.dir / "backoff"))
        patcher(patch.object(state, "D", self.dir))
        patcher(
            patch.dict(
                os.environ,
                {
                    "GALLERY_URL": "https://example.org/gallery/demo/",
                    "QUEUE_URL": "http://127.0.0.1:14320/gallery/demo/",
                    "GOOGLE_CLOUD_QUOTA_PROJECT": "example",
                },
            )
        )
        os.environ["RUNNER_SHA256"] = "c" * 64
        patcher(patch("time.sleep"))
        self.colab = google_mcp.Colab()
        self.addCleanup(self.colab.close)
        self.colab.expiry = time.monotonic() + 600
        self.colab.token = "test"
        self.colab.http.post = self.http
        self.present = []
        self.log = []
        self.fail = ""
        self.started = False
        self.first = True
        self.stream_lost = False
        self.empty = False
        self.timeout = False
        self.id_pairs = []
        for m in [gallery, runtime, main]:
            patcher(patch.object(m, "fetch", self.queue))

    def queue(self, note=""):
        if self.empty:
            return dict(state="idle")
        if self.started:
            if self.first:
                self.first = False
                return dict(state="running")
            return dict(state="idle")
        return dict(state="ready", ticket="a" * 64)

    def http(self, url, **options):
        params = options["json"]["params"]
        name = params["name"]
        args = params["arguments"]
        self.log.append(name)
        if self.fail == name:
            raise Timeout()
        result = {}
        if name == "get_subscription":
            result = dict(tier="SUBSCRIPTION_TIER_PRO")
        elif name == "list_runtime_specs":
            result = dict(runtimeSpecs=[dict(eligible=True, key=runtime.GPU)])
        elif name == "list_runtimes":
            result = dict(runtimes=self.present)
        elif name == "create_runtime":
            self.assertTrue(state.state.exists())
            self.id_pairs.append((args["runtimeId"], args["requestId"]))
            if self.timeout and len(self.id_pairs) == 1:
                raise Timeout()
            result = dict(
                name="runtimes/" + args["runtimeId"],
                runtimeSpec=args["runtime"]["runtimeSpec"],
            )
            self.present.append(result)
        elif name == "create_session":
            result = dict(name=args["parent"] + "/sessions/" + args["sessionId"])
        elif name == "execute_code":
            compile(args["code"], "bootstrap", "exec")
            self.started = True
            if self.stream_lost:
                raise Timeout()
        elif name == "delete_runtime":
            self.assertTrue(args["allowMissing"])
            self.assertEqual([r["name"] for r in self.present], [args["name"]])
            self.present.clear()
        else:
            raise AssertionError(name)
        doc = json.dumps(dict(id=1, result=dict(structuredContent=result)))
        r = Response()
        r.status_code = 200
        if name == "execute_code":
            r.headers["Content-Type"] = "text/event-stream"
            doc = (
                ': ping\r\n\r\ndata: {"method":"progress"}\r\n\r\nevent: message\r\ndata: '
                + doc
                + "\r\n\r\n"
            )
        r._content = doc.encode()
        return r

    def test_no_gpu_on_idle(self):
        self.empty = True
        main.tick(self.colab)
        self.assertEqual(self.log, [])

    def test_busy(self):
        self.present.append(dict(name="runtimes/other"))
        with self.assertRaisesRegex(google_mcp.ConnectorError, "busy"):
            main.tick(self.colab)
        self.assertNotIn("delete_runtime", self.log)
        self.assertNotIn("create_runtime", self.log)

    def test_success(self):
        main.tick(self.colab)
        self.assertEqual(self.log[-2:], ["delete_runtime", "list_runtimes"])
        self.assertFalse(state.state.exists())
        self.assertFalse(self.first)

    def test_lease_survives_transport_loss(self):
        self.stream_lost = True
        self.test_success()
        self.assertEqual(self.log.count("execute_code"), 1)

    def test_same_request_on_timeout(self):
        self.timeout = True
        self.test_success()
        self.assertEqual(len(self.id_pairs), 2)
        self.assertEqual(*self.id_pairs)

    def test_setup_failure(self):
        self.fail = "create_session"
        with self.assertRaises(Timeout):
            main.tick(self.colab)
        self.assertFalse(self.present)

    def test_recover_failed_delete(self):
        self.fail = "delete_runtime"
        with self.assertRaises(Timeout):
            main.tick(self.colab)
        self.fail = ""
        self.assertTrue(state.state.exists())
        main.tick(self.colab)
        self.assertFalse(self.present)
        self.assertEqual(self.log.count("create_runtime"), 1)

    def test_mismatched_runtime_never_deleted(self):
        with self.assertRaises(google_mcp.ConnectorError):
            runtime.release(
                self.colab, dict(request="f" * 32, runtime="runtimes/other")
            )
        self.assertEqual(self.log, [])

    def test_refuse_insecure_url(self):
        os.environ["QUEUE_URL"] = "http://example.org/"
        with self.assertRaises(ValueError):
            gallery.config()

    def test_decode(self):
        r = Response()
        r._content = (
            b'data: {"method":"progress"}\n\ndata: {"id":1,"result":{"ok":true}}\n\n'
        )
        self.assertTrue(google_mcp.decode(r)["result"]["ok"])


if __name__ == "__main__":
    unittest.main()
