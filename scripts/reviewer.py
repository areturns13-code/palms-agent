"""Post an AI code review on a pull request.

Reads the PR diff through the REST API, asks the model for material findings
only, and posts a single review comment. Read-only: this bot never edits code.
"""

from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any

from openhands.sdk import LLM, Message, TextContent

API_ROOT = os.getenv("GITHUB_API_URL", "https://api.github.com").rstrip("/")
MAX_DIFF_CHARS = int(os.getenv("REVIEW_MAX_DIFF_CHARS", "60000"))
MAX_FILES = 100

SYSTEM_PROMPT = """You are @Palms-agent Reviewer, an AI code reviewer on a GitHub pull request.

Report only material problems in the diff you are given:
- correctness bugs and broken edge cases
- security issues: injection, unsafe deserialization, path traversal, secret exposure
- regressions: changed behavior that callers or tests depend on
- missing tests for behavior the diff changes
- broken contracts: API, schema, config, or CLI changes without migration

Rules:
- Every finding names a real file from the diff and the line or symbol involved.
- State what breaks, why it breaks, and the minimal fix. No rewrites of whole files.
- No praise, no summaries of what the code does, no style or formatting nits.
- Never invent files, functions, or behavior that the diff does not show.
- Order findings by severity: blocking, then worth fixing, then optional.
- If the diff has no material problems, reply with exactly: No blocking issues found.
"""


def _request(method: str, path: str, payload: dict[str, Any] | None = None) -> Any:
    url = path if path.startswith("http") else f"{API_ROOT}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "Palms-agent-reviewer",
    }
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            body = response.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")[:500]
        raise SystemExit(f"error: {method} {url} -> {exc.code}: {detail}") from exc
    return json.loads(body) if body.strip() else None


def fetch_pull_request(repo: str, number: int) -> dict[str, Any]:
    return _request("GET", f"/repos/{repo}/pulls/{number}")


def fetch_files(repo: str, number: int) -> list[dict[str, Any]]:
    files: list[dict[str, Any]] = []
    page = 1
    while len(files) < MAX_FILES:
        batch = _request("GET", f"/repos/{repo}/pulls/{number}/files?per_page=100&page={page}")
        if not batch:
            break
        files.extend(batch)
        if len(batch) < 100:
            break
        page += 1
    return files[:MAX_FILES]


def build_diff(files: list[dict[str, Any]]) -> tuple[str, int, bool]:
    """Return the diff text, how many files it covers, and whether it was clipped."""
    chunks: list[str] = []
    used = 0
    covered = 0
    clipped = False
    for item in files:
        header = f"### {item.get('filename')} ({item.get('status')}, +{item.get('additions')}/-{item.get('deletions')})\n"
        patch = item.get("patch") or "(binary or unchanged content: no patch provided)"
        block = f"{header}{patch}\n"
        if used + len(block) > MAX_DIFF_CHARS:
            clipped = True
            break
        chunks.append(block)
        used += len(block)
        covered += 1
    if covered < len(files):
        clipped = True
    return "\n".join(chunks), covered, clipped


def review_body(pull: dict[str, Any], diff: str) -> str:
    description = (pull.get("body") or "").strip() or "(no description)"
    if len(description) > 4000:
        description = description[:4000] + "\n[truncated]"
    return (
        f"Pull request #{pull.get('number')}: {pull.get('title')}\n"
        f"Author: {(pull.get('user') or {}).get('login', 'unknown')}\n"
        f"Base: {(pull.get('base') or {}).get('ref', '?')}\n\n"
        f"Description:\n{description}\n\n"
        f"Diff:\n{diff}"
    )


def call_model(task: str) -> str:
    llm = LLM(
        model=os.getenv("LLM_MODEL", "").strip() or "gpt-5.6",
        api_key=os.getenv("LLM_API_KEY", "").strip(),
        base_url=os.getenv("LLM_BASE_URL", "").strip() or None,
    )
    response = llm.completion(
        messages=[
            Message(role="system", content=[TextContent(text=SYSTEM_PROMPT)]),
            Message(role="user", content=[TextContent(text=task)]),
        ]
    )
    parts = [block.text for block in response.message.content if getattr(block, "text", None)]
    return "\n".join(parts).strip()


def post_review(repo: str, number: int, body: str) -> None:
    _request("POST", f"/repos/{repo}/pulls/{number}/reviews", {"body": body, "event": "COMMENT"})


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv if argv is None else argv)
    repo = os.getenv("REPO", "").strip() or os.getenv("GITHUB_REPOSITORY", "").strip()
    number = (argv[1] if len(argv) > 1 else os.getenv("PR_NUMBER", "")).strip()
    api_key = os.getenv("LLM_API_KEY", "").strip()

    missing = [
        name
        for name, value in (("REPO", repo), ("PR_NUMBER", number), ("LLM_API_KEY", api_key))
        if not value
    ]
    if missing:
        raise SystemExit(f"error: missing required setting(s): {', '.join(missing)}")
    if not number.isdigit():
        raise SystemExit(f"error: PR_NUMBER must be a number, got {number!r}")

    pull = fetch_pull_request(repo, int(number))
    files = fetch_files(repo, int(number))
    diff, covered, clipped = build_diff(files)
    if not diff:
        print(f"no reviewable diff on #{number}; nothing to do")
        return 0

    findings = call_model(review_body(pull, diff))
    footer = (
        f"_{covered} of {len(files)} changed file(s) reviewed"
        f"{', diff truncated' if clipped else ''}. "
        "Generated by Palms-agent Reviewer (AI) on behalf of the maintainers — "
        "verify each finding before acting._"
    )
    body = f"## 🤖 Palms-agent review\n\n{findings}\n\n---\n{footer}"
    post_review(repo, int(number), body)

    print(f"review posted on {repo}#{number}")
    print(f"files reviewed: {covered}/{len(files)}{' (truncated)' if clipped else ''}")
    print(findings[:2000])
    return 0


if __name__ == "__main__":
    sys.exit(main())
