# LocalM

LocalM is a lightweight, open-source gateway that provides one dependable,
secure, OpenAI-compatible API for local, self-hosted, and explicitly configured
remote LLM providers. Run it next to Ollama on the machine with the GPU, and
any OpenAI-compatible client, anywhere, can use those models through one key.

[![CI](https://github.com/usmhic/localm/actions/workflows/ci.yml/badge.svg)](https://github.com/usmhic/localm/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

![LocalM connects compatible LLM providers to one guarded client API](docs/images/overview.png)

LocalM sits between clients and inference servers. It owns authentication,
allowlists, limits, capability checks, and routing; the provider still owns
model installation and inference. LocalM is intentionally not a model manager,
chat application, workflow builder, or agent runtime.

## What it provides

- One compatible client URL for Ollama, LM Studio, llama.cpp, LocalAI, vLLM,
  compatible cloud APIs, and custom servers.
- `POST /v1/chat/completions`, `POST /v1/responses`, `POST /v1/embeddings`, and
  `GET /v1/models`.
- Multiple named connections with deterministic model, capability, health, and
  priority routing.
- Authenticated, sanitized discovery through `GET /v1/capabilities`.
- Streaming and pass-through of compatible extension fields.
- Explicit checks for tools, structured output, reasoning, and image input.
- Failover to the next connection when one fails before answering, with a
  backing-off pause for failing connections, and a bounded queue when every
  slot is busy.
- One command to [serve a laptop's models](docs/laptop.md): native Ollama for
  the GPU, LocalM in front, and an optional Cloudflare tunnel.
- Client API-key authentication, model allowlists, request/token limits,
  per-key and per-IP rate limits, and bounded concurrency.
- A static, non-root production container with no application runtime
  dependencies.

LocalM does not store prompts, responses, embeddings, or credentials. It does
not enable telemetry or make background network calls. Public health and API
documentation routes do not expose connection details.

## How it works

```text
OpenAI-compatible client
        |
        v
LocalM: auth -> limits -> model/capability policy -> routing
        |
        +----> Ollama / LM Studio / llama.cpp
        +----> LocalAI / vLLM / compatible server
        +----> explicitly trusted remote connection
```

The highest-priority known-healthy connection that serves the requested model
and declares every required capability is selected. Unsupported feature fields
are rejected; LocalM never removes them silently. Successful compatible fields
pass through, while upstream error bodies are replaced with sanitized
OpenAI-style errors.

**New to LocalM?** The [30-minute tutorial](docs/tutorial.md) runs it in front
of a pretend model (no GPU needed) and walks you through every guardrail,
failover and metric. [ARCHITECTURE.md](ARCHITECTURE.md) shows how it fits into
a laptop, a GPU server or a cluster, and how to scale each.

## Quick start: serve your laptop's models

Install [Ollama](https://ollama.com/download), pull a model, then:

```bash
ollama pull qwen3:8b
scripts/serve.sh up            # creates the key, starts LocalM on 127.0.0.1:8080
scripts/serve.sh check         # auth, chat and tool calling
scripts/serve.sh up --tunnel   # also an HTTPS address a server elsewhere can reach
```

It prints the base URL and key for your client. See [Serve from a laptop](docs/laptop.md).

## Quick start with Ollama

Requirements: Docker and [Ollama](https://ollama.com/).

```bash
ollama run qwen3:8b
cp .env.example .env
```

Edit `.env` and set `API_KEYS` to a long, random value. The file is ignored by
Git and the Docker build context. Then start the gateway:

```bash
docker compose up -d
```

Compose binds LocalM to `127.0.0.1:8080` and uses Ollama on the Docker host by
default. Open <http://localhost:8080/docs/> or call the API using the same key:

```bash
curl http://localhost:8080/v1/chat/completions \
  -H "Authorization: Bearer ${LOCALM_API_KEY}" \
  -H "Content-Type: application/json" \
  -d '{"model":"qwen3:8b","messages":[{"role":"user","content":"Say hello."}]}'
```

Set `LOCALM_API_KEY` in your shell to the value placed in `API_KEYS`; it is only
a client-side variable in this example. LocalM reads the comma-separated
`API_KEYS` setting.

The Compose file pulls `ghcr.io/usmhic/localm:latest` when it is missing. Use
`docker compose up --build` to build the current checkout instead.

## Other providers

Legacy single-connection environment variables remain supported:

```dotenv
LLM_PROVIDER=lmstudio
UPSTREAM_BASE_URL=http://host.docker.internal:1234/v1
ALLOWED_MODELS=your-loaded-model-id
```

| Runtime | Provider value | Typical host URL |
| --- | --- | --- |
| Ollama | `ollama` | `http://localhost:11434/v1` |
| LM Studio | `lmstudio` | `http://localhost:1234/v1` |
| llama.cpp | `llamacpp` | `http://localhost:8080/v1` |
| LocalAI | `localai` | `http://localhost:8080/v1` |
| vLLM or compatible API | `custom` | Provider-specific `/v1` URL |

See [Provider setup](docs/providers.md) for runtime-specific notes.

## Multiple connections

Copy [localm.example.yaml](localm.example.yaml) to the ignored `localm.yaml`,
then set `LOCALM_CONFIG` to that file's path. Every connection model must also
appear in the global `ALLOWED_MODELS` environment setting.

```yaml
allow_remote: true
connections:
  local:
    provider: ollama
    base_url: http://localhost:11434/v1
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
    capabilities: [chat_completions, responses, embeddings, streaming]
```

Remote routing requires both `allow_remote: true` and `trust: remote`. Upstream
keys are referenced by environment-variable name and are never written inline
in YAML. Valid capabilities are `chat_completions`, `responses`, `embeddings`,
`streaming`, `tools`, `structured_output`, `reasoning`, and `vision`.

For Docker, mount the YAML file read-only as described in
[Deployment](docs/deployment.md).

## API

| Endpoint | Authentication | Purpose |
| --- | --- | --- |
| `POST /v1/chat/completions` | Bearer key | Chat, streaming, tools, and compatible extensions |
| `POST /v1/responses` | Bearer key | Responses API |
| `POST /v1/embeddings` | Bearer key | Embeddings API |
| `GET /v1/models` | Bearer key | Globally allowed models |
| `GET /v1/capabilities` | Bearer key | Sanitized connection/model capability discovery and load |
| `GET /healthz` | Public | Process liveness only |
| `GET /readyz` | Public | Aggregate readiness only |
| `GET /docs/` | Public | Swagger UI |
| `GET /openapi.json` | Public | Embedded OpenAPI document |

The full configuration reference is in
[docs/configuration.md](docs/configuration.md). The tracked
[.env.example](.env.example) lists every supported environment setting with
empty values so it is safe to copy and commit.

## Development

The Go version is pinned in [mise.toml](mise.toml) and the container builder.
Go 1.25 or newer is supported.

```bash
mise install           # the pinned Go toolchain
go mod download
make check             # gofmt check, go vet, race-enabled tests, build
make e2e               # end to end against two pretend models, no GPU needed
make compose-check     # Compose files, scripts and examples
make docker            # the production image, as localm:local
make run               # the binary, with the settings in .env
```

`make help` lists every target; each one is a plain Go or Docker command you can
also run by hand.

CI runs formatting, dependency verification, race-enabled tests, static
analysis, secret scanning, the end-to-end check, Compose validation, and a
container smoke test on every pull request. A separate workflow publishes
`ghcr.io/usmhic/localm`: `vX.Y.Z` tags publish `X.Y.Z`, `X.Y` and `latest`, and
merges to `main` publish `main` (see
[Container images](docs/deployment.md#container-images)).
[docs/development.md](docs/development.md) has the workflow and step-by-step
recipes for common changes.

## Project structure

LocalM is one Go package, kept flat on purpose:

```text
main.go               HTTP server, auth, limits, queueing, routing, failover, startup
config.go             environment variables and the named-connections YAML
capabilities.go       capability names, discovery cache, connection pauses
provider.go           provider presets and upstream URL handling
docs.go               embedded OpenAPI document and Swagger UI
metrics.go            optional Prometheus metrics, on their own listener
*_test.go             tests, next to the code they cover
Dockerfile            multi-stage build of the static, non-root image
docker-compose.yml    LocalM in front of the host's Ollama, plus an optional tunnel
docker-compose.linux.yml  host networking for Linux, added by scripts/serve.sh
scripts/serve.sh      one command to serve a laptop's models
scripts/e2e.sh        end-to-end check against two pretend models
deploy/server/        a GPU server: Ollama, LocalM, Caddy (HTTPS), optional Prometheus + Grafana
deploy/gateway/       an internet gateway: LocalM + Caddy in front of Ollama on another LAN machine
localm.example.yaml   example named-connections file
.env.example          every setting, grouped, with defaults in comments
examples/             clients (curl, Python) and fake-llm, a pretend model for tests and learning
docs/                 tutorial, development recipes, internals, configuration, deployment, providers
ARCHITECTURE.md       the system view: hosting tiers, scaling, supporting services
AGENTS.md, CLAUDE.md  guidance for coding agents
```

## Contributing

Contributions are welcome when they keep LocalM small and gateway-focused.

1. Search existing issues and discuss large or boundary-changing work first.
2. Branch from `dev` and keep the change focused; avoid mixing in unrelated cleanup.
3. Add tests for new behavior, especially validation, upstream errors,
   cancellation, and streaming.
4. Update OpenAPI, examples, and operator documentation with public API or
   configuration changes.
5. Run the development checks above before opening a pull request.
6. Explain compatibility, security, and deployment impact in the pull request.

Never commit real or previously valid credentials, authorization headers,
private prompts, model output, internal URLs, customer data, `.env`, or local
connection files. Use unmistakably synthetic test values. If sensitive data is
committed, treat it as compromised, rotate it immediately, and report it
privately rather than attempting to hide it in a later commit.

Read [CONTRIBUTING.md](CONTRIBUTING.md) for the full workflow,
[SECURITY.md](SECURITY.md) for vulnerability reporting, and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) before participating.

## Documentation

- [Tutorial: LocalM in 30 minutes](docs/tutorial.md) - hands-on, no GPU needed
- [Architecture, hosting and scaling](ARCHITECTURE.md)
- [Internals](docs/architecture.md) - request flow and code boundaries
- [Development guide](docs/development.md) - the loop, debugging, recipes
- [Configuration reference](docs/configuration.md)
- [Provider setup](docs/providers.md)
- [Deployment](docs/deployment.md)
- [Serve from a laptop](docs/laptop.md)
- [Agent and tool-calling guide](docs/agents.md)
- [Examples](examples/README.md) - curl and Python clients, and a pretend model
- [Engineering standards](STANDARDS.md)
- [Package naming](PACKAGE_NAMING.md) - public module, executable, and image identifiers
- [Coding-agent guide](AGENTS.md)

## License

LocalM is available under the [MIT License](LICENSE) and maintained by
[usmhic](https://github.com/usmhic).
