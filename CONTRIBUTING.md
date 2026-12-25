# Contributing to LocalM

Thank you for helping make local inference easier and safer. LocalM is a small
gateway, so focused changes and explicit compatibility behavior are more useful
than broad frameworks or abstractions.

Repository-wide conventions live in [STANDARDS.md](STANDARDS.md). Coding agents
must also follow [AGENTS.md](AGENTS.md) (Claude Code loads it through
[CLAUDE.md](CLAUDE.md)).

New to the code? The [tutorial](docs/tutorial/README.md) runs LocalM in front of a
pretend model in about an hour, and the [development guide](docs/development.md)
has step-by-step recipes for adding a setting, a provider preset, a metric or
an API field.
[Using AI tools](#using-ai-tools) covers changes written with AI assistants.

## Before starting

- Search existing issues and pull requests.
- Open an issue or discussion before large changes, new dependencies, provider
  adapters, or changes to the gateway boundary.
- Keep pull requests focused. Separate unrelated formatting or cleanup.
- Preserve existing environment variables and compatible request/response
  fields unless a documented security issue requires a breaking change.
- Never use production data to reproduce a bug.

## Development setup

Use the Go version pinned in `mise.toml` when possible:

```bash
mise install
go mod download
cp .env.example .env
```

Set a new local-only value in `API_KEYS`. The copied `.env` is ignored. The
default provider is Ollama at `http://127.0.0.1:11434/v1`; an inference runtime
is not needed for unit tests.

To exercise named connections, copy `localm.example.yaml` to the ignored
`localm.yaml`. Reference upstream credentials through `api_key_env`; never put
their values in YAML.

Run the server from source:

```bash
go run .
```

Or use the current checkout in Compose:

```bash
docker compose up --build
```

## Branches

`main` is the only long-lived branch: the default, always green. Branch from
`main` as `feat/<slug>`, `fix/<slug>`, `docs/<slug>` or `chore/<slug>`, and open
the pull request into `main`; merged branches are deleted. Maintainers release
by tagging `main` as `vX.Y.Z`.

## Required checks

`make check` runs the Go checks below, `make e2e` the end-to-end check against
two pretend models, and `make compose-check` the Compose, script and example
checks. By hand, the checks CI runs are:

```bash
gofmt -w *.go
go mod tidy
go mod verify
go test -race ./...
go vet ./...
go build ./...
docker compose --no-interpolate config --quiet
docker build -t localm:test .
```

After `go mod tidy`, inspect `go.mod` and `go.sum`; unrelated dependency changes
should not be included. If Gitleaks is installed, scan both history and the
working tree:

```bash
gitleaks git --redact .
gitleaks dir --redact .
```

Use `--redact` so a finding is not copied into terminal logs or CI output.

## Testing expectations

Every behavior change needs a focused test. Depending on the change, cover:

- legacy environment-variable compatibility;
- strict connection configuration and remote trust policy;
- model and capability selection;
- authentication, allowlists, limits, and concurrency;
- synchronous and streaming cancellation/error paths;
- tool, structured-output, reasoning, and multimodal field preservation;
- Responses and embeddings request pass-through;
- output/log redaction and normalized upstream errors.

Provider changes should prefer a preset over an adapter when the runtime already
has an OpenAI-compatible API. Do not add provider SDKs for compatible HTTP
servers.

## Documentation and compatibility

Update all affected public surfaces in the same pull request:

- embedded OpenAPI in `docs.go`;
- `.env.example` and `docs/configuration.md` for environment changes;
- `localm.example.yaml` for connection schema changes;
- architecture, security, provider, or deployment guidance as applicable;
- tests demonstrating preserved legacy behavior.

The default single-Ollama setup must remain minimal.

## Security and privacy

Do not commit, paste into issues, or include in test fixtures:

- real or revoked API keys, tokens, cookies, or authorization headers;
- `.env`, private connection files, certificates, or private keys;
- prompts, responses, embeddings, tool arguments, or customer data;
- internal hostnames, routable private infrastructure URLs, or private email
  addresses;
- unsanitized logs, traces, screenshots, packet captures, or crash dumps.

Use obvious placeholders such as `example.com`, documentation IP ranges, and
values explicitly labeled as non-secret test data. A secret remains compromised
after deletion from the latest commit because Git retains history: rotate it
first, then follow the private process in [SECURITY.md](SECURITY.md).

## Using AI tools

AI coding assistants are welcome here, and [AGENTS.md](AGENTS.md) (loaded by
Claude Code through [CLAUDE.md](CLAUDE.md)) tells them how this repository works.

- You are responsible for what you submit: read it, understand it, and run the
  checks yourself.
- Say in the pull request if an AI tool wrote a substantial part of the change.
- Never paste secrets, private prompts, customer data or `.env` contents into an
  AI tool.

## Pull requests

A reviewable pull request includes:

- the problem and smallest useful solution;
- tests and exact commands run;
- compatibility and security impact;
- documentation/OpenAPI changes;
- any check that could not run locally and why;
- no new dependency unless its value outweighs maintenance and supply-chain
  cost.

Use short imperative commit subjects, preferably in Conventional Commit style,
such as `feat: add capability-aware routing` or `docs: explain failover`.
All contributions must follow the [Code of Conduct](CODE_OF_CONDUCT.md).

Before your first pull request is merged, you accept the short [contributor agreement](CLA.md) by
ticking its box. You keep your copyright; the agreement lets the project be offered under the
[AGPL and a commercial licence](LICENSING.md).
