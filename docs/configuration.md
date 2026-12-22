# Configuration reference

Values are read once at startup. Invalid connection files, URLs, trust policy,
or missing required keys stop startup. Malformed optional numeric environment
values retain their existing behavior and fall back to safe defaults.

## The short version

A working gateway needs two settings: `API_KEYS` (or `API_KEY_HASHES`) and
`ALLOWED_MODELS`. With
Ollama on the same machine nothing else is required; `scripts/serve.sh` writes
both, plus roomier limits for agents (see [Serve from a laptop](laptop.md)).
Everything below is optional. [.env.example](../.env.example) lists every setting,
grouped, with its default in a comment; an empty value keeps the default.

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `API_KEYS` | required, or `API_KEY_HASHES` | Comma-separated keys accepted from clients |
| `API_KEY_HASHES` | empty | Comma-separated `name:sha256:<hex>` entries: keys the gateway accepts but stores only as SHA-256 digests ([hashed keys](#hashed-keys)) |
| `AUTH_FAILURE_LIMIT` | `10` | Failed authentications from one client address before it gets 429 for the rest of the window; `0` turns the lockout off |
| `AUTH_FAILURE_WINDOW` | `15m` | Window for `AUTH_FAILURE_LIMIT` |
| `TRUSTED_PROXIES` | empty | Comma-separated proxy addresses or CIDR ranges whose `X-Forwarded-For` gives the client address for per-IP limits and the lockout |
| `ALLOWED_MODELS` | `qwen3:8b` | Global model allowlist; connection models must be a subset |
| `LOCALM_CONFIG` | empty | Optional named-connections YAML path |
| `LLM_PROVIDER` | `ollama` | Legacy mode: `ollama`, `lmstudio`, `llamacpp`, `localai`, or `custom` |
| `UPSTREAM_BASE_URL` | provider preset | Legacy mode: absolute compatible `/v1` URL |
| `UPSTREAM_API_KEY` | empty | Legacy mode: bearer key sent only upstream |
| `LISTEN_ADDR` | `:8080` | HTTP listen address |
| `MAX_BODY_BYTES` | `1048576` | Maximum request body size |
| `MAX_TOKENS` | `1024` | Maximum requested output tokens |
| `DEFAULT_MAX_TOKENS` | `512` | Limit inserted when a generation request omits one |
| `RATE_LIMIT_PER_KEY_RPM` | `60` | Per-key requests per minute per replica |
| `RATE_LIMIT_PER_IP_RPM` | `120` | Per-IP requests per minute per replica |
| `MAX_CONCURRENT_LLM` | `4` | Simultaneous upstream requests per replica |
| `MAX_QUEUED_LLM` | `0` | Requests that may wait for a busy slot instead of an immediate 429 |
| `QUEUE_TIMEOUT` | `30s` | Longest wait in that queue |
| `FAILOVER` | `true` | Try the next eligible connection when one fails before responding |
| `FAILURE_PAUSE` | `15s` | How long a failing connection goes to the back of the line |
| `FAILURE_PAUSE_MAX` | `5m` | Ceiling for the pause, which doubles per consecutive failure |
| `UPSTREAM_TIMEOUT` | `120s` | Whole upstream inference timeout |
| `READINESS_TIMEOUT` | `3s` | Total discovery/readiness request timeout |
| `CAPABILITY_DISCOVERY_TTL` | `30s` | In-memory model discovery cache lifetime |
| `SHUTDOWN_TIMEOUT` | `10s` | Graceful shutdown deadline |
| `SERVER_READ_TIMEOUT` | `15s` | HTTP request read timeout |
| `SERVER_WRITE_TIMEOUT` | `180s` | HTTP response write timeout |
| `SERVER_IDLE_TIMEOUT` | `60s` | Keep-alive idle timeout |
| `CORS_ENABLED` | `false` | Enable browser cross-origin access |
| `CORS_ALLOWED_ORIGINS` | empty | Comma-separated exact origins, or `*` |
| `METRICS_ADDR` | empty (off) | Address of a separate Prometheus `/metrics` listener, e.g. `127.0.0.1:9464`; must differ from `LISTEN_ADDR` |

`OLLAMA_BASE_URL` remains a compatibility alias when `LLM_PROVIDER=ollama` and
`UPSTREAM_BASE_URL` is absent. `MAX_CONCURRENT_OLLAMA` remains a fallback for
`MAX_CONCURRENT_LLM`. If `LOCALM_CONFIG` is empty, all legacy behavior uses one
connection named `default`.

## Named-connections file

The file is strict YAML: unknown fields fail startup. Upstream keys are never
placed in YAML; `api_key_env` names the environment variable containing a key.

```yaml
allow_remote: true
connections:
  local:
    provider: ollama
    base_url: http://host.docker.internal:11434/v1
    priority: 100
    trust: local
    models: [qwen3:8b]

  remote:
    provider: custom
    base_url: https://example.com/v1
    api_key_env: REMOTE_LLM_API_KEY
    priority: 50
    trust: remote
    models: [qwen3:8b]
    capabilities:
      - chat_completions
      - responses
      - embeddings
      - streaming
```

Connection fields:

| Field | Default | Meaning |
| --- | --- | --- |
| `provider` | `ollama` | Provider preset |
| `base_url` | provider preset | Absolute HTTP(S) compatible `/v1` URL |
| `api_key_env` | empty | Environment variable holding the upstream bearer key |
| `priority` | `0` | Higher values route first |
| `trust` | `local` | `local` or `remote`; non-local URLs require `remote` |
| `models` | all `ALLOWED_MODELS` | Models this connection may serve |
| `capabilities` | endpoint preset | Complete replacement capability profile |

Remote connections require both `trust: remote` and top-level
`allow_remote: true`. Loopback/private IPs, localhost, single-label container
service names, and common `.local`, `.internal`, and cluster service suffixes
are classified as local. Other private DNS names should use the explicit remote
policy because LocalM does not perform DNS lookups during configuration.

Valid capability names are `chat_completions`, `responses`, `embeddings`,
`streaming`, `tools`, `structured_output`, `reasoning`, and `vision`. If
`capabilities` is present it replaces, rather than extends, the preset. Include
the endpoint capability as well as every optional feature intended for that
connection. Presets declare compatible endpoints and streaming only;
model-dependent tools, structured output, reasoning, and vision require YAML
declaration or provider model metadata. Legacy environment mode keeps its
historical pass-through behavior.

## Hashed keys

With `API_KEY_HASHES` the server never holds a usable key: a copied `.env`, a
backup or a `docker inspect` reveals only digests. Each entry names its key, so
one client can be revoked by deleting its entry. Create a key and its entry
with the binary or the image:

```bash
localm keygen laptop
docker run --rm ghcr.io/usmhic/localm:latest keygen laptop
```

The command prints the key once (`lm_` and 43 characters, 256 random bits) and
the `laptop:sha256:<hex>` entry for `API_KEY_HASHES`. For a key you already
have, the entry is `name:sha256:` followed by `printf %s "$KEY" | sha256sum`.
`API_KEYS` and `API_KEY_HASHES` may be used together; a gateway needs at least
one key in either.

Every presented key is hashed and compared with every accepted digest in
constant time. A client address that fails `AUTH_FAILURE_LIMIT` times within
`AUTH_FAILURE_WINDOW` gets 429 with `Retry-After`, even with a valid key, until
the window ends.

Behind a reverse proxy every client arrives from the proxy's address, so per-IP
limits and the lockout would treat all clients as one. Set `TRUSTED_PROXIES` to
the proxy's address or network: LocalM then takes the right-most
`X-Forwarded-For` address that is not a trusted proxy, and ignores the header
from anyone else. Never trust a range that clients can connect from.

## Key rotation

Place the old and new client keys in `API_KEYS` (or their entries in
`API_KEY_HASHES`), deploy, move clients to the new key, then remove the old key
and deploy again. Rotate upstream keys by changing
the environment variable referenced by `api_key_env` and restarting LocalM.

Do not commit `.env`; it is ignored by Git and the Docker build context.
The tracked `.env.example` contains empty values for every application and
Compose setting. Empty optional values retain the documented defaults.

## Docker Compose and the tunnel

| Variable | Default | Description |
| --- | --- | --- |
| `LOCALM_IMAGE_TAG` | `latest` | Image tag Compose pulls: `latest`, `main`, a release such as `0.1.0`, or `sha-<commit>` ([tags](deployment.md#container-images)) |
| `LOCALM_BIND_ADDRESS` | `127.0.0.1` | Host address Compose publishes LocalM on |
| `LOCALM_PORT` | `8080` | Host port Compose publishes LocalM on |
| `CLOUDFLARE_TUNNEL_TOKEN` | empty | A named Cloudflare tunnel (fixed hostname); empty uses a quick tunnel on a random address |
| `CLOUDFLARE_TUNNEL_COMMAND` | quick tunnel to LocalM | `cloudflared` arguments; `scripts/serve.sh` sets `tunnel --no-autoupdate run` when a token is present |

## GPU server

Read by [`deploy/server/compose.yml`](../deploy/server/compose.yml) only.

| Variable | Default | Description |
| --- | --- | --- |
| `LOCALM_DOMAIN` | `localhost` | Domain Caddy serves LocalM on, with an automatic certificate |
| `OLLAMA_NUM_PARALLEL` | `4` | Requests Ollama runs at once; set `MAX_CONCURRENT_LLM` to the same value |
| `OLLAMA_KEEP_ALIVE` | `30m` | How long Ollama keeps a model loaded after its last request |
| `GRAFANA_ADMIN_PASSWORD` | `admin` | Grafana's admin password (profile `observability`); Grafana asks you to change the default |
