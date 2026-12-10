# 8. Development workflow

<!-- TOC -->

- [Setting up your machine](#setting-up-your-machine)
- [The daily loop](#the-daily-loop)
- [Make targets](#make-targets)
- [Quality checks](#quality-checks)
- [Updating dependencies](#updating-dependencies)
- [Releasing a new version](#releasing-a-new-version)

<!-- TOC -->

## Setting up your machine

> **Analogy – a toolbox with labels.** Instead of each developer buying random screwdrivers, the project has a labelled toolbox ([mise.toml](../mise.toml)) that says *exactly* which tool and which size to use. [mise](https://mise.jdx.dev) reads that label and gets the right tools for you.

```bash
# Docker must be installed first (see REQUIREMENTS.md)
make install-deps   # installs OS packages, mise and every pinned tool
make check-deps     # verifies everything (Docker included)
```

```mermaid
flowchart LR
    A["make install-deps"] --> B["scripts/deps.sh install"]
    B --> C{"OS?"}
    C -- "Ubuntu 22.04/24.04/26.04" --> D["apt-get install<br/>curl git make ..."]
    C -- "macOS amd64/arm64" --> E["check Xcode<br/>Command Line Tools"]
    D --> F["install mise<br/>(~/.local/bin)"]
    E --> F
    F --> G["mise install<br/>go, helm 4, kubectl, trivy..."]
    G --> H["make check-deps"]
```

Full details: [REQUIREMENTS.md](../REQUIREMENTS.md).

## The daily loop

```mermaid
flowchart LR
    E["Edit code"] --> R["make -C app run<br/>try at localhost:8080"]
    R --> T["make -C app test"]
    T --> L["make lint"]
    L -- "all green" --> C["git commit"]
    L -- "problems" --> E
    T -- "fails" --> E
```

## Make targets

Run `make help` in any of the three directories to see the list.

| Directory | Target | What it does |
|-----------|--------|--------------|
| `/` | `check-deps` | Checks every required tool (also in `app/` and `helm-chart/`) |
| `/` | `install-deps` | Installs every required tool except Docker |
| `/` | `lint` / `test` | Runs everything for `app/` and `helm-chart/` (including the version check) |
| `/` | `version` / `set-version` / `check-version` | Prints, changes (`NEW_VERSION=X.Y.Z`) and checks the app version of the `VERSION` file |
| `app/` | `run` | `go run .` |
| `app/` | `build` | Builds `bin/gofipe` |
| `app/` | `test` / `cover` | Tests with race detector / coverage |
| `app/` | `lint` | golangci-lint + hadolint |
| `app/` | `vuln` | govulncheck |
| `app/` | `image-local` / `scan` | Local Docker image / Trivy scan |
| `app/` | `image` | Multi-arch build + push to Docker Hub + Trivy |
| `app/` | `compose-up` / `compose-down` | App + OTel Collector, Prometheus, Loki, Tempo, Jaeger and Grafana |
| `helm-chart/` | `lint`, `template`, `dry-run`, `install`, `uninstall`, `package`, `gen-docs` | Helm 4 operations |
| `helm-chart/` | `check-version` / `test` | Checks `appVersion` against `VERSION` / renders the chart and checks the image tag |

The Makefiles call tools through `mise exec --`, so the pinned versions are always used. To use whatever is on your `PATH`, pass `MISE_EXEC=` (e.g. `make -C app test MISE_EXEC=`).

## Quality checks

| Tool | Checks | Analogy |
|------|--------|---------|
| `go test -race` | The code does what we expect, without data races (`-race` needs a C compiler such as gcc; `make test` skips it with a warning when there is none) | A test drive |
| `golangci-lint` | Bugs, unhandled errors, security smells, style (`app/.golangci.yml`) | A proofreader |
| `govulncheck` | Known vulnerabilities in Go and the libraries | A recall notice check |
| `hadolint` | Dockerfile best practices | A building inspector |
| `trivy` | Vulnerabilities inside the final image | Airport security scanner |
| `helm lint --strict` | Chart structure and values | A form validator |
| `shellcheck` | Shell script pitfalls | A spell checker for bash |

## Updating dependencies

- **Tools:** change the version in `mise.toml`, run `mise install`, update `REQUIREMENTS.md`.
- **Go modules:** `make -C app update-deps` (runs `go get -u ./...` and `go mod tidy`), then `make -C app test vuln`.
- **Go version:** update `mise.toml`, the `go` line in `app/go.mod` and the `golang:` image in `app/Dockerfile` together.
- **Docker images:** `alpine:` in `app/Dockerfile`; `prom/prometheus`, `grafana/grafana`, `grafana/loki`, `grafana/tempo`, `jaegertracing/jaeger` and `otel/opentelemetry-collector-contrib` in `app/docker-compose.yaml`. After a bump, run `make -C app compose-up` and check the logs of each service (config keys change between versions) and the dashboards in Grafana.
- **Dashboards:** edit them in Grafana, then *Export → Save to file* over the JSON in `app/dashboard/` (keep the data source UIDs `prometheus`, `loki`, `tempo`).

## Releasing a new version

> **Analogy – the price tag of a shop.** The price is written once, in the system of the shop. The shelf label, the receipt and the website read it from there. Nobody writes the price by hand in each place, so they never disagree.

The app version lives in a single file: [VERSION](../VERSION), in the repository root (plain `X.Y.Z`, without the `v` prefix). Everything else reads it:

```mermaid
flowchart TD
    V["VERSION<br/>(X.Y.Z)"] --> M["app/Makefile<br/>binary -ldflags, image tag"]
    M --> D["app/Dockerfile<br/>labels version, date_create,<br/>org.opencontainers.image.*"]
    M --> C["app/docker-compose.yaml<br/>GOFIPE_VERSION (make compose-up)"]
    V -- "make set-version" --> H["helm-chart/Chart.yaml → appVersion<br/>(values.yaml image.tag stays empty)"]
    V -- "make set-version" --> DOC["README.md and docs<br/>image tag in the examples"]
    V -. "make check-version" .-> CK{"everything<br/>matches?"}
```

To release version `X.Y.Z`:

```bash
make set-version NEW_VERSION=X.Y.Z   # VERSION, Chart.yaml appVersion and the docs
# add the "# vX.Y.Z" section to app/CHANGELOG.md
# bump "version" in helm-chart/Chart.yaml if the chart changed, then:
make -C helm-chart gen-docs
make lint test                       # both run make check-version
```

`make check-version` fails when `Chart.yaml` `appVersion`, the empty `image.tag`, the CHANGELOG section or the image tag in the docs disagree with `VERSION`. The chart has its own `version`, bumped by hand: it is not the app version.

After the merge, run `make -C app image` to build, push and scan the multi-arch image.

Running `docker compose up` directly in `app/` (without `make compose-up`) builds the image tagged `dev`, because Docker Compose cannot read the `VERSION` file.

Back to the [index](README.md).
