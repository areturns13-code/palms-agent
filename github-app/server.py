"""Palms-agent GitHub App: webhook receiver that dispatches the agent workflow.

Register the app with the manifest flow served at /setup, install it on the
repository, and it reacts to `palms-agent` labels and `@Palms-agent` comments by
dispatching .github/workflows/palms-agent.yml with the task text.

Run locally:  PALMS_PUBLIC_URL=https://<tunnel> python github-app/server.py
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import stat
import time
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

try:
    import jwt
except ImportError:  # pragma: no cover - handled at runtime with a clear message
    jwt = None  # type: ignore[assignment]

API = "https://api.github.com"
WORKFLOW_FILE = "palms-agent.yml"
TRIGGER_LABEL = "palms-agent"
MENTION = "@palms-agent"
CONFIG_PATH = Path(os.environ.get("PALMS_APP_CONFIG", ".palms-app.json"))
MANIFEST_PATH = Path(__file__).with_name("app-manifest.json")


def load_config() -> dict[str, Any]:
    if not CONFIG_PATH.exists():
        return {}
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def save_config(config: dict[str, Any]) -> None:
    CONFIG_PATH.write_text(json.dumps(config, indent=2), encoding="utf-8")
    CONFIG_PATH.chmod(stat.S_IRUSR | stat.S_IWUSR)


def verify_signature(secret: str, body: bytes, header: str | None) -> bool:
    if not secret or not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(f"sha256={expected}", header)


def app_jwt(app_id: str, private_key: str) -> str:
    if jwt is None:
        raise RuntimeError("PyJWT is required: pip install -r github-app/requirements.txt")
    now = int(time.time())
    return jwt.encode({"iat": now - 60, "exp": now + 540, "iss": app_id}, private_key, algorithm="RS256")


def api(token: str, method: str, path: str, payload: dict[str, Any] | None = None) -> Any:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "palms-agent-app",
        "Content-Type": "application/json",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(API + path, data=data, method=method, headers=headers)
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read()
        return json.loads(body) if body else None


def installation_token(config: dict[str, Any], installation_id: int) -> str:
    token = app_jwt(str(config["id"]), config["pem"])
    result = api(token, "POST", f"/app/installations/{installation_id}/access_tokens")
    return result["token"]


def task_from_event(event: str, payload: dict[str, Any]) -> dict[str, Any] | None:
    repo = (payload.get("repository") or {}).get("full_name")
    if not repo:
        return None

    if event == "issues" and payload.get("action") == "labeled":
        label = (payload.get("label") or {}).get("name", "")
        issue = payload.get("issue") or {}
        if label.lower() != TRIGGER_LABEL or issue.get("pull_request"):
            return None
        return {
            "repo": repo,
            "number": issue.get("number"),
            "kind": "issue",
            "title": issue.get("title") or "",
            "task": build_task(issue.get("title"), issue.get("body"), None),
        }

    if event == "issue_comment" and payload.get("action") == "created":
        comment = payload.get("comment") or {}
        issue = payload.get("issue") or {}
        author = (comment.get("user") or {}).get("type")
        body = comment.get("body") or ""
        if author == "Bot" or MENTION not in body.lower():
            return None
        return {
            "repo": repo,
            "number": issue.get("number"),
            "kind": "pull_request" if issue.get("pull_request") else "issue",
            "title": issue.get("title") or "",
            "task": build_task(issue.get("title"), issue.get("body"), strip_mention(body)),
        }

    return None


def strip_mention(body: str) -> str:
    lowered = body.lower()
    index = lowered.find(MENTION)
    trimmed = body[:index] + body[index + len(MENTION) :] if index >= 0 else body
    return trimmed.strip()


def build_task(title: str | None, body: str | None, comment: str | None) -> str:
    parts = []
    if title:
        parts.append(f"# {title}")
    if body:
        parts.append(body.strip())
    if comment:
        parts.append(f"## Latest instruction\n\n{comment}")
    return "\n\n".join(part for part in parts if part).strip() or "No task text was provided."


def dispatch(config: dict[str, Any], job: dict[str, Any]) -> None:
    token = installation_token(config, job["installation_id"])
    repo = api(token, "GET", f"/repos/{job['repo']}")
    api(
        token,
        "POST",
        f"/repos/{job['repo']}/actions/workflows/{WORKFLOW_FILE}/dispatches",
        {"ref": repo["default_branch"], "inputs": {"task": job["task"]}},
    )


SETUP_PAGE = """<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Register the Palms-agent GitHub App</title>
    <style>
      body {{ background: #0b0b0d; color: #f5f5f7; font: 16px/1.6 system-ui, sans-serif; margin: 0; padding: 40px 20px; }}
      main {{ max-width: 640px; margin: 0 auto; }}
      code {{ background: #1a1a1e; padding: 2px 6px; border-radius: 6px; font-size: 13px; }}
      button {{ background: #f4f4f6; color: #0b0b0d; border: 0; border-radius: 10px; padding: 12px 20px; font-size: 15px; font-weight: 600; }}
      button:disabled {{ opacity: .6; }}
      li {{ margin-bottom: 8px; }}
    </style>
  </head>
  <body>
    <main>
      <h1>Register the Palms-agent GitHub App</h1>
      <p>This posts the manifest below to GitHub, then stores the app id, private key, and webhook secret
      next to this server. Nothing is sent anywhere else.</p>
      <ul>
        <li>Hook URL: <code>{hook}</code></li>
        <li>Redirect URL: <code>{redirect}</code></li>
      </ul>
      <form id="manifest" method="post" action="https://github.com/settings/apps/new?state={state}">
        <input type="hidden" name="manifest" value='{manifest}' />
        <button type="submit">Create GitHub App</button>
      </form>
    </main>
  </body>
</html>
"""

HOME_PAGE = """<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Palms-agent App</title></head>
  <body style="background:#0b0b0d;color:#f5f5f7;font:16px/1.6 system-ui,sans-serif;padding:40px">
    <h1>Palms-agent App</h1>
    <p>Status: {status}</p>
    <p><a style="color:#a8aff5" href="/setup">Register the app</a></p>
  </body>
</html>
"""


def public_url(handler: BaseHTTPRequestHandler) -> str:
    configured = os.environ.get("PALMS_PUBLIC_URL")
    if configured:
        return configured.rstrip("/")
    host = handler.headers.get("X-Forwarded-Host") or handler.headers.get("Host") or "localhost:8080"
    proto = handler.headers.get("X-Forwarded-Proto") or "http"
    return f"{proto}://{host}"


class Handler(BaseHTTPRequestHandler):
    server_version = "PalmsAgentApp/1.0"

    def log_message(self, fmt: str, *args: Any) -> None:
        print(f"{self.address_string()} - {fmt % args}", flush=True)

    def send_html(self, status: int, body: str) -> None:
        payload = body.encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def send_json(self, status: int, body: dict[str, Any]) -> None:
        payload = json.dumps(body).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def read_body(self) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def do_GET(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        config = load_config()
        if path == "/healthz":
            self.send_json(200, {"ok": True, "registered": bool(config)})
            return
        if path == "/setup":
            base = public_url(self)
            manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
            manifest["hook_attributes"]["url"] = f"{base}/webhook"
            manifest["redirect_url"] = f"{base}/callback"
            manifest["url"] = manifest.get("url") or base
            page = SETUP_PAGE.format(
                hook=manifest["hook_attributes"]["url"],
                redirect=manifest["redirect_url"],
                state=hashlib.sha256(os.urandom(16)).hexdigest()[:16],
                manifest=json.dumps(manifest),
            )
            self.send_html(200, page)
            return
        status = "registered as app id " + str(config["id"]) if config else "not registered yet"
        self.send_html(200, HOME_PAGE.format(status=status))

    def do_POST(self) -> None:
        path = urllib.parse.urlparse(self.path).path
        body = self.read_body()

        if path == "/callback":
            params = urllib.parse.parse_qs(body.decode("utf-8"))
            code = (params.get("code") or [""])[0]
            if not code:
                self.send_json(400, {"error": "missing manifest code"})
                return
            if jwt is None:
                self.send_json(500, {"error": "PyJWT is not installed"})
                return
            converted = api(
                "",
                "POST",
                f"/app-manifests/{code}/conversions",
            )
            config = {
                "id": converted["id"],
                "slug": converted["slug"],
                "pem": converted["pem"],
                "webhook_secret": converted["webhook_secret"],
            }
            save_config(config)
            self.send_response(303)
            self.send_header("Location", f"https://github.com/apps/{config['slug']}/installations/new")
            self.end_headers()
            return

        if path == "/webhook":
            config = load_config()
            secret = os.environ.get("PALMS_WEBHOOK_SECRET") or config.get("webhook_secret") or ""
            if not verify_signature(secret, body, self.headers.get("X-Hub-Signature-256")):
                self.send_json(401, {"error": "bad signature"})
                return
            event = self.headers.get("X-GitHub-Event") or ""
            try:
                payload = json.loads(body or b"{}")
            except json.JSONDecodeError:
                self.send_json(400, {"error": "invalid json"})
                return

            job = task_from_event(event, payload)
            if not job:
                self.send_json(202, {"ignored": True, "event": event})
                return
            job["installation_id"] = (payload.get("installation") or {}).get("id")
            if not job["installation_id"] or not config:
                self.send_json(400, {"error": "app is not installed or not registered"})
                return
            try:
                dispatch(config, job)
            except urllib.error.HTTPError as error:
                detail = error.read().decode("utf-8", "replace")
                print(f"dispatch failed: {error.code} {detail}", flush=True)
                self.send_json(502, {"error": "dispatch failed", "status": error.code})
                return
            print(f"dispatched {job['repo']}#{job['number']} ({job['kind']})", flush=True)
            self.send_json(202, {"dispatched": True, "repo": job["repo"], "number": job["number"]})
            return

        self.send_json(404, {"error": "not found"})


def main() -> None:
    port = int(os.environ.get("PORT", "8080"))
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"Palms-agent App listening on :{port}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()


if __name__ == "__main__":
    main()
