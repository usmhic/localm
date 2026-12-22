# 1. Run it

## Wake the parrot

In the **parrot** terminal:

```bash
python3 examples/fake-llm/fake_llm.py
```

It prints `fake-llm:11500 serving parrot on http://127.0.0.1:11500/v1`. Leave it
running. It speaks the same OpenAI-compatible API as Ollama, LM Studio or vLLM,
so LocalM can't tell the difference.

## Meet the bouncer

In the **gateway** terminal, build LocalM and start it in front of the parrot:

```bash
go build -o localm .
API_KEYS=tutorial-key ALLOWED_MODELS=parrot \
LLM_PROVIDER=custom UPSTREAM_BASE_URL=http://127.0.0.1:11500/v1 \
LISTEN_ADDR=127.0.0.1:8080 ./localm
```

In the **you** terminal, keep the key in a variable (the examples read the same
one), then knock without it and with it:

```bash
export LOCALM_API_KEY=tutorial-key
curl -i http://127.0.0.1:8080/v1/models
curl -s http://127.0.0.1:8080/v1/models -H "Authorization: Bearer $LOCALM_API_KEY"
```

The first answers `401` with `"code":"invalid_api_key"`. The second lists `parrot`.

Every `/v1/...` route checks the `Authorization: Bearer` header first. LocalM
compares the SHA-256 digest of what you sent with the digest of each allowed key,
in constant time, so nobody can guess a key by timing wrong ones. `/healthz`,
`/readyz` and `/docs/` stay public and reveal nothing about your setup: open
<http://127.0.0.1:8080/docs/> to see the whole API in Swagger UI.

## Talk to the parrot

```bash
curl -s http://127.0.0.1:8080/v1/chat/completions \
  -H "Authorization: Bearer $LOCALM_API_KEY" -H "Content-Type: application/json" \
  -d '{"model":"parrot","messages":[{"role":"user","content":"Polly wants a gateway"}]}'
```

The answer contains `"content":"🦜 Polly wants a gateway"`. Now stream one, word
by word, with the Python example:

```bash
LOCALM_MODEL=parrot python3 examples/python/chat.py "one word at a time"
```

LocalM checked the model, added a `max_tokens` limit because you sent none
(`DEFAULT_MAX_TOKENS`), and forwarded the rest of your JSON untouched. With
`"stream": true` it passes each chunk on the moment it arrives.

## Checkpoint

- `curl -i` without a key shows `HTTP/1.1 401 Unauthorized`.
- The chat answer starts with the parrot emoji and repeats your words.
- The Python example prints its answer a word at a time.

## Quiz

1. Which routes can anyone reach without a key?
2. You sent no `max_tokens`. What did LocalM do?

<details><summary>Answers</summary>

1. `/healthz`, `/readyz`, `/docs/` and `/openapi.json`. They show nothing about
   your connections or keys.
2. It added `max_tokens` set to `DEFAULT_MAX_TOKENS` (512 unless you change it),
   so one request can't ask a model to write forever.

</details>

Next: [2. Follow one request](02-follow-a-request.md)
