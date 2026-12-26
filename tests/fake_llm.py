"""Scripted OpenAI-compatible endpoint used by the end-to-end agent test."""

from __future__ import annotations

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

TOOL_COMMAND = "echo verified > artifact.txt && cat artifact.txt"
FINAL_MESSAGE = "Wrote artifact.txt and verified it."


class _Handler(BaseHTTPRequestHandler):
    def log_message(self, *args: Any) -> None:
        pass

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        request = json.loads(self.rfile.read(length) or b"{}")
        messages = request.get("messages") or []
        used_tool = any(message.get("role") == "tool" for message in messages)

        if used_tool:
            message: dict[str, Any] = {"role": "assistant", "content": FINAL_MESSAGE}
            finish = "stop"
        else:
            message = {
                "role": "assistant",
                "content": None,
                "tool_calls": [
                    {
                        "id": "call_1",
                        "type": "function",
                        "function": {
                            "name": "terminal",
                            "arguments": json.dumps({"command": TOOL_COMMAND}),
                        },
                    }
                ],
            }
            finish = "tool_calls"

        payload = {
            "id": "chatcmpl-palms-test",
            "object": "chat.completion",
            "created": 1,
            "model": request.get("model", "gpt-4o-mini"),
            "choices": [{"index": 0, "message": message, "finish_reason": finish}],
            "usage": {"prompt_tokens": 10, "completion_tokens": 5, "total_tokens": 15},
        }
        body = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


def start() -> ThreadingHTTPServer:
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    return server
