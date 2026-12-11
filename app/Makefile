#---------------------------
# VARIABLES
#---------------------------
# Compatible with GNU Make 3.81+ (the version shipped with macOS).

# Single source of truth: the VERSION file in the repository root.
# To release a new version run "make set-version NEW_VERSION=X.Y.Z" in the root.
VERSION := $(shell ../scripts/version.sh get)
ifeq ($(VERSION),)
$(error Invalid or missing ../VERSION file. See scripts/version.sh)
endif
# Build date written in the "date_create" and "org.opencontainers.image.created" labels
BUILD_DATE := $(shell date -u +%Y-%m-%dT%H:%M:%SZ)

APP_NAME := gofipe
BIN_FILE := bin/$(APP_NAME)
PATH_DOCKERFILE := ./Dockerfile
## Docker Hub account of the image
DOCKER_HUB_ACCOUNT ?= aeciopires
IMAGE := $(DOCKER_HUB_ACCOUNT)/$(APP_NAME)

# /bin/bash exists on both Ubuntu and macOS
SHELL := /bin/bash
.DEFAULT_GOAL := help

# Tools (go, golangci-lint, trivy...) are pinned in ../mise.toml.
# Override with MISE_EXEC= to use the tools already on your PATH.
## Prefix that runs the tools pinned in ../mise.toml (MISE_EXEC= uses the tools on your PATH)
MISE_EXEC ?= mise exec --

# Platforms supported. Reference: https://docs.docker.com/build/building/multi-platform/
SUPPORTED_PLATFORMS := linux/amd64,linux/arm/v6,linux/arm/v7,linux/arm64
BUILDER_NAME := multi-platform-builder

LDFLAGS := -s -w -X main.appVersion=$(VERSION)

# References about docker buildx:
# https://docs.docker.com/build/building/multi-platform/
# https://docs.docker.com/reference/cli/docker/buildx/build

.PHONY: help check-deps install-deps requirements run build test cover lint vuln fmt \
        update-deps clean version screenshots image image-local scan up down logs recreate compose-up compose-down

#---------------------------
# HELP / DEPENDENCIES
#---------------------------

##@ General

# Self-documented help. To show a new target in the help, add a comment
# starting with "##" on the line of the target ("target: ## Description").
# "##@ Name" starts a new section. Variables that can be overridden from the
# command line are documented with a "## Description" line just above the
# "VAR ?= value" line (a comment on the same line would add spaces to the
# value). Plain explanations use a single "#".
help: ## Show this help
	@awk 'BEGIN { FS = ":.*## " } \
		/^##@/ { printf "\n\033[1m%s\033[0m\n", substr($$0, 5); next } \
		/^[a-zA-Z0-9_.-]+:.*## / { printf "  \033[36m%-20s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@awk '/^## / { desc = substr($$0, 4); next } \
		/^[A-Z_][A-Z0-9_]* *[?]=/ && desc != "" { n = split($$0, kv, / *[?]= */); def = (n > 1 && kv[2] != "") ? kv[2] : "empty"; \
			if (def ~ /[$$][(](shell|if) /) def = "computed, see the Makefile"; \
			if (!found++) printf "\n\033[1mVariables (override with make TARGET VAR=value)\033[0m\n"; \
			printf "  \033[36m%-20s\033[0m %s (default: %s)\n", kv[1], desc, def } \
		{ desc = "" }' $(MAKEFILE_LIST)
	@printf "\nUsage: make \033[36mTARGET\033[0m [VAR=value]\n"

check-deps: ## Check that every required software is installed
	@$(MAKE) --no-print-directory -C .. check-deps

install-deps: ## Install the required software (except Docker)
	@$(MAKE) --no-print-directory -C .. install-deps

# Kept for backward compatibility
requirements: check-deps

#---------------------------
# GO
#---------------------------

##@ Go

run: ## Run the app locally on http://localhost:8080 (PORT env var overrides)
	$(MISE_EXEC) go run .

build: ## Build the binary into bin/gofipe
	CGO_ENABLED=0 $(MISE_EXEC) go build -trimpath -ldflags "$(LDFLAGS)" -o $(BIN_FILE) .

# The race detector (-race) needs cgo, that is, a C compiler such as gcc or clang.
# "go env CGO_ENABLED" prints 0 when there is no C compiler: then the tests run
# without -race and a warning is shown (install gcc to enable it).
test: ## Run unit tests (with the race detector when a C compiler is available)
	@if [ "$$($(MISE_EXEC) go env CGO_ENABLED)" = "1" ]; then race="-race"; else \
	  race=""; echo "[WARN] cgo is disabled (no C compiler such as gcc): running the tests without -race"; fi; \
	echo "go test $$race -count=1 ./..."; \
	$(MISE_EXEC) go test $$race -count=1 ./...

cover: ## Run tests and show coverage per function
	$(MISE_EXEC) go test -count=1 -coverprofile=bin/coverage.out ./...
	$(MISE_EXEC) go tool cover -func=bin/coverage.out

lint: ## Run golangci-lint and hadolint
	$(MISE_EXEC) golangci-lint run ./...
	$(MISE_EXEC) hadolint $(PATH_DOCKERFILE)

vuln: ## Scan Go dependencies and stdlib for known vulnerabilities
	$(MISE_EXEC) govulncheck ./...

fmt: ## Format Go code
	$(MISE_EXEC) golangci-lint fmt ./...

update-deps: ## Update Go module dependencies to their latest versions
	$(MISE_EXEC) go get -u ./...
	$(MISE_EXEC) go mod tidy

version: ## Print the version read from ../VERSION
	@echo $(VERSION)

clean: ## Remove build artifacts
	rm -rf bin/

#---------------------------
# DOCS
#---------------------------

##@ Docs

## Port of the temporary gofipe server started by "make screenshots"
SCREENSHOTS_PORT ?= 18081
## Chrome or Chromium binary used by "make screenshots" (empty: detected automatically)
CHROME_PATH ?=

# Builds gofipe, starts it on SCREENSHOTS_PORT, runs screenshots/screenshots.mjs
# (puppeteer-core + the local Chrome/Chromium + the real FIPE API, so it needs
# internet) and stops the server, even when the script fails (trap EXIT).
screenshots: build ## Retake the UI screenshots of the docs (docs/images/); needs Chrome/Chromium and internet
	cd screenshots && $(MISE_EXEC) npm ci --no-audit --no-fund --loglevel=error
	@PORT=$(SCREENSHOTS_PORT) ./$(BIN_FILE) > bin/screenshots-server.log 2>&1 & pid=$$!; \
	trap 'kill $$pid 2>/dev/null' EXIT; \
	for i in $$(seq 1 50); do \
	  curl -fs http://localhost:$(SCREENSHOTS_PORT)/health/ready > /dev/null && break; \
	  kill -0 $$pid 2>/dev/null || { echo "[ERROR] gofipe did not start, see bin/screenshots-server.log"; exit 1; }; \
	  sleep 0.2; \
	done; \
	BASE_URL=http://localhost:$(SCREENSHOTS_PORT) OUT_DIR="$(CURDIR)/../docs/images" CHROME_PATH="$(CHROME_PATH)" \
	  $(MISE_EXEC) node screenshots/screenshots.mjs
	cp ../docs/images/ui-desktop-light.png images/gofipe.png

#---------------------------
# DOCKER IMAGE
#---------------------------

##@ Docker image

image: check-deps ## Build and push the multi-arch image to Docker Hub, then scan it with trivy
	@test -f $(PATH_DOCKERFILE) || { echo "[ERROR] File not found: $(PATH_DOCKERFILE)"; exit 1; }
	@set -e; \
	read -rp 'Username of Docker Hub: ' user; \
	read -rsp 'Password/token of Docker Hub: ' pass; echo; \
	printf '%s' "$$pass" | docker login -u "$$user" --password-stdin; \
	docker buildx inspect $(BUILDER_NAME) >/dev/null 2>&1 || \
	  docker buildx create --name $(BUILDER_NAME) --platform="$(SUPPORTED_PLATFORMS)"; \
	docker buildx build --builder $(BUILDER_NAME) --push \
	  --platform="$(SUPPORTED_PLATFORMS)" \
	  --build-arg VERSION=$(VERSION) \
	  --build-arg BUILD_DATE=$(BUILD_DATE) \
	  -t "$$user/$(APP_NAME):$(VERSION)" \
	  -t "$$user/$(APP_NAME):latest" \
	  -f $(PATH_DOCKERFILE) .; \
	$(MISE_EXEC) trivy image "$$user/$(APP_NAME):$(VERSION)"

image-local: ## Build the image for the local platform only (no push)
	docker build --build-arg VERSION=$(VERSION) --build-arg BUILD_DATE=$(BUILD_DATE) -t $(IMAGE):$(VERSION) -f $(PATH_DOCKERFILE) .

scan: ## Scan the local image with trivy (run image-local first)
	$(MISE_EXEC) trivy image --severity HIGH,CRITICAL $(IMAGE):$(VERSION)

#---------------------------
# RUN CONTAINERS
#---------------------------

##@ Run containers

up: ## Run the published image in background and follow the logs
	docker run -d -p 8080:8080 --rm --name $(APP_NAME) "$(IMAGE):$(VERSION)"
	$(MAKE) logs

down: ## Stop the container
	docker stop $(APP_NAME)

logs: ## Follow the container logs
	docker logs -f $(APP_NAME)

recreate: ## Recreate the container
	-$(MAKE) down
	$(MAKE) up

##@ Observability stack (Docker Compose)

# The compose file reads the version and the build date from these variables.
compose-up: ## Start gofipe + OTel Collector, Prometheus, Loki, Tempo, Jaeger, Grafana (Docker Compose)
	GOFIPE_VERSION=$(VERSION) BUILD_DATE=$(BUILD_DATE) docker compose up -d --build

compose-down: ## Stop the Docker Compose stack
	GOFIPE_VERSION=$(VERSION) docker compose down
