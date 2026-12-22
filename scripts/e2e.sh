#!/usr/bin/env bash
# End-to-end check with no GPU: two pretend models (one healthy, one "down"), LocalM in
# front of them with failover and metrics, and the examples as clients. CI runs it, and
# it replays chapters 1 to 4 of the tutorial (docs/tutorial/README.md).
#
#   scripts/e2e.sh            build ./localm, run every check, clean up
#   LOCALM_BIN=/path scripts/e2e.sh   test an existing binary
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
PIDS=()
cleanup() {
  for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup EXIT

ok() { printf '\033[32m✓\033[0m %s\n' "$*"; }
fail() {
  printf '\033[31m✗\033[0m %s\n' "$*" >&2
  echo "--- localm log" >&2; tail -n 20 "$WORK/localm.log" >&2 || true
  exit 1
}
wait_for() { for _ in $(seq 1 50); do curl -fsS "$1" >/dev/null 2>&1 && return 0; sleep 0.2; done; fail "nothing answered on $1"; }

BIN="${LOCALM_BIN:-}"
if [ -z "$BIN" ]; then
  (cd "$ROOT" && go build -trimpath -o "$WORK/localm" .)
  BIN="$WORK/localm"
fi

KEY="e2e-test-key-not-a-secret"
PORT=18180
METRICS_PORT=18181
BASE="http://127.0.0.1:$PORT/v1"

# Two pretend models: "down" answers 503 to every request, "up" answers normally.
FAKE_LLM_PORT=18101 FAKE_LLM_STATUS=503 FAKE_LLM_NAME=down python3 -I "$ROOT/examples/fake-llm/fake_llm.py" 2>"$WORK/down.log" &
PIDS+=($!)
FAKE_LLM_PORT=18102 FAKE_LLM_NAME=up python3 -I "$ROOT/examples/fake-llm/fake_llm.py" 2>"$WORK/up.log" &
PIDS+=($!)
wait_for http://127.0.0.1:18101/health
wait_for http://127.0.0.1:18102/health

cat >"$WORK/connections.yaml" <<YAML
connections:
  down:
    provider: custom
    base_url: http://127.0.0.1:18101/v1
    priority: 100
    trust: local
    capabilities: [chat_completions, responses, embeddings, streaming, tools]
  up:
    provider: custom
    base_url: http://127.0.0.1:18102/v1
    priority: 50
    trust: local
    capabilities: [chat_completions, responses, embeddings, streaming, tools]
YAML

API_KEYS="$KEY" ALLOWED_MODELS=parrot LOCALM_CONFIG="$WORK/connections.yaml" \
  LISTEN_ADDR="127.0.0.1:$PORT" METRICS_ADDR="127.0.0.1:$METRICS_PORT" \
  RATE_LIMIT_PER_KEY_RPM=1000 "$BIN" >"$WORK/localm.log" 2>&1 &
PIDS+=($!)
wait_for "http://127.0.0.1:$PORT/healthz"
ok "LocalM is up in front of two pretend models"

code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE/models")"
[ "$code" = "401" ] || fail "expected 401 without a key, got $code"
ok "No key, no entry (401)"

code="$(curl -s -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' \
  "$BASE/chat/completions" -d '{"model":"llama-not-allowed","messages":[{"role":"user","content":"hi"}]}')"
[ "$code" = "400" ] || fail "expected 400 for a model outside ALLOWED_MODELS, got $code"
ok "Models outside the allowlist are refused (400)"

export LOCALM_BASE_URL="$BASE" LOCALM_API_KEY="$KEY" LOCALM_MODEL=parrot
answer="$("$ROOT/examples/curl/chat.sh" "hello e2e")"
grep -q 'hello e2e' <<<"$answer" || fail "the curl example got no answer: $answer"
ok "curl example: the parrot answered, after failing over from 'down'"

answer="$(python3 -I "$ROOT/examples/python/chat.py" "streaming works")"
grep -q 'streaming works' <<<"$answer" || fail "the Python example got no stream: $answer"
ok "Python example: streamed answer"

tool="$(curl -fsS -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' "$BASE/chat/completions" \
  -d '{"model":"parrot","messages":[{"role":"user","content":"weather?"}],"tools":[{"type":"function","function":{"name":"get_weather","parameters":{"type":"object","properties":{}}}}]}')"
grep -q '"get_weather"' <<<"$tool" || fail "expected a tool call, got: $tool"
ok "Tool calls pass through untouched"

metrics="$(curl -fsS "http://127.0.0.1:$METRICS_PORT/metrics")"
grep -q '^localm_failovers_total [1-9]' <<<"$metrics" || fail "expected failovers in the metrics"
grep -q 'localm_connection_paused{connection="down"} 1' <<<"$metrics" || fail "expected 'down' to be paused"
grep -q 'localm_upstream_attempts_total{connection="up",outcome="ok"}' <<<"$metrics" || fail "expected answers from 'up'"
if grep -q "$KEY" <<<"$metrics"; then fail "metrics must never show a key"; fi
ok "Metrics show the failover and the paused connection, and no secrets"

code="$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/metrics")"
[ "$code" != "200" ] || fail "the public port must not serve metrics"
ok "Metrics stay off the public port"

echo
ok "All end-to-end checks passed"
