# Development guide

Everything you need to change LocalM with confidence: the loop, how to debug,
and step-by-step recipes for the common kinds of change. New here? Do the
[tutorial](tutorial/README.md) first; about an hour, and it shows every mechanism
running.

## The loop

```bash
mise install            # the Go version pinned in mise.toml
make check              # gofmt check, go vet, go test -race, go build
make e2e                # scripts/e2e.sh: LocalM in front of two pretend models
make compose-check      # Compose files, scripts and examples
make docker             # the production image, as localm:local
make shellcheck         # lint the shell scripts (needs shellcheck)
make vulncheck          # govulncheck: known vulnerabilities in code LocalM calls
```

CI runs the same commands (`.github/workflows/ci.yml`). If `make check` and
`make e2e` pass locally, CI almost always does too.

Run LocalM against the pretend model while you work:

```bash
python3 examples/fake-llm/fake_llm.py &                 # the parrot, on 127.0.0.1:11500
API_KEYS=dev-key ALLOWED_MODELS=parrot LLM_PROVIDER=custom \
UPSTREAM_BASE_URL=http://127.0.0.1:11500/v1 LISTEN_ADDR=127.0.0.1:8080 \
METRICS_ADDR=127.0.0.1:9464 go run .
```

`FAKE_LLM_DELAY=3` makes it slow (to test slots and the queue) and
`FAKE_LLM_STATUS=503` makes it fail (to test failover).

## Tests

All tests are in the root package, next to the code (`*_test.go`). They use
`httptest.Server` as the upstream, so they need no network and no model.

| File | Covers |
| --- | --- |
| `main_test.go` | Auth, limits, validation, streaming, docs routes |
| `features_test.go` | Named connections, capability routing, config examples |
| `failover_test.go` | Failover, pauses, queueing |
| `provider_test.go` | Provider presets and URL handling |
| `metrics_test.go` | Metric names, labels, histogram, no secrets in the output |
| `env_template_test.go` | Every setting the code or Compose reads is in `.env.example` |

Run one test with `go test -run TestFailover -v ./...`. Add a test for every
behaviour change; for a bug, write the failing test first.

## Debugging

- **Logs.** One JSON line per request on stderr: method, path, status, duration.
  Upstream problems log `upstream_response_error` with the connection name.
- **`/v1/capabilities`** (with a key) shows each connection's health, models,
  capabilities, pause, and the current load.
- **`/metrics`** (with `METRICS_ADDR`) shows counts by route and status,
  upstream outcomes and failovers.
- **Swagger UI** at `/docs/` lets you send requests from a browser.

## Recipes

### Add a setting

1. Read it in `loadConfig` (`config.go`) with `getEnv`, `getEnvInt`,
   `getEnvBool` or `getEnvDuration`, with a safe default. Validate it in
   `validateCommonConfig` if a bad value could hurt.
2. Add an empty, commented entry to the right group in `.env.example`
   (`env_template_test.go` fails until you do).
3. Add a row to `docs/configuration.md`.
4. Test the default and one non-default value.

### Add a provider preset

1. Add the name, default URL and capability profile in `provider.go` and
   `capabilities.go` (look at how `lmstudio` is done).
2. Document it in `docs/providers.md` and the README's provider table.
3. Add a case to `provider_test.go`.

Prefer a preset to an adapter: if the runtime speaks the OpenAI API, a preset
is all it needs.

### Add a metric

1. Add the counter or gauge to `metrics.go` and write it in `writeMetrics`
   with `# HELP` and `# TYPE` lines. Labels must come from a fixed set or
   operator configuration; never keys, models, client addresses or URLs.
2. Record it where it happens (usually `forward` or `inference` in `main.go`).
3. Assert the exact output line in `metrics_test.go`.
4. Add it to the table in `ARCHITECTURE.md` and, if useful, a panel to
   `deploy/observability/grafana/dashboards/localm-overview.json`.

### Change the public API

1. Keep OpenAI-compatible fields and unknown extensions passing through.
2. Update the embedded OpenAPI document in `docs.go`.
3. Update the README's API table and the docs that mention the route.
4. Add tests for success, validation errors and streaming if it streams.

### Change a deployment file

Run `make compose-check` and, for `deploy/server`, also
`docker compose --env-file .env -f deploy/server/compose.yml --profile observability config --quiet`.
Check that every image tag you reference exists on its registry.

## Screenshots

The README pictures in `docs/images/` are taken by CI from a real LocalM in front
of pretend models. To refresh them, push a commit whose message contains
`[screenshots]` to your branch: `.github/workflows/screenshots.yml` takes them
and commits any that changed back to the branch. Pull before your next push.
[scripts/screenshots/README.md](../scripts/screenshots/README.md) has the details.

## Releases

Changes reach `main` through pull requests. To release, a maintainer moves the
CHANGELOG's Unreleased section under the new version in a pull request, then
tags `main` as `vX.Y.Z`. The tag publishes the `X.Y.Z`, `X.Y` and `latest` images and creates
a GitHub release with notes grouped by the labels in `.github/release.yml`.
