"""Stream a chat completion from LocalM using only the Python standard library.

    LOCALM_API_KEY=... python3 examples/python/chat.py "Say hello"
"""

import json
import os
import sys
import urllib.request


def main() -> None:
    base = os.environ.get("LOCALM_BASE_URL", "http://127.0.0.1:8080/v1").rstrip("/")
    key = os.environ.get("LOCALM_API_KEY")
    if not key:
        sys.exit("Set LOCALM_API_KEY to one of the keys in API_KEYS.")
    model = os.environ.get("LOCALM_MODEL", "qwen3:8b")
    prompt = sys.argv[1] if len(sys.argv) > 1 else "Reply with one word: ready"

    request = urllib.request.Request(
        f"{base}/chat/completions",
        data=json.dumps(
            {
                "model": model,
                "messages": [{"role": "user", "content": prompt}],
                "max_tokens": 200,
                "stream": True,
            }
        ).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
    )

    # The answer arrives as server-sent events: one `data: {...}` line per chunk.
    with urllib.request.urlopen(request, timeout=300) as response:
        for raw in response:
            line = raw.decode().strip()
            if not line.startswith("data: "):
                continue
            data = line[len("data: ") :]
            if data == "[DONE]":
                break
            for choice in json.loads(data).get("choices", []):
                print(choice.get("delta", {}).get("content") or "", end="", flush=True)
    print()


if __name__ == "__main__":
    main()
