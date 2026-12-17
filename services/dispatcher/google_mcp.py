"""Stateless Google Colab MCP client. Never log tool responses or HTTP headers."""

from importlib import resources
from pathlib import Path
import json
import os
import time

import requests


class ConnectorError(Exception):
    pass


def decode(response):
    # ExecuteCode can stream notifications before the final JSON-RPC result.
    if "text/event-stream" not in response.headers.get(
        "Content-Type", ""
    ).lower() and response.content.lstrip().startswith(b"{"):
        return response.json()
    for block in response.content.decode("utf-8").replace("\r\n", "\n").split("\n\n"):
        data = "\n".join(
            line[5:].lstrip() for line in block.splitlines() if line.startswith("data:")
        )
        if data and data != "[DONE]":
            doc = json.loads(data)
            if doc.get("id") == 1 and ("result" in doc or "error" in doc):
                return doc
    raise ConnectorError("transport")


class Colab:
    def __init__(self):
        self.http = requests.Session()
        self.http.trust_env = False
        self.expiry = 0

    def close(self):
        self.http.close()

    def refresh(self):
        config = json.loads(
            resources.files("colab_cli").joinpath("oauth_config.json").read_text()
        )["installed"]
        grant = json.loads(
            (Path(os.environ["CREDENTIALS_DIRECTORY"]) / "colab.json").read_text()
        )
        r = self.http.post(
            "https://oauth2.googleapis.com/token",
            data={
                "grant_type": "refresh_token",
                "refresh_token": grant["refresh_token"],
                "client_id": config["client_id"],
                "client_secret": config["client_secret"],
            },
            timeout=(8, 30),
            allow_redirects=False,
        )
        if r.status_code != 200:
            raise ConnectorError("auth")
        token = r.json()
        if set(token["scope"].split()) != {
            "https://www.googleapis.com/auth/colaboratory"
        }:
            raise ConnectorError("auth")
        self.token = token["access_token"]
        self.expiry = time.monotonic() + token["expires_in"] - 240

    def tool(self, tool_name, **args):
        if time.monotonic() >= self.expiry:
            self.refresh()
        r = self.http.post(
            "https://colaboratory.googleapis.com/mcp",
            headers={
                "Authorization": "Bearer " + self.token,
                "Accept": "application/json, text/event-stream",
                "x-goog-user-project": os.environ["GOOGLE_CLOUD_QUOTA_PROJECT"],
            },
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "tools/call",
                "params": {"name": tool_name, "arguments": args},
            },
            timeout=(10, 200 if tool_name == "create_runtime" else 100),
            allow_redirects=False,
        )
        if r.status_code in (401, 403):
            self.expiry = 0
            raise ConnectorError("auth")
        if r.status_code == 429:
            raise ConnectorError("capacity")
        if r.status_code != 200:
            raise ConnectorError("transport")
        doc = decode(r)
        result = doc.get("result", {})
        if "error" in doc or result.get("isError"):
            message = json.dumps(doc).upper()
            for tag, error in (
                ("DEADLINE_EXCEEDED", "timeout"),
                ("RESOURCE_EXHAUSTED", "capacity"),
                ("FAILED_PRECONDITION", "capacity"),
                ("UNAUTHENTICATED", "auth"),
                ("PERMISSION_DENIED", "auth"),
                ("NOT_FOUND", "missing"),
                ("INVALID_ARGUMENT", "invalid"),
            ):
                if tag in message:
                    raise ConnectorError(error)
            raise ConnectorError("plugin")
        if "structuredContent" in result:
            return result["structuredContent"]
        if tool_name == "delete_runtime" and "result" in doc:
            return {}
        return json.loads(result["content"][0]["text"])
