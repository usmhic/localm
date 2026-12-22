# Deployment

## Docker Compose

```bash
cp .env.example .env
docker compose up -d
curl http://localhost:8080/healthz
```

Compose pulls `ghcr.io/usmhic/localm:latest` when it is missing. Set
`LOCALM_IMAGE_TAG=dev` in `.env` to use the development image, or run
`docker compose up --build` to build the current checkout. Compose binds port
`8080` to `127.0.0.1` by default; `LOCALM_BIND_ADDRESS` and `LOCALM_PORT` can
change that mapping explicitly. Put an HTTPS reverse proxy or secure tunnel in
front of the gateway before remote access. The GHCR package must be public;
otherwise run `docker login ghcr.io` before starting Compose.

The bundled Compose path remains the minimal single-Ollama setup. For named
connections, mount a read-only file and point `LOCALM_CONFIG` at its container
path in a Compose override:

```yaml
services:
  bridge:
    environment:
      LOCALM_CONFIG: /etc/localm/config.yaml
    volumes:
      - ./localm.yaml:/etc/localm/config.yaml:ro
```

Keep upstream keys in deployment secrets/environment variables referenced by
`api_key_env`; do not put them in the mounted YAML file.

## A laptop or workstation

To serve the models on the machine with the GPU, run Ollama natively and
`scripts/serve.sh up` (optionally `--tunnel`): see [Serve from a laptop](laptop.md).

## Container images

There is one image, `ghcr.io/usmhic/localm`, built from the root `Dockerfile` for
`linux/amd64` and `linux/arm64`. CI publishes it only after the checks pass; pull
requests build and smoke-test it but never publish.

| Tag | Published from | Use it for |
| --- | --- | --- |
| `latest` | every push to `main` | The current release line |
| `dev` | every push to `dev` | Trying unreleased changes |
| `X.Y.Z`, `X.Y` | a `vX.Y.Z` tag on `main` | Pinning a release |
| `sha-<commit>` | every published build (7-character commit) | Pinning an exact build |

```bash
docker pull ghcr.io/usmhic/localm:latest
docker pull ghcr.io/usmhic/localm:dev
```

Earlier builds were also tagged `prod`, `prod-<sha>`, `dev-<sha>` and `latest-<sha>`.
Those tags stay in the registry but are no longer updated: move to `latest`, a
release tag or `sha-<commit>`.

Every published image carries OCI labels (title, description, source, license,
revision), BuildKit provenance and an SBOM. The build is multi-stage: Go
cross-compiles a static binary on the runner's own platform (no emulation), and
the runtime stage is `gcr.io/distroless/static-debian12:nonroot` with only that
binary, running as a non-root user. Builds reuse a GitHub Actions layer cache, so
a change to docs or workflows does not recompile anything.

The publish job uses the repository `GITHUB_TOKEN` with `packages: write`. If the
package already exists with granular access controls, open the package's GitHub
settings and grant the `usmhic/localm` repository write access under Manage
Actions access.

## Dokploy

For a source deployment, create a Dokploy Application:

| Setting | Value |
| --- | --- |
| Build type | `Dockerfile` |
| Dockerfile path | `Dockerfile` |
| Docker context path | `.` |
| Docker build stage | empty (final `runtime` stage) |
| Domain path | `/` |
| Container port | `8080` |

Set at least:

```dotenv
API_KEYS=
UPSTREAM_BASE_URL=http://a-host-reachable-from-the-container:11434/v1
ALLOWED_MODELS=qwen3:8b
```

The upstream address must be reachable from inside the deployed container;
`127.0.0.1` points back to `localm`. Configure `/healthz` as the process health
check and `/readyz` when deployment health should depend on model readiness.

For a prebuilt-image deployment, use `ghcr.io/usmhic/localm:latest` (or a release tag) and the same
container port and environment configuration.

## Production checklist

- Terminate TLS at a trusted reverse proxy.
- Generate unique, high-entropy client keys and store them as secrets.
- Keep the raw inference server on a private network.
- Keep `allow_remote` disabled unless off-network routing is intentional, and
  review every `trust: remote` connection.
- Use a narrow model allowlist.
- Set CPU, memory, and replica limits in the orchestrator.
- Send logs to a protected sink; prompts and responses are not logged.
- Keep bounded log rotation enabled and avoid adding client IPs or raw transport
  errors to application logs.
- Monitor `/healthz`, `/readyz`, sanitized `/v1/capabilities`, latency, HTTP
  429s, and upstream failures.
- Pin a release tag (`X.Y.Z`) or an immutable `sha-<commit>` image when reproducibility matters.
