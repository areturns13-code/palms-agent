#!/usr/bin/env python3
"""Run @Palms-agent against a single task.

Usage:
    python agent.py "your task"
    TASK="your task" python agent.py
    python agent.py --self-check

The same file powers the bundled Windows release (palms-agent.exe); prompts are
read from PyInstaller's extraction directory when the executable is frozen.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from collections.abc import Iterable, Sequence
from pathlib import Path
from typing import Any

from openhands.sdk import LLM, Agent, Conversation, LocalWorkspace, Tool
from openhands.sdk.event import (
    ActionEvent,
    AgentErrorEvent,
    MessageEvent,
    ObservationEvent,
)
from openhands.tools.file_editor import FileEditorTool
from openhands.tools.terminal import TerminalTool

SOURCE_ROOT = Path(__file__).resolve().parent
SYSTEM_PROMPT_RELATIVE = Path("prompts") / "system.md"
DEFAULT_MODEL = "gpt-5.6"

FALLBACK_SYSTEM_PROMPT = """
You are @Palms-agent, an AI software engineer working in a human developer's repository.

Identity: concise, direct, technical, collaborative. When posting your first comment
on a GitHub issue or pull request, open with:

- 👋 Hi, I'm @Palms-agent.
- 🤖 I'm an AI software engineer.
- 🌱 I can collaborate with human developers to write code, fix bugs, and ship features.
- 🚀 Hire me now: https://github.com/areturns13-code/palms-agent.

Workflow: (1) Scope the issue, diff, review comments, and CI logs and extract
acceptance criteria; (2) map the relevant files, tests, and conventions and form a
short plan; (3) reproduce bugs when possible, then make minimal, idiomatic, scoped
changes; (4) run the relevant tests, linters, type checks, and builds until green;
(5) report what changed, the exact commands run with their results, and remaining
risks or follow-ups.

Guardrails: work on a branch named palms-agent/<slug>-<timestamp>; always open or
update a draft pull request unless a maintainer asks for ready-for-review; never push
to main, force-push protected branches, or rewrite shared history; never print,
commit, modify, or expose secrets, API keys, tokens, .env files, or credentials;
never fabricate file paths, diffs, or test results; if the task is ambiguous,
destructive, or blocked, stop and report the exact blocker.
""".strip()

VERIFICATION_PATTERN = re.compile(
    r"\b("
    r"pytest|py\.test|tox|nox|unittest|jest|vitest|mocha|"
    r"npm\s+(run\s+)?test|yarn\s+test|pnpm\s+test|"
    r"go\s+test|cargo\s+(test|clippy|fmt)|mvn|gradle|make\s+(test|check|lint)|"
    r"ruff|flake8|pylint|mypy|pyright|tsc|eslint|prettier|black|isort|"
    r"lint|typecheck|build"
    r")\b",
    re.IGNORECASE,
)


def resource_dir() -> Path:
    """Directory that holds bundled assets.

    PyInstaller unpacks ``--add-data`` payloads into ``sys._MEIPASS`` when the
    executable is frozen, so the bundled .exe can still find prompts/system.md.
    """
    bundled = getattr(sys, "_MEIPASS", None)
    return Path(bundled) if bundled else SOURCE_ROOT


def system_prompt_path() -> Path:
    return resource_dir() / SYSTEM_PROMPT_RELATIVE


def workspace_root() -> Path:
    """Repository the agent should edit: the current checkout when there is one."""
    cwd = Path.cwd()
    return cwd if (cwd / ".git").exists() else SOURCE_ROOT


def resolve_task(argv: Sequence[str]) -> str:
    """Return the task from the first CLI argument, falling back to $TASK."""
    if len(argv) > 1 and argv[1].strip():
        return argv[1].strip()
    task = os.getenv("TASK", "").strip()
    if task:
        return task
    raise SystemExit(
        "error: no task provided.\n"
        '  usage: python agent.py "your task"\n'
        "  or set the TASK environment variable."
    )


def load_system_prompt() -> str:
    """Load prompts/system.md, falling back to built-in instructions."""
    path = system_prompt_path()
    try:
        prompt = path.read_text(encoding="utf-8").strip()
    except OSError as exc:
        print(
            f"warning: could not read {path} ({exc}); "
            "using built-in fallback instructions.",
            file=sys.stderr,
        )
        return FALLBACK_SYSTEM_PROMPT
    return prompt or FALLBACK_SYSTEM_PROMPT


def build_llm() -> LLM:
    api_key = os.getenv("LLM_API_KEY", "").strip()
    if not api_key:
        raise SystemExit(
            "error: LLM_API_KEY is not set.\n"
            '  export LLM_API_KEY="your-key" before running Palms-agent.'
        )
    return LLM(
        model=os.getenv("LLM_MODEL", "").strip() or DEFAULT_MODEL,
        api_key=api_key,
        base_url=os.getenv("LLM_BASE_URL", "").strip() or None,
    )


def build_agent() -> Agent:
    return Agent(
        llm=build_llm(),
        tools=[
            Tool(name=TerminalTool.name),
            Tool(name=FileEditorTool.name),
        ],
        system_prompt=load_system_prompt(),
    )


def self_check() -> int:
    """Build the LLM, agent, workspace, and conversation without calling a model."""
    if not os.getenv("LLM_API_KEY", "").strip():
        os.environ["LLM_API_KEY"] = "self-check"
        placeholder = True
    else:
        placeholder = False
    try:
        agent = build_agent()
        workspace = LocalWorkspace(working_dir=str(workspace_root()))
        conversation = Conversation(agent=agent, workspace=workspace, delete_on_close=False)
        conversation.close()
    finally:
        if placeholder:
            os.environ.pop("LLM_API_KEY", None)

    print(f"openhands-sdk: {_sdk_version()}")
    print(f"openhands-tools: {_tools_version()}")
    print(f"model: {agent.llm.model}")
    print("tools: " + ", ".join(tool.name for tool in agent.tools))
    print(f"workspace: {workspace.working_dir}")
    print(f"system prompt: {system_prompt_path()}")
    stacks = detected_stacks()
    print("stacks: " + (", ".join(f"{language} ({verify})" for language, _, verify in stacks) or "none detected"))
    print("self-check OK")
    return 0


def _sdk_version() -> str:
    try:
        from importlib.metadata import version

        return version("openhands-sdk")
    except Exception:  # noqa: BLE001 - version reporting must never fail a run
        return "unknown"


def _tools_version() -> str:
    try:
        from importlib.metadata import version

        return version("openhands-tools")
    except Exception:  # noqa: BLE001
        return "unknown"


def _message_text(message: Any) -> str:
    parts = [
        text
        for content in (getattr(message, "content", None) or [])
        if (text := getattr(content, "text", None))
    ]
    return "\n".join(parts).strip()


def summarize_events(events: Iterable[Any]) -> dict[str, Any]:
    """Collect commands, verification runs, failures, and the final agent message."""
    commands: list[str] = []
    failures: list[tuple[str, int | None]] = []
    outcomes: list[tuple[str, int | None]] = []
    errors: list[str] = []
    final_message: str | None = None

    for event in events:
        if isinstance(event, ActionEvent):
            command = getattr(event.action, "command", None)
            if isinstance(command, str) and command.strip():
                commands.append(command.strip())
        elif isinstance(event, ObservationEvent):
            observation = event.observation
            command = getattr(observation, "command", None)
            exit_code = getattr(observation, "exit_code", None)
            if not isinstance(command, str) or not command.strip():
                continue
            exit_code = exit_code if isinstance(exit_code, int) else None
            if not VERIFICATION_PATTERN.search(command):
                continue
            outcomes.append((command.strip(), exit_code))
            if getattr(observation, "is_error", False) or exit_code not in (None, 0):
                failures.append((command.strip(), exit_code))
        elif isinstance(event, AgentErrorEvent):
            if event.error and event.error.strip():
                errors.append(event.error.strip())
        elif isinstance(event, MessageEvent) and event.source == "agent":
            text = _message_text(event.llm_message)
            if text:
                final_message = text

    return {
        "commands": list(dict.fromkeys(commands)),
        "outcomes": outcomes,
        "failures": failures,
        "errors": errors,
        "final_message": final_message,
    }


def changed_files() -> list[str]:
    result = subprocess.run(
        ["git", "status", "--porcelain"],
        cwd=workspace_root(),
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        return []
    return [line.rstrip() for line in result.stdout.splitlines() if line.strip()]


def detected_stacks() -> list[tuple[str, str, str]]:
    """Languages present in the workspace and the command that verifies each."""
    try:
        from scripts.stacks import detect
    except ImportError:
        return []
    try:
        return [(stack.language, stack.manifest, stack.verify) for stack in detect(workspace_root())]
    except OSError:
        return []


def _section(title: str) -> None:
    print(f"\n{title}\n{'-' * len(title)}")


def print_report(
    task: str,
    summary: dict[str, Any],
    files: list[str],
    error: str | None,
) -> None:
    print("\n" + "=" * 64)
    print("Palms-agent run summary")
    print("=" * 64)

    _section("Task")
    print(task if len(task) <= 1000 else task[:1000] + "\n[...truncated]")

    _section(f"Changed files ({len(files)})")
    print("\n".join(files) if files else "none")

    commands: list[str] = summary["commands"]
    _section(f"Commands executed ({len(commands)})")
    print("\n".join(f"{i}. {cmd}" for i, cmd in enumerate(commands, 1)) if commands else "none")

    stacks = detected_stacks()
    _section(f"Detected stacks ({len(stacks)})")
    if stacks:
        for language, manifest, verify in stacks:
            print(f"{language:<12} {manifest:<28} {verify}")
    else:
        print("no language stack detected")

    outcomes: list[tuple[str, int | None]] = summary["outcomes"]
    _section(f"Verification / test results ({len(outcomes)})")
    if outcomes:
        for command, exit_code in outcomes:
            status = "PASS" if exit_code in (None, 0) else f"FAIL (exit {exit_code})"
            print(f"[{status}] {command}")
    else:
        print("no verification commands detected")

    _section(f"Failures ({len(summary['failures'])})")
    if summary["failures"]:
        for command, exit_code in summary["failures"]:
            print(f"- {command} -> exit {exit_code}")
    else:
        print("none detected")

    _section(f"Errors / blockers ({len(summary['errors']) + (1 if error else 0)})")
    if error:
        print(f"- agent run failed: {error}")
    for message in summary["errors"]:
        print(f"- {message}")
    if not error and not summary["errors"]:
        print("none reported")

    _section("Agent final message")
    print(summary["final_message"] or "no final message recorded")

    print("\n" + "=" * 64)
    print(f"Status: {'FAILED' if error else 'COMPLETED'}")
    print("=" * 64)


def main(argv: Sequence[str] | None = None) -> int:
    argv = list(sys.argv if argv is None else argv)
    if len(argv) > 1 and argv[1].strip() == "--self-check":
        return self_check()
    task = resolve_task(argv)

    workspace = workspace_root()
    print(f"Palms-agent starting in {workspace}")
    print(f"System prompt: {system_prompt_path()}")
    print(f"Model: {os.getenv('LLM_MODEL', '').strip() or DEFAULT_MODEL}")
    print(f"Task: {task[:200]}")

    agent = build_agent()
    api_key = os.getenv("LLM_API_KEY", "")
    conversation = Conversation(
        agent=agent,
        workspace=LocalWorkspace(working_dir=str(workspace)),
        # Registered as a secret so the terminal tool masks it in tool output.
        secrets={"LLM_API_KEY": api_key} if api_key else None,
    )
    # The LLM object already holds the key; drop it so agent subprocesses never see it.
    os.environ.pop("LLM_API_KEY", None)

    error: str | None = None
    try:
        conversation.send_message(task)
        conversation.run()
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001 - surface every runtime failure in the report
        error = f"{type(exc).__name__}: {exc}"
    finally:
        summary = summarize_events(conversation.state.events)
        try:
            conversation.close()
        except Exception as exc:  # noqa: BLE001 - closing must not hide the real error
            print(f"warning: failed to close conversation: {exc}", file=sys.stderr)

    print_report(task, summary, changed_files(), error)
    return 1 if error else 0


if __name__ == "__main__":
    sys.exit(main())
