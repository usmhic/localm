package main

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func scrape(t *testing.T, bridge *Bridge) string {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/metrics", nil)
	res := httptest.NewRecorder()
	bridge.metricsHandler(res, req)
	if res.Code != http.StatusOK || !strings.HasPrefix(res.Header().Get("Content-Type"), "text/plain; version=0.0.4") {
		t.Fatalf("unexpected metrics response: %d %q", res.Code, res.Header().Get("Content-Type"))
	}
	return res.Body.String()
}

func TestMetricRouteUsesAFixedSet(t *testing.T) {
	cases := map[string]string{
		"/v1/chat/completions": "/v1/chat/completions",
		"/v1/embeddings":       "/v1/embeddings",
		"/docs/index.css":      "/docs",
		"/":                    "/docs",
		"/v1/secret-probe/123": "other",
		"/healthz":             "/healthz",
	}
	for path, want := range cases {
		if got := metricRoute(path); got != want {
			t.Errorf("metricRoute(%q) = %q, want %q", path, got, want)
		}
	}
}

func TestMetricsCountRequestsAndUpstreamOutcomes(t *testing.T) {
	var calls atomic.Int32
	upstream := countingServer(http.StatusOK, `{"choices":[{"message":{"content":"hi"}}]}`, &calls)
	defer upstream.Close()
	bridge := newBridge(testConfig(upstream.URL), nil)
	handler := bridge.routes()

	if res := endpointRequest(t, handler, "/v1/chat/completions", chatBody); res.Code != http.StatusOK {
		t.Fatalf("chat failed: %d", res.Code)
	}
	unauthorized := httptest.NewRequest(http.MethodGet, "/v1/models", nil)
	handler.ServeHTTP(httptest.NewRecorder(), unauthorized)

	out := scrape(t, bridge)
	for _, want := range []string{
		`localm_http_requests_total{route="/v1/chat/completions",code="200"} 1`,
		`localm_http_requests_total{route="/v1/models",code="401"} 1`,
		`localm_http_request_duration_seconds_count{route="/v1/chat/completions"} 1`,
		`localm_http_request_duration_seconds_bucket{route="/v1/chat/completions",le="+Inf"} 1`,
		`localm_upstream_attempts_total{connection="default",outcome="ok"} 1`,
		`localm_failovers_total 0`,
		`localm_llm_slots_in_use 0`,
		`localm_llm_slots_max 2`,
		`localm_connection_paused{connection="default"} 0`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("metrics output is missing %q\n%s", want, out)
		}
	}
	for _, secret := range []string{"k1", "qwen3", upstream.URL, "127.0.0.1"} {
		if strings.Contains(out, secret) {
			t.Errorf("metrics output exposes %q", secret)
		}
	}
}

func TestMetricsRecordFailoverAndPause(t *testing.T) {
	var primaryCalls, backupCalls atomic.Int32
	primary := countingServer(http.StatusServiceUnavailable, `{"error":"loading"}`, &primaryCalls)
	defer primary.Close()
	backup := countingServer(http.StatusOK, `{"choices":[]}`, &backupCalls)
	defer backup.Close()
	bridge := newBridge(failoverConfig(primary.URL, backup.URL), nil)

	if res := endpointRequest(t, bridge.routes(), "/v1/chat/completions", chatBody); res.Code != http.StatusOK {
		t.Fatalf("expected failover to succeed: %d", res.Code)
	}
	out := scrape(t, bridge)
	for _, want := range []string{
		`localm_upstream_attempts_total{connection="primary",outcome="retried"} 1`,
		`localm_upstream_attempts_total{connection="backup",outcome="ok"} 1`,
		`localm_failovers_total 1`,
		`localm_connection_paused{connection="primary"} 1`,
		`localm_connection_paused{connection="backup"} 0`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("metrics output is missing %q\n%s", want, out)
		}
	}
}

func TestMetricsHistogramBucketsAreCumulative(t *testing.T) {
	m := newMetrics()
	m.observeRequest("/healthz", 200, 3*time.Millisecond)
	m.observeRequest("/healthz", 200, 2*time.Second)
	bridge := newBridge(testConfig("http://example.invalid"), nil)
	bridge.metrics = m
	var buf bytes.Buffer
	bridge.writeMetrics(&buf, time.Now())
	out := buf.String()
	for _, want := range []string{
		`localm_http_request_duration_seconds_bucket{route="/healthz",le="0.005"} 1`,
		`localm_http_request_duration_seconds_bucket{route="/healthz",le="2.5"} 2`,
		`localm_http_request_duration_seconds_bucket{route="/healthz",le="+Inf"} 2`,
		`localm_http_request_duration_seconds_count{route="/healthz"} 2`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("histogram output is missing %q\n%s", want, out)
		}
	}
}

func TestMetricsEndpointIsOffByDefaultAndNotOnThePublicPort(t *testing.T) {
	t.Setenv("LOCALM_CONFIG", "")
	t.Setenv("API_KEYS", "client-key")
	t.Setenv("METRICS_ADDR", "")
	cfg, err := loadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if cfg.MetricsAddr != "" {
		t.Fatalf("metrics should be off by default, got %q", cfg.MetricsAddr)
	}
	res := httptest.NewRecorder()
	newBridge(cfg, nil).routes().ServeHTTP(res, httptest.NewRequest(http.MethodGet, "/metrics", nil))
	if strings.Contains(res.Body.String(), "localm_") {
		t.Fatal("the public listener must not serve metrics")
	}

	t.Setenv("LISTEN_ADDR", ":8080")
	t.Setenv("METRICS_ADDR", ":8080")
	if _, err := loadConfig(); err == nil || !strings.Contains(err.Error(), "METRICS_ADDR") {
		t.Fatalf("expected METRICS_ADDR to be rejected when it equals LISTEN_ADDR, got %v", err)
	}
}
