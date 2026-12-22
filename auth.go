package main

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

// Client authentication: plain keys (API_KEYS) and hashed, named keys (API_KEY_HASHES), a lockout
// for addresses that keep failing, and the client address behind trusted proxies.
//
// Keys are compared by their SHA-256 digest in constant time, so a plain and a hashed key are
// checked the same way and the comparison never depends on a key's length. Generated keys carry
// 256 random bits, which makes a fast hash the right choice: there is nothing to brute-force.

const generatedKeyPrefix = "lm_"

var keyNamePattern = regexp.MustCompile(`^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$`)

// clientKey is one accepted key. id identifies it to the rate limiter; it is derived from the
// digest, never the key, and is never logged.
type clientKey struct {
	name   string
	digest [sha256.Size]byte
}

func (k clientKey) id() string { return hex.EncodeToString(k.digest[:8]) }

// parseKeyHashes reads API_KEY_HASHES: comma-separated "name:sha256:<64 hex>" entries
// ("name:<64 hex>" is accepted too).
func parseKeyHashes(raw string) ([]clientKey, error) {
	var keys []clientKey
	seen := map[string]bool{}
	for _, entry := range parseCSV(raw) {
		name, rest, ok := strings.Cut(entry, ":")
		if !ok || !keyNamePattern.MatchString(name) {
			return nil, fmt.Errorf("API_KEY_HASHES entry %q must look like name:sha256:<hex>", redactEntry(entry))
		}
		rest = strings.TrimPrefix(strings.ToLower(rest), "sha256:")
		digest, err := hex.DecodeString(rest)
		if err != nil || len(digest) != sha256.Size {
			return nil, fmt.Errorf("API_KEY_HASHES entry for %q needs a 64-character hex SHA-256 digest", name)
		}
		if seen[name] {
			return nil, fmt.Errorf("API_KEY_HASHES names %q twice", name)
		}
		seen[name] = true
		key := clientKey{name: name}
		copy(key.digest[:], digest)
		keys = append(keys, key)
	}
	return keys, nil
}

// redactEntry keeps a malformed entry out of error messages beyond its first characters, in case
// someone pasted a key where a digest belongs.
func redactEntry(entry string) string {
	if len(entry) > 8 {
		return entry[:8] + "…"
	}
	return entry
}

// clientKeys combines both settings into one list.
func clientKeys(plain []string, hashed []clientKey) []clientKey {
	keys := make([]clientKey, 0, len(plain)+len(hashed))
	for i, key := range plain {
		keys = append(keys, clientKey{name: "key-" + strconv.Itoa(i+1), digest: sha256.Sum256([]byte(key))})
	}
	return append(keys, hashed...)
}

// matchKey reports the id of the key whose digest matches token. Every key is compared, so the
// time taken does not reveal which (if any) matched.
func matchKey(token string, keys []clientKey) (string, bool) {
	if token == "" {
		return "", false
	}
	digest := sha256.Sum256([]byte(token))
	found := -1
	for i := range keys {
		if subtle.ConstantTimeCompare(digest[:], keys[i].digest[:]) == 1 {
			found = i
		}
	}
	if found < 0 {
		return "", false
	}
	return keys[found].id(), true
}

// authenticate checks the bearer key and writes the error itself when it fails. An address that
// failed AUTH_FAILURE_LIMIT times within AUTH_FAILURE_WINDOW gets 429 until the window ends,
// whatever key it sends, so guessing stays slow and noisy clients stay out of the logs.
func (b *Bridge) authenticate(w http.ResponseWriter, r *http.Request) (string, bool) {
	ip := b.clientIP(r)
	now := time.Now()
	if blocked, wait := b.authFailures.blocked(ip, now); blocked {
		w.Header().Set("Retry-After", retryAfterSeconds(wait))
		writeOpenAIError(w, http.StatusTooManyRequests, "too many failed authentication attempts", "rate_limit_error", "", "auth_rate_limited")
		return "", false
	}
	if token, ok := extractBearerToken(r.Header.Get("Authorization")); ok {
		if id, ok := matchKey(token, b.keys); ok {
			return id, true
		}
	}
	b.authFailures.record(ip, now)
	writeOpenAIError(w, http.StatusUnauthorized, "invalid authentication credentials", "authentication_error", "", "invalid_api_key")
	return "", false
}

func retryAfterSeconds(d time.Duration) string {
	seconds := int(d.Seconds() + 0.999)
	if seconds < 1 {
		seconds = 1
	}
	return strconv.Itoa(seconds)
}

// failureTracker counts failed attempts per address in a fixed window. A limit of zero turns it off.
type failureTracker struct {
	mu          sync.Mutex
	limit       int
	window      time.Duration
	entries     map[string]windowEntry
	nextCleanup time.Time
}

func newFailureTracker(limit int, window time.Duration) *failureTracker {
	return &failureTracker{limit: limit, window: window, entries: make(map[string]windowEntry), nextCleanup: time.Now().Add(window)}
}

func (f *failureTracker) blocked(id string, now time.Time) (bool, time.Duration) {
	if f.limit <= 0 {
		return false, 0
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	entry, ok := f.entries[id]
	if ok && now.Before(entry.reset) && entry.count >= f.limit {
		return true, entry.reset.Sub(now)
	}
	return false, 0
}

func (f *failureTracker) record(id string, now time.Time) {
	if f.limit <= 0 {
		return
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	if !now.Before(f.nextCleanup) {
		for key, entry := range f.entries {
			if !now.Before(entry.reset) {
				delete(f.entries, key)
			}
		}
		f.nextCleanup = now.Add(f.window)
	}
	entry, ok := f.entries[id]
	if !ok || !now.Before(entry.reset) {
		entry = windowEntry{reset: now.Add(f.window)}
	}
	entry.count++
	f.entries[id] = entry
}

// parseTrustedProxies reads TRUSTED_PROXIES: comma-separated addresses or CIDR ranges.
func parseTrustedProxies(raw string) ([]netip.Prefix, error) {
	var prefixes []netip.Prefix
	for _, item := range parseCSV(raw) {
		if strings.Contains(item, "/") {
			prefix, err := netip.ParsePrefix(item)
			if err != nil {
				return nil, fmt.Errorf("TRUSTED_PROXIES: %q is not an address or CIDR range", item)
			}
			prefixes = append(prefixes, prefix.Masked())
			continue
		}
		addr, err := netip.ParseAddr(item)
		if err != nil {
			return nil, fmt.Errorf("TRUSTED_PROXIES: %q is not an address or CIDR range", item)
		}
		prefixes = append(prefixes, netip.PrefixFrom(addr, addr.BitLen()))
	}
	return prefixes, nil
}

func (b *Bridge) trustedProxy(addr netip.Addr) bool {
	addr = addr.Unmap()
	for _, prefix := range b.cfg.TrustedProxies {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}

// clientIP is the peer address, or, when the peer is a trusted proxy, the right-most address in
// X-Forwarded-For that is not itself a trusted proxy. Addresses a client put further left are
// never believed. It is used for limits only and never logged.
func (b *Bridge) clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	peer, err := netip.ParseAddr(host)
	if err != nil || len(b.cfg.TrustedProxies) == 0 || !b.trustedProxy(peer) {
		return host
	}
	hops := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
	for i := len(hops) - 1; i >= 0; i-- {
		hop := strings.TrimSpace(hops[i])
		if hop == "" {
			continue
		}
		addr, err := netip.ParseAddr(hop)
		if err != nil {
			return host
		}
		if !b.trustedProxy(addr) {
			return addr.Unmap().String()
		}
	}
	return host
}

// runKeygen implements `localm keygen [name]`: a new random key, shown once, and the
// API_KEY_HASHES entry that accepts it. The key itself never needs to reach the server.
func runKeygen(args []string, out io.Writer) error {
	name := "client"
	if len(args) > 0 {
		name = args[0]
	}
	if !keyNamePattern.MatchString(name) {
		return errors.New("key name: letters, digits, '.', '_' or '-', at most 63 characters")
	}
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	key := generatedKeyPrefix + base64.RawURLEncoding.EncodeToString(raw)
	digest := sha256.Sum256([]byte(key))
	_, err := fmt.Fprintf(out, "key (give it to the client, it is not stored anywhere):\n  %s\nAPI_KEY_HASHES entry (add it to the gateway):\n  %s:sha256:%s\n", key, name, hex.EncodeToString(digest[:]))
	return err
}
