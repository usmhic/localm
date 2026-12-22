# Scaling and hosting

How LocalM grows from a laptop to several GPU servers, where each part should
run, what it roughly costs, and which supporting services are worth adding.
[ARCHITECTURE.md](../ARCHITECTURE.md) has the parts and the decisions behind them;
[internals](architecture.md) has the code.

Pick the smallest stage that fits. Moving up a stage keeps the same image, the
same settings and the same client URL.

## Stages: where each part runs

### Stage 0: one laptop or workstation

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
[docs/laptop.md](laptop.md).

### Stage 1: one GPU server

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
to the same number. **Cost:** one GPU machine, rented or owned (see [rough costs](#rough-monthly-costs)). **Recipe:** [`deploy/server`](../deploy/server/compose.yml)
and [docs/deployment.md](deployment.md#a-gpu-server).

A useful variant: keep the GPU at home or in the office (stage 0) and give it a
fixed public name with a named Cloudflare tunnel (`CLOUDFLARE_TUNNEL_TOKEN`).
No server rental, no open ports.

### Stage 1b: an internet gateway in front of a GPU at home or in the office

```mermaid
flowchart LR
  Client -->|HTTPS :443| CA[Caddy] --> LM[LocalM<br/>small always-on server] -->|LAN only| OL[Ollama<br/>the GPU machine]
```

| Part | Runs on | Why |
| --- | --- | --- |
| Ollama | The machine with the GPU, listening on the LAN only | Keeps the expensive hardware you already own; its port is never forwarded |
| LocalM + Caddy | A small always-on machine on the same LAN (`deploy/gateway`) | Only Caddy is published; LocalM may reach nothing but Ollama's port after `gateway.sh harden` |

**Good for:** your own GPU, reachable from anywhere with a fixed domain, without
renting a GPU. `gateway.sh` deploys over SSH, manages hashed keys and hardens
the host (firewall, pinned egress, fail2ban, key-only SSH). **Recipe:**
[docs/deployment.md](deployment.md#an-internet-gateway).

### Stage 2: several model servers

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

### Stage 3: high availability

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

## Where each kind of service is hosted

| Component | Recommended kind of host | Examples | Why |
| --- | --- | --- | --- |
| Model server (Ollama, vLLM) | A machine with a GPU: your own, or rented by the hour | Your workstation; RunPod, Vast.ai, Lambda | The GPU is the cost and the bottleneck; everything else is small |
| LocalM | Next to the model server, or a small CPU VM | The GPU box itself; Hetzner, OVHcloud, DigitalOcean | Needs little CPU and memory; keep it on the same private network as the models |
| HTTPS edge | Caddy on the LocalM host, or a tunnel | Caddy (`deploy/server`, `deploy/gateway`); Cloudflare Tunnel | Automatic certificates, no open model ports |
| Metrics and dashboards | The LocalM host, or any small VM | Prometheus + Grafana (`--profile observability`); Grafana Cloud | Optional; reached over SSH, never published |

**Data protection.** LocalM stores no prompts or answers, and local connections
keep them on your own hardware. Sending them to a hosted model is opt-in twice
(`allow_remote` and `trust: remote`). If you serve people in Morocco or the EU,
data-protection law (Morocco's law 09-08, supervised by the CNDP; the GDPR for
people in the EU) may apply to the prompts you process and to where your rented
GPUs are; choosing local models or providers in a suitable region helps. This is
not legal advice.

## Rough monthly costs

Estimates only, for a machine running all month (about 730 hours), from public
price lists read in December 2026. Prices change often and vary by region and
commitment: check your provider's current prices before you decide.

| Stage | What you pay for | Rough range per month |
| --- | --- | --- |
| 0: laptop | Nothing extra (electricity); Cloudflare quick or named tunnel | $0 |
| 1b: internet gateway | A small VPS or a mini PC for LocalM and Caddy, plus a domain | about $4 to $25 for a 4 GB VPS |
| 1: one GPU server, consumer GPU (24 GB, e.g. RTX 4090) | GPU rental on a marketplace or AI cloud | about $220 to $660 |
| 1: one GPU server, data-centre GPU (48 GB, e.g. L40S) | GPU rental | about $650 to $1,400 |
| 2: several model servers | One of the above per server; an 80 GB GPU (A100 or H100) is about $500 to $5,000 each depending on model and provider | add per server |
| 3: high availability | One more small VPS per LocalM replica, plus a load balancer if your provider charges for one | about $5 to $50 on top |

Hourly GPU prices behind these ranges: RTX 4090 about $0.30 to $0.90, L40S about
$0.90 to $1.90, A100 80 GB about $0.70 to $3.50, H100 about $2 to $7 on AI clouds
and more on the largest clouds
([Neurohive, November 2026](https://neurohive.io/en/guides/cloud-gpu-pricing/)).
4 GB VPS prices: about $4 to $24, typically $14
([Hackceleration, 2026](https://hackceleration.com/labs/pricing-index/vps-hosting-pricing)).
Renting by the hour and stopping the GPU when idle can cost far less than these
always-on figures.

## How it scales, in order

The model server is nearly always the bottleneck; LocalM is a Go binary that
streams bytes and uses a few megabytes of memory. Turn these knobs in order:

1. **Parallelism in the model server.** `OLLAMA_NUM_PARALLEL` for Ollama, or
   vLLM's batching. This is where throughput comes from.
2. **Match LocalM to it.** `MAX_CONCURRENT_LLM` equal to what the model server
   runs at once, so LocalM refuses extra work quickly rather than piling it up.
3. **Absorb bursts.** `MAX_QUEUED_LLM` lets a few requests wait (up to
   `QUEUE_TIMEOUT`) for a slot instead of an instant `429`.
4. **More model servers.** Add connections (stage 2). Priorities decide who
   answers first; failover covers outages and overload.
5. **More LocalM replicas.** Only for availability or very high request rates
   (stage 3).

A rule of thumb for capacity: requests per second ≈ total parallel slots ÷
average seconds per answer. Eight slots with answers that take four seconds
serve about two requests a second, whatever the number of LocalM replicas.

## Supporting services considered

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
| Kubernetes manifests or a Helm chart | Compose covers stages 0 to 2; for stage 3 the container is plain (one port, env config, `/healthz`, `/readyz`, non-root, read-only) and drops into any orchestrator. | When someone runs it on Kubernetes and contributes the manifests they use. |
