# 5. Make a change

Time to change LocalM yourself. You will add a metric that counts the requests
LocalM turns away before they reach a model, and why: the speed limit, the
address limit, or no free slot. It touches the metrics code, the request path,
a test, the docs and the dashboard, which is the shape of most real changes.

Work on a branch: `git switch -c feat/rejection-metric`.

## 1. Store the count (`metrics.go`)

Add a map to the `metrics` struct:

```go
	failovers uint64
	rejected  map[string]uint64
}
```

Create it in `newMetrics`, next to the other maps: `rejected: map[string]uint64{}`.
Then add a method below `observeFailover`:

```go
// observeRejection counts a request LocalM turned away before it reached a model.
func (m *metrics) observeRejection(reason string) {
	if m == nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.rejected[reason]++
}
```

## 2. Print it (`writeMetrics` in `metrics.go`)

Right after the line that prints `localm_failovers_total`, and before
`m.mu.Unlock()`:

```go
	fmt.Fprintln(w, "# HELP localm_rejected_requests_total Requests turned away before reaching a model, by reason.")
	fmt.Fprintln(w, "# TYPE localm_rejected_requests_total counter")
	reasons := make([]string, 0, len(m.rejected))
	for reason := range m.rejected {
		reasons = append(reasons, reason)
	}
	sort.Strings(reasons)
	for _, reason := range reasons {
		fmt.Fprintf(w, "localm_rejected_requests_total{reason=%q} %d\n", reason, m.rejected[reason])
	}
```

Sorting keeps the output stable, which keeps tests simple. The reason labels
come from a fixed set you choose in the next step: never put a key, a model or
an address in a label.

## 3. Count it (`inference` in `main.go`)

Just before each of the three `429` replies in `inference`, add one line:

```go
			b.metrics.observeRejection("key_rate_limit") // before "rate limit exceeded for api key"
			b.metrics.observeRejection("ip_rate_limit")  // before "rate limit exceeded for ip"
			b.metrics.observeRejection("no_free_slot")   // before "too many concurrent requests"
```

## 4. Prove it (`metrics_test.go`)

```go
func TestMetricsCountRejections(t *testing.T) {
	cfg := testConfig("http://example.invalid")
	cfg.RateLimitPerKeyRPM = 1
	bridge := newBridge(cfg, nil)
	handler := bridge.routes()
	endpointRequest(t, handler, "/v1/chat/completions", chatBody) // uses the one request
	if res := endpointRequest(t, handler, "/v1/chat/completions", chatBody); res.Code != http.StatusTooManyRequests {
		t.Fatalf("expected 429, got %d", res.Code)
	}
	if out := scrape(t, bridge); !strings.Contains(out, `localm_rejected_requests_total{reason="key_rate_limit"} 1`) {
		t.Fatalf("rejection not counted:\n%s", out)
	}
}
```

Run it, then everything:

```bash
go test -run TestMetricsCountRejections -v ./...
make check && make e2e
```

## 5. See it

Restart the gateway as in [chapter 3's speed limit](03-guardrails.md#the-speed-limit),
adding `METRICS_ADDR=127.0.0.1:9464`, fire the five requests again, and:

```bash
curl -s http://127.0.0.1:9464/metrics | grep rejected
```

You see `localm_rejected_requests_total{reason="key_rate_limit"} 2`.

## 6. Tell people

- Add a row to the metrics table in [ARCHITECTURE.md](../../ARCHITECTURE.md#observability).
- Add a panel to `deploy/observability/grafana/dashboards/localm-overview.json`,
  for example `sum by (reason) (rate(localm_rejected_requests_total[5m]))`.
- Add a line under "Unreleased" in [CHANGELOG.md](../../CHANGELOG.md).

That is a complete change. If you'd like LocalM to have this metric, open a pull
request: [CONTRIBUTING.md](../../CONTRIBUTING.md) explains how.

## Quiz

1. Why does `observeRejection` start with `if m == nil`?
2. Why not label the counter with the model the client asked for?

<details><summary>Answers</summary>

1. Tests and tools can build a `Bridge` without metrics; the nil check makes
   every call safe, like the other `observe` methods.
2. Clients choose the model name, so a client could create endless label values
   and blow up Prometheus's memory, and model names can reveal what you run.

</details>

Next: [6. Where next](06-where-next.md)
