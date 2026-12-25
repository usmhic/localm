# LocalM

**Secure gateway for local LLM runtimes.**

LocalM is a small, open-source (AGPL) gateway that gives any OpenAI-compatible
client one secure API, with one kind of key, in front of local, self-hosted and
explicitly allowed remote LLM servers. Run it next to Ollama on the machine with
the GPU, and your agents and apps can use those models from anywhere.

**[Website](https://usmhic.github.io/localm/)** ·
[How it's built](https://usmhic.github.io/localm/tech/) ·
[Guides](https://usmhic.github.io/localm/docs/) ·
[Hands-on tour](docs/tutorial/README.md)

[![CI](https://github.com/usmhic/localm/actions/workflows/ci.yml/badge.svg)](https://github.com/usmhic/localm/actions/workflows/ci.yml)
[![Docker images](https://github.com/usmhic/localm/actions/workflows/docker.yml/badge.svg)](https://github.com/usmhic/localm/actions/workflows/docker.yml)
[![License: AGPL-3.0-or-later](https://img.shields.io/badge/License-AGPL--3.0--or--later-yellow.svg)](LICENSE)

![LocalM connects compatible LLM providers to one guarded client API](docs/images/overview.png)

LocalM owns authentication, allowlists, limits, capability checks, routing and
failover; the model server still owns models and inference. It is not a model
manager, chat app, workflow builder or agent runtime, and it stores no prompts,
answers or credentials.

## Screenshots

| Grafana dashboard (`deploy/server --profile observability`) | Swagger UI at `/docs/` |
| --- | --- |
| [![The LocalM overview dashboard in Grafana](docs/images/grafana-dashboard.png)](docs/images/grafana-dashboard.png) | [![LocalM's API in Swagger UI](docs/images/swagger-ui.png)](docs/images/swagger-ui.png) |

[![The end-to-end check passing against two pretend models](docs/images/e2e-terminal.png)](docs/images/e2e-terminal.png)

The pictures come from a real LocalM in front of pretend models, taken by CI
([how](scripts/screenshots/README.md)).

## Features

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
- Client keys, plain or stored only as SHA-256 digests (`localm keygen`), a
  failed-authentication lockout, model allowlists, request and token limits,
  per-key and per-IP rate limits, and bounded concurrency.
- Optional Prometheus metrics on a private port, with a ready Grafana dashboard.
- Ready deployments: a laptop with a tunnel, a GPU server with HTTPS, and an
  internet gateway in front of a GPU on your LAN.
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

**New to LocalM?** The [hands-on tutorial](docs/tutorial/README.md) runs it in
front of a pretend model, no GPU needed, and walks you through every guardrail,
failover and metric in six short chapters.

## Quick start

### Serve your laptop's models

Install [Ollama](https://ollama.com/download), pull a model, then:

```bash
ollama pull qwen3:8b
scripts/serve.sh up            # creates the key, starts LocalM on 127.0.0.1:8080
scripts/serve.sh check         # auth, chat and tool calling
scripts/serve.sh up --tunnel   # also an HTTPS address a server elsewhere can reach
```

It prints the base URL and key for your client. See [Serve from a laptop](docs/laptop.md).

### With Docker Compose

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

## Deploy

| Where | What runs | Guide |
| --- | --- | --- |
| A laptop or workstation | Ollama native, LocalM in Docker, optional Cloudflare tunnel | [docs/laptop.md](docs/laptop.md) |
| One GPU server | Ollama, LocalM and Caddy (HTTPS), optional Prometheus and Grafana | [GPU server](docs/deployment.md#a-gpu-server) |
| A gateway for a GPU on your LAN | LocalM and Caddy on a small machine, hardened, keys managed over SSH | [Internet gateway](docs/deployment.md#an-internet-gateway) |
| Several model servers, replicas | Named connections, failover, load balancer | [Scaling and hosting](docs/scaling.md) |

Images: `ghcr.io/usmhic/localm` with tags `X.Y.Z`, `X.Y`, `latest`, `main` and
`sha-<commit>` ([details](docs/deployment.md#container-images)).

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

With `METRICS_ADDR` set, a separate listener serves Prometheus metrics at
`/metrics`; it is never on the API port.

## Local development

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
main.go               HTTP server, limits, queueing, routing, failover, startup
auth.go               client keys (plain and hashed), lockout, trusted proxies, keygen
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
scripts/screenshots/  how CI takes the README pictures from a real LocalM
deploy/server/        a GPU server: Ollama, LocalM, Caddy (HTTPS), optional Prometheus + Grafana
deploy/gateway/       an internet gateway: LocalM + Caddy in front of Ollama on another LAN machine
localm.example.yaml   example named-connections file
.env.example          every setting, grouped, with defaults in comments
examples/             clients (curl, Python) and fake-llm, a pretend model for tests and learning
docs/                 guides (map: docs/README.md); docs/tutorial/ is the hands-on tour
docs/images/          the pictures in this README
docs/site/            the project website, published to GitHub Pages
ARCHITECTURE.md       the system view: parts, stages, observability, decisions
AGENTS.md, CLAUDE.md  guidance for coding agents
```

## Configuration

A working gateway needs two settings, `API_KEYS` (or `API_KEY_HASHES`) and
`ALLOWED_MODELS`; everything else has a safe default.
[.env.example](.env.example) lists every setting, grouped, with its default in a
comment, and [docs/configuration.md](docs/configuration.md) explains each one.

| Runtime | `LLM_PROVIDER` | Typical `UPSTREAM_BASE_URL` |
| --- | --- | --- |
| Ollama | `ollama` | `http://localhost:11434/v1` |
| LM Studio | `lmstudio` | `http://localhost:1234/v1` |
| llama.cpp | `llamacpp` | `http://localhost:8080/v1` |
| LocalAI | `localai` | `http://localhost:8080/v1` |
| vLLM or another compatible API | `custom` | The server's `/v1` URL |

Several model servers at once go in a YAML file named by `LOCALM_CONFIG`
([named connections](docs/configuration.md#named-connections-file),
[localm.example.yaml](localm.example.yaml)); remote ones need both
`allow_remote: true` and `trust: remote`. [Provider setup](docs/providers.md)
has notes for each runtime.

## Documentation

[docs/README.md](docs/README.md) is the map. The main pages:

- [Tutorial](docs/tutorial/README.md): six hands-on chapters, no GPU needed
- [ARCHITECTURE.md](ARCHITECTURE.md): the parts, stages, observability and decisions
- [Scaling and hosting](docs/scaling.md): where each part runs, rough costs, supporting services
- [Internals](docs/architecture.md): request flow and code boundaries
- [Configuration](docs/configuration.md), [Providers](docs/providers.md), [Deployment](docs/deployment.md), [Laptop](docs/laptop.md)
- [Agents and tool calling](docs/agents.md), [Examples](examples/README.md)
- [Development guide](docs/development.md): the loop, debugging, recipes

## Contributing, security and license

Contributions are welcome when they keep LocalM small and gateway-focused: read
[CONTRIBUTING.md](CONTRIBUTING.md) (it covers AI-assisted changes too) and the
[Code of Conduct](CODE_OF_CONDUCT.md). Coding agents start at
[AGENTS.md](AGENTS.md). Report vulnerabilities privately as described in
[SECURITY.md](SECURITY.md); never put real keys, prompts or `.env` contents in
issues.

LocalM is free software under the [GNU Affero General Public License v3.0 or later](LICENSE), for
businesses too. To keep your changes private or build it into a closed product, you need a
[commercial licence](LICENSING.md).
Apps that only call its API are not affected.
