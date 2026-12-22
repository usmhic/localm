package main

import (
	"fmt"
	"io"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// metrics holds the counters behind the optional Prometheus endpoint
// (METRICS_ADDR). It records only route names, status codes, durations,
// connection names and outcomes: never keys, client addresses, models, prompts
// or upstream URLs. Label values come from fixed sets or operator-chosen
// connection names, so cardinality stays small.
type metrics struct {
	mu        sync.Mutex
	requests  map[requestKey]uint64
	durations map[string]*histogram
	upstream  map[upstreamKey]uint64
	failovers uint64
}

type requestKey struct{ route, code string }
type upstreamKey struct{ connection, outcome string }

// durationBuckets (seconds) cover quick rejections up to slow, long answers.
var durationBuckets = []float64{0.005, 0.025, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60, 120, 300}

type histogram struct {
	counts []uint64 // one per bucket, not cumulative
	sum    float64
	count  uint64
}

func newMetrics() *metrics {
	return &metrics{requests: map[requestKey]uint64{}, durations: map[string]*histogram{}, upstream: map[upstreamKey]uint64{}}
}

// metricRoute maps a request path to a fixed route label.
func metricRoute(path string) string {
	switch path {
	case "/v1/chat/completions", "/v1/responses", "/v1/embeddings", "/v1/models", "/v1/capabilities",
		"/healthz", "/readyz", "/openapi.json":
		return path
	}
	if path == "/" || path == "/docs" || strings.HasPrefix(path, "/docs/") {
		return "/docs"
	}
	return "other"
}

func (m *metrics) observeRequest(path string, status int, elapsed time.Duration) {
	if m == nil {
		return
	}
	route := metricRoute(path)
	seconds := elapsed.Seconds()
	m.mu.Lock()
	defer m.mu.Unlock()
	m.requests[requestKey{route, strconv.Itoa(status)}]++
	h := m.durations[route]
	if h == nil {
		h = &histogram{counts: make([]uint64, len(durationBuckets))}
		m.durations[route] = h
	}
	for i, bound := range durationBuckets {
		if seconds <= bound {
			h.counts[i]++
			break
		}
	}
	h.sum += seconds
	h.count++
}

// observeUpstream records one attempt against a connection. outcome is one of
// "ok" (2xx/3xx relayed), "client_error" (4xx relayed), "server_error" (5xx
// relayed), "retried" (429/5xx skipped for the next connection) or
// "unreachable" (no answer).
func (m *metrics) observeUpstream(connection, outcome string) {
	if m == nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.upstream[upstreamKey{connection, outcome}]++
}

func (m *metrics) observeFailover() {
	if m == nil {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.failovers++
}

func upstreamOutcome(status int) string {
	switch {
	case status >= http.StatusInternalServerError:
		return "server_error"
	case status >= http.StatusBadRequest:
		return "client_error"
	default:
		return "ok"
	}
}

// metricsHandler serves the Prometheus text format (version 0.0.4).
func (b *Bridge) metricsHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	w.Header().Set("Content-Type", "text/plain; version=0.0.4; charset=utf-8")
	b.writeMetrics(w, time.Now())
}

func (b *Bridge) writeMetrics(w io.Writer, now time.Time) {
	m := b.metrics
	m.mu.Lock()
	requests := make([]requestKey, 0, len(m.requests))
	for key := range m.requests {
		requests = append(requests, key)
	}
	sort.Slice(requests, func(i, j int) bool {
		if requests[i].route == requests[j].route {
			return requests[i].code < requests[j].code
		}
		return requests[i].route < requests[j].route
	})
	upstream := make([]upstreamKey, 0, len(m.upstream))
	for key := range m.upstream {
		upstream = append(upstream, key)
	}
	sort.Slice(upstream, func(i, j int) bool {
		if upstream[i].connection == upstream[j].connection {
			return upstream[i].outcome < upstream[j].outcome
		}
		return upstream[i].connection < upstream[j].connection
	})
	routes := make([]string, 0, len(m.durations))
	for route := range m.durations {
		routes = append(routes, route)
	}
	sort.Strings(routes)

	fmt.Fprintln(w, "# HELP localm_http_requests_total HTTP requests answered, by route and status code.")
	fmt.Fprintln(w, "# TYPE localm_http_requests_total counter")
	for _, key := range requests {
		fmt.Fprintf(w, "localm_http_requests_total{route=%q,code=%q} %d\n", key.route, key.code, m.requests[key])
	}
	fmt.Fprintln(w, "# HELP localm_http_request_duration_seconds Time to answer an HTTP request, including streaming.")
	fmt.Fprintln(w, "# TYPE localm_http_request_duration_seconds histogram")
	for _, route := range routes {
		h := m.durations[route]
		var cumulative uint64
		for i, bound := range durationBuckets {
			cumulative += h.counts[i]
			fmt.Fprintf(w, "localm_http_request_duration_seconds_bucket{route=%q,le=%q} %d\n", route, strconv.FormatFloat(bound, 'g', -1, 64), cumulative)
		}
		fmt.Fprintf(w, "localm_http_request_duration_seconds_bucket{route=%q,le=\"+Inf\"} %d\n", route, h.count)
		fmt.Fprintf(w, "localm_http_request_duration_seconds_sum{route=%q} %s\n", route, strconv.FormatFloat(h.sum, 'g', -1, 64))
		fmt.Fprintf(w, "localm_http_request_duration_seconds_count{route=%q} %d\n", route, h.count)
	}
	fmt.Fprintln(w, "# HELP localm_upstream_attempts_total Requests sent to a connection, by outcome.")
	fmt.Fprintln(w, "# TYPE localm_upstream_attempts_total counter")
	for _, key := range upstream {
		fmt.Fprintf(w, "localm_upstream_attempts_total{connection=%q,outcome=%q} %d\n", key.connection, key.outcome, m.upstream[key])
	}
	fmt.Fprintln(w, "# HELP localm_failovers_total Requests moved to the next connection before anything was relayed.")
	fmt.Fprintln(w, "# TYPE localm_failovers_total counter")
	fmt.Fprintf(w, "localm_failovers_total %d\n", m.failovers)
	m.mu.Unlock()

	fmt.Fprintln(w, "# HELP localm_llm_slots_in_use Upstream requests running now.")
	fmt.Fprintln(w, "# TYPE localm_llm_slots_in_use gauge")
	fmt.Fprintf(w, "localm_llm_slots_in_use %d\n", len(b.semaphore))
	fmt.Fprintln(w, "# HELP localm_llm_slots_max MAX_CONCURRENT_LLM on this replica.")
	fmt.Fprintln(w, "# TYPE localm_llm_slots_max gauge")
	fmt.Fprintf(w, "localm_llm_slots_max %d\n", cap(b.semaphore))
	fmt.Fprintln(w, "# HELP localm_llm_queued Requests waiting for a slot now.")
	fmt.Fprintln(w, "# TYPE localm_llm_queued gauge")
	fmt.Fprintf(w, "localm_llm_queued %d\n", b.queued.Load())
	fmt.Fprintln(w, "# HELP localm_llm_queue_max MAX_QUEUED_LLM on this replica.")
	fmt.Fprintln(w, "# TYPE localm_llm_queue_max gauge")
	fmt.Fprintf(w, "localm_llm_queue_max %d\n", b.cfg.MaxQueued)
	fmt.Fprintln(w, "# HELP localm_connection_paused 1 while a connection is paused after failures.")
	fmt.Fprintln(w, "# TYPE localm_connection_paused gauge")
	for _, c := range b.connections {
		paused, _ := c.pausedAt(now)
		value := 0
		if paused {
			value = 1
		}
		fmt.Fprintf(w, "localm_connection_paused{connection=%q} %d\n", c.config.Name, value)
	}
}
