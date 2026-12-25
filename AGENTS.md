# Repository guide for coding agents

## Product

localm is a small, secure OpenAI-compatible gateway for local LLM runtimes,
maintained by usmhic. It is a gateway, not a model manager, search engine, or agent runtime: it
only puts authentication, limits, and routing in front of models. Orchestration,
tools, and web research belong to the clients.

## Map

- `main.go`: HTTP surface, limits, queueing, routing, failover, and startup.
- `auth.go`: client keys (plain and hashed), the failed-auth lockout, trusted proxies, `keygen`.
- `config.go`: environment and named-connections configuration.
- `capabilities.go`: capability vocabulary, discovery cache, and connection pauses.
- `provider.go`: provider presets and upstream URL normalization.
- `docs.go`: embedded OpenAPI and Swagger assets.
- `metrics.go`: optional Prometheus metrics on their own listener (`METRICS_ADDR`).
- `docs`: focused guides: `tutorial/` (hands-on tour in six chapters), `development.md`
  (recipes for each kind of change), `architecture.md` (internals),
  configuration, deployment, providers, laptop and agents.
- `ARCHITECTURE.md`: system view (parts, stages, observability, decisions);
  `docs/scaling.md`: hosting, rough costs, scaling order, supporting services;
  `docs/README.md`: the documentation map.
- `docs/site`: the project website on GitHub Pages (a pitch and technical pages, in English only;
  see its README). Update its texts in `content/` when a feature they describe changes.
- `examples`: curl and Python clients, and `fake-llm` (a pretend model for
  tests and the tutorial; no GPU needed).
- `scripts/e2e.sh`: end-to-end check against two pretend models.
- `scripts/screenshots`: how CI takes the README pictures (`[screenshots]` in a commit message).
- `docker-compose.yml` (+ `docker-compose.linux.yml`), `scripts/serve.sh`: serving a
  machine's native Ollama through LocalM, with an optional Cloudflare tunnel.
- `deploy/server`: a GPU server (Ollama, LocalM, Caddy) with an optional
  Prometheus and Grafana profile; `deploy/observability` holds their config.
- `deploy/gateway`: an internet gateway (LocalM, Caddy) in front of Ollama on another
  LAN machine; `gateway.sh` deploys it over SSH and manages keys, `harden.sh` the host.

Read `ARCHITECTURE.md` and `docs/architecture.md` before expanding the API
surface or adding a service. `docs/development.md` has step-by-step recipes.

## Commands

- Everything CI checks in Go: `make check` (`make help` lists the rest)
- End to end, no GPU: `make e2e`
- Shell scripts: `make shellcheck`; known vulnerabilities: `make vulncheck`
- Format: `gofmt -w *.go`
- Dependencies: `go mod download && go mod verify`
- Test: `go test -race ./...`
- Static analysis: `go vet ./...`
- Build: `go build ./...`
- Compose: `docker compose --no-interpolate config --quiet` and
  `docker compose -f docker-compose.yml -f docker-compose.linux.yml config --no-interpolate --quiet`
- Container: `docker build -t localm:test .`

## Guardrails

- Never add a dependency whose licence conflicts with the AGPL or with selling a commercial licence. MIT, BSD,
  ISC, Apache-2.0, MPL-2.0 and LGPL are fine; GPL, AGPL and non-commercial ones are not.
- Preserve OpenAI-compatible request and response fields, including unknown extensions.
- Never log API keys, private prompts, tool arguments, or model output.
- Never log client IPs, upstream URLs, authorization headers, raw upstream
  errors, or connection secrets.
- Keep streaming cancellation and error behavior covered by tests.
- Prefer standard-library solutions and provider presets over adapters.
- Update embedded OpenAPI and docs with every public API/configuration change.
- Keep defaults safe for a gateway exposed beyond localhost.
- Fail over only before the first relayed byte, and never retry a request the
  upstream rejected (4xx other than 429).
- Keep the project generic: no product-specific names, defaults, or behavior.
- Keep the setup small: a working gateway needs only `API_KEYS` and
  `ALLOWED_MODELS`. New settings get safe defaults, a row in
  `docs/configuration.md`, and an empty, commented entry in the matching group of
  `.env.example`, which lists every setting.
- Branches: `main` is the only long-lived branch (the default, always green).
  Work on `feat/`, `fix/`, `docs/` or `chore/` branches and open pull requests
  into `main`.
- Images: `ghcr.io/usmhic/localm` only. Release tags publish `X.Y.Z`, `X.Y`
  and `latest`; pushes to `main` publish `main`; every published build also
  gets `sha-<commit>` (docs/deployment.md#container-images).
- Metrics labels come from fixed sets or operator configuration only: never
  keys, models, client addresses, prompts or URLs.
- Supporting services (proxies, dashboards, brokers, stores) are optional,
  live under `deploy/` or a Compose profile, and never change the default setup.

## Before you finish

- `make check` and `make e2e` pass (`make compose-check` too if you touched Compose or scripts).
- Docs, `.env.example` and the embedded OpenAPI in `docs.go` match what you changed.
- The CHANGELOG's Unreleased section says what a user would notice.
- Never commit `.env`, keys, real prompts or model output, not even in tests.
