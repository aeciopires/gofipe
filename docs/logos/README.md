# Logo – proposals and decision

<!-- TOC -->

- [Decision](#decision)
- [The five proposals](#the-five-proposals)
- [Why the price tag](#why-the-price-tag)
- [How it is used](#how-it-is-used)
- [How to change the logo](#how-to-change-the-logo)

<!-- TOC -->

## Decision

| | |
|---|---|
| **Status** | Accepted |
| **Date** | 2026-12-11 |
| **Chosen** | **Proposal 2 – Price tag** (`logo-2-price-tag.svg`) |
| **Decided by** | Project maintainer (aeciopires) |
| **Used in** | `app/static/img/logo.svg` (top app bar and favicon of the web UI) |

<img src="logo-2-price-tag.svg" width="128" alt="Chosen gofipe logo: a white car on a blue price tag">

## The five proposals

All proposals are square SVG icons (64×64 view box), readable from 16px (favicon) up, and use the Material 3 palette of the web UI (seed blue `#2563EB`).

| # | Preview | Idea | Status |
|---|---------|------|--------|
| 1 | <img src="logo-1-gauge.svg" width="80" alt="Speedometer logo"> | **Speedometer** – a gauge whose needle points to the value: "how much is my vehicle worth". Blue rounded square, like an app icon. | Not chosen |
| 2 | <img src="logo-2-price-tag.svg" width="80" alt="Price tag logo"> | **Price tag** – a car on a price tag: the most literal "vehicle price" message. No background, so it sits on any surface. | **Chosen** |
| 3 | <img src="logo-3-trend-road.svg" width="80" alt="Trend road logo"> | **Trend road** – a rising line over a road: the price history chart of the app. Deep navy ground, green trend. | Not chosen |
| 4 | <img src="logo-4-wheel-g.svg" width="80" alt="Wheel G logo"> | **Wheel G** – the G of *go* drawn as a tire, with an amber hub and spokes. A blue G in a circle can recall other well-known brands. | Not chosen |
| 5 | <img src="logo-5-search-car.svg" width="80" alt="Search car logo"> | **Search a car** – a magnifier over a car: the search at the heart of the app. | Not chosen |

The comparison board used for the choice (each logo on light and dark surfaces, at 16, 32 and 48px and inside the app bar):

![Comparison board of the five logo proposals](proposals-overview.png)

## Why the price tag

- **Says what the app does at a glance:** a vehicle (car) and a price (tag): gofipe looks up vehicle prices.
- **Works on both themes:** the blue tag with a white car keeps its contrast on the light (`#faf8ff`) and dark (`#121318`) surfaces of the Material 3 UI.
- **No background shape:** it does not need a square or a circle behind it, so it fits the top app bar, the favicon and documents.
- **Original:** simple geometric shapes, with no resemblance to known brands.

Trade-off accepted: at 16px the car inside the tag loses detail; the tag shape and the color still make the favicon recognizable.

## How it is used

| Where | File |
|-------|------|
| Top app bar (40×40) and browser tab (favicon) | `app/static/img/logo.svg`, a copy of `docs/logos/logo-2-price-tag.svg` |
| Frontend docs | [docs/04-frontend.md](../04-frontend.md#logo) |

The SVG is embedded in the Go binary with the rest of `app/static/`, so it is served by gofipe itself and respects the Content Security Policy (`img-src 'self'`).

## How to change the logo

1. Add the new SVG here, in `docs/logos/`, and update this file (table and decision).
2. Copy it over the web UI logo and rebuild:

   ```bash
   cp docs/logos/logo-N-name.svg app/static/img/logo.svg
   make -C app build
   ```

3. Update the screenshots in `docs/images/` and the `app/CHANGELOG.md`.
