# Learn LocalM: a hands-on tour with a parrot

Six short chapters, about an hour in all, that teach how LocalM works by running it.
You need no GPU and no real model: a pretend model, **the parrot**
([`examples/fake-llm`](../../examples/fake-llm/fake_llm.py)), repeats whatever you
say, so it is easy to see what LocalM does around it.

| Chapter | You will | Time |
| --- | --- | --- |
| [1. Run it](01-run-it.md) | Start the parrot and LocalM, get refused, then get an answer | 10 min |
| [2. Follow one request](02-follow-a-request.md) | Trace a chat request through the code, file by file | 10 min |
| [3. The guardrails](03-guardrails.md) | Trip the allowlist, the rate limit, the slots and the lockout | 15 min |
| [4. Failover and metrics](04-failover-and-metrics.md) | Break a model on purpose and watch LocalM route around it | 10 min |
| [5. Make a change](05-make-a-change.md) | Add a metric end to end: code, test, docs, dashboard | 15 min |
| [6. Where next](06-where-next.md) | Pick a first contribution | 5 min |

Each chapter ends with a **checkpoint** (what you should see) and a short **quiz**
(answers folded underneath).

**You need:** Go (the version in [`mise.toml`](../../mise.toml)), Python 3,
`curl`, and this repository. Use three terminals, all in the repository root,
called **parrot**, **gateway** and **you** below.

```text
 you (curl) ──► LocalM :8080 ──► parrot :11500
                   │
                   └── metrics :9464 (chapter 4)
```
