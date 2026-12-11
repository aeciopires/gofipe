# Top-level Makefile: manages the developer toolchain shared by app/ and helm-chart/.
# Each component also has its own Makefile (cd app && make help, cd helm-chart && make help).
#
# Compatible with GNU Make 3.81+ (the version shipped with macOS).

SHELL := /bin/bash
.DEFAULT_GOAL := help

.PHONY: help check-deps install-deps version set-version check-version lint test screenshots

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
		/^[a-zA-Z0-9_.-]+:.*## / { printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2 }' $(MAKEFILE_LIST)
	@awk '/^## / { desc = substr($$0, 4); next } \
		/^[A-Z_][A-Z0-9_]* *[?]=/ && desc != "" { n = split($$0, kv, / *[?]= */); def = (n > 1 && kv[2] != "") ? kv[2] : "empty"; \
			if (def ~ /[$$][(](shell|if) /) def = "computed, see the Makefile"; \
			if (!found++) printf "\n\033[1mVariables (override with make TARGET VAR=value)\033[0m\n"; \
			printf "  \033[36m%-14s\033[0m %s (default: %s)\n", kv[1], desc, def } \
		{ desc = "" }' $(MAKEFILE_LIST)
	@echo
	@echo "Component targets: 'make -C app help' and 'make -C helm-chart help'"

check-deps: ## Check that every required software is installed (Docker included)
	@./scripts/deps.sh check

install-deps: ## Install OS packages, mise and the tools pinned in mise.toml (not Docker)
	@./scripts/deps.sh install

##@ Version (single source of truth: the VERSION file)

version: ## Print the app version (VERSION file)
	@./scripts/version.sh get

## New app version for set-version (X.Y.Z, without the "v" prefix)
NEW_VERSION ?=

set-version: ## Write NEW_VERSION in VERSION and update the chart appVersion and the docs
	@test -n "$(NEW_VERSION)" || { echo "[ERROR] Usage: make set-version NEW_VERSION=X.Y.Z"; exit 1; }
	@./scripts/version.sh set $(NEW_VERSION)

check-version: ## Check that the chart, CHANGELOG and docs match the VERSION file
	@./scripts/version.sh check

##@ Shortcuts (app/ and helm-chart/)

lint: ## Lint Go code, Dockerfile, shell scripts and the Helm chart
	$(MAKE) -C app lint
	$(MAKE) -C helm-chart lint
	mise exec -- shellcheck scripts/*.sh

test: ## Run Go tests and render the Helm chart (checks the image tag against VERSION)
	$(MAKE) -C app test
	$(MAKE) -C helm-chart test

screenshots: ## Retake the UI screenshots of the docs (docs/images/); needs Chrome/Chromium and internet
	$(MAKE) -C app screenshots
