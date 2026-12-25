# Changelog

All notable changes to localm are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and releases use
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- A project website, <https://usmhic.github.io/localm/>: a pitch with a
  gateway to try, technical pages, every guide and the API reference. It lives in `docs/site`; `pages.yml` publishes it.

### Dependencies

- Go 1.27.5 (toolchain, Docker build stage and CI), Grafana 13.4.0, Prometheus
  v3.17.0, Ollama 0.40.24 (`deploy/server`), cloudflared 2026.12.2, and the
  latest pinned versions of the setup-go, Buildx, build-push and login actions.

### Security

- Built with Go 1.26.12 (was 1.26.5). govulncheck, now in CI, found 19
  standard-library vulnerabilities reachable from LocalM (in `net/http`,
  `crypto/tls`, `crypto/x509`, `net/url` and others), all fixed by 1.26.12.

### Fixed

- `deploy/server`: LocalM now trusts Caddy's `X-Forwarded-For`
  (`TRUSTED_PROXIES` on a fixed `edge` subnet). Before, every client shared
  Caddy's address, so ten bad keys from anyone locked everyone out.
- `scripts/serve.sh check` and `env` read a whole response before matching it,
  so a good answer can no longer be reported as a failure under `pipefail`.

### Changed

- LocalM is now licensed under the AGPL-3.0-or-later instead of MIT, with a paid commercial licence for
  those who need to keep their changes private. Copies already obtained under MIT stay under MIT. See
  [LICENSING.md](LICENSING.md). Contributors accept a short [agreement](CLA.md).
- `main` is now the only long-lived branch: CI runs on pushes to `main`,
  Dependabot targets `main`, and pull requests go straight into `main`.
- `gateway.sh init` writes limits for an agent as the main client: 120
  requests a minute per key and per address (from 60), and a queue of 16 for up
  to 2 minutes (from 8 for 1 minute), since an agent sends planning, ranking and
  embedding calls together. The guide explains local embedding models.
- Container images follow the scheme shared by every usmhic repository:
  `vX.Y.Z` tags publish `X.Y.Z`, `X.Y` and `latest` (amd64 and arm64), merges
  to `main` publish `main`, and every published image gets `sha-<commit>`.
  `dev` and pull requests no longer publish. Publishing moved to
  `.github/workflows/docker.yml`. The old `dev`, `prod`, `prod-<sha>`,
  `dev-<sha>` and `latest-<sha>` tags stay in the registry but are not updated.
- Image builds reuse a GitHub Actions layer cache and no longer start QEMU
  (the Dockerfile already cross-compiles).
- `.env.example` lists every setting again, grouped, each with its default in a
  comment; `API_KEYS` and `ALLOWED_MODELS` are still the only two to fill in.

### Added

- Hashed client keys: `API_KEY_HASHES` takes named `name:sha256:<hex>`
  entries, so the server never holds a usable key, and one client can be
  revoked by name. `localm keygen NAME` prints a new key and its entry. Every
  key, plain or hashed, is now compared by digest in constant time.
- A failed-authentication lockout: an address that fails `AUTH_FAILURE_LIMIT`
  times (default 10) within `AUTH_FAILURE_WINDOW` (default 15m) gets 429 with
  code `auth_rate_limited` until the window ends.
- `TRUSTED_PROXIES`: behind a reverse proxy, per-IP limits and the lockout use
  the client address from `X-Forwarded-For`, believed only from those proxies.
- Every 429 now carries `Retry-After`, `/v1/*` answers carry
  `Cache-Control: no-store`, and all answers carry `X-Content-Type-Options:
  nosniff` and `Referrer-Policy: no-referrer`.
- `deploy/gateway`: LocalM and Caddy as an internet gateway in front of Ollama
  on another machine of the LAN, and `gateway.sh` to deploy it from your own
  machine over SSH (`init`, `up`, `check`, `key add/list/revoke`, `harden`).
  Only `GET`/`POST` to `/v1/*` and the health routes are forwarded, the
  containers are read-only and unprivileged, and `harden` sets up ufw, pins
  LocalM's egress to the model machine and hardens SSH.
- Optional Prometheus metrics on a separate listener (`METRICS_ADDR`, off by
  default): requests by route and status, latency, upstream outcomes per
  connection, failovers, slots, queue and paused connections. No keys, models,
  prompts or addresses in labels.
- `deploy/server`: a GPU server in one Compose file (Ollama, LocalM, Caddy with
  automatic HTTPS), an NVIDIA GPU overlay, and an `observability` profile with
  Prometheus and a provisioned Grafana dashboard.
- `ARCHITECTURE.md`: the parts, where each runs (laptop, GPU server, several
  model servers, replicas), how to scale, and which supporting services were
  added or left out and why.
- A 30-minute hands-on tutorial (`docs/tutorial/README.md`) with a pretend model,
  `examples/fake-llm`, so no GPU is needed.
- `scripts/e2e.sh` (`make e2e`), run in CI: failover, limits, tools, streaming
  and metrics against two pretend models.
- `docs/development.md` with recipes, `CLAUDE.md` and Copilot instructions
  pointing at `AGENTS.md`, and a test that keeps `.env.example` complete.
- `Makefile` with the CI checks (`make check`, `make compose-check`,
  `make docker`, `make run`).
- `examples/` with curl and standard-library Python clients, checked in CI.
- Dependabot for Go modules, GitHub Actions, the Dockerfile and Compose images.
- `.gitattributes`, a project-structure section in the README, and branch
  rules in CONTRIBUTING.md.
- Failover: a connection that can't be reached or answers 429/5xx before
  anything was relayed is skipped for the next eligible one (`FAILOVER`).
- Failing connections are paused, from `FAILURE_PAUSE` doubling to
  `FAILURE_PAUSE_MAX`, and tried after every other candidate.
- A bounded queue for busy slots (`MAX_QUEUED_LLM`, `QUEUE_TIMEOUT`).
- `/v1/capabilities` reports the current load and connection pauses.
- Serving a laptop's models (`scripts/serve.sh`, docs/laptop.md): native Ollama
  for the GPU, LocalM in front through Docker Compose (host networking on
  Linux), an optional Cloudflare tunnel, and limits sized for agents.
- A two-setting setup: `API_KEYS` and `ALLOWED_MODELS` are all a working
  gateway needs; every other setting is optional (docs/configuration.md).
- Optional strict YAML configuration for multiple named connections with
  explicit local/remote trust, model subsets, capability profiles, and priority
  routing.
- OpenAI-compatible `/v1/responses`, `/v1/embeddings`, and authenticated
  `/v1/capabilities` endpoints.
- Lazy, cached provider/model discovery and sanitized capability reporting.
- Capability-aware validation for streaming, tools, structured output, and
  reasoning fields, plus normalized upstream errors.
- Shared engineering standards and coding-agent guidance.
- Tag-driven GitHub release automation.
- A mise toolchain pin matching CI and the production builder.
- Secret-history scanning, dependency integrity checks, Compose validation,
  container smoke tests, and CI-gated image publication.

### Changed

- Added a documented package-naming contract for the Go module, executable package, and container image.
- Aligned container, Compose, documentation, dependency-update, and ownership
  metadata with the usmhic open-source ecosystem.
- Removed client IPs and raw relay errors from request logs and connection counts
  from public readiness responses.
- Hardened the container/Compose defaults, ignored local key and data files, and
  expanded the safe environment template and contribution guidance.
