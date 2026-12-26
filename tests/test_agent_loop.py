"""End-to-end test: the real SDK, real tools, and a scripted model.

Runs `agent.main()` inside a throwaway git repository against a local
OpenAI-compatible endpoint that asks for one terminal command and then a
summary. Proves the tool loop, workspace wiring, and the run report.
"""

from __future__ import annotations

import contextlib
import io
import os
import subprocess
import sys
import tempfile
import threading
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

try:
    import openhands.sdk  # noqa: F401
    import openhands.tools  # noqa: F401
except ImportError:  # pragma: no cover - dependency check
    openhands = None  # type: ignore[assignment]

from tests import fake_llm


@unittest.skipIf("openhands" in globals() and openhands is None, "openhands-sdk is not installed")
class AgentLoopTests(unittest.TestCase):
    def setUp(self) -> None:
        self.server = fake_llm.start()
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name)
        subprocess.run(["git", "init", "-q"], cwd=self.repo, check=True)
        self.previous_cwd = Path.cwd()
        self.previous_env = {k: os.environ.get(k) for k in ("LLM_API_KEY", "LLM_MODEL", "LLM_BASE_URL")}

    def tearDown(self) -> None:
        os.chdir(self.previous_cwd)
        for key, value in self.previous_env.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def test_runs_a_terminal_command_and_reports(self) -> None:
        port = self.server.server_address[1]
        os.environ["LLM_API_KEY"] = "test-key"
        os.environ["LLM_MODEL"] = "gpt-4o-mini"
        os.environ["LLM_BASE_URL"] = f"http://127.0.0.1:{port}/v1"
        os.chdir(self.repo)

        import agent

        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            exit_code = agent.main(["agent.py", "Create artifact.txt"])

        output = buffer.getvalue()
        self.assertEqual(exit_code, 0)
        self.assertTrue((self.repo / "artifact.txt").exists())
        self.assertEqual((self.repo / "artifact.txt").read_text().strip(), "verified")
        self.assertIn("Palms-agent run summary", output)
        self.assertIn(fake_llm.TOOL_COMMAND, output)
        self.assertIn("?? artifact.txt", output)
        self.assertIn(fake_llm.FINAL_MESSAGE, output)
        self.assertIn("Status: COMPLETED", output)


@unittest.skipIf("openhands" in globals() and openhands is None, "openhands-sdk is not installed")
class SelfCheckTests(unittest.TestCase):
    def test_self_check_builds_agent_and_workspace(self) -> None:
        os.environ["LLM_API_KEY"] = "test-key"
        try:
            import agent

            buffer = io.StringIO()
            with contextlib.redirect_stdout(buffer):
                exit_code = agent.main(["agent.py", "--self-check"])
        finally:
            os.environ.pop("LLM_API_KEY", None)

        output = buffer.getvalue()
        self.assertEqual(exit_code, 0)
        self.assertIn("self-check OK", output)
        self.assertIn("terminal", output)
        self.assertIn("file_editor", output)


if __name__ == "__main__":
    unittest.main()
