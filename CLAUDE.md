# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository layout

This repo has two independent, top-level components — treat them separately:

- `app/` — the Go web application (single-binary Go server + vanilla JS/HTML frontend).
- `helm-chart/` — a Helm 4 chart to deploy `app/`'s Docker image to Kubernetes.

Shared tooling at the root:

- `mise.toml` — the single source of truth for tool versions (Go, golangci-lint, govulncheck, Helm 4, helm-docs, kubectl, trivy, hadolint, shellcheck, Node.js — Node only for `make screenshots`). Docker/Docker Compose are installed separately and are not in mise.
- `VERSION` — the **single source of truth for the app version** (plain semver, no `v` prefix). Never hardcode the app version elsewhere: `app/Makefile` reads it (`-ldflags`, image tag, `--build-arg VERSION`/`BUILD_DATE` for the Docker labels), `make -C app compose-up` exports it as `GOFIPE_VERSION` for `app/docker-compose.yaml` (plain `docker compose` builds the tag `dev`), and `helm-chart/values.yaml` `image.tag` stays empty so the chart deploys `Chart.yaml` `appVersion`.
- `scripts/version.sh` — `get`, `set X.Y.Z` (writes `VERSION`, `Chart.yaml` `appVersion` and the image tag in `README.md`, `docs/06-observability.md`, `docs/07-deployment.md`) and `check` (fails if `appVersion`, an empty `image.tag`, the `# vX.Y.Z` CHANGELOG section or those docs disagree with `VERSION`). Same Bash 3.2/BSD sed rules as `deps.sh`.
- `Makefile` — `check-deps`, `install-deps` (both call `scripts/deps.sh`), `version` / `set-version NEW_VERSION=X.Y.Z` / `check-version` (call `scripts/version.sh`), plus aggregate `lint` and `test` (both check the version).
- `scripts/deps.sh` — supports Ubuntu 22.04/24.04/26.04 (amd64) and macOS (amd64/arm64). Keep it Bash 3.2 compatible (macOS default shell) and shellcheck-clean.
- `docs/` — beginner-oriented docs (analogies + Mermaid diagrams, UI screenshots in `docs/images/`). Update them when behaviour/architecture changes, and run `make screenshots` (root or `app/`) when the UI changes: `app/screenshots/screenshots.mjs` (puppeteer-core pinned in its `package-lock.json`, local Chrome/Chromium found automatically or via `CHROME_PATH`, real FIPE API) rewrites the 12 PNGs of `docs/images/` and `app/images/gofipe.png`, and fails on unexpected browser console errors (JS errors, CSP violations). Add new UI states to that script rather than taking screenshots by hand.
- `docs/logos/` — the five logo proposals and the decision record (`README.md`): proposal 2, the price tag, is the chosen logo, copied to `app/static/img/logo.svg`. To change the logo, update that record too.

All Makefiles must stay compatible with GNU Make 3.81 (macOS): no `.ONESHELL`, no `.SHELLFLAGS`; multi-line recipes use `\` continuations. Tools are invoked through `$(MISE_EXEC)` (`mise exec --`, overridable with `MISE_EXEC=`).

## `app/` — Go application

### Commands

All commands run from `app/` (`make help` lists everything).

```bash
cd app
make run            # go run . — serves on :8080 (PORT env var overrides)
make build          # bin/gofipe with -ldflags "-X main.appVersion=$(VERSION)" (VERSION read from ../VERSION)
make test           # go test -race ./... (without -race and with a warning when there is no C compiler: -race needs cgo)
make lint           # golangci-lint (config: .golangci.yml) + hadolint Dockerfile
make vuln           # govulncheck
make update-deps    # go get -u ./... && go mod tidy
make image-local scan   # local docker build + trivy
make image          # interactive Docker Hub login, multi-arch buildx push, trivy scan
make up / down / logs / recreate / compose-up / compose-down
make screenshots    # build, start gofipe on SCREENSHOTS_PORT (18081), run screenshots/screenshots.mjs, stop it
```

Tests live in `app/main_test.go` and use an `httptest` fake FIPE server (via `config.FipeBaseURL`) — they never hit the internet. Add tests there for new handlers.

When cutting a release: `make set-version NEW_VERSION=X.Y.Z` (root), add the `# vX.Y.Z` section to `app/CHANGELOG.md`, bump the chart `version` if the chart changed and run `make -C helm-chart gen-docs`. `make check-version` (part of `make lint` and `make test`) must pass. The Dockerfile labels `version`, `date_create`, `org.opencontainers.image.version` and `org.opencontainers.image.created` come from the `VERSION`/`BUILD_DATE` build args, never hardcode them.

### Go conventions

- Go version is 1.27 (`go.mod`, `mise.toml`, `golang:` image in `Dockerfile` must match).
- **Always use the `modern-go-guidelines:use-modern-go` skill (JetBrains Modern Go Guidelines, https://github.com/JetBrains/go-modern-guidelines) whenever creating, modifying, refactoring, reviewing/analyzing or testing Go code** in this repo. Before touching a `.go` file, run the skill's `list` subcommand for that file (Go version is resolved from `app/go.mod`), read the full output, and apply every guideline that fits; call `explain <id>` before deciding to skip a relevant one. Treat its output as authoritative over older patterns in nearby code. The same applies to reviews: flag code that misses an applicable guideline.
- Idioms already in use: method-aware `ServeMux` patterns, `cmp.Or`, `errors.AsType`, `encoding/json/v2` for new JSON code, built-in `min`/`max`, `slices`/`maps`, `log/slog`, `slog.NewMultiHandler`, typed atomics (`atomic.Bool`), `wg.Go`, `t.Context()`.
- Logging: JSON `slog` only, created by `setupTelemetry`. Inside request handling log with the `*Context` variants (`slog.WarnContext(r.Context(), ...)`) so `trace_id`/`span_id` are added; keep field names stable (`msg`, `route`, `status` as a number, `duration_ms`) because Loki dashboards/queries parse them with `| json`.
- `make lint` must report 0 issues. gosec false positives are annotated inline with a justification.

### Architecture

Single `package main` split by responsibility, implementing a **BFF (Backend for Frontend)**:

- `main.go` — `config` from env (`PORT`, `FIPE_BASE_URL`, `FIPE_API_TOKEN`, `SHUTDOWN_DELAY`), `newServer`, `run` (calls `setupTelemetry`, binds the listener, sets `ready`; on SIGINT/SIGTERM sets `ready=false`, sleeps `SHUTDOWN_DELAY`, `Shutdown` with 15s timeout, flushes telemetry). `templates/` and `static/` are embedded with `//go:embed` — the binary is self-contained, the Dockerfile copies only the binary.
- `handlers.go` — `securityHeaders` (CSP, `nosniff`, `Referrer-Policy`, `X-Frame-Options`, COOP on every response); `cachedGet` only caches bodies that are valid JSON (`jsontext.Value.IsValid`). `server.routes()` registers `GET /{$}`, `GET /static/` (no dir listing), `GET /health` + `GET /health/live` (liveness, static `{"status": "ok"}`), `GET /health/ready` (readiness: 503 `{"status": "unavailable"}` while `server.ready` is false — never checks FIPE), `GET /metrics` (OpenMetrics, needed for exemplars), `GET /api/brands|models|years|price|priceHistory`, wrapped as `traceHandler(instrument(securityHeaders(mux)))`. Input is validated (`vehicleTypes`, `idPattern`) before building upstream paths — never interpolate unvalidated query values into FIPE URLs. `writeError` maps errors to 400/404/429/502/504 and never leaks upstream details.
- `fipe.go` — `fipeClient.get(ctx, path)` (shared client, 10s timeout, `X-Subscription-Token` when a token is set, 5 MiB body limit — a larger body is an error, never silently truncated), `*upstreamError`, `PriceResponse` (FIPE uses `fuelAcronym`), `parseFipePrice` (handles `1.234,56`, `1,234.56`, `71.229`).
- `cache.go` — `ttlCache` with `get`/`set`/`purgeExpired` and a janitor goroutine. Keys are plain strings like `"brands:cars"`, `"years:cars:59:5940"`, `"price:..."`, `"history:type:codeFipe:yearId"` — keep new cached endpoints consistent. TTLs: brands/models 12h, years 24h, price 1h, history 6h.
- `/api/priceHistory` first fetches the current price (to get `codeFipe`) and then the real FIPE v2 endpoint `/{type}/{codeFipe}/years/{yearId}/history` (`priceHistory` array). Free tier returns ~3 months; a token may return more. On failure it falls back to the current price as a single entry. Response shape `{"history":[PriceResponse...]}` newest first; `months` clamped to 1..24.
- `telemetry.go` — `setupTelemetry` (JSON slog to stdout always; when `OTEL_EXPORTER_OTLP_ENDPOINT`/`_TRACES_`/`_LOGS_ENDPOINT` is set and `OTEL_SDK_DISABLED!=true`: OTLP/HTTP tracer + logger providers, `slog.NewMultiHandler(stdout, otlpJSONHandler)` — the OTLP log body is the same JSON line), `traceContextHandler` (top-level `trace_id`/`span_id`), `traceHandler` (`otelhttp` server spans named `METHOD /route`, skips `/metrics` and `/health*`), `tracedTransport` (`FIPE GET` client spans with `peer.service="fipe-api"`). Tests never enable exporters.
- `metrics.go` — Prometheus metrics (`fipe_http_requests_total`, `fipe_http_request_duration_seconds` histogram with `trace_id` exemplars, `fipe_search_stats`, `fipe_price_min`/`fipe_price_max`, `fipe_fuel_count`, `fipe_brand_search_count`), `instrument()` middleware (labels = matched route from `r.Pattern`, unknown methods → `OTHER`; also writes the JSON access log `msg="http request"` except for `/metrics` and `/health*`) and `priceTracker` (real min/max). Only `handlePrice` records business metrics, after a successful lookup, using brand/model **from the FIPE response** (never client input) to bound cardinality. Follow this pattern for new business endpoints.
- Health endpoints: `/health` is used by the Docker `HEALTHCHECK`; the Helm chart uses `/health/live` (startup + liveness) and `/health/ready` (readiness). Don't change paths or shapes without updating `app/Dockerfile` and `helm-chart/values.yaml`.

Frontend (`templates/index.html` + `static/js/theme.js` + `static/js/app.js` + `static/css/style.css` + `static/img/logo.svg`) is plain HTML with vanilla JS calling `/api/*` — no build step. It must stay **self-contained**: no CDN, no framework, no web fonts, no external URLs except plain links; no inline `<script>`, `<style>` or `style=""` (the `securityHeaders` middleware sends a strict `Content-Security-Policy`: `'self'` only; `TestIndexIsSelfContained`/`TestSecurityHeaders` check it). The price chart is an SVG drawn by `app.js` (`drawChart`).

- **Design: Material 3.** Use only the `--md-sys-*` tokens of `style.css` (colors generated with material-color-utilities, scheme Tonal Spot, seed `#2563EB`; each token is `light-dark(light, dark)`), never raw colors. The default theme is **dark** (not `prefers-color-scheme`); the top app bar theme picker (two radios, "Light | Dark", active one filled + ✓; don't go back to a single ambiguous sun/moon icon button) stores the user's choice as `gofipe-theme` in `localStorage` and `theme.js` always sets `html[data-theme]` (saved value or `dark`) before the first paint. New components follow M3 (state layers, shapes, type scale) and must work in both themes.
- **Accessibility (WCAG 2.2 AA) is required**: native controls or ARIA APG patterns with `<label for>`, landmarks and heading order, visible `:focus-visible`, 48px touch targets, `role="status"` announcements (`announce()`) for async updates and the snackbar (`role="alert"`) for errors (no `alert()`), text alternatives for visuals (chart summary + data table), not color alone, `prefers-reduced-motion` and `forced-colors` support.
- The 4 search fields are filterable comboboxes (`combobox()` in `app.js`, ARIA 1.2 combobox + listbox, automatic selection of the first match): typing filters by every typed letter, ignoring case, accents and punctuation, with start-of-text matches first. The hidden `<select>` stays the source of truth (options, value, `change` event), so code that loads data keeps using `select.value`; don't go back to plain `<select>`s, whose type-ahead only matches the first letters.
- Async requests go through `fetchJSON(step, url)`, which aborts the previous request of the same step so stale answers never overwrite newer selections.

Docker image: multi-stage, `golang:1.27.5-alpine` builder cross-compiling for `linux/amd64,arm/v6,arm/v7,arm64`, `alpine:3.25.0` runtime, non-root UID 10001, `HEALTHCHECK`.

Local observability stack (`app/docker-compose.yaml`, project name `gofipe`, host ports overridable via `GOFIPE_PORT`, `GRAFANA_PORT`, `PROMETHEUS_PORT`, `JAEGER_PORT`, `LOKI_PORT`, `TEMPO_PORT`, `OTLP_GRPC_PORT`, `OTLP_HTTP_PORT`): gofipe → OTel Collector contrib (`observability/otel-collector/config.yaml`, exporters `otlp_grpc/tempo`, `otlp_grpc/jaeger`, `otlp_http/loki`) → Tempo (`observability/tempo/tempo.yaml`, metrics generator remote-writes span metrics/service graph to Prometheus), Jaeger (default all-in-one config) and Loki (`observability/loki/config.yaml`, native OTLP). Prometheus (`observability/prometheus/prometheus.yml`, flags `--web.enable-remote-write-receiver --enable-feature=exemplar-storage`) scrapes gofipe and the stack. Grafana provisioning in `observability/grafana/provisioning/` (data source UIDs `prometheus`, `loki`, `tempo` with exemplar/derived-field/traces-to-logs links) loads every JSON in `dashboard/` (`gofipe-overview.json` home, `gofipe-logs.json`, `gofipe-traces.json`, `dash-grafana.json` = business). Jaeger is intentionally **not** a Grafana data source: Grafana's Jaeger plugin needs Jaeger's legacy `/api/*`, removed in Jaeger 2.21+. When bumping these images, run the stack and check each service's logs (config keys change between versions) and that every dashboard panel returns data.

## `helm-chart/` — Kubernetes deployment

### Commands

All commands run from `helm-chart/` and use the Helm 4 / helm-docs pinned in `mise.toml` (Helm 3 is not supported; `check-helm` enforces v4):

```bash
cd helm-chart
make lint         # check-version + helm lint --strict .
make template     # helm template gofipe . --namespace gofipe
make test         # check-version + helm template, checks that the rendered image is aeciopires/gofipe:<VERSION>
make dry-run      # helm upgrade --install --dry-run=server --debug (needs a cluster)
make install      # helm upgrade --install gofipe . --namespace gofipe --create-namespace --wait
make uninstall    # helm uninstall gofipe --namespace gofipe
make package      # package chart into packages/
make gen-docs     # regenerate README.md from values.yaml + README.md.gotmpl via helm-docs — do not hand-edit README.md's generated tables
```

`RELEASE=` and `NAMESPACE=` override the defaults.

### Structure notes

- `helm-chart/README.md` is generated by `helm-docs` from `values.yaml` comments (`# --` doc comments) and `README.md.gotmpl`. After changing `values.yaml`, run `make gen-docs` rather than editing `README.md` directly.
- Chart version (`Chart.yaml` `version`, bumped by hand) and app version (`Chart.yaml` `appVersion`, written from the root `VERSION` file by `make set-version`) are versioned independently. Keep `values.yaml` `image.tag` empty: it defaults to `appVersion`.
- `kubeVersion: >=1.29.0-0`; templates only use current APIs (`networking.k8s.io/v1`, `autoscaling/v2`, `policy/v1`).
- Secure defaults: pod runs as UID 10001, `readOnlyRootFilesystem`, all capabilities dropped, `automountServiceAccountToken: false`. The container gets `PORT` from `containerPort`; extra variables (e.g. `FIPE_API_TOKEN` from a Secret) go in `env`.
- Probes: `startupProbe` and `livenessProbe` → `/health/live`, `readinessProbe` → `/health/ready`. `shutdownDelay` (default `5s`) is passed as `SHUTDOWN_DELAY` and must stay below `terminationGracePeriodSeconds` minus ~15s. The deployment always sets `PORT`, `SHUTDOWN_DELAY` and `OTEL_SERVICE_NAME`; tracing is enabled by adding `OTEL_EXPORTER_OTLP_ENDPOINT` to `env`.
- Cloud-specific optional resources are gated by values flags: `ingress.createGcpManagedCertificate` / `createCertManagerIssuer` (`templates/gcp-certificate.yaml`, `templates/cert-manager-issuer.yaml`), `service.createGcpBackendAndFrontendConfig` (`templates/gcp-backend-frontend-config.yaml`). Ingress annotation examples for AWS ALB / nginx / GCP are commented in `values.yaml`.
- `serviceMonitor.enabled` (Prometheus Operator) and `podDisruptionBudget.enabled` are off by default.

## Contribution workflow

See `CONTRIBUTING.md` for the fork/branch/PR flow. Before committing run `make lint` and `make test` from the root. Update `app/CHANGELOG.md` for app changes (`# Unreleased` until a release; then `make set-version` and the `# vX.Y.Z` section). `REQUIREMENTS.md` documents environment setup with mise.

**Makefile help:** `make help` (the default goal) of every Makefile (root, `app/` and `helm-chart/`) is self-documented: it lists the targets by section and the overridable variables, read from the `## Description` comments. Put `## Description` on the line of a new target (`##@ Name` starts a section) and on the line above a new overridable `VAR ?= value` (on the same line the comment adds spaces to the value); plain explanations use a single `#`.
