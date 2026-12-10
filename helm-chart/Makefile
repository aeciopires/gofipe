# Makefile for the gofipe Helm chart. Requires Helm 4 (Helm 3 is no longer supported).
# helm, helm-docs and kubectl are pinned in ../mise.toml.
# Compatible with GNU Make 3.81+ (the version shipped with macOS).

SHELL := /bin/bash
.DEFAULT_GOAL := help

## Release name used by template, dry-run, install and uninstall
RELEASE   ?= gofipe
## Namespace used by template, dry-run, install and uninstall
NAMESPACE ?= gofipe

# Override with MISE_EXEC= to use the tools already on your PATH.
## Prefix that runs the tools pinned in ../mise.toml (MISE_EXEC= uses the tools on your PATH)
MISE_EXEC ?= mise exec --
HELM      := $(MISE_EXEC) helm
HELM_DOCS := $(MISE_EXEC) helm-docs

.PHONY: help check-deps install-deps check-helm check-version test lint template dry-run install uninstall package gen-docs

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
	@printf "\nUsage: make \033[36mTARGET\033[0m [VAR=value]\n"

check-deps: ## Check that every required software is installed
	@$(MAKE) --no-print-directory -C .. check-deps

install-deps: ## Install the required software (except Docker)
	@$(MAKE) --no-print-directory -C .. install-deps

check-helm:
	@version="$$($(HELM) version --short 2>/dev/null)"; \
	case "$$version" in \
	  v4.*) ;; \
	  *) echo "[ERROR] Helm 4 is required, found '$${version:-none}'. Run: make install-deps"; exit 1 ;; \
	esac

##@ Chart

lint: check-helm check-version ## Lint the chart (strict mode) and check appVersion against ../VERSION
	$(HELM) lint --strict .

check-version: ## Check that appVersion matches ../VERSION and image.tag is empty
	@../scripts/version.sh check

# The rendered image must be "<repository>:<VERSION>" (image.tag defaults to appVersion).
test: check-helm check-version ## Render the chart and check the image tag against ../VERSION
	@version="$$(../scripts/version.sh get)"; \
	image="$$($(HELM) template $(RELEASE) . --namespace $(NAMESPACE) | awk '$$1 == "image:" { gsub(/"/, "", $$2); print $$2; exit }')"; \
	if [ "$$image" != "aeciopires/gofipe:$$version" ]; then \
	  echo "[ERROR] rendered image is '$$image', expected 'aeciopires/gofipe:$$version'"; exit 1; \
	fi; \
	echo "[OK] rendered image: $$image"

template: check-helm ## Render the manifests locally
	$(HELM) template $(RELEASE) . --namespace $(NAMESPACE)

##@ Current cluster

dry-run: check-helm ## Simulate an install against the current cluster (server-side validation)
	$(HELM) upgrade --install $(RELEASE) . \
		--namespace $(NAMESPACE) \
		--create-namespace \
		--dry-run=server \
		--debug

install: check-helm ## Install/upgrade the chart in the current Kubernetes cluster
	$(HELM) upgrade --install $(RELEASE) . \
		--namespace $(NAMESPACE) \
		--create-namespace \
		--wait \
		--timeout 5m

uninstall: check-helm ## Uninstall the chart from the current Kubernetes cluster
	$(HELM) uninstall $(RELEASE) --namespace $(NAMESPACE)

##@ Package and docs

package: check-helm ## Package the chart into packages/
	$(HELM) package . -d packages

gen-docs: ## Regenerate README.md from values.yaml and README.md.gotmpl
	$(HELM_DOCS)
