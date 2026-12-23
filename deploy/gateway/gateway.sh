#!/usr/bin/env bash
# Deploy and run the LocalM internet gateway (deploy/gateway): set up, start, manage keys, harden.
#
#   deploy/gateway/gateway.sh [--host user@server] [--dir path] <command> [options]
#
# Without --host, it acts on this machine (run it on the gateway server, from a checkout).
# With --host, it copies this checkout to the server over SSH (into --dir, default ~/localm),
# then runs the same command there, so the server needs neither git nor registry access.
#
# Commands:
#   init --domain D --ollama URL [--models a,b] [--key NAME] [--force]
#                        write .env with one hashed key (the key is shown once, never stored)
#   up                   build this checkout and start or update the stack
#   down                 stop the stack (certificates and settings are kept)
#   status               containers, health and readiness through Caddy
#   logs [service]       follow the logs (localm or caddy)
#   check KEY            end-to-end check: refusal without a key, models and a reply with KEY
#   key add NAME         new client key: printed once, only its digest is stored
#   key list             names of the accepted keys
#   key revoke NAME      stop accepting a key
#   harden --lan CIDR [--ssh-user USER]
#                        host firewall, LocalM egress pinned to Ollama, fail2ban, SSH (sudo)
#
# Docs: docs/deployment.md#an-internet-gateway
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
ENV_FILE="$ROOT/.env"
COMPOSE_FILE="$ROOT/deploy/gateway/compose.yml"
NAME_PATTERN='^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,62}$'

die() { echo "error: $*" >&2; exit 1; }
info() { echo "==> $*"; }
compose() { docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"; }
need_env() { [[ -f $ENV_FILE ]] || die "no $ENV_FILE yet: run 'init' first"; }
env_get() { sed -n "s/^$1=//p" "$ENV_FILE" | tail -1; }

env_set() { # env_set NAME VALUE: replace or append, keeping the file private
	local tmp
	tmp=$(mktemp "$ENV_FILE.XXXXXX")
	awk -v k="$1" -v v="$2" 'BEGIN{d=0} $0 ~ "^"k"=" {print k"="v; d=1; next} {print} END{if(!d) print k"="v}' "$ENV_FILE" >"$tmp"
	chmod 600 "$tmp"
	mv "$tmp" "$ENV_FILE"
}

new_key() { # prints: KEY DIGEST
	local key
	key="lm_$(head -c 32 /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n')"
	printf '%s %s\n' "$key" "$(printf %s "$key" | sha256sum | cut -d' ' -f1)"
}

show_key() {
	cat <<EOF

  New key "$1" (shown once; the gateway stores only its SHA-256 digest):

      $2

  Clients use base URL https://$(env_get LOCALM_DOMAIN)/v1 with header "Authorization: Bearer <key>".

EOF
}

# --- remote mode -------------------------------------------------------------------------------

HOST="" DIR="localm"
while [[ $# -gt 0 ]]; do
	case $1 in
	--host) HOST=${2:?--host needs user@server}; shift 2 ;;
	--dir) DIR=${2:?--dir needs a path}; shift 2 ;;
	*) break ;;
	esac
done
[[ $# -gt 0 ]] || { sed -n '2,/^set -euo/p' "$0" | sed '$d; s/^# \{0,1\}//'; exit 1; }

if [[ -n $HOST ]]; then
	command -v git >/dev/null || die "--host needs git to list the files to copy"
	info "copying this checkout to $HOST:$DIR"
	# Two connections in all (copy, then run): harden.sh rate-limits new SSH connections.
	(cd "$ROOT" && git ls-files -co --exclude-standard -z | tar --null -T - -czf -) |
		ssh "$HOST" "mkdir -p $(printf %q "$DIR") && chmod 700 $(printf %q "$DIR") && tar -xzf - -C $(printf %q "$DIR")"
	tty=() && [[ -t 0 ]] && tty=(-t)
	exec ssh "${tty[@]}" "$HOST" "cd $(printf %q "$DIR") && bash deploy/gateway/gateway.sh $(printf '%q ' "$@")"
fi

# --- commands ----------------------------------------------------------------------------------

cmd_init() {
	local domain="" ollama="" models="" name="admin" force=0
	while [[ $# -gt 0 ]]; do
		case $1 in
		--domain) domain=$2; shift 2 ;;
		--ollama) ollama=${2%/}; shift 2 ;;
		--models) models=$2; shift 2 ;;
		--key) name=$2; shift 2 ;;
		--force) force=1; shift ;;
		*) die "init: unknown option $1" ;;
		esac
	done
	[[ -n $domain && -n $ollama ]] || die "init needs --domain and --ollama (e.g. http://192.168.1.20:11434)"
	[[ $ollama =~ ^https?://[^/]+$ ]] || die "--ollama must be a base URL such as http://192.168.1.20:11434, without a path"
	[[ $name =~ $NAME_PATTERN ]] || die "--key: letters, digits, '.', '_' or '-'"
	[[ ! -f $ENV_FILE || $force == 1 ]] || die "$ENV_FILE exists; add --force to replace it"
	command -v docker >/dev/null || die "Docker is not installed"
	if [[ -z $models ]]; then
		info "no --models given: asking Ollama which models it has"
		models=$(curl -fsS -m 5 "$ollama/api/tags" | grep -o '"name":"[^"]*"' | cut -d'"' -f4 | paste -sd, -) ||
			die "could not reach $ollama/api/tags; check the address and Ollama's firewall, or pass --models"
		[[ -n $models ]] || die "Ollama has no models; pull one first or pass --models"
	fi
	read -r key digest < <(new_key)
	umask 077
	cat >"$ENV_FILE" <<EOF
# LocalM gateway settings, written by deploy/gateway/gateway.sh. Every setting: .env.example.
API_KEYS=
API_KEY_HASHES=$name:sha256:$digest
ALLOWED_MODELS=$models
LOCALM_DOMAIN=$domain
LLM_PROVIDER=ollama
OLLAMA_BASE_URL=$ollama
MAX_BODY_BYTES=8388608
MAX_TOKENS=8192
DEFAULT_MAX_TOKENS=2048
RATE_LIMIT_PER_KEY_RPM=120
RATE_LIMIT_PER_IP_RPM=120
AUTH_FAILURE_LIMIT=10
AUTH_FAILURE_WINDOW=15m
MAX_CONCURRENT_LLM=2
MAX_QUEUED_LLM=16
QUEUE_TIMEOUT=120s
UPSTREAM_TIMEOUT=10m
SERVER_WRITE_TIMEOUT=11m
CORS_ENABLED=false
EOF
	info "wrote $ENV_FILE (models: $models)"
	show_key "$name" "$key"
	echo "  Next: 'up' to start, then 'harden --lan <your LAN CIDR>' once."
}

cmd_up() {
	need_env
	[[ -n $(env_get LOCALM_DOMAIN) && -n $(env_get OLLAMA_BASE_URL) ]] || die "set LOCALM_DOMAIN and OLLAMA_BASE_URL in $ENV_FILE"
	info "building LocalM from this checkout and starting the stack"
	compose up -d --build --remove-orphans
	info "waiting for LocalM"
	for _ in $(seq 1 30); do
		if probe /healthz -f -o /dev/null 2>/dev/null; then break; fi
		sleep 2
	done
	cmd_status
}

# probe PATH [curl args]: through Caddy on this machine, with the real certificate and domain.
probe() {
	local path=$1 domain
	shift
	domain=$(env_get LOCALM_DOMAIN)
	curl -sS -m 15 --resolve "$domain:443:127.0.0.1" "$@" "https://$domain$path"
}

cmd_status() {
	need_env
	compose ps --format 'table {{.Service}}\t{{.Status}}'
	local code
	for path in /healthz /readyz; do
		code=$(probe "$path" -o /dev/null -w '%{http_code}' 2>/dev/null || true)
		printf '%-8s %s\n' "$path" "${code:-unreachable}"
	done
	[[ $code == 200 ]] || echo "  /readyz is not 200: check that Ollama answers at $(env_get OLLAMA_BASE_URL) from this server."
}

cmd_check() {
	need_env
	local key=${1:-} code model
	[[ -n $key ]] || die "check needs a client key"
	code=$(probe /v1/models -o /dev/null -w '%{http_code}')
	[[ $code == 401 ]] && echo "ok   no key is refused (401)" || die "expected 401 without a key, got $code"
	code=$(probe /v1/models -H "Authorization: Bearer $key" -o /dev/null -w '%{http_code}')
	[[ $code == 200 ]] && echo "ok   the key lists models" || die "the key was not accepted ($code)"
	model=$(env_get ALLOWED_MODELS | cut -d, -f1)
	code=$(probe /v1/chat/completions -m 300 -o /dev/null -w '%{http_code}' -H "Authorization: Bearer $key" \
		-H 'Content-Type: application/json' -d "{\"model\":\"$model\",\"max_tokens\":8,\"messages\":[{\"role\":\"user\",\"content\":\"Say ok\"}]}")
	[[ $code == 200 ]] && echo "ok   $model answered" || die "chat with $model returned $code"
}

key_names() { tr "," "\n" <<<"$(env_get API_KEY_HASHES)" | cut -d: -f1; }
has_key() { grep -qx -- "$1" <<<"$(key_names)"; }

restart_localm() {
	compose up -d --no-deps --force-recreate localm >/dev/null 2>&1 || die "LocalM did not restart; see 'logs localm'"
	info "LocalM restarted"
}

cmd_key() {
	need_env
	local sub=${1:-} name=${2:-} hashes
	hashes=$(env_get API_KEY_HASHES)
	case $sub in
	list)
		[[ -n $hashes ]] && tr ',' '\n' <<<"$hashes" | cut -d: -f1 || echo "(no hashed keys)"
		[[ -n $(env_get API_KEYS) ]] && echo "(plus plain keys in API_KEYS: consider replacing them)" || true
		;;
	add)
		[[ $name =~ $NAME_PATTERN ]] || die "key add NAME: letters, digits, '.', '_' or '-'"
		has_key "$name" && die "a key named $name exists; revoke it first"
		read -r key digest < <(new_key)
		env_set API_KEY_HASHES "${hashes:+$hashes,}$name:sha256:$digest"
		restart_localm
		show_key "$name" "$key"
		;;
	revoke)
		[[ -n $name ]] || die "key revoke NAME"
		has_key "$name" || die "no key named $name"
		local rest
		rest=$(tr ',' '\n' <<<"$hashes" | grep -v "^$name:" | paste -sd, - || true)
		[[ -n $rest || -n $(env_get API_KEYS) ]] || die "$name is the last key; add another first"
		env_set API_KEY_HASHES "$rest"
		restart_localm
		info "revoked $name"
		;;
	*) die "key add NAME | key list | key revoke NAME" ;;
	esac
}

cmd_harden() {
	need_env
	local lan="" user=${SUDO_USER:-$USER} url host ip port
	while [[ $# -gt 0 ]]; do
		case $1 in
		--lan) lan=$2; shift 2 ;;
		--ssh-user) user=$2; shift 2 ;;
		*) die "harden: unknown option $1" ;;
		esac
	done
	[[ -n $lan ]] || die "harden needs --lan, e.g. --lan 192.168.1.0/24 (SSH will only be allowed from there)"
	url=$(env_get OLLAMA_BASE_URL)
	host=${url#*://}; host=${host%%/*}; port=${host##*:}; host=${host%:*}
	[[ $port == "$host" || -z $port ]] && port=11434
	ip=$(getent ahostsv4 "$host" | awk 'NR==1{print $1}')
	[[ -n $ip ]] || die "cannot resolve the Ollama host $host"
	info "hardening: SSH from $lan for $user only; LocalM may reach $ip:$port only"
	sudo LAN="$lan" OLLAMA_IP="$ip" OLLAMA_PORT="$port" SSH_USER="$user" bash "$ROOT/deploy/gateway/harden.sh"
}

cmd=$1
shift
case $cmd in
init) cmd_init "$@" ;;
up) cmd_up ;;
down) need_env && compose down ;;
status) cmd_status ;;
logs) need_env && compose logs -f --tail 100 "$@" ;;
check) cmd_check "$@" ;;
key) cmd_key "$@" ;;
harden) cmd_harden "$@" ;;
*) die "unknown command $cmd (run without arguments for help)" ;;
esac
