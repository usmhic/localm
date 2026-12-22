# 3. The guardrails

Each section restarts the gateway with one setting changed. Stop it with Ctrl+C
first. The parrot keeps running unless a step says otherwise, and
`LOCALM_API_KEY` stays set in the **you** terminal.

## The guest list

Ask for a model that isn't on `ALLOWED_MODELS`:

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"gpt-unicorn","messages":[{"role":"user","content":"hi"}]}'
```

You get `400` with `"code":"model_not_allowed"`, and the parrot terminal shows no
request at all. A client can't make your server load a model you didn't list.

## The speed limit

Restart the gateway with a tiny rate limit:

```bash
API_KEYS=tutorial-key ALLOWED_MODELS=parrot RATE_LIMIT_PER_KEY_RPM=3 \
LLM_PROVIDER=custom UPSTREAM_BASE_URL=http://127.0.0.1:11500/v1 \
LISTEN_ADDR=127.0.0.1:8080 ./localm
```

Fire five requests:

```bash
for i in 1 2 3 4 5; do
  curl -s -o /dev/null -w "%{http_code} " http://127.0.0.1:8080/v1/chat/completions \
    -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
    -d '{"model":"parrot","messages":[{"role":"user","content":"again!"}]}'
done; echo
```

You see `200 200 200 429 429`. Each `429` carries a `Retry-After` header saying
how many seconds until the minute resets. Each key gets `RATE_LIMIT_PER_KEY_RPM`
requests a minute and each client address `RATE_LIMIT_PER_IP_RPM`, counted in the
memory of one LocalM process (`fixedWindowLimiter` in `main.go`).

## Full house

Real models are slow and do only a few things at once. Stop the parrot and start
it again with a three-second delay:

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

One gets `200`, the other `429` (`"code":"concurrency_limit_exceeded"`). Restart
with `MAX_QUEUED_LLM=1` instead and send the pair again: both get `200`, the
second about three seconds after the first.

`MAX_CONCURRENT_LLM` is how many requests LocalM sends to the models at once;
match it to what the model server runs in parallel (`OLLAMA_NUM_PARALLEL` for
Ollama). Up to `MAX_QUEUED_LLM` more wait (at most `QUEUE_TIMEOUT`), and the rest
get a quick `429`, so an agent with a second backend can go there instead of
hanging. The code is `acquireSlot` in `main.go`: a buffered channel is the slot
pool and an atomic counter is the waiting room.

## The lockout

Guessing keys gets you locked out. Restart the gateway with a low limit:

```bash
API_KEYS=tutorial-key ALLOWED_MODELS=parrot AUTH_FAILURE_LIMIT=3 \
LLM_PROVIDER=custom UPSTREAM_BASE_URL=http://127.0.0.1:11500/v1 \
LISTEN_ADDR=127.0.0.1:8080 ./localm
```

Guess four times, then try the right key:

```bash
GUESS=wrong-guess
for i in 1 2 3 4; do
  curl -s -o /dev/null -w "%{http_code} " http://127.0.0.1:8080/v1/models -H "Authorization: Bearer $GUESS"
done; echo
curl -si http://127.0.0.1:8080/v1/models -H "Authorization: Bearer $LOCALM_API_KEY" | head -3
```

You see `401 401 401 429`, and even the right key now gets `429`
`auth_rate_limited` with `Retry-After: 900`: your address is locked out for
`AUTH_FAILURE_WINDOW` (15 minutes). The lockout lives in memory, so restarting
the gateway clears it; do that now. The code is `authenticate` and
`failureTracker` in `auth.go`. Behind a proxy, set `TRUSTED_PROXIES` so LocalM
locks out the real client and not the proxy.

## Checkpoint

You have seen `400 model_not_allowed`, `429 rate_limit_exceeded`,
`429 concurrency_limit_exceeded` and `429 auth_rate_limited`, and a queued
request that waited instead of failing.

## Quiz

1. Three LocalM replicas each have `RATE_LIMIT_PER_KEY_RPM=60`. How many requests
   a minute can one key make in total?
2. Ollama runs 4 requests at once. What should `MAX_CONCURRENT_LLM` be, and why
   not 40?
3. Why does the right key still get `429` after the lockout?

<details><summary>Answers</summary>

1. Up to 180: limits are per replica. Divide the limit by the replica count or
   limit at the edge ([scaling guide](../scaling.md#stage-3-high-availability)).
2. 4. With 40, the extra requests would pile up in Ollama's own queue, each
   waiting up to `UPSTREAM_TIMEOUT`, instead of getting LocalM's quick `429` or
   its short, bounded queue.
3. The lockout is per address, not per key: someone guessing from that address
   shouldn't learn when they guessed right.

</details>

Next: [4. Failover and metrics](04-failover-and-metrics.md)
