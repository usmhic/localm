# 2. Follow one request

The chat request from chapter 1 passed through about a dozen checks in under a
millisecond. Here is the path, in order, with the place in the code for each
step. Open the files side by side as you read.

## The wrapping: `routes()` in `main.go`

```text
withLogging ─► withSecurityHeaders ─► withCORS ─► mux ─► inference(...)
```

- **`withLogging`** writes one JSON line per request (method, path, status,
  duration) and feeds the metrics. It never logs keys, prompts or answers.
- **`withSecurityHeaders`** adds `nosniff`, `no-referrer` and, on `/v1/*`,
  `Cache-Control: no-store`.
- **`withCORS`** does nothing unless `CORS_ENABLED` is on.
- The **mux** sends `/v1/chat/completions` to `inference`, set up for chat:
  the required field is `messages` and the token fields are `max_tokens` and
  `max_completion_tokens`.

## The checklist: `inference` in `main.go`

Read it top to bottom; each `return` is a way a request can be refused.

| Step | Code | Refusal |
| --- | --- | --- |
| Method is `POST` | `inference` | `405` |
| Not shutting down | `shuttingDown` | `503` |
| Key is valid, address isn't locked out | `authenticate` in `auth.go` | `401`, or `429 auth_rate_limited` |
| Key and IP under their per-minute limits | `keyLimiter`, `ipLimiter` (`fixedWindowLimiter`) | `429 rate_limit_exceeded` |
| A free slot, or room in the queue | `acquireSlot` | `429 concurrency_limit_exceeded` |
| Body under `MAX_BODY_BYTES`, valid JSON | `http.MaxBytesReader` | `400` |
| Model is in `ALLOWED_MODELS` | `AllowedModels` | `400 model_not_allowed` |
| `messages` is present, tokens within limits | `validateAndDefaultTokens` | `400` |
| Some connection serves the model and every feature asked for | `requiredCapabilities`, `selectConnections` | `400 unsupported_feature` or `503` |

Notice the order: the cheap checks (method, key, limits) run before LocalM even
reads the body, so a flood of bad requests costs almost nothing.

## The hand-off: `forward` in `main.go`

`forward` gets the ordered list of candidate connections and tries them one by
one. For each it calls `provider.Forward` (in `provider.go`), which builds the
upstream URL from the connection's base URL and sends your JSON as it is. If the
connection answers, `relayProviderResponse` copies the answer to you, flushing
each chunk when it streams. Upstream error bodies are replaced with LocalM's own
OpenAI-style errors, so internal addresses never leak to clients.

What happens when a connection fails is chapter 4.

## Checkpoint

You can point at the line in `inference` that would refuse each of these:
a `GET` request, a wrong key, a model called `gpt-unicorn`, and a request with
`tools` sent to a connection that doesn't declare the `tools` capability.

## Quiz

1. Why does LocalM check the key and the rate limits before reading the body?
2. Where would you look to see how the upstream URL is built for Ollama?

<details><summary>Answers</summary>

1. Reading and parsing a body costs memory and time. Refusing bad callers first
   keeps the gateway cheap to run under abuse.
2. `provider.go`: the provider presets and `newOpenAICompatibleProvider`.

</details>

Next: [3. The guardrails](03-guardrails.md)
