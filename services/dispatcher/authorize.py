"""One-off Colab CLI enrollment via SSH-forwarded loopback. Never log callback URLs."""

import os, sys, secrets, time, hmac, json, contextlib
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlsplit, parse_qs
from importlib import resources
from pathlib import Path
from colab_cli import auth

os.umask(0o077)
scope = "https://www.googleapis.com/auth/colaboratory"
port = int(sys.argv[1])
host = f"127.0.0.1:{port}"
redirect = "http://" + host + "/"
credentials = Path(sys.argv[2])
assert scope in auth.PUBLIC_SCOPES
config = json.loads(
    resources.files("colab_cli").joinpath("oauth_config.json").read_text()
)
flow = auth.InstalledAppFlow.from_client_config(
    config, [scope], autogenerate_code_verifier=True
)
flow.redirect_uri = redirect
url, state = flow.authorization_url(
    access_type="offline", prompt="consent", include_granted_scopes="false"
)
assert url.startswith("https://accounts.google.com/") and "code_challenge=" in url
done = False


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def answer(self, s, code=200, location=None):
        html = (
            '<!doctype html><html lang=zh-CN><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1"><title>拾光工作室 · 香港调度</title><body style="background:#101719;color:#ebf5ef;font:18px/1.7 system-ui;max-width:36em;margin:14vh auto;padding:24px"><h1 style="color:#b8efd9">拾光工作室</h1><p>'
            + s
            + "</p></body></html>"
        ).encode()
        self.send_response(code)
        if location:
            self.send_header("Location", location)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        )
        self.end_headers()
        with contextlib.suppress(OSError):
            self.wfile.write(html)

    def do_GET(self):
        global done
        if self.headers.get("Host") != host:
            return self.answer("无效请求", 400)
        parts = urlsplit(self.path)
        if parts.path == "/ping":
            return self.answer("正在等待 Google 授权。")
        if parts.path == "/start":
            return self.answer("前往 Google 授权", 302, url)
        if parts.path != "/":
            return self.answer("", 404)
        q = parse_qs(parts.query)
        if not hmac.compare_digest(q.get("state", [""])[0], state):
            return self.answer("请从授权入口重新进入。", 400)
        if "error" in q or "code" not in q:
            return self.answer("未完成授权，可关闭这个页面。", 403)
        try:
            token = flow.fetch_token(code=q["code"][0], timeout=30)
            if not token.get("refresh_token") or set(token.get("scope", [])) != {scope}:
                raise ValueError("grant")
            grant = {"refresh_token": token["refresh_token"]}
            with credentials.open("x") as f:
                json.dump(grant, f)
                f.flush()
                os.fsync(f.fileno())
        except Exception as e:
            print("enroll-failed", type(e).__name__, file=sys.stderr, flush=True)
            return self.answer("授权未能保存。请回到原对话查看检查结果。", 400)
        done = True
        self.answer(
            "香港调度已收到 Google Colab 授权。可以关闭本页，接下来将验证账号与 L4 资格。"
        )


class SafeServer(HTTPServer):
    def handle_error(self, *a):
        pass


with SafeServer(("127.0.0.1", port), Handler) as server:
    server.timeout = 2
    end = time.monotonic() + 900
    print("ready", flush=True)
    while not done and time.monotonic() < end:
        server.handle_request()
sys.exit(0 if done else 2)
