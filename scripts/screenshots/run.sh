#!/usr/bin/env bash
# Takes the pictures in docs/images from a real LocalM (see README.md next to this file).
# Needs Go, Python with Playwright and Chromium, Docker with Compose, and curl.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HERE="$ROOT/scripts/screenshots"
OUT="${OUT:-$ROOT/docs/images}"
WORK="$(mktemp -d)"
KEY="screenshot-key-not-a-secret"
BURST_KEY="screenshot-burst-key-not-a-secret"
# deploy/server reads the repository's .env, so this script writes one and removes it after.
COMPOSE=(docker compose --env-file "$ROOT/.env"
  -f "$ROOT/deploy/server/compose.yml" -f "$HERE/server.override.yml" --profile observability)
if [ -e "$ROOT/.env" ]; then
  echo "This script writes its own .env; move yours aside first." >&2
  exit 1
fi
PIDS=()
cleanup() {
  for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done
  "${COMPOSE[@]}" down -v --remove-orphans >/dev/null 2>&1 || true
  [ "${WROTE_ENV:-}" = 1 ] && unlink "$ROOT/.env" || true
}
trap cleanup EXIT
mkdir -p "$OUT"
cd "$ROOT"

echo "› end-to-end run, for the terminal picture"
go build -trimpath -o "$WORK/localm" .
LOCALM_BIN="$WORK/localm" scripts/e2e.sh 2>/dev/null | grep -v 'serving parrot' >"$WORK/e2e.txt"

echo "› LocalM in front of the parrot, for the Swagger UI"
FAKE_LLM_PORT=18300 python3 -I examples/fake-llm/fake_llm.py 2>/dev/null &
PIDS+=($!)
API_KEYS="$KEY" ALLOWED_MODELS=parrot LLM_PROVIDER=custom UPSTREAM_BASE_URL=http://127.0.0.1:18300/v1 \
  LISTEN_ADDR=127.0.0.1:18080 "$WORK/localm" 2>/dev/null &
PIDS+=($!)
for _ in $(seq 1 50); do curl -fsS http://127.0.0.1:18080/healthz >/dev/null 2>&1 && break; sleep 0.2; done

echo "› the GPU server stack with pretend models, for the dashboard"
cp .env.example "$ROOT/.env"
WROTE_ENV=1
sed -i "s/^API_KEYS=$/API_KEYS=$KEY,$BURST_KEY/; s/^ALLOWED_MODELS=$/ALLOWED_MODELS=parrot/" "$ROOT/.env"
"${COMPOSE[@]}" up -d --build --quiet-pull
for _ in $(seq 1 90); do curl -kfsS https://localhost/healthz >/dev/null 2>&1 && break; sleep 2; done
curl -kfsS https://localhost/healthz >/dev/null

echo "› three minutes of mixed traffic"
TRAFFIC=()
chat() { # key, body; runs in the background
  curl -ks -o /dev/null -H "Authorization: Bearer $1" -H 'Content-Type: application/json' \
    https://localhost/v1/chat/completions -d "$2" &
  TRAFFIC+=($!)
}
# A few requests without a key (401), well under the failed-auth lockout.
for _ in 1 2 3; do curl -ks -o /dev/null https://localhost/v1/models; done
start=$SECONDS
while [ $((SECONDS - start)) -lt 180 ]; do
  chat "$KEY" '{"model":"parrot","messages":[{"role":"user","content":"hello"}]}'
  chat "$KEY" '{"model":"parrot","stream":true,"messages":[{"role":"user","content":"stream me a few words"}]}'
  if [ $(((SECONDS - start) % 10)) -eq 0 ]; then
    chat "$KEY" '{"model":"not-allowed","messages":[{"role":"user","content":"hi"}]}' # 400
  fi
  if [ $(((SECONDS - start) % 60)) -lt 2 ]; then                     # once a minute, a burst
    for _ in $(seq 1 130); do                                          # over the key's limit: 429
      chat "$BURST_KEY" '{"model":"parrot","messages":[{"role":"user","content":"burst"}]}'
    done
  fi
  wait "${TRAFFIC[@]}" || true
  TRAFFIC=()
  sleep 1.5
done
sleep 10 # one more scrape

echo "› pictures"
python3 "$HERE/capture.py" --out "$OUT" --terminal "$WORK/e2e.txt" \
  --swagger http://127.0.0.1:18080/docs/ \
  --grafana "http://127.0.0.1:3000/d/localm-overview/localm-overview?orgId=1&from=now-5m&to=now&kiosk"
ls -l "$OUT"
