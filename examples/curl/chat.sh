#!/usr/bin/env bash
# List the models LocalM serves, then ask one of them a question.
#   LOCALM_API_KEY=... examples/curl/chat.sh "Say hello"
set -euo pipefail

base="${LOCALM_BASE_URL:-http://127.0.0.1:8080/v1}"
key="${LOCALM_API_KEY:?Set LOCALM_API_KEY to one of the keys in API_KEYS}"
model="${LOCALM_MODEL:-qwen3:8b}"
prompt="${1:-Reply with one word: ready}"

echo "Models:"
curl -fsS -H "Authorization: Bearer $key" "$base/models"
echo

body="$(python3 -c 'import json,sys; print(json.dumps({"model": sys.argv[1], "messages": [{"role": "user", "content": sys.argv[2]}], "max_tokens": 200}))' "$model" "$prompt")"

echo "Answer:"
curl -fsS -H "Authorization: Bearer $key" -H 'Content-Type: application/json' \
  "$base/chat/completions" -d "$body"
echo
