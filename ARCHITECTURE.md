# Architecture

LocalM is a small, stateless gateway: it gives clients one OpenAI-compatible URL
and one kind of key, and puts authentication, limits, routing and failover in
front of model servers (Ollama, vLLM, LM Studio, llama.cpp, LocalAI or a
compatible cloud API). It never runs models, stores conversations or executes
tools; those stay with the model servers and the clients.

This page is the system view: the parts, where each one runs, how the whole
scales from a laptop to several GPU servers, and which supporting services are
worth adding. [docs/architecture.md](docs/architecture.md) covers the inside of
the binary (request flow, routing rules, code boundaries), and the
[tutorial](docs/tutorial.md) lets you watch each mechanism work.

## The parts

```mermaid
flowchart LR
  subgraph Clients
    A[Agents and apps<br/>OpenAI SDKs, curl]
  end
  subgraph Edge["Edge (TLS, public address)"]
    T[Cloudflare tunnel<br/>or Caddy]
  end
  subgraph Gateway
    L1[LocalM]
    L2[LocalM replica]
  end
  subgraph Models["Model servers"]
    O[Ollama<br/>GPU box]
    V[vLLM<br/>bigger GPU]
    C[Compatible cloud API<br/>trust: remote, opt-in]
  end
  subgraph Observe["Observability (optional)"]
    P[Prometheus] --> G[Grafana]
  end
  A -->|HTTPS + LocalM key| T --> L1 & L2
  L1 & L2 -->|OpenAI-compatible HTTP| O & V
  L1 & L2 -.->|only if allowed| C
  P -.->|scrapes METRICS_ADDR| L1 & L2
```

| Part | What it does | State it keeps | Required |
| --- | --- | --- | --- |
| LocalM | Keys, model allowlist, limits, queue, capability checks, routing, failover, metrics | Only in memory: rate windows, slots, connection pauses, a 30-second discovery cache | Yes |
| Model server | Loads models and generates tokens on the GPU | Model files (large) | Yes |
| Edge | TLS and a public address: a Cloudflare tunnel (laptop) or Caddy (server) | Certificates | When clients are on another machine |
| Prometheus + Grafana | Request rates, latency, slot use, failovers, paused connections | Metrics history | No |

LocalM itself has no database, no queue broker and no disk state, so any
replica can serve any request and a restart loses nothing that matters.

## Where each part runs

Pick the smallest tier that fits; moving up a tier keeps the same image, the
same settings and the same client URL.

### Tier 0: one laptop or workstation

```mermaid
flowchart LR
  Client -->|HTTPS| CF[Cloudflare tunnel<br/>optional] --> LM[LocalM<br/>Docker, 127.0.0.1:8080] --> OL[Ollama<br/>native, gets the GPU]
```

| Part | Runs on | Why |
| --- | --- | --- |
| Ollama | The laptop, installed natively | Native installs get the GPU on macOS (Metal) and Windows; containers don't on macOS |
| LocalM | The same laptop, in Docker (`scripts/serve.sh up`) | Bound to `127.0.0.1`; nothing is exposed by accident |
| Tunnel | Cloudflare's network (`scripts/serve.sh up --tunnel`) | A public HTTPS address with no open ports or router setup |

**Good for:** one person, a few agents, trying models. **Capacity:** whatever the
one GPU can run at once (`OLLAMA_NUM_PARALLEL`). **Cost:** the machine you
already have; Cloudflare's quick tunnels need no account. **Recipe:**
[docs/laptop.md](docs/laptop.md).

### Tier 1: one GPU server

```mermaid
flowchart LR
  Client -->|HTTPS :443| CA[Caddy<br/>automatic certificates] --> LM[LocalM] --> OL[Ollama<br/>container + GPU]
  PR[Prometheus] -.-> LM
  GR[Grafana<br/>127.0.0.1:3000] -.-> PR
```

| Part | Runs on | Why |
| --- | --- | --- |
| Ollama | The GPU server, in a container with the GPU (`compose.gpu.yml`) | On Linux the NVIDIA Container Toolkit gives containers the GPU; models live in a named volume |
| LocalM | The same server, same Compose project | One hop to the model on a private Docker network; Ollama is never published |
| Caddy | The same server, ports 80 and 443 | Gets and renews a certificate for `LOCALM_DOMAIN` by itself, and streams tokens without buffering |
| Prometheus, Grafana | The same server, profile `observability` | Prometheus sits on an internal network; Grafana is published on `127.0.0.1` only (reach it over SSH) |

**Good for:** a team or a product's backend. **Capacity:** raise
`OLLAMA_NUM_PARALLEL` as far as GPU memory allows and set `MAX_CONCURRENT_LLM`
to the same number. **Cost:** one GPU machine, rented or owned; GPU rental is
billed by the hour, so compare current prices across providers for the GPU
memory your models need. **Recipe:** [`deploy/server`](deploy/server/compose.yml)
and [docs/deployment.md](docs/deployment.md#a-gpu-server).

A useful variant: keep the GPU at home or in the office (tier 0) and give it a
fixed public name with a named Cloudflare tunnel (`CLOUDFLARE_TUNNEL_TOKEN`).
No server rental, no open ports.

### Tier 2: several model servers

```mermaid
flowchart LR
  Client --> CA[Caddy] --> LM[LocalM]
  LM -->|priority 100| G1[GPU 1<br/>vLLM: big model]
  LM -->|priority 90| G2[GPU 2<br/>Ollama: same model]
  LM -->|priority 10, trust: remote| CL[Cloud API<br/>last resort, opt-in]
```

LocalM does the spreading: describe each model server as a named connection in
a `LOCALM_CONFIG` file, with a priority and the models it serves. LocalM sends
each request to the highest-priority healthy connection that has the model and
the features asked for, fails over before the first byte when one is down or
busy (`429`/`5xx`), and pauses a failing one so others answer at once.

| Part | Runs on | Why |
| --- | --- | --- |
| vLLM | GPU servers with the most memory | Continuous batching serves many requests at once on one GPU; best throughput per GPU for popular models |
| Ollama | Smaller GPUs, laptops, edge boxes | Easiest to run and switch models; fine for lighter traffic |
| Cloud API | The provider's cloud | A fallback for bursts or outages; needs `allow_remote: true` and `trust: remote`, so it never happens by accident |
| LocalM | Next to the model servers, or on a small CPU machine in front of them | It needs little CPU and memory; put it where clients and model servers both reach it on a private network |

### Tier 3: high availability

```mermaid
flowchart LR
  Client --> LB[Load balancer<br/>Caddy, cloud LB or Kubernetes Service]
  LB --> L1[LocalM 1] & L2[LocalM 2]
  L1 & L2 --> G1[GPU servers] & G2[GPU servers]
```

Run two or more LocalM replicas behind any load balancer. They share nothing,
so no sticky sessions are needed; streams stay on the replica that started them.
Two things are per replica, and you size for them:

- **Rate limits** count per replica. With 3 replicas and
  `RATE_LIMIT_PER_KEY_RPM=60`, one key can make up to 180 requests a minute.
  Divide the limit by the replica count, or enforce a global limit at the edge
  (for example Cloudflare rate-limiting rules).
- **Concurrency** is per replica. Split the model servers' capacity:
  `MAX_CONCURRENT_LLM` on each replica times the replica count should not
  exceed what the model servers run in parallel, or requests just wait inside
  the model server instead of getting LocalM's fast `429`.

## How it scales, in order

The model server is nearly always the bottleneck; LocalM is a Go binary that
streams bytes and uses a few megabytes of memory. Turn these knobs in order:

1. **Parallelism in the model server.** `OLLAMA_NUM_PARALLEL` for Ollama, or
   vLLM's batching. This is where throughput comes from.
2. **Match LocalM to it.** `MAX_CONCURRENT_LLM` equal to what the model server
   runs at once, so LocalM refuses extra work quickly rather than piling it up.
3. **Absorb bursts.** `MAX_QUEUED_LLM` lets a few requests wait (up to
   `QUEUE_TIMEOUT`) for a slot instead of an instant `429`.
4. **More model servers.** Add connections (tier 2). Priorities decide who
   answers first; failover covers outages and overload.
5. **More LocalM replicas.** Only for availability or very high request rates
   (tier 3).

A rule of thumb for capacity: requests per second ≈ total parallel slots ÷
average seconds per answer. Eight slots with answers that take four seconds
serve about two requests a second, whatever the number of LocalM replicas.

## Observability

LocalM writes one JSON log line per request (method, route, status, duration)
and nothing about keys, prompts, answers, clients or upstream addresses.

With `METRICS_ADDR` set, a second listener serves Prometheus metrics. It is off
by default and never on the API port, so it can stay on a private address.

| Metric | Type | Use it for |
| --- | --- | --- |
| `localm_http_requests_total{route,code}` | counter | Traffic, error rate, `429` rate |
| `localm_http_request_duration_seconds{route}` | histogram | Latency percentiles, including streams |
| `localm_upstream_attempts_total{connection,outcome}` | counter | Which model server answers, and how often each fails |
| `localm_failovers_total` | counter | How often LocalM had to route around a failure |
| `localm_llm_slots_in_use`, `localm_llm_slots_max` | gauge | Saturation: time to add capacity |
| `localm_llm_queued`, `localm_llm_queue_max` | gauge | Bursts waiting for a slot |
| `localm_connection_paused{connection}` | gauge | Model servers currently routed around |

`deploy/server --profile observability` runs Prometheus and a provisioned
Grafana dashboard with all of these. Alerts worth setting:

```promql
# Saturated for 10 minutes: add model capacity.
sum(localm_llm_slots_in_use) / sum(localm_llm_slots_max) > 0.9
# A model server keeps failing.
max by (connection) (localm_connection_paused) == 1
# Clients are being turned away.
sum(rate(localm_http_requests_total{code="429"}[5m])) > 0
```

## Supporting services: what's in, what's out, and why

Each service below was weighed against one question: does LocalM's job get
better with it, enough to be worth running and securing another thing?

**Added (all optional, none changes the default setup):**

| Service | Where | Why it earns its place |
| --- | --- | --- |
| Caddy | `deploy/server` | TLS with automatic certificates and correct streaming, in 15 lines of config |
| Prometheus | `deploy/server`, profile `observability` | The standard for pull-based metrics; LocalM exposes its format with no dependency |
| Grafana | `deploy/server`, profile `observability` | A ready dashboard, so saturation and failovers are visible on day one |
| Cloudflare tunnel | `docker-compose.yml`, profile `tunnel` (already there) | A public HTTPS address for a laptop or home GPU without opening ports |

**Left out on purpose:**

| Service | Why not | When to reconsider |
| --- | --- | --- |
| RabbitMQ or another message broker | LocalM answers synchronously and streams; a client waits for its tokens, so there is nothing to hand to a broker. The in-process queue (`MAX_QUEUED_LLM`) already absorbs bursts, and a quick `429` lets agents go elsewhere. | If you add offline batch jobs (summarise 10,000 documents overnight), put the broker in the batch system and have its workers call LocalM like any client. |
| Redis (shared rate limits) | It would add a network hop and a failure point to every request, for a problem most setups solve by dividing limits per replica or limiting at the edge. | If you run many replicas and need exact global per-key quotas; it would be an optional `RATE_LIMIT_STORE` with in-memory as the default. |
| A database | LocalM keeps no history by design: not storing prompts is a security property. Keys come from the environment. | If you need per-user keys with usage accounting, put an admin service with a database beside LocalM rather than inside it. |
| OpenTelemetry tracing | One hop with no fan-out gains little from traces; logs and metrics show where time goes. | If LocalM becomes one step in a larger traced system. |
| Kubernetes manifests or a Helm chart | Compose covers tiers 0 to 2; for tier 3 the container is plain (one port, env config, `/healthz`, `/readyz`, non-root, read-only) and drops into any orchestrator. | When someone runs it on Kubernetes and contributes the manifests they use. |

## Decisions

- **Stateless and single-binary.** Easy to run, replicate and reason about.
  Everything that must survive a restart lives in configuration.
- **Fail over only before the first byte.** A client never receives half of
  one answer joined to half of another; once streaming starts, the answer is
  final.
- **Refuse what can't be honoured.** Tools, structured output, reasoning and
  images are checked against declared capabilities and refused clearly, never
  silently dropped.
- **Remote models are opt-in twice.** `allow_remote: true` and
  `trust: remote` on the connection, so local prompts never leave the network
  by a typo.
- **Metrics on their own listener.** The API port never reveals internals, and
  the metrics port can stay private.
- **Supporting services live beside LocalM, not inside it.** TLS, dashboards,
  brokers and accounting are separate, optional services, so the gateway stays
  small enough to audit.
