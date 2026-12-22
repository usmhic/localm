# LocalM in 30 minutes: a guided tour with a parrot

This tour teaches how LocalM works by poking at it. You need no GPU and no real
model: a tiny pretend model, **the parrot**, stands in for Ollama. It repeats
whatever you say, which makes it very easy to see what LocalM does around it.

Each level is a few commands, then **What just happened** and **Where in the
code**. By the end you will have watched every guardrail fire, broken a model
on purpose, and seen LocalM route around it.

You need: Go (the version in `mise.toml`), Python 3, `curl`, and this repository.
Use three terminals, all in the repository root. They are called **parrot**,
**gateway** and **you** below.

```text
 you (curl) ──► LocalM :8080 ──► parrot :11500
                   │
                   └── metrics :9464 (level 7)
```

## Level 0: wake the parrot

In the **parrot** terminal:

```bash
python3 examples/fake-llm/fake_llm.py
```

It prints `fake-llm:11500 serving parrot on http://127.0.0.1:11500/v1`. Leave it
running. It speaks the same OpenAI-compatible API as Ollama, LM Studio or vLLM,
so LocalM can't tell the difference.

## Level 1: meet the bouncer

In the **gateway** terminal, build LocalM and start it in front of the parrot:

```bash
go build -o localm .
API_KEYS=tutorial-key ALLOWED_MODELS=parrot \
LLM_PROVIDER=custom UPSTREAM_BASE_URL=http://127.0.0.1:11500/v1 \
LISTEN_ADDR=127.0.0.1:8080 ./localm
```

In the **you** terminal, keep the key in a variable (the examples read the same
one), then knock without a key and with it:

```bash
export LOCALM_API_KEY=tutorial-key
curl -i http://127.0.0.1:8080/v1/models
curl -s http://127.0.0.1:8080/v1/models -H "Authorization: Bearer $LOCALM_API_KEY"
```

The first answers `401` with `"code":"invalid_api_key"`. The second lists `parrot`.

**What just happened.** Every `/v1/...` route checks the `Authorization: Bearer`
header against `API_KEYS` before anything else. Keys are compared in constant
time, so nobody can guess a key by measuring how long a wrong one takes.
`/healthz`, `/readyz` and `/docs/` stay public, and they reveal nothing about
your setup. Open <http://127.0.0.1:8080/docs/> to see the whole API.

**Where in the code.** `authorizedAPIKey` and `constantTimeStringEqual` in
`main.go`.

## Level 2: talk to the parrot

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"parrot","messages":[{"role":"user","content":"Polly wants a gateway"}]}'
```

The answer contains `"content":"🦜 Polly wants a gateway"`. Now stream it, word by
word, with the Python example:

```bash
LOCALM_MODEL=parrot python3 examples/python/chat.py "one word at a time"
```

**What just happened.** LocalM read your request, checked the model, added a
`max_tokens` limit because you didn't send one (`DEFAULT_MAX_TOKENS`), and
forwarded the JSON untouched otherwise. With `"stream": true` it relays each
chunk the moment it arrives, so the first word reaches you before the last
one exists.

**Where in the code.** `inference` in `main.go` is the whole checklist a
request goes through, top to bottom. `relayProviderResponse` in `provider.go`
does the streaming.

## Level 3: the guest list

Ask for a model that isn't on `ALLOWED_MODELS`:

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"gpt-unicorn","messages":[{"role":"user","content":"hi"}]}'
```

You get `400` with `"code":"model_not_allowed"`, and the parrot's terminal shows
no request at all.

**What just happened.** `ALLOWED_MODELS` is the outer wall. A request for any
other model never leaves LocalM, so a client can't make your server load a
70-billion-parameter model it happens to have on disk.

## Level 4: speed limit

Stop the gateway (Ctrl+C) and start it again with a tiny rate limit:

```bash
API_KEYS=tutorial-key ALLOWED_MODELS=parrot RATE_LIMIT_PER_KEY_RPM=3 \
LLM_PROVIDER=custom UPSTREAM_BASE_URL=http://127.0.0.1:11500/v1 \
LISTEN_ADDR=127.0.0.1:8080 ./localm
```

Then fire five requests:

```bash
for i in 1 2 3 4 5; do
  curl -s -o /dev/null -w "%{http_code} " http://127.0.0.1:8080/v1/chat/completions \
    -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
    -d '{"model":"parrot","messages":[{"role":"user","content":"again!"}]}'
done; echo
```

You see `200 200 200 429 429`.

**What just happened.** Each key gets `RATE_LIMIT_PER_KEY_RPM` requests per
minute, and each client IP gets `RATE_LIMIT_PER_IP_RPM`. The window resets every
minute. These limits live in the memory of one LocalM process: with three
replicas, a key could make three times as many requests (ARCHITECTURE.md
explains what to do about that).

**Where in the code.** `fixedWindowLimiter` in `main.go`.

## Level 5: full house

Real models are slow and can only do a few things at once. Make the parrot slow:
stop it and start it again with a three-second delay.

```bash
FAKE_LLM_DELAY=3 python3 examples/fake-llm/fake_llm.py
```

Restart the gateway with one slot and no waiting room:

```bash
API_KEYS=tutorial-key ALLOWED_MODELS=parrot MAX_CONCURRENT_LLM=1 MAX_QUEUED_LLM=0 \
LLM_PROVIDER=custom UPSTREAM_BASE_URL=http://127.0.0.1:11500/v1 \
LISTEN_ADDR=127.0.0.1:8080 ./localm
```

Send two requests at the same moment:

```bash
for i in 1 2; do
  curl -s -o /dev/null -w "%{http_code} " http://127.0.0.1:8080/v1/chat/completions \
    -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
    -d '{"model":"parrot","messages":[{"role":"user","content":"me first"}]}' &
done; wait; echo
```

One gets `200`, the other `429` with `"code":"concurrency_limit_exceeded"`. Now
restart the gateway with `MAX_QUEUED_LLM=1` instead of `0` and send the pair
again: both get `200`, the second about three seconds after the first.

**What just happened.** `MAX_CONCURRENT_LLM` is how many requests LocalM sends
to the models at once; match it to what the model server can run in parallel
(`OLLAMA_NUM_PARALLEL` for Ollama). When every slot is busy, up to
`MAX_QUEUED_LLM` requests wait (for at most `QUEUE_TIMEOUT`) and the rest get a
quick `429`. A fast "no" is a feature: an agent with a second backend can go
there instead of hanging.

**Where in the code.** `acquireSlot` in `main.go`: a buffered channel is the
slot pool, and an atomic counter is the waiting room.

## Level 6: a model falls over

Time for two models. Stop the parrot, then start two of them in the **parrot**
terminal: one that answers `503` to everything, and a healthy one.

```bash
FAKE_LLM_PORT=11501 FAKE_LLM_STATUS=503 FAKE_LLM_NAME=grumpy python3 examples/fake-llm/fake_llm.py &
FAKE_LLM_PORT=11500 FAKE_LLM_NAME=cheerful python3 examples/fake-llm/fake_llm.py
```

Describe both to LocalM in a connections file. The grumpy one gets the higher
priority, so LocalM tries it first:

```bash
cat > /tmp/parrots.yaml <<'YAML'
connections:
  grumpy:
    provider: custom
    base_url: http://127.0.0.1:11501/v1
    priority: 100
    trust: local
    capabilities: [chat_completions, streaming, tools]
  cheerful:
    provider: custom
    base_url: http://127.0.0.1:11500/v1
    priority: 50
    trust: local
    capabilities: [chat_completions, streaming, tools]
YAML
```

Restart the gateway with it, and with the metrics listener on (for level 7):

```bash
API_KEYS=tutorial-key ALLOWED_MODELS=parrot LOCALM_CONFIG=/tmp/parrots.yaml \
LISTEN_ADDR=127.0.0.1:8080 METRICS_ADDR=127.0.0.1:9464 ./localm
```

Ask the parrot something, then ask LocalM what it knows about its connections:

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"parrot","messages":[{"role":"user","content":"are you there?"}]}'
curl -s http://127.0.0.1:8080/v1/capabilities -H "Authorization: Bearer $LOCALM_API_KEY"
```

You get a normal answer, and the parrot terminal shows `grumpy` refused it
before `cheerful` answered. In `/v1/capabilities`, `grumpy` has a `paused_until`
time.

**What just happened.** LocalM picked the highest-priority connection that
serves `parrot`. It answered `503`, and because **nothing had been sent to you
yet**, LocalM sent the same request to the next connection. You saw one clean
answer. Then it paused `grumpy` for `FAILURE_PAUSE` (doubling on each new
failure), so the next requests go straight to `cheerful` instead of waiting for
a refusal first. Once even one byte has reached you, LocalM never switches, so
you can't get half of one answer glued to half of another. And a `400` from a
model (your request was wrong) is never retried elsewhere.

**Where in the code.** `forward` in `main.go`, and `recordFailure` and
`pausedAt` in `capabilities.go`.

## Level 7: look inside

```bash
curl -s http://127.0.0.1:9464/metrics | grep -E '^localm_(failovers|upstream|connection_paused)'
```

You see `localm_failovers_total 1`, an attempt by `grumpy` with outcome
`retried`, an `ok` by `cheerful`, and `localm_connection_paused{connection="grumpy"} 1`.

**What just happened.** `METRICS_ADDR` starts a second listener that speaks the
Prometheus text format. It is off by default and kept apart from the API port,
so you can leave it on a private address. It counts routes, status codes,
durations and outcomes, and never keys, prompts, models or addresses. The server
setup in `deploy/server` scrapes it with Prometheus and draws it in Grafana.

**Where in the code.** `metrics.go`.

## Level 8: tools

Agents send `tools`, and the parrot obliges by calling the first one:

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"parrot","messages":[{"role":"user","content":"weather in Rabat?"}],
       "tools":[{"type":"function","function":{"name":"get_weather","parameters":{"type":"object","properties":{"city":{"type":"string"}}}}}]}'
```

The answer has `"tool_calls"` naming `get_weather`. Now remove `tools` from the
`capabilities` lists in `/tmp/parrots.yaml`, restart the gateway and send it
again: you get `400` with `"code":"unsupported_feature"`.

**What just happened.** LocalM never runs a tool; it passes `tools` through to
models that declare the `tools` capability and refuses clearly when none does,
rather than dropping the field and letting the model answer as if tools didn't
exist. [docs/agents.md](agents.md) shows a full tool loop with the OpenAI SDK.

**Where in the code.** `requiredCapabilities` and `selectConnections` in `main.go`.

## Boss level: all of it, in one command

Stop everything: Ctrl+C in each terminal, and `kill %1` in the parrot terminal
for the grumpy parrot running in the background. Then:

```bash
scripts/e2e.sh
```

It starts two parrots and LocalM, and replays levels 1 to 8 in a few seconds.
CI runs the same script on every pull request. You now know LocalM well enough
to change it.

## Your turn

Good first contributions, each small and self-contained:

- **A new provider preset.** Add a runtime that speaks the OpenAI API in
  `provider.go` and `docs/providers.md`, with a test in `provider_test.go`.
- **A new metric.** Count something useful in `metrics.go` (rejections by
  reason, for example) and add it to the Grafana dashboard in
  `deploy/observability/grafana/dashboards/`.
- **A new level.** Teach `/v1/responses` or `/v1/embeddings` here; the parrot
  already answers both.

[CONTRIBUTING.md](../CONTRIBUTING.md) has the workflow, and
[docs/development.md](development.md) has recipes for each kind of change.
