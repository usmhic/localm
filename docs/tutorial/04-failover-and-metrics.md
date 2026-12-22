# 4. Failover and metrics

## A model falls over

Stop the parrot, then start two of them in the **parrot** terminal: a grumpy one
that answers `503` to everything (in the background) and a cheerful one.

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

Restart the gateway with it, and with the metrics listener on:

```bash
API_KEYS=tutorial-key ALLOWED_MODELS=parrot LOCALM_CONFIG=/tmp/parrots.yaml \
LISTEN_ADDR=127.0.0.1:8080 METRICS_ADDR=127.0.0.1:9464 ./localm
```

Ask the parrot something, then ask LocalM about its connections:

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"parrot","messages":[{"role":"user","content":"are you there?"}]}'
curl -s http://127.0.0.1:8080/v1/capabilities -H "Authorization: Bearer $LOCALM_API_KEY"
```

You get a normal answer. The parrot terminal shows `grumpy` refused it before
`cheerful` answered, and `/v1/capabilities` shows a `paused_until` time on `grumpy`.

LocalM picked the highest-priority connection serving `parrot`. It answered
`503`, and because **nothing had been sent to you yet**, LocalM sent the same
request to the next one: you saw one clean answer. Then it paused `grumpy` for
`FAILURE_PAUSE` (doubling with each new failure, up to `FAILURE_PAUSE_MAX`), so
the next requests skip the wait for a refusal. Once a byte has reached you,
LocalM never switches, so you can't get half of one answer joined to half of
another. A `400` from a model (the request was wrong) is never retried
elsewhere. The code is `forward` in `main.go` and `recordFailure` and `pausedAt`
in `capabilities.go`.

## Look inside

```bash
curl -s http://127.0.0.1:9464/metrics | grep -E '^localm_(failovers|upstream|connection_paused)'
```

You see `localm_failovers_total 1`, an attempt by `grumpy` with outcome
`retried`, an `ok` from `cheerful`, and
`localm_connection_paused{connection="grumpy"} 1`.

`METRICS_ADDR` starts a second listener in the Prometheus text format. It is off
by default and kept apart from the API port, so it can stay on a private
address. It counts routes, status codes, durations and outcomes, never keys,
prompts, models or addresses. `deploy/server` scrapes it with Prometheus and
draws it in Grafana (the dashboard in the [README](../../README.md#screenshots)).
The code is `metrics.go`.

## Tools

Agents send `tools`, and the parrot obliges by calling the first one:

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"parrot","messages":[{"role":"user","content":"weather in Rabat?"}],
       "tools":[{"type":"function","function":{"name":"get_weather","parameters":{"type":"object","properties":{"city":{"type":"string"}}}}}]}'
```

The answer has `"tool_calls"` naming `get_weather`. Now remove `tools` from both
`capabilities` lists in `/tmp/parrots.yaml`, restart the gateway and send it
again: `400` with `"code":"unsupported_feature"`. LocalM never runs a tool, and it
refuses clearly rather than dropping the field so a model answers as if tools
didn't exist. [docs/agents.md](../agents.md) has a full tool loop with the OpenAI SDK.

## Checkpoint

- One clean answer while `grumpy` was down.
- `localm_failovers_total 1` in the metrics.
- `tool_calls` with the capability declared, `unsupported_feature` without it.

## Quiz

1. A stream has sent three words when its connection dies. Does LocalM fail over?
2. Why are metrics on a separate port?

<details><summary>Answers</summary>

1. No. Something has already reached the client, so switching could join two
   different answers. The client sees the stream end and can retry.
2. So the public API never reveals internals, and the metrics port can stay on a
   private address that only Prometheus reaches.

</details>

Stop everything: Ctrl+C in each terminal, and `kill %1` in the parrot terminal
for the grumpy parrot in the background. Then replay chapters 1 to 4 in seconds:

```bash
scripts/e2e.sh
```

CI runs the same script on every pull request.

Next: [5. Make a change](05-make-a-change.md)
