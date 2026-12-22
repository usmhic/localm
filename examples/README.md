# Examples

Small clients that call a running LocalM gateway. Each one reads the same two variables:

| Variable | Example | Meaning |
| --- | --- | --- |
| `LOCALM_BASE_URL` | `http://127.0.0.1:8080/v1` | LocalM's `/v1` URL (default shown) |
| `LOCALM_API_KEY` | from `API_KEYS` in `.env` | One of the gateway's client keys |
| `LOCALM_MODEL` | `qwen3:8b` | A model in `ALLOWED_MODELS` (default shown) |

Start LocalM first (`scripts/serve.sh up`, or `docker compose up`), then:

| Example | Run | Shows |
| --- | --- | --- |
| [curl](curl/chat.sh) | `LOCALM_API_KEY=... examples/curl/chat.sh "Say hello"` | Listing models and one chat completion |
| [Python](python/chat.py) | `LOCALM_API_KEY=... python3 examples/python/chat.py "Say hello"` | A streamed chat completion with the standard library only |

`scripts/serve.sh env` prints the URL, key and models to use. For tool calling with the
official OpenAI SDK, see [docs/agents.md](../docs/agents.md).
