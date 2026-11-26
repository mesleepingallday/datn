# Vietnam Railways

Vietnam railway information platform built as a thesis MVP. An HTTP API (Hono, TypeScript) serves stations, trains and journey search over the North-South line, backed by a PGlite database seeded from curated timetable data. An Android app consumes this API.

## Prerequisites

- Node.js >= 22
- pnpm

## Setup

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev        # API on http://0.0.0.0:3000 (override with PORT)
pnpm mobile     # Expo dev server (Android dev build)
pnpm mobile:web # Expo app in the browser
```

The database is PGlite stored in `.data/pglite` (no Docker needed). PGlite is single-process: stop `pnpm dev` before running `pnpm db:seed` or `pnpm db:migrate`.

## Data pipeline

`data/raw/giotaugiave` (scraped) -> `pnpm data:convert` -> `data/curated` -> `pnpm data:check` -> `pnpm db:seed`

Provenance of the data is described in [data/curated/SOURCES.md](data/curated/SOURCES.md).

## API

Station codes are the official Vietnam Railways codes (Ha Noi `HNO`, Sai Gon `SGO`, Da Nang `DNA`).

| Endpoint | Example |
| --- | --- |
| `GET /health` | `/health` |
| `GET /stations?q=` | `/stations?q=da` |
| `GET /stations/nearest?lat=&lng=&limit=` | `/stations/nearest?lat=16.07&lng=108.21&limit=3` |
| `GET /stations/:code` | `/stations/HNO` |
| `GET /stations/:code/trains` | `/stations/DNA/trains` |
| `GET /network` | `/network` |
| `GET /trains/:code` | `/trains/SE1` |
| `GET /search?from=&to=&date=` | `/search?from=HNO&to=SGO&date=2026-12-01` |

`from`/`to` accept a code, a Vietnamese or English name, or an alias (`Saigon`, `TP HCM`, `Danang`), ignoring accents, case and spaces; an input matching several stations returns 400 `AMBIGUOUS_STATION` with `error.candidates`. `date` (YYYY-MM-DD) defaults to today in Vietnam time. Each journey has UTC instants (`departAt`/`arriveAt`) plus `boardingDate` and `departLocal`/`arriveLocal` in Vietnam time.

## Phone access

1. Connect the phone and laptop to the same Wi-Fi.
2. Find the laptop's LAN IP: run `ipconfig` on Windows and read the IPv4 address.
3. On the phone, open `http://<ip>:3000/health`. Expect `{"ok":true}`.
4. If it times out, allow Node.js through Windows Defender Firewall on **private** networks (Windows Security -> Firewall -> Allow an app).

### Tunnel (different networks)

```bash
cloudflared tunnel --url http://localhost:3000
```

Quick tunnels are free and need no account. Open the printed `https://...trycloudflare.com/health` on the phone.

## Smoke test

```bash
./scripts/smoke.sh http://localhost:3000    # or the LAN / tunnel URL
```

Prints `SMOKE OK` and exits 0, or prints the failure and exits 1.

## Tests

```bash
pnpm test
pnpm typecheck
```
