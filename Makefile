# The same checks CI runs. `make check` runs the Go checks; `make help` lists every target.
.PHONY: help fmt fmt-check lint test build run e2e docker compose-check shellcheck vulncheck check

IMAGE ?= localm:local

help: ## List the targets
	@grep -E '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | sed 's/:.*## /\t/'

fmt: ## Format the Go code
	gofmt -w *.go

fmt-check: ## Fail if any Go file needs formatting
	@test -z "$$(gofmt -l *.go)" || { gofmt -l *.go; exit 1; }

lint: fmt-check ## Format check and static analysis
	go vet ./...

test: ## Run the tests with the race detector
	go test -race -count=1 ./...

build: ## Build the binary into ./localm
	go build -trimpath -o localm .

run: build ## Run the binary with the settings in .env
	set -a; [ -f .env ] && . ./.env; set +a; ./localm

e2e: ## End-to-end check against two pretend models (no GPU)
	scripts/e2e.sh

docker: ## Build the production image as $(IMAGE)
	docker build -t $(IMAGE) .

compose-check: ## Validate the Compose files, scripts and examples
	docker compose config --no-interpolate --quiet
	docker compose --profile tunnel -f docker-compose.yml -f docker-compose.linux.yml config --no-interpolate --quiet
	bash -n scripts/serve.sh
	bash -n examples/curl/chat.sh
	python3 -m py_compile examples/python/chat.py examples/fake-llm/fake_llm.py
	docker compose --env-file .env.example -f deploy/server/compose.yml -f deploy/server/compose.gpu.yml --profile observability config --quiet
	docker compose --env-file .env.example -f deploy/gateway/compose.yml config --quiet
	bash -n deploy/gateway/harden.sh
	bash -n deploy/gateway/gateway.sh

shellcheck: ## Lint the shell scripts (needs shellcheck)
	shellcheck --severity=warning scripts/*.sh scripts/screenshots/run.sh examples/curl/chat.sh deploy/gateway/*.sh

vulncheck: ## Known vulnerabilities in the code LocalM calls (needs network)
	go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...

check: lint test build ## Format, vet, test and build
