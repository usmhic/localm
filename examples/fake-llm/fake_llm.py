"""A pretend LLM server for learning and testing LocalM without a GPU.

It speaks enough of the OpenAI-compatible API for LocalM: GET /v1/models,
POST /v1/chat/completions (plain and streamed), /v1/responses and /v1/embeddings.
Its one model, "parrot", repeats your last message back. Ask it with `tools` and
it calls your first tool, so you can practise a tool loop.

    python3 examples/fake-llm/fake_llm.py                  # listens on 127.0.0.1:11500
    FAKE_LLM_PORT=11501 FAKE_LLM_STATUS=503 python3 ...    # a second one that is "down"
    FAKE_LLM_DELAY=2 python3 ...                            # a slow one, to fill LocalM's slots

Standard library only. Not for production: it has no authentication.
"""

import json
import os
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HOST = os.environ.get("FAKE_LLM_HOST", "127.0.0.1")
PORT = int(os.environ.get("FAKE_LLM_PORT", "11500"))
MODELS = [m for m in os.environ.get("FAKE_LLM_MODELS", "parrot").split(",") if m]
DELAY = float(os.environ.get("FAKE_LLM_DELAY", "0"))
STATUS = int(os.environ.get("FAKE_LLM_STATUS", "200"))
NAME = os.environ.get("FAKE_LLM_NAME", f"fake-llm:{PORT}")


def last_user_text(body):
    for message in reversed(body.get("messages") or []):
        if message.get("role") == "user":
            content = message.get("content")
            if isinstance(content, list):  # multimodal parts
                content = " ".join(p.get("text", "") for p in content if isinstance(p, dict))
            return str(content or "")
    value = body.get("input")
    return value if isinstance(value, str) else json.dumps(value)


class Handler(BaseHTTPRequestHandler):
    server_version = "fake-llm/1"

    def send_json(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path.rstrip("/") == "/v1/models":
            self.send_json(200, {"object": "list", "data": [{"id": m, "object": "model", "owned_by": NAME} for m in MODELS]})
        elif self.path == "/health":
            self.send_json(200, {"status": "ok", "name": NAME})
        else:
            self.send_json(404, {"error": {"message": "not found"}})

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        body = json.loads(self.rfile.read(length) or b"{}")
        if DELAY:
            time.sleep(DELAY)
        if STATUS != 200:
            self.send_json(STATUS, {"error": {"message": f"{NAME} is pretending to be down"}})
            return
        if body.get("model") not in MODELS:
            self.send_json(404, {"error": {"message": "model not found"}})
            return
        path = self.path.rstrip("/")
        if path == "/v1/chat/completions":
            self.chat(body)
        elif path == "/v1/responses":
            text = f"🦜 {last_user_text(body)}"
            self.send_json(200, {"id": "resp-fake", "object": "response", "model": body["model"], "status": "completed",
                                 "output": [{"type": "message", "role": "assistant",
                                             "content": [{"type": "output_text", "text": text}]}]})
        elif path == "/v1/embeddings":
            inputs = body.get("input")
            inputs = inputs if isinstance(inputs, list) else [inputs]
            data = [{"object": "embedding", "index": i, "embedding": [round((len(str(x)) % 7) / 7, 3), 0.5, 0.25]}
                    for i, x in enumerate(inputs)]
            self.send_json(200, {"object": "list", "model": body["model"], "data": data})
        else:
            self.send_json(404, {"error": {"message": "not found"}})

    def chat(self, body):
        model = body["model"]
        tools = body.get("tools") or []
        if tools and not any(m.get("role") == "tool" for m in body.get("messages") or []):
            call = {"id": "call_fake_1", "type": "function",
                    "function": {"name": tools[0]["function"]["name"], "arguments": "{}"}}
            message, finish = {"role": "assistant", "content": None, "tool_calls": [call]}, "tool_calls"
        else:
            message, finish = {"role": "assistant", "content": f"🦜 {last_user_text(body)}"}, "stop"

        if not body.get("stream"):
            self.send_json(200, {"id": "chatcmpl-fake", "object": "chat.completion", "created": int(time.time()),
                                 "model": model, "choices": [{"index": 0, "message": message, "finish_reason": finish}],
                                 "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2}})
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        if message.get("tool_calls"):
            deltas = [{"role": "assistant", "tool_calls": [dict(message["tool_calls"][0], index=0)]}]
        else:
            words = message["content"].split(" ")
            deltas = [{"content": w + (" " if i < len(words) - 1 else "")} for i, w in enumerate(words)]
        for delta in deltas:
            chunk = {"id": "chatcmpl-fake", "object": "chat.completion.chunk", "model": model,
                     "choices": [{"index": 0, "delta": delta, "finish_reason": None}]}
            self.wfile.write(f"data: {json.dumps(chunk, ensure_ascii=False)}\n\n".encode())
            self.wfile.flush()
            time.sleep(0.05)
        done = {"id": "chatcmpl-fake", "object": "chat.completion.chunk", "model": model,
                "choices": [{"index": 0, "delta": {}, "finish_reason": finish}]}
        self.wfile.write(f"data: {json.dumps(done, ensure_ascii=False)}\n\ndata: [DONE]\n\n".encode())

    def log_message(self, fmt, *args):
        sys.stderr.write(f"[{NAME}] {self.command} {self.path} -> {args[1] if len(args) > 1 else ''}\n")


if __name__ == "__main__":
    print(f"{NAME} serving {', '.join(MODELS)} on http://{HOST}:{PORT}/v1", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
