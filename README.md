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

## Mobile app

The Expo app in `apps/mobile` targets Android (EAS development build) and the web.

```bash
pnpm mobile      # Expo dev server (use with the Android dev build)
pnpm mobile:web  # the app in the browser
```

### Environment variables

Copy `apps/mobile/.env.example` to `apps/mobile/.env.local` (git-ignored) and set:

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Base URL of the API, default `http://localhost:3000`. On a phone use `http://<laptop-ip>:3000` (emulator: `http://10.0.2.2:3000`). |
| `GOOGLE_MAPS_ANDROID_KEY` | Maps SDK for Android key for the native map. Not needed for web. Never commit it. |
| `EXPO_PUBLIC_TILE_URL`, `EXPO_PUBLIC_TILE_ATTRIBUTION` | Optional web map tile source (`{z}/{x}/{y}` template, HTML attribution). |

The web map uses OpenStreetMap tiles, which may not load on some Vietnamese ISPs' DNS. If the web map is blank, set `EXPO_PUBLIC_TILE_URL` to another provider's tile template.

### One-time setup for the Android dev build

1. Create a free Expo account, then from `apps/mobile`:
   ```bash
   npx eas-cli login
   npx eas-cli init
   ```
   `eas init` cannot edit `apps/mobile/app.config.ts` (a dynamic config), so it prints a block like `extra: { eas: { projectId: '...' } }`. Paste it into `apps/mobile/app.config.ts` (and `owner` if the CLI asks for it) at the marked comment and commit it; the id is not secret. Without it `eas build` fails with "project not configured".
   `npx eas-cli` downloads the CLI on each run; installing it once with `npm i -g eas-cli` is optional.
2. In Google Cloud create a project, enable **Maps SDK for Android** and create an API key.
3. Put the key in `apps/mobile/.env.local` (read only on the laptop, by the dev server and local config; the cloud build gets the key only from the EAS variable) and store it as an EAS environment variable (the `development` profile builds with the `development` environment). Replace `YOUR_KEY_HERE` with the real key (no angle brackets):
   ```bash
   npx eas-cli env:set --name GOOGLE_MAPS_ANDROID_KEY --value YOUR_KEY_HERE --environment development --visibility sensitive --non-interactive
   ```
4. Build the development client (cloud build, yields an APK link):
   ```bash
   npx eas-cli build --profile development --platform android
   ```
5. **Required:** after the first build run `npx eas-cli credentials`, read the SHA-1 of the Android keystore, and restrict the key in Google Cloud to package `vn.datn.vr` plus that SHA-1. The key is embedded in the APK and also appears in the dev-server manifest and any local web bundle, so the restriction is what keeps it safe. Never export or host the web build (`expo export`) while the key is in `.env.local`.
6. Open the build link on the phone and install the APK.

Run all `eas` commands from `apps/mobile` (that is where `eas.json` lives; the builder uses the pnpm workspace from the repo root). The dev build allows plain `http://` so it can reach the API on the LAN.

### Pointing the app at the API

A development build contains no JavaScript: it loads its bundle from Metro (port 8081) on the laptop, and separately calls the API (port 3000). Both must be reachable from the phone. Start the API (`pnpm dev`) and the dev server (`pnpm mobile`) first.

- **Same Wi-Fi (LAN):** set `EXPO_PUBLIC_API_URL=http://<laptop-ip>:3000` in `apps/mobile/.env.local` (or type that URL in Settings), open the dev build on the phone and pick the dev server shown in the terminal. Fails on networks with client isolation.
- **USB (most robust, no Wi-Fi needed):** enable USB debugging, connect the phone, then
  ```bash
  adb reverse tcp:8081 tcp:8081
  adb reverse tcp:3000 tcp:3000
  ```
  In the dev build choose "Enter URL manually" and enter `http://localhost:8081`. The API URL can stay `http://localhost:3000`. Re-run the two `adb reverse` commands after reconnecting the cable.
- **Different networks (Expo tunnel):** `pnpm --filter @vr/mobile start --tunnel` serves the bundle through an ngrok tunnel (Expo CLI asks to install `@expo/ngrok` on first use). This only carries Metro, so the API still needs its own route, for example the cloudflared tunnel below.
- **API tunnel:** `cloudflared tunnel --url http://localhost:3000` exposes only the API, never the bundle. The app must already be running (via LAN, USB or the Expo tunnel). Paste the printed `https://...trycloudflare.com` URL into Settings -> API URL and tap "Test connection": it saves the URL you typed and checks that URL (an invalid URL is neither saved nor tested).

### Manual smoke checklist

On the phone, over LAN and then over a tunnel:

- [ ] Search HNO -> SGO returns journeys
- [ ] Train detail and station detail open
- [ ] Map shows Google tiles (not a blank grey grid) with the line and station markers
- [ ] The whole line fits on first open
- [ ] Tapping a pin shows the station card and does not clear it immediately
- [ ] Tapping empty map clears the card
- [ ] "Show on map" from a station animates to it
- [ ] The card is not hidden behind the Google logo
- [ ] Switching language relabels the pin titles
- [ ] The language choice persists across an app restart
- [ ] Airplane mode shows the error view with Retry, and it recovers afterwards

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
