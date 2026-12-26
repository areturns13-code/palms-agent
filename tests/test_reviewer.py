"""End-to-end test for scripts/reviewer.py against a stubbed GitHub API and model."""

from __future__ import annotations

import contextlib
import importlib
import io
import json
import os
import sys
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

try:
    import openhands.sdk  # noqa: F401
except ImportError:  # pragma: no cover - dependency check
    openhands_sdk_available = False
else:
    openhands_sdk_available = True

REVIEW_TEXT = (
    "**Blocking** `scripts/reviewer.py:120` — the PR number is interpolated into the URL "
    "before validation; a non-numeric value reaches the API."
)

PR_JSON = {
    "number": 7,
    "title": "Harden the reviewer",
    "body": "Validate the pull request number before calling GitHub.",
    "user": {"login": "areturns13-code"},
    "base": {"ref": "main"},
}

FILES_JSON = [
    {
        "filename": "scripts/reviewer.py",
        "status": "modified",
        "additions": 12,
        "deletions": 3,
        "patch": "@@ -110,6 +110,9 @@\n+def main(argv):\n+    number = argv[1]",
    },
    {
        "filename": "tests/test_reviewer.py",
        "status": "added",
        "additions": 40,
        "deletions": 0,
        "patch": "@@ -0,0 +1,3 @@\n+import review\n",
    },
]


class _Stub(BaseHTTPRequestHandler):
    recorded: dict[str, Any] = {}

    def log_message(self, *args: Any) -> None:
        pass

    def _send(self, payload: dict[str, Any] | list[Any], status: int = 200) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path.startswith("/repos/areturns13-code/palms-agent/pulls/7/files"):
            self._send(FILES_JSON)
        elif self.path.startswith("/repos/areturns13-code/palms-agent/pulls/7"):
            self._send(PR_JSON)
        else:
            self._send({"message": "not found"}, status=404)

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        payload = json.loads(self.rfile.read(length) or b"{}")
        if self.path.endswith("/reviews"):
            type(self).recorded["review"] = payload
            self._send({"id": 1})
        elif self.path.endswith("/chat/completions"):
            type(self).recorded["prompt"] = payload.get("messages")
            self._send(
                {
                    "id": "chatcmpl-review",
                    "object": "chat.completion",
                    "created": 1,
                    "model": "gpt-4o-mini",
                    "choices": [
                        {
                            "index": 0,
                            "message": {"role": "assistant", "content": REVIEW_TEXT},
                            "finish_reason": "stop",
                        }
                    ],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
                }
            )
        else:
            self._send({"message": "not found"}, status=404)


@unittest.skipUnless(openhands_sdk_available, "openhands-sdk is not installed")
class ReviewerTests(unittest.TestCase):
    def setUp(self) -> None:
        _Stub.recorded = {}
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), _Stub)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{self.server.server_address[1]}"
        self.previous_env = dict(os.environ)
        os.environ.update(
            {
                "GITHUB_API_URL": base,
                "LLM_BASE_URL": f"{base}/v1",
                "LLM_API_KEY": "test-key",
                "LLM_MODEL": "gpt-4o-mini",
                "GITHUB_TOKEN": "test-token",
                "REPO": "areturns13-code/palms-agent",
            }
        )

    def tearDown(self) -> None:
        os.environ.clear()
        os.environ.update(self.previous_env)
        self.server.shutdown()
        self.server.server_close()

    def test_posts_a_review_containing_the_model_findings(self) -> None:
        import scripts.reviewer as reviewer

        importlib.reload(reviewer)

        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            exit_code = reviewer.main(["reviewer.py", "7"])

        self.assertEqual(exit_code, 0)
        review = _Stub.recorded["review"]
        self.assertEqual(review["event"], "COMMENT")
        self.assertIn("## 🤖 Palms-agent review", review["body"])
        self.assertIn(REVIEW_TEXT, review["body"])
        self.assertIn("_2 of 2 changed file(s) reviewed.", review["body"])

        prompt = json.dumps(_Stub.recorded["prompt"])
        self.assertIn("Harden the reviewer", prompt)
        self.assertIn("scripts/reviewer.py", prompt)
        self.assertIn("def main(argv)", prompt)

    def test_rejects_a_non_numeric_pull_request_number(self) -> None:
        import scripts.reviewer as reviewer

        importlib.reload(reviewer)

        with self.assertRaises(SystemExit) as raised:
            reviewer.main(["reviewer.py", "not-a-number"])

        self.assertIn("must be a number", str(raised.exception))
        self.assertNotIn("review", _Stub.recorded)


if __name__ == "__main__":
    unittest.main()
