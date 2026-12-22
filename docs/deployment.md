# Deployment

## Docker Compose

```bash
cp .env.example .env
docker compose up -d
curl http://localhost:8080/healthz
```

Compose pulls `ghcr.io/usmhic/localm:latest` when it is missing. Set
`LOCALM_IMAGE_TAG=main` in `.env` to use the newest merged code, or run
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

## A GPU server

[`deploy/server/compose.yml`](../deploy/server/compose.yml) is stage 1 from
[the scaling guide](scaling.md#stage-1-one-gpu-server): Ollama, LocalM and
Caddy on one machine, with Prometheus and Grafana as an optional profile.

| Service | Image | Reachable from | Purpose |
| --- | --- | --- | --- |
| `ollama` | `ollama/ollama` | `localm` only | Runs the models; models persist in the `ollama-models` volume |
| `localm` | `ghcr.io/usmhic/localm` | `caddy`, `prometheus` | Keys, limits, routing; metrics on `:9464` inside the stack; trusts Caddy's `X-Forwarded-For` (`TRUSTED_PROXIES`) so limits and the lockout see real clients |
| `caddy` | `caddy` | the internet, ports 80 and 443 | HTTPS for `LOCALM_DOMAIN`, with automatic certificates |
| `prometheus` | `prom/prometheus` | nothing outside the stack | Scrapes LocalM every 15 seconds, keeps 15 days |
| `grafana` | `grafana/grafana` | `127.0.0.1:3000` on the server | The provisioned "LocalM overview" dashboard |

1. Point a DNS record for your domain at the server, and open ports 80 and 443.
2. In the repository root, `cp .env.example .env` and set `API_KEYS`,
   `ALLOWED_MODELS` and `LOCALM_DOMAIN`. Match `MAX_CONCURRENT_LLM` to
   `OLLAMA_NUM_PARALLEL` (both default to 4).
3. Start it (drop `-f deploy/server/compose.gpu.yml` on a machine without an
   NVIDIA GPU, and `--profile observability` if you don't want dashboards):

   ```bash
   docker compose --env-file .env -f deploy/server/compose.yml \
     -f deploy/server/compose.gpu.yml --profile observability up -d
   ```

4. Pull the models you allowed, then check the gateway from anywhere:

   ```bash
   docker compose --env-file .env -f deploy/server/compose.yml exec ollama ollama pull qwen3:8b
   curl https://your.domain/healthz
   ```

5. For the dashboard, open an SSH tunnel (`ssh -L 3000:127.0.0.1:3000 your-server`)
   and visit <http://localhost:3000>. Sign in as `admin` with
   `GRAFANA_ADMIN_PASSWORD` (or `admin`, which Grafana asks you to change).

With the default `LOCALM_DOMAIN=localhost`, Caddy uses its own local certificate,
which is handy for a first try (`curl -k https://localhost/healthz`).

## An internet gateway

[`deploy/gateway`](../deploy/gateway/compose.yml) puts LocalM on one machine (a
small always-on server) in front of Ollama on another machine of the same
network (the one with the GPU). Only Caddy is published; LocalM is reachable
from Caddy alone and may reach only the model machine.

Before you start:

- On the model machine, let Ollama listen on the network
  (`OLLAMA_HOST=0.0.0.0:11434`) and allow port 11434 **only from your LAN** in
  its firewall. Never forward 11434 on your router: Ollama has no keys.
- Point your domain at your public address and forward 443 (and 80) to the
  gateway server, which needs Docker and SSH access with a key.

[`deploy/gateway/gateway.sh`](../deploy/gateway/gateway.sh) does the rest. Run
it on the server from a checkout, or from your own machine with
`--host user@server`: it then copies this checkout over SSH and runs the same
command there, so the server needs neither git nor registry access.

```bash
G="deploy/gateway/gateway.sh --host me@192.168.1.10"
$G init --domain llm.example.com --ollama http://192.168.1.20:11434   # prints the first key once
$G up                                     # build this checkout, start, show health
$G check lm_...                           # refusal without a key, models, one reply
$G harden --lan 192.168.1.0/24            # once; asks for your sudo password
$G key add phone                          # another client key, printed once
$G key revoke phone
$G status ; $G logs localm ; $G down
```

`init` asks Ollama for its models unless you pass `--models`, and stores the key
only as a digest in `API_KEY_HASHES` ([hashed keys](configuration.md#hashed-keys)).
Run `up` again after pulling changes to redeploy.

The limits `init` writes suit an agent as the main client: 120 requests a minute
per key and per address, 2 at once with up to 16 waiting for 2 minutes. An agent
fans out: a web-grounded answer can take a query-planning call, a ranking call
and an embedding request at the same moment, so a queue avoids needless 429s.
For embeddings that stay local, pull a 384- or 768-dimension embedding model
(`ollama pull all-minilm`) and add it to `ALLOWED_MODELS`; embeddings share the
`MAX_CONCURRENT_LLM` slots with chat. Edit `.env` and run `up` to change any of it.

What the stack does:

- Caddy is the only published service. It gets the certificate, forwards only
  `GET`, `POST` and `OPTIONS` to `/v1/*`, `/healthz` and `/readyz`, answers 404
  to everything else (so Ollama's `/api/*` is never reachable), caps bodies at
  8 MB and sets HSTS and other security headers.
- LocalM sits on an internal network with Caddy and on a second network whose
  only way out (after `harden`) is the Ollama port. It trusts Caddy's
  `X-Forwarded-For` (`TRUSTED_PROXIES`), so per-IP limits and the failed-auth
  lockout apply to each real client.
- Both containers are read-only, drop every capability, cannot gain privileges,
  and have memory and process limits.
- `harden` (sudo, Ubuntu or Debian) denies all incoming traffic except 80/443
  and SSH from your LAN, pins LocalM's egress to Ollama, enables fail2ban for
  SSH, key-only SSH for one user, automatic security updates, and kernel network
  hardening. Keep an SSH session open until a new one works.

Without the script: `cp .env.example .env`, set a key, `ALLOWED_MODELS`,
`LOCALM_DOMAIN` and `OLLAMA_BASE_URL`, then
`docker compose --env-file .env -f deploy/gateway/compose.yml up -d --build`
and `sudo LAN=… OLLAMA_IP=… SSH_USER=$USER bash deploy/gateway/harden.sh`.

## Container images

There is one image, `ghcr.io/usmhic/localm`, built from the root `Dockerfile`.
`.github/workflows/docker.yml` publishes it after a merge to `main` or a
release tag; pull requests build and smoke-test it in CI and publish
nothing. Release images are multi-architecture (`linux/amd64`, `linux/arm64`).

| Tag | Published from | Use it for |
| --- | --- | --- |
| `X.Y.Z`, `X.Y` | a `vX.Y.Z` tag on `main` | Pinning a release (recommended) |
| `latest` | the newest `vX.Y.Z` tag | Following releases |
| `main` | every merge to `main` (`linux/amd64`) | The newest merged code |
| `sha-<commit>` | every published build (7-character commit) | Pinning an exact build |

```bash
docker pull ghcr.io/usmhic/localm:latest
```

These names and tags follow the scheme shared by every usmhic repository.
Earlier builds were also tagged `dev`, `prod`, `prod-<sha>`, `dev-<sha>` and
`latest-<sha>`. Those tags stay in the registry but are no longer updated: move
to `latest`, a release tag or `sha-<commit>`. Until the first release tag
exists, `latest` is the image built from `main` on 22 December 2026.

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
