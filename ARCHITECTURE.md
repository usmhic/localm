# Architecture

LocalM is a small, stateless gateway: it gives clients one OpenAI-compatible URL
and one kind of key, and puts authentication, limits, routing and failover in
front of model servers (Ollama, vLLM, LM Studio, llama.cpp, LocalAI or a
compatible cloud API). It never runs models, stores conversations or executes
tools; those stay with the model servers and the clients.

This page is the system view: the parts, the stages from a laptop to several
GPU servers, observability, and the decisions behind them.
[docs/scaling.md](docs/scaling.md) covers hosting, costs and scaling in detail,
[docs/architecture.md](docs/architecture.md) the inside of the binary, and the
[tutorial](docs/tutorial/README.md) lets you watch each mechanism work.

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

## Stages at a glance

| Stage | Setup | Recipe |
| --- | --- | --- |
| 0: one laptop | Ollama native, LocalM in Docker, optional Cloudflare tunnel | [docs/laptop.md](docs/laptop.md) |
| 1: one GPU server | Ollama + LocalM + Caddy, optional Prometheus and Grafana | [`deploy/server`](deploy/server/compose.yml) |
| 1b: internet gateway | LocalM + Caddy on a small machine, Ollama on the GPU machine of the same LAN | [`deploy/gateway`](deploy/gateway/compose.yml) |
| 2: several model servers | Named connections with priorities and failover | [docs/configuration.md](docs/configuration.md#named-connections-file) |
| 3: high availability | Two or more LocalM replicas behind a load balancer | [docs/scaling.md](docs/scaling.md#stage-3-high-availability) |

[docs/scaling.md](docs/scaling.md) has a diagram and a hosting table for each
stage, rough monthly costs, the order in which to scale, and the supporting
services considered (added, left out, and when to reconsider).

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

## Supporting services

Added, all optional: Caddy (HTTPS), Prometheus and Grafana (profile
`observability`), and the Cloudflare tunnel (profile `tunnel`). Left out on
purpose: RabbitMQ or another broker, Redis, a database, tracing and Kubernetes
manifests. [docs/scaling.md](docs/scaling.md#supporting-services-considered)
gives the reason for each and when to reconsider.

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
