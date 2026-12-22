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

No model to hand? [fake-llm](fake-llm/fake_llm.py) is a pretend
OpenAI-compatible server whose model, `parrot`, repeats what you say; it can
also be slow (`FAKE_LLM_DELAY`) or down (`FAKE_LLM_STATUS=503`). The
[tutorial](../docs/tutorial/README.md) uses it, and so does `scripts/e2e.sh`.

`scripts/serve.sh env` prints the URL, key and models to use. For tool calling with the
official OpenAI SDK, see [docs/agents.md](../docs/agents.md).
