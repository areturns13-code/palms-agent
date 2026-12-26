"""Validate static HTML: balanced tags, a title, a language, no insecure URLs.

    python scripts/validate_html.py                 # docs/ and examples/html/
    python scripts/validate_html.py path/to/page.html
"""

from __future__ import annotations

import sys
from html.parser import HTMLParser
from pathlib import Path

VOID_ELEMENTS = {
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
}
DEFAULT_TARGETS = ("docs", "examples/html")


class _Checker(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.open_tags: list[tuple[str, int]] = []
        self.errors: list[str] = []
        self.lang: str | None = None
        self.has_title = False
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = {key: value or "" for key, value in attrs}
        line = self.getpos()[0]
        if tag == "html":
            self.lang = attributes.get("lang")
        if tag == "title":
            self._in_title = True
        for key in ("src", "href", "action"):
            value = attributes.get(key, "")
            if value.startswith("http://"):
                self.errors.append(f"line {line}: insecure URL in <{tag} {key}>: {value}")
        if tag not in VOID_ELEMENTS:
            self.open_tags.append((tag, line))

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if tag not in VOID_ELEMENTS and self.open_tags:
            self.open_tags.pop()

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        if tag in VOID_ELEMENTS:
            return
        line = self.getpos()[0]
        if not self.open_tags:
            self.errors.append(f"line {line}: </{tag}> has no matching opening tag")
            return
        opened, opened_line = self.open_tags.pop()
        if opened != tag:
            self.errors.append(f"line {line}: </{tag}> closes <{opened}> opened on line {opened_line}")

    def handle_data(self, data: str) -> None:
        if self._in_title and data.strip():
            self.has_title = True


def validate(path: Path) -> list[str]:
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as error:
        return [f"cannot read file: {error}"]

    checker = _Checker()
    checker.feed(text)
    checker.close()

    problems = list(checker.errors)
    for tag, line in checker.open_tags:
        problems.append(f"line {line}: <{tag}> is never closed")
    if checker.lang is None:
        problems.append("<html> is missing a lang attribute")
    elif not checker.lang.strip():
        problems.append("<html lang> is empty")
    if not checker.has_title:
        problems.append("no non-empty <title>")
    return problems


def _targets(arguments: list[str]) -> list[Path]:
    if arguments:
        return [Path(argument) for argument in arguments]
    files: list[Path] = []
    for name in DEFAULT_TARGETS:
        directory = Path(name)
        if directory.is_dir():
            files.extend(sorted(directory.glob("*.html")))
    return files


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    files = _targets(argv)
    if not files:
        print("no HTML files found")
        return 0

    failed = 0
    for path in files:
        problems = validate(path)
        if problems:
            failed += 1
            print(f"FAIL {path}")
            for problem in problems:
                print(f"  - {problem}")
        else:
            print(f"ok   {path}")

    print(f"\n{len(files) - failed}/{len(files)} files valid")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
