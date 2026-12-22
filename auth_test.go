package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func digestEntry(name, key string) string {
	d := sha256.Sum256([]byte(key))
	return name + ":sha256:" + hex.EncodeToString(d[:])
}

func getModels(h http.Handler, key, remote string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/v1/models", nil)
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	if remote != "" {
		req.RemoteAddr = remote
	}
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	res := httptest.NewRecorder()
	h.ServeHTTP(res, req)
	return res
}

func TestHashedKeysAuthenticate(t *testing.T) {
	d := sha256.Sum256([]byte("other"))
	upper := "phone:SHA256:" + strings.ToUpper(hex.EncodeToString(d[:]))
	keys, err := parseKeyHashes(digestEntry("laptop", "lm_secret") + "," + upper)
	if err != nil {
		t.Fatal(err)
	}
	cfg := testConfig("http://example.invalid")
	cfg.APIKeys = nil
	cfg.KeyHashes = keys
	h := newBridge(cfg, nil).routes()
	if res := getModels(h, "lm_secret", "", nil); res.Code != http.StatusOK {
		t.Fatalf("hashed key: got %d", res.Code)
	}
	if res := getModels(h, "other", "", nil); res.Code != http.StatusOK {
		t.Fatalf("second hashed key: got %d", res.Code)
	}
	if res := getModels(h, "lm_secreT", "", nil); res.Code != http.StatusUnauthorized {
		t.Fatalf("wrong key: got %d", res.Code)
	}
	if res := getModels(h, "", "", nil); res.Code != http.StatusUnauthorized {
		t.Fatalf("no key: got %d", res.Code)
	}
}

func TestPlainAndHashedKeysTogether(t *testing.T) {
	keys, _ := parseKeyHashes(digestEntry("ci", "hashed"))
	cfg := testConfig("http://example.invalid")
	cfg.KeyHashes = keys
	h := newBridge(cfg, nil).routes()
	for _, key := range []string{"k1", "hashed"} {
		if res := getModels(h, key, "", nil); res.Code != http.StatusOK {
			t.Fatalf("key %q: got %d", key, res.Code)
		}
	}
}

func TestParseKeyHashesRejectsBadEntries(t *testing.T) {
	for _, raw := range []string{
		"noname",
		"bad name:sha256:" + strings.Repeat("a", 64),
		"short:sha256:abcd",
		"nothex:sha256:" + strings.Repeat("z", 64),
		digestEntry("dup", "a") + "," + digestEntry("dup", "b"),
	} {
		if _, err := parseKeyHashes(raw); err == nil {
			t.Errorf("expected an error for %q", raw)
		}
	}
	_, err := parseKeyHashes("lm_ThisLooksLikeAPastedKeyNotADigest")
	if err == nil || strings.Contains(err.Error(), "PastedKey") {
		t.Fatalf("a malformed entry must be rejected without echoing it: %v", err)
	}
}

func TestLoadConfigAcceptsOnlyHashedKeys(t *testing.T) {
	t.Setenv("API_KEYS", "")
	t.Setenv("API_KEY_HASHES", digestEntry("one", "x"))
	t.Setenv("LOCALM_CONFIG", "")
	t.Setenv("LLM_PROVIDER", "ollama")
	t.Setenv("UPSTREAM_BASE_URL", "")
	t.Setenv("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
	t.Setenv("AUTH_FAILURE_LIMIT", "")
	t.Setenv("AUTH_FAILURE_WINDOW", "")
	t.Setenv("TRUSTED_PROXIES", "")
	cfg, err := loadConfig()
	if err != nil {
		t.Fatal(err)
	}
	if len(cfg.KeyHashes) != 1 || cfg.AuthFailureLimit != 10 || cfg.AuthFailureWindow != 15*time.Minute {
		t.Fatalf("unexpected config: %+v", cfg)
	}
	t.Setenv("API_KEY_HASHES", "")
	if _, err := loadConfig(); err == nil {
		t.Fatal("expected an error without any key")
	}
}

func TestAuthFailureLockout(t *testing.T) {
	cfg := testConfig("http://example.invalid")
	cfg.AuthFailureLimit = 3
	cfg.AuthFailureWindow = time.Minute
	h := newBridge(cfg, nil).routes()
	for i := 0; i < 3; i++ {
		if res := getModels(h, "wrong", "203.0.113.7:1000", nil); res.Code != http.StatusUnauthorized {
			t.Fatalf("attempt %d: got %d", i, res.Code)
		}
	}
	res := getModels(h, "k1", "203.0.113.7:1000", nil)
	if res.Code != http.StatusTooManyRequests || res.Header().Get("Retry-After") == "" {
		t.Fatalf("locked address must get 429 with Retry-After even with a valid key, got %d", res.Code)
	}
	if res := getModels(h, "k1", "203.0.113.8:1000", nil); res.Code != http.StatusOK {
		t.Fatalf("another address must not be locked, got %d", res.Code)
	}
}

func TestTrustedProxyClientIP(t *testing.T) {
	proxies, err := parseTrustedProxies("172.30.11.0/24, 10.0.0.5")
	if err != nil {
		t.Fatal(err)
	}
	b := newBridge(testConfig("http://example.invalid"), nil)
	b.cfg.TrustedProxies = proxies
	cases := []struct{ remote, xff, want string }{
		{"198.51.100.1:5", "1.2.3.4", "198.51.100.1"},            // untrusted peer: header ignored
		{"172.30.11.2:5", "1.2.3.4", "1.2.3.4"},                  // trusted peer
		{"172.30.11.2:5", "6.6.6.6, 1.2.3.4", "1.2.3.4"},         // spoofed left part ignored
		{"172.30.11.2:5", "1.2.3.4, 10.0.0.5", "1.2.3.4"},        // chain of trusted proxies
		{"172.30.11.2:5", "", "172.30.11.2"},                     // no header
		{"172.30.11.2:5", "garbage", "172.30.11.2"},              // unparsable hop
		{"[::ffff:172.30.11.2]:5", "2001:db8::1", "2001:db8::1"}, // mapped IPv6 peer
	}
	for _, c := range cases {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.RemoteAddr = c.remote
		if c.xff != "" {
			req.Header.Set("X-Forwarded-For", c.xff)
		}
		if got := b.clientIP(req); got != c.want {
			t.Errorf("remote %s xff %q: got %s, want %s", c.remote, c.xff, got, c.want)
		}
	}
	if _, err := parseTrustedProxies("not-an-ip"); err == nil {
		t.Fatal("expected an error for a bad proxy")
	}
}

func TestLockoutUsesForwardedAddressBehindTrustedProxy(t *testing.T) {
	cfg := testConfig("http://example.invalid")
	cfg.AuthFailureLimit = 1
	cfg.AuthFailureWindow = time.Minute
	cfg.TrustedProxies, _ = parseTrustedProxies("172.30.11.0/24")
	h := newBridge(cfg, nil).routes()
	proxy := "172.30.11.2:443"
	getModels(h, "wrong", proxy, map[string]string{"X-Forwarded-For": "1.1.1.1"})
	if res := getModels(h, "k1", proxy, map[string]string{"X-Forwarded-For": "1.1.1.1"}); res.Code != http.StatusTooManyRequests {
		t.Fatalf("the failing client must be locked, got %d", res.Code)
	}
	if res := getModels(h, "k1", proxy, map[string]string{"X-Forwarded-For": "2.2.2.2"}); res.Code != http.StatusOK {
		t.Fatalf("other clients behind the same proxy must not be locked, got %d", res.Code)
	}
}

func TestRateLimitSendsRetryAfter(t *testing.T) {
	cfg := testConfig("http://example.invalid")
	cfg.RateLimitPerKeyRPM = 1
	h := newBridge(cfg, nil).routes()
	doRequest(t, h, `{"model":"qwen3:8b","messages":[]}`)
	res := doRequest(t, h, `{"model":"qwen3:8b","messages":[]}`)
	if res.Code != http.StatusTooManyRequests || res.Header().Get("Retry-After") == "" {
		t.Fatalf("expected 429 with Retry-After, got %d %q", res.Code, res.Header().Get("Retry-After"))
	}
}

func TestSecurityHeaders(t *testing.T) {
	h := newBridge(testConfig("http://example.invalid"), nil).routes()
	res := getModels(h, "k1", "", nil)
	if res.Header().Get("Cache-Control") != "no-store" || res.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("missing security headers: %v", res.Header())
	}
}

func TestKeygen(t *testing.T) {
	var out bytes.Buffer
	if err := runKeygen([]string{"laptop"}, &out); err != nil {
		t.Fatal(err)
	}
	lines := strings.Fields(out.String())
	var key, entry string
	for _, f := range lines {
		if strings.HasPrefix(f, generatedKeyPrefix) {
			key = f
		}
		if strings.HasPrefix(f, "laptop:sha256:") {
			entry = f
		}
	}
	if len(key) != len(generatedKeyPrefix)+43 || entry == "" {
		t.Fatalf("unexpected keygen output: %s", out.String())
	}
	keys, err := parseKeyHashes(entry)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := matchKey(key, keys); !ok {
		t.Fatal("the generated entry must accept the generated key")
	}
	if err := runKeygen([]string{"bad name"}, &out); err == nil {
		t.Fatal("expected an error for a bad name")
	}
}
