"""Detect which language stacks a repository contains and how to verify each.

    python scripts/stacks.py            # table for the current repository
    python scripts/stacks.py examples   # table for another directory
    python scripts/stacks.py --json     # machine-readable
"""

from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict, dataclass
from pathlib import Path

SKIP_DIRS = {
    ".git",
    ".hg",
    ".svn",
    "node_modules",
    "vendor",
    "target",
    "build",
    "dist",
    ".venv",
    "venv",
    "__pycache__",
    ".mypy_cache",
    ".pytest_cache",
    ".next",
    ".openhands",
}
MAX_DEPTH = 4


@dataclass(frozen=True)
class Stack:
    language: str
    manifest: str
    verify: str
    note: str = ""


RULES: tuple[tuple[str, tuple[str, ...], str, str], ...] = (
    (
        "python",
        ("pyproject.toml", "requirements.txt", "setup.py", "Pipfile"),
        "python -m pytest -q",
        "",
    ),
    (
        "javascript",
        ("package.json",),
        "npm test --silent",
        "needs a test script in package.json",
    ),
    ("typescript", ("tsconfig.json",), "npx tsc --noEmit", ""),
    ("go", ("go.mod",), "go test ./...", ""),
    ("rust", ("Cargo.toml",), "cargo test --quiet", ""),
    ("java", ("pom.xml",), "mvn -q test", ""),
    ("java", ("build.gradle", "build.gradle.kts"), "./gradlew test --quiet", ""),
    (
        "java",
        ("*.java",),
        "javac -d build $(find . -name '*.java')",
        "no build tool found; add JUnit or Gradle for a real test runner",
    ),
    (
        "html",
        ("*.html",),
        "npx --yes html-validate '**/*.html'",
        "HTML has no test runner; this validates markup",
    ),
)


def _walk(root: Path):
    for path in sorted(root.rglob("*")):
        if not path.is_file():
            continue
        relative = path.relative_to(root)
        if any(part in SKIP_DIRS for part in relative.parts):
            continue
        if len(relative.parts) > MAX_DEPTH:
            continue
        yield path, relative


def _first_match(root: Path, patterns: tuple[str, ...]) -> str | None:
    """Return the shallowest manifest path, so the repository root wins."""
    matches: list[Path] = []
    for path, relative in _walk(root):
        for pattern in patterns:
            if path.match(pattern):
                matches.append(relative)
                break
    if not matches:
        return None
    best = min(matches, key=lambda item: (len(item.parts), item.as_posix()))
    return best.as_posix()


def detect(root: Path) -> list[Stack]:
    """Return one Stack per detected language, in rule order."""
    root = root.resolve()
    found: list[Stack] = []
    seen: set[str] = set()
    for language, patterns, verify, note in RULES:
        if language in seen:
            continue
        manifest = _first_match(root, patterns)
        if manifest is None:
            continue
        found.append(Stack(language=language, manifest=manifest, verify=verify, note=note))
        seen.add(language)
    return found


def render(stacks: list[Stack]) -> str:
    if not stacks:
        return "no language stack detected"
    width = max(len(stack.language) for stack in stacks)
    lines = []
    for stack in stacks:
        line = f"{stack.language.ljust(width)}  {stack.manifest:<28}  {stack.verify}"
        if stack.note:
            line += f"  ({stack.note})"
        lines.append(line)
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Detect language stacks and their verification commands.")
    parser.add_argument("path", nargs="?", default=".", help="repository root (default: current directory)")
    parser.add_argument("--json", action="store_true", help="print JSON instead of a table")
    args = parser.parse_args(argv)

    root = Path(args.path)
    if not root.is_dir():
        raise SystemExit(f"error: {root} is not a directory")

    stacks = detect(root)
    if args.json:
        print(json.dumps([asdict(stack) for stack in stacks], indent=2))
    else:
        print(render(stacks))
    return 0


if __name__ == "__main__":
    sys.exit(main())
