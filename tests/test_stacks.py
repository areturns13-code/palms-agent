"""Tests for stack detection, HTML validation, and the five language examples."""

from __future__ import annotations

import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts.stacks import Stack, detect, render  # noqa: E402
from scripts.validate_html import validate  # noqa: E402

EXAMPLES = ROOT / "examples"


class DetectionTests(unittest.TestCase):
    def test_detects_this_repository_as_python_and_html(self) -> None:
        languages = [stack.language for stack in detect(ROOT)]
        self.assertIn("python", languages)
        self.assertIn("html", languages)

    def test_prefers_the_shallowest_manifest(self) -> None:
        python = next(stack for stack in detect(ROOT) if stack.language == "python")
        self.assertEqual(python.manifest, "requirements.txt")

    def test_detects_each_example_directory(self) -> None:
        expectations = {
            "javascript": ("javascript", "package.json", "npm test --silent"),
            "go": ("go", "go.mod", "go test ./..."),
            "rust": ("rust", "Cargo.toml", "cargo test --quiet"),
            "java": ("java", "Slug.java", "javac -d build"),
        }
        for directory, (language, manifest, verify_prefix) in expectations.items():
            with self.subTest(directory=directory):
                stacks = detect(EXAMPLES / directory)
                self.assertEqual(len(stacks), 1, stacks)
                stack = stacks[0]
                self.assertEqual(stack.language, language)
                self.assertEqual(stack.manifest, manifest)
                self.assertTrue(stack.verify.startswith(verify_prefix), stack.verify)

    def test_render_lists_every_stack(self) -> None:
        stacks = [Stack("go", "go.mod", "go test ./..."), Stack("rust", "Cargo.toml", "cargo test --quiet")]
        rendered = render(stacks)
        self.assertIn("go.mod", rendered)
        self.assertIn("cargo test --quiet", rendered)

    def test_empty_directory_reports_nothing(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(detect(Path(directory)), [])
            self.assertEqual(render([]), "no language stack detected")


class HtmlValidationTests(unittest.TestCase):
    def test_example_page_is_valid(self) -> None:
        self.assertEqual(validate(EXAMPLES / "html" / "index.html"), [])

    def test_docs_pages_are_valid(self) -> None:
        for page in sorted((ROOT / "docs").glob("*.html")):
            with self.subTest(page=page.name):
                self.assertEqual(validate(page), [])

    def test_reports_unclosed_tag(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            page = Path(directory) / "broken.html"
            page.write_text("<html lang='en'><head><title>t</title></head><body><div></body></html>", encoding="utf-8")
            problems = validate(page)
            self.assertTrue(any("never closed" in problem for problem in problems), problems)

    def test_reports_missing_language_and_title(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            page = Path(directory) / "bare.html"
            page.write_text("<html><body><p>hi</p></body></html>", encoding="utf-8")
            problems = validate(page)
            self.assertTrue(any("lang" in problem for problem in problems), problems)
            self.assertTrue(any("title" in problem for problem in problems), problems)

    def test_reports_insecure_url(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            page = Path(directory) / "insecure.html"
            page.write_text(
                "<html lang='en'><head><title>t</title></head><body><a href='http://example.com'>x</a></body></html>",
                encoding="utf-8",
            )
            problems = validate(page)
            self.assertTrue(any("insecure URL" in problem for problem in problems), problems)


class AgentWiringTests(unittest.TestCase):
    def test_agent_reports_every_language_in_this_repository(self) -> None:
        import agent

        languages = {language for language, _, _ in agent.detected_stacks()}
        self.assertTrue(
            {"python", "javascript", "go", "rust", "java", "html"} <= languages,
            languages,
        )

    def test_agent_survives_a_missing_detector(self) -> None:
        import agent

        with mock.patch.dict(sys.modules, {"scripts.stacks": None}):
            self.assertEqual(agent.detected_stacks(), [])


@unittest.skipUnless(shutil.which("npm"), "npm is not installed")
class JavaScriptExampleTests(unittest.TestCase):
    def test_example_suite_passes(self) -> None:
        result = subprocess.run(
            ["npm", "test", "--silent"],
            cwd=EXAMPLES / "javascript",
            capture_output=True,
            text=True,
            check=False,
            timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("pass 5", result.stdout)


if __name__ == "__main__":
    unittest.main()
