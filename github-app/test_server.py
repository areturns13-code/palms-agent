"""Tests for the Palms-agent GitHub App: signatures, event parsing, and routing."""

from __future__ import annotations

import hashlib
import hmac
import json
import pathlib
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer

import server


def sign(secret: str, body: bytes) -> str:
    digest = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return f"sha256={digest}"


class SignatureTests(unittest.TestCase):
    def test_accepts_matching_signature(self) -> None:
        body = b'{"action":"created"}'
        self.assertTrue(server.verify_signature("s3cret", body, sign("s3cret", body)))

    def test_rejects_wrong_secret(self) -> None:
        body = b'{"action":"created"}'
        self.assertFalse(server.verify_signature("s3cret", body, sign("other", body)))

    def test_rejects_missing_or_malformed_header(self) -> None:
        body = b"{}"
        self.assertFalse(server.verify_signature("s3cret", body, None))
        self.assertFalse(server.verify_signature("s3cret", body, "sha1=abc"))
        self.assertFalse(server.verify_signature("", body, sign("", body)))


class EventParsingTests(unittest.TestCase):
    def issue_payload(self, label: str, body: str | None = "Steps to reproduce") -> dict:
        return {
            "action": "labeled",
            "label": {"name": label},
            "repository": {"full_name": "areturns13-code/palms-agent"},
            "issue": {"number": 12, "title": "Login returns 500", "body": body},
            "installation": {"id": 7},
        }

    def comment_payload(self, body: str, user_type: str = "User") -> dict:
        return {
            "action": "created",
            "repository": {"full_name": "areturns13-code/palms-agent"},
            "comment": {"body": body, "user": {"type": user_type}},
            "issue": {"number": 9, "title": "Add rate limit", "body": "Limit login attempts."},
            "installation": {"id": 7},
        }

    def test_labeled_issue_creates_task(self) -> None:
        job = server.task_from_event("issues", self.issue_payload("palms-agent"))
        assert job is not None
        self.assertEqual(job["repo"], "areturns13-code/palms-agent")
        self.assertEqual(job["number"], 12)
        self.assertIn("# Login returns 500", job["task"])
        self.assertIn("Steps to reproduce", job["task"])

    def test_other_labels_are_ignored(self) -> None:
        self.assertIsNone(server.task_from_event("issues", self.issue_payload("bug")))

    def test_labeled_pull_request_is_ignored(self) -> None:
        payload = self.issue_payload("palms-agent")
        payload["issue"]["pull_request"] = {"url": "https://example.test"}
        self.assertIsNone(server.task_from_event("issues", payload))

    def test_comment_mention_creates_task(self) -> None:
        job = server.task_from_event("issue_comment", self.comment_payload("@Palms-agent add tests for this"))
        assert job is not None
        self.assertIn("add tests for this", job["task"])
        self.assertNotIn("@Palms-agent", job["task"])

    def test_bot_comments_are_ignored(self) -> None:
        self.assertIsNone(server.task_from_event("issue_comment", self.comment_payload("@Palms-agent go", "Bot")))

    def test_comments_without_mention_are_ignored(self) -> None:
        self.assertIsNone(server.task_from_event("issue_comment", self.comment_payload("just chatting")))

    def test_unrelated_events_are_ignored(self) -> None:
        self.assertIsNone(server.task_from_event("push", {"repository": {"full_name": "a/b"}}))

    def test_title_alone_still_produces_a_task(self) -> None:
        job = server.task_from_event("issues", self.issue_payload("palms-agent", body=None))
        assert job is not None
        self.assertEqual(job["task"], "# Login returns 500")


class AppJwtTests(unittest.TestCase):
    def test_app_jwt_is_signed_with_the_private_key(self) -> None:
        try:
            import jwt
            from cryptography.hazmat.primitives import serialization
            from cryptography.hazmat.primitives.asymmetric import rsa
        except ImportError:
            self.skipTest("PyJWT[crypto] is not installed")

        key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        pem = key.private_bytes(
            encoding=serialization.Encoding.PEM,
            format=serialization.PrivateFormat.PKCS8,
            encryption_algorithm=serialization.NoEncryption(),
        ).decode()

        token = server.app_jwt("424242", pem)
        decoded = jwt.decode(token, key.public_key(), algorithms=["RS256"])
        self.assertEqual(decoded["iss"], "424242")
        self.assertGreater(decoded["exp"], decoded["iat"])


class WebhookRouteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.httpd.server_address[1]
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def setUp(self) -> None:
        self._original_config = server.CONFIG_PATH
        self._tmp = tempfile.TemporaryDirectory()
        server.CONFIG_PATH = pathlib.Path(self._tmp.name) / "app.json"
        server.CONFIG_PATH.write_text(
            json.dumps({"id": 1, "slug": "palms-agent-test", "pem": "unused", "webhook_secret": "s3cret"}),
            encoding="utf-8",
        )

    def tearDown(self) -> None:
        server.CONFIG_PATH = self._original_config
        self._tmp.cleanup()

    def post(self, path: str, body: bytes, headers: dict[str, str]) -> tuple[int, dict]:
        request = urllib.request.Request(
            f"http://127.0.0.1:{self.port}{path}", data=body, method="POST", headers=headers
        )
        try:
            with urllib.request.urlopen(request, timeout=10) as response:
                return response.status, json.loads(response.read() or b"{}")
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read() or b"{}")

    def get(self, path: str) -> tuple[int, str]:
        with urllib.request.urlopen(f"http://127.0.0.1:{self.port}{path}", timeout=10) as response:
            return response.status, response.read().decode()

    def test_healthz_reports_registration(self) -> None:
        status, body = self.get("/healthz")
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)["registered"])

    def test_setup_page_renders_the_manifest_form(self) -> None:
        status, body = self.get("/setup")
        self.assertEqual(status, 200)
        self.assertIn('name="manifest"', body)
        self.assertIn("https://github.com/settings/apps/new", body)

    def test_unsigned_webhook_is_rejected(self) -> None:
        status, payload = self.post("/webhook", b'{"action":"created"}', {"X-GitHub-Event": "issue_comment"})
        self.assertEqual(status, 401)
        self.assertEqual(payload["error"], "bad signature")

    def test_signed_unrelated_event_is_ignored(self) -> None:
        body = json.dumps({"action": "opened", "repository": {"full_name": "a/b"}}).encode()
        status, payload = self.post(
            "/webhook",
            body,
            {
                "X-GitHub-Event": "issues",
                "X-Hub-Signature-256": sign("s3cret", body),
                "Content-Type": "application/json",
            },
        )
        self.assertEqual(status, 202)
        self.assertTrue(payload["ignored"])

    def test_signed_trigger_without_installation_is_rejected(self) -> None:
        body = json.dumps(
            {
                "action": "labeled",
                "label": {"name": "palms-agent"},
                "repository": {"full_name": "areturns13-code/palms-agent"},
                "issue": {"number": 3, "title": "Fix tests", "body": "They fail."},
            }
        ).encode()
        status, payload = self.post(
            "/webhook",
            body,
            {"X-GitHub-Event": "issues", "X-Hub-Signature-256": sign("s3cret", body)},
        )
        self.assertEqual(status, 400)
        self.assertIn("not installed", payload["error"])


if __name__ == "__main__":
    unittest.main()
