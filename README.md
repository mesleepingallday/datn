# Vietnam Railways

Vietnam railway information platform built as a thesis MVP. An HTTP API (Hono, TypeScript) serves stations, trains and journey search over the seven lines with passenger trains, backed by a PGlite database seeded from curated timetable data. An Android app consumes this API, and an AI assistant (Gemini) answers timetable questions from it.

## Prerequisites

- Node.js >= 22.1
- pnpm

## Setup

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev        # API on http://0.0.0.0:3000 (override with PORT)
```

The database is PGlite stored in `.data/pglite` (no Docker needed). PGlite is single-process: stop `pnpm dev` before running `pnpm db:seed` or `pnpm db:migrate`.

**Upgrading an existing database** to the whole network: run `pnpm db:migrate`, then `pnpm db:seed`. Without the seed the app shows only the North-South line. With the timetable sync on, seeding puts the stored SE1-SE10 times back until the sync has seen an official change twice again (see [Real data](#real-data)).

## Data pipeline

`data/raw/giotaugiave` (scraped) -> `pnpm data:convert` -> `data/curated` -> `pnpm data:check` -> `pnpm db:seed`

- SE1-SE10 come from the North-South table, `banggiotau-*.json`.
- Every other train and the seven lines come from the network capture, `data/raw/giotaugiave/network/`. `pnpm data:network` fetches it again and rebuilds `network-trains.json` and `lines.json`; `pnpm data:convert` rebuilds them offline from the stored capture.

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
| `GET /trains` | `/trains` (code, names and line of every train) |
| `GET /search?from=&to=&date=` | `/search?from=HNO&to=SGO&date=2026-12-01` |
| `GET /data/status` | `/data/status`, see [Real data](#real-data) |
| `POST /chat` | SSE stream, see [Assistant](#assistant) |

`from`/`to` accept a code, a Vietnamese or English name, or an alias (`Saigon`, `TP HCM`, `Danang`), ignoring accents, case and spaces; an input matching several stations returns 400 `AMBIGUOUS_STATION` with `error.candidates`. `date` (YYYY-MM-DD) defaults to today in Vietnam time. Each journey has UTC instants (`departAt`/`arriveAt`) plus `boardingDate` and `departLocal`/`arriveLocal` in Vietnam time.

## Real data

The API can keep its timetable in sync with the official one ([ADR 0007](docs/adr/0007-real-data-ingest.md)). This is **off by default**.

1. In `apps/api/.env` set `INGEST_TIMETABLE=on`, and `OPS_KEY` for the commands below. Restart the API; it prints `Timetable sync: enabled`.
2. The API then fetches `giotaugiave.dsvn.vn` every 6 hours. Nothing is fetched while the demo clock is on.

| Command | What it does |
| --- | --- |
| `pnpm ingest status` | Each source with its last attempt, error and next run, the timetable versions, and the latest news articles with what became of them |
| `pnpm ingest run giotaugiave` | Fetches the timetable now and prints the outcome |
| `pnpm ingest run tuoitre` | Reads one news source now (also `vnexpress`, `baochinhphu`, `vr`) |
| `pnpm ingest retract <id>` | Withdraws a news incident and the delays reported with it |

The API must be running: the commands go through `/ops/ingest/*`. The outcomes for the timetable are:

- **unchanged**: the official timetable is the one in use.
- **candidate**: it differs. Nothing changes yet: it is fetched again after 10 minutes and applied only if that gives the same timetable. Running the command again also confirms it.
- **applied**: a confirmed change is now in use.
- **rejected**: the answer was empty, malformed, incomplete or implausible. The timetable in use stays.

After `pnpm db:seed` with the sync on, run `pnpm ingest run giotaugiave` twice: seeding puts the stored times back, and an official change must be seen twice to be applied again.

Rehearse and present the demo scenario with `INGEST_TIMETABLE=off` and `INGEST_NEWS=off`, after `pnpm db:seed`.

### Incident news

The API can also turn railway news from Tuổi Trẻ, VnExpress, Báo Chính phủ and `vr.com.vn` into incidents on the North-South line; news about other lines is not used. Gemini reads the articles, so `GEMINI_API_KEY` and `GEMINI_MODEL` must be set. Reading news was measured with `gemini-3.1-flash-lite` only, so for `shadow` and `on` also set `GEMINI_MODEL_NEWS=gemini-3.1-flash-lite`; when it is empty, news is read by `GEMINI_MODEL`. Use the free tier only. `INGEST_NEWS` in `apps/api/.env` is one of:

- **off** (default): no news site is contacted.
- **shadow**: articles are read and checked, but nothing is published. `pnpm ingest status` shows what would have been.
- **on**: incidents that pass the checks are published automatically, **with no human review**.

To withdraw a wrong incident, find its id (`news-…`) in `pnpm ingest status` and run `pnpm ingest retract <id>`. Edits of the article do not bring it back, and for 24 hours no other article can report an incident within 5 km of it. Article text is never stored, only the title, the link and short quotes.

**Leave it off, or in shadow, for now:** measured on 2026-12-25 it missed the goal, and on articles it had never seen it found 4 of 11 incidents (ADR-0007, Accuracy). Once it meets the goal, run it in shadow for 48 hours before turning it on. To measure how well the articles are read, with real calls to Gemini (one to three for each article, so at most 210 for all cases, plus one more for each invalid answer, on the free tier):

```
GEMINI_LIVE=1 GEMINI_MODEL=gemini-3.1-flash-lite node --env-file=apps/api/.env node_modules/vitest/vitest.mjs run apps/api/test/news-eval.live.test.ts --reporter=default
```

It measures `GEMINI_MODEL`, not `GEMINI_MODEL_NEWS`; what the command line sets wins over the file. `EVAL_RPM` is the most calls per minute (default 10) and `EVAL_ONLY=articles` leaves out the made-up sentences. When the quota runs out, the same command goes on later from where it stopped. The cases are in `data/eval/news/cases.json`; the results stay on this computer, in `data/eval/news/results/`.

`GET /data/status` is public: when each source was last read (news sources only with `INGEST_NEWS=on`), and when the timetable was last seen and changed.

## Live status

Live status shows where a train is, its delay, the expected times ahead, and any incident on the line. Vietnam Railways publishes no live data, so M4 computes all of this from the timetable and a **simulated operations feed** (ADR-0003). The track shape comes from OpenStreetMap: run `pnpm data:track` to rebuild it from the committed captures, or `pnpm data:track --refresh` to query Overpass again.

| Endpoint | What it returns |
|---|---|
| `GET /clock` | Server time, demo flag, speed, scenario epoch |
| `GET /live?at=` | Every run on the line, plus the active incidents, now or at an ISO time within 24 h of now |
| `GET /trains/:code/runs` | Runs of one train that are on the line or leave next |
| `GET /trains/:code/live?date=` | One run: position, stops with expected times, incidents |
| `GET /incidents?active=1` | Incidents and their stage |
| `GET /incidents/:id` | One incident with its updates and affected runs |
| `GET /notices?since=` | Significant changes since an ISO time (24 h at most) |
| `GET /live/stream` | SSE stream of `clock`, `notice` and `heartbeat` events |

### Demo scenario
1. Set `OPS_KEY` in `apps/api/.env`. Without it, `/ops/*` is turned off.
2. Run `pnpm demo start`, then `pnpm demo next` for each step. `pnpm demo status` shows where you are, and `pnpm demo reset` puts everything back.

### Live screens in the app

Run `pnpm dev` (API) and `pnpm mobile` or `pnpm mobile:web` (app). The app reads the server clock from `/clock` and listens to `/live/stream`, so everything below follows the demo clock when it is on. A small "Giờ demo 12:54" badge shows in the headers then.

| Where | What you see |
|---|---|
| `/track` (tab "Theo dõi") | Look up a train number; followed runs; current incidents |
| `/train/:code?service=` | A live status card (km, delay, expected times), a run picker, expected, passed and "here" rows on the timeline, and a Follow button |
| `/results` | A live chip on each journey: on time, late by N minutes, or stopped |
| `/incident/:id` | Stage, location with km marker, expected reopening, affected runs, updates |
| `/map` (tab) | Every train of the seven lines with its code, moving each second, and incident pins; the trains up to 12 hours back or ahead |
| Banner and notifications | A banner in the app, and on Android a system notification, when a followed run has a notice. Settings -> "Thông báo" turns it on or off |
| Boarding reminder | The same way, once, 45 minutes before a followed run leaves your boarding station: the one you searched from, or whose board you opened the train from. On a phone also with the app closed. The same switch turns it off |

To try it with the demo scenario:

1. `pnpm dev`
2. `pnpm demo reset && pnpm demo start`
3. Open train SE1 in the app and tap Follow.
4. `pnpm demo next` for each step. Each step updates the card, the map and the notification.

The script for the defense is in `docs/demo/live-incident.md`. Stop the API before `pnpm db:seed`, because PGlite allows only one process at a time.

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

### Screens

The app (named "Tra cứu Đường sắt" on the launcher) follows the redesign in `docs/superpowers/specs/2026-12-11-redesign-design.md`, with Bol the mascot as the face of the assistant. Light and dark follow the OS or Settings -> Giao diện ([ADR 0004](docs/adr/0004-design-tokens-and-theming.md)).

| Route | Screen |
| --- | --- |
| `/onboarding` | First run: two steps (name and language, then meet Bol) over the day or night arch scene; Get started plays the gate reveal |
| `/` (tab) | Home: search card (From, To, date strip), Ask Bol pill, recent and popular routes, gear to Settings |
| `/assistant` (tab) | "Hỏi Bol": the full-screen assistant |
| `/track` (tab) | Theo dõi: look up a train, followed runs, current incidents |
| `/map` (tab) | Network map: seven lines on a satellite or street base, a line filter, a list of trains and stations with search, a card for what is pressed, following a train, a time slider, and the line diagram ("Sơ đồ tuyến") |
| `/incident/:id` | Incident: stage, location, expected reopening, affected runs, updates |
| `/pick-station?side=` | Station picker: search, recents, major stations and the whole line |
| `/results?from=&to=&date=` | Journeys for a route and day, with a date switcher |
| `/train/:code` | Train detail: hero with the segment, timeline of stops, booking sheet (links to dsvn.vn) |
| `/station/:code` | Station detail: departures by time of day, Depart from here / Arrive here, Show on map |
| `/settings`, `/settings/server` | Language, appearance, replay introduction, about; API server URL and connection test |

Phones get a bottom tab bar; wide windows (web) get a sidebar. On Map, Results, train, station and Settings the floating "Hỏi Bol" button opens the chat window.

### Environment variables

Copy `apps/mobile/.env.example` to `apps/mobile/.env.local` (git-ignored) and set:

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Base URL of the API, default `http://localhost:3000`. On a phone use `http://<laptop-ip>:3000` (emulator: `http://10.0.2.2:3000`). |
| `EXPO_PUBLIC_ARCGIS_API_KEY` | Optional. With it the satellite base map is Esri World Imagery; without it, Sentinel-2 cloudless 2024 by EOX (about 10 m a pixel, CC BY-NC-SA 4.0: non-commercial). The key is readable in the built app, so restrict it. |

The map is MapLibre on every platform (`maplibre-gl` on web, `@maplibre/maplibre-react-native` on phones) with the same styles from `apps/mobile/src/lib/map/`. The street map, place names and fonts come from OpenFreeMap; no key is needed. If its servers cannot be reached, the railway, stations and trains still show.

### One-time setup for the Android dev build

1. Create a free Expo account, then from `apps/mobile`:
   ```bash
   npx eas-cli login
   npx eas-cli init
   ```
   `eas init` cannot edit `apps/mobile/app.config.ts` (a dynamic config), so it prints a block like `extra: { eas: { projectId: '...' } }`. Paste it into `apps/mobile/app.config.ts` (and `owner` if the CLI asks for it) at the marked comment and commit it; the id is not secret. Without it `eas build` fails with "project not configured".
   `npx eas-cli` downloads the CLI on each run; installing it once with `npm i -g eas-cli` is optional.
2. Build the development client (cloud build, yields an APK link):
   ```bash
   npx eas-cli build --profile development --platform android
   ```
3. Open the build link on the phone and install the APK.

Run all `eas` commands from `apps/mobile` (that is where `eas.json` lives; the builder uses the pnpm workspace from the repo root). The dev build allows plain `http://` so it can reach the API on the LAN.

### Pointing the app at the API

A development build contains no JavaScript: it loads its bundle from Metro (port 8081) on the laptop, and separately calls the API (port 3000). Both must be reachable from the phone. Start the API (`pnpm dev`) and the dev server (`pnpm mobile`) first.

- **Same Wi-Fi (LAN):** set `EXPO_PUBLIC_API_URL=http://<laptop-ip>:3000` in `apps/mobile/.env.local` (or type that URL in Settings -> Server), open the dev build on the phone and pick the dev server shown in the terminal. Fails on networks with client isolation.
- **USB (most robust, no Wi-Fi needed):** enable USB debugging, connect the phone, then
  ```bash
  adb reverse tcp:8081 tcp:8081
  adb reverse tcp:3000 tcp:3000
  ```
  In the dev build choose "Enter URL manually" and enter `http://localhost:8081`. The API URL can stay `http://localhost:3000`. Re-run the two `adb reverse` commands after reconnecting the cable.
- **Different networks (Expo tunnel):** `pnpm --filter @vr/mobile start --tunnel` serves the bundle through an ngrok tunnel (Expo CLI asks to install `@expo/ngrok` on first use). This only carries Metro, so the API still needs its own route, for example the cloudflared tunnel below.
- **API tunnel:** `cloudflared tunnel --url http://localhost:3000` exposes only the API, never the bundle. The app must already be running (via LAN, USB or the Expo tunnel). Paste the printed `https://...trycloudflare.com` URL into Settings (the gear on Home) -> Server and tap "Test connection": it saves the URL you typed and checks that URL (an invalid URL is neither saved nor tested).

### Manual smoke checklist

On the phone (also with font scale 1.3 and in dark mode), over LAN and then over a tunnel:

- [ ] Launcher shows "Tra cứu Đường sắt" with the green adaptive icon; the splash is Bol on pink (black in dark mode)
- [ ] First run shows the introduction (never a flash of Home); Continue shows "Chào bạn, mình là Bol"; Get started plays the gate reveal and lands on Home, and Back does not return to it; Settings -> "Xem lại giới thiệu" shows it again
- [ ] The app opens on Home (the first tab, route `/`); picking HNO -> SGO in the picker and searching returns journeys; swap and the date strip work; the search shows up under Recent
- [ ] Results: the date switcher changes day; a journey opens train detail with the right segment highlighted
- [ ] Train detail: the timeline is readable and not covered by the "Hỏi Bol" button; "Đặt vé trên dsvn.vn" opens the booking sheet and then the official site
- [ ] Station detail opens; "Depart from here" / "Arrive here" fill that field on Home
- [ ] Map shows imagery (not a blank background) with all lines, stations and trains; "Nền" switches between Vệ tinh and Đường phố, and the choice persists across an app restart
- [ ] The whole network fits on first open; a line chip fits that line and leaves only its trains
- [ ] "Hoàng Sa (Việt Nam)" and "Trường Sa (Việt Nam)" show on both bases; the sea is "Biển Đông"
- [ ] The note "Vị trí ước tính theo giờ tàu, không phải GPS" with the timetable date shows with the list, a card or the time slider open, and covers neither the map's sources nor the slider
- [ ] The bar opens the list; searching "hd1" finds HĐ1, and a station is found without accents; pressing a train opens its card
- [ ] "Bám theo" keeps the train in the middle until the map is dragged
- [ ] "Chọn giờ": the slider follows the finger without moving the map or the page, the trains change after it stops, and "Hiện tại" goes back; leaving the tab goes back too
- [ ] Pressing where trains stand close together picks the one meant
- [ ] Tapping a pin shows the station sheet and does not clear it immediately
- [ ] Tapping empty map clears the sheet
- [ ] "Show on map" from a station animates to it
- [ ] The sheet is not hidden behind the attribution button
- [ ] Switching language relabels the screens and the station labels; the choice persists across an app restart
- [ ] Settings -> Giao diện: Tối, Sáng and Hệ thống switch at once and persist; Hệ thống follows `adb shell cmd uimode night yes|no`
- [ ] Tab labels fit at font scale 1.3
- [ ] Airplane mode shows the error view (Bol, oops) with Retry, and it recovers afterwards

### Phone checklist (live status)

Needs a new EAS dev build (expo-notifications is a new native module): `npx eas-cli build --profile development --platform android` from `apps/mobile`. Then:

- [ ] `adb reverse tcp:8081 tcp:8081` and `adb reverse tcp:3000 tcp:3000`; the API runs with `OPS_KEY` set
- [ ] `pnpm demo reset && pnpm demo start`; the "Giờ demo" badge shows in headers
- [ ] Results for HNO -> SGO show a live chip on SE1; the chip is text, not only colour
- [ ] Train SE1: the status card shows the km, the delay and the expected times; the timeline has passed and "here" rows
- [ ] Follow SE1: the phone asks for notification permission once
- [ ] Each `pnpm demo next` updates the one SE1 notification in place (no pile of notifications)
- [ ] With the app open, the banner slides in and goes away after a few seconds; tapping it opens SE1
- [ ] With the app in the background, tapping the notification opens SE1 (also after a cold start)
- [ ] Step 2 ("Đang dừng ở Km 765+200"): the card, the map pin and the incident page agree; the incident page shows the stepper and the affected runs
- [ ] Map: train dots move on `next`; tapping a train or pin opens its card; the map's sources are readable
- [ ] Theo dõi tab lists SE1 and the incident; Unfollow removes SE1
- [ ] Settings -> Thông báo off: no banner, no notification on the next step
- [ ] The boarding reminder on the demo clock: open SE1 from Đà Nẵng's board and follow it; at 13:52 "SE1 rời Đà Nẵng lúc 14:37" comes once, beside SE1's own notification
- [ ] The boarding reminder in real time (`pnpm demo reset`): from a station's board follow a train that leaves there in about 50 minutes, then close the app; the phone reminds you 45 minutes before it leaves. It may be up to an hour late unless the build has the exact-alarm permissions in `app.config.ts`
- [ ] Swipe that reminder away and open the app before the train leaves: its banner shows once, and nothing comes back to the tray
- [ ] The same with the app closed, then opened again in airplane mode before that moment: the phone shows the reminder, with its sound
- [ ] Unfollow such a train, or turn Thông báo off, before then: no reminder. Unfollow it after the reminder came: the reminder leaves the tray
- [ ] On Android 13 or later, with the app's data cleared: from a station's board follow a train that leaves there in less than 45 minutes. The question comes first and no banner shows behind it. After "Cho phép" and the phone's own question the banner shows and one reminder is in the tray; after "Để sau" (clear the data again) only the banner shows
- [ ] Font scale 1.3 and dark mode: the live card and banner stay readable
- [ ] Stop the API: the last data stays on screen, then it recovers when the API is back
- [ ] `pnpm demo reset` at the end; the notification goes away

## Accounts and sign-in setup

Quick start (a fresh clone):

1. In `apps/api/.env` set `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `GMAIL_USER` and `GMAIL_APP_PASSWORD`.
   - Gmail app password: Google Account -> Security -> turn on 2-Step Verification, then search "App passwords", create one named for this project and paste the 16 characters (spaces optional). Your normal password does not work.
   - Without the Gmail keys, codes print in the API console only when `NODE_ENV=development` and `BETTER_AUTH_URL` is unset or localhost. Anywhere else accounts answer 503 `AUTH_NOT_CONFIGURED`.
2. Optional Google sign-in: fill the `GOOGLE_*` keys in `apps/api/.env` and `EXPO_PUBLIC_GOOGLE_*` in `apps/mobile/.env.local`. With no `GOOGLE_WEB_CLIENT_ID` the Google button is hidden.
3. Phone/SMS sign-in is built but postponed (no free SMS provider). It stays hidden unless `EXPO_PUBLIC_PHONE_SIGNIN=on` in the app and `SMS_ENDPOINT` / `SMS_TOKEN` in the API are both set. Leave both off for the demo.
4. Start the API (`pnpm dev`) and check that the startup log does not say accounts are disabled.
5. Android phone over USB: run `adb reverse tcp:3000 tcp:3000` and `adb reverse tcp:8081 tcp:8081` (see "Pointing the app at the API"), and re-run both after reconnecting the cable. Otherwise the app shows "cannot reach the server".

Never commit `apps/api/.env`; this repo is public. For a walkthrough to show the committee, see [docs/demo-accounts.md](docs/demo-accounts.md).

### Accounts (server)

Email + password, Google and phone-code accounts run inside the API with [Better Auth](docs/adr/0005-accounts-with-better-auth.md), mounted at `/api/auth/*`. Passwords are hashed with argon2id; sessions last 30 days. `POST /chat` needs a session (401 `UNAUTHENTICATED` otherwise); timetable and live reads stay public.

Flow: `POST /api/auth/sign-up/email`, then `POST /api/auth/email-otp/verify-email` with the 6-digit code (signs in), `POST /api/auth/sign-in/email`, `POST /api/auth/sign-out`. Forgot password: `POST /api/auth/email-otp/request-password-reset`, then `POST /api/auth/email-otp/reset-password`, then sign in. `POST /api/auth/delete-user` removes the account and all its sessions. Send `x-lang: en` for English emails and SMS (default Vietnamese).

**Google:** `POST /api/auth/sign-in/social` with `{ "provider": "google", "idToken": { "token": "<Google ID token>" } }` (native apps), or without `idToken` and with `callbackURL` for the web redirect flow. ID tokens whose audience is the web, Android or iOS client are accepted. An existing email account with the same *confirmed* address is joined; an unconfirmed sign-up for that address is deleted, never merged. With no `GOOGLE_WEB_CLIENT_ID` the provider does not exist.

**Phone (+84 mobiles only, no password):** `POST /api/auth/phone-number/send-otp` `{ "phoneNumber": "0912 345 678" }`, then `POST /api/auth/phone-number/verify` `{ "phoneNumber", "code" }`. The first verified code creates the account (name = the number; set a real one with `POST /api/auth/update-user`); later codes sign in. Codes are 6 digits, last 5 minutes, allow 5 wrong tries. Other countries answer `400 INVALID_PHONE_NUMBER`. Without an SMS sender the routes answer `503 SMS_UNAVAILABLE`. The app hides its phone button unless `EXPO_PUBLIC_PHONE_SIGNIN=on` is set in `apps/mobile/.env`; phone sign-in is postponed until an SMS provider is chosen.

**Limits:** each email address or phone number gets at most 3 codes per 15 minutes and 10 per day (`auth_code_log`, keyed hashes only). Over the cap the request still answers 200 but nothing is sent, so the answer reveals nothing (the check runs before Better Auth issues a new code, so a capped request cannot reset the wrong-guess counter). Both windows are rolling (last 15 minutes, last 24 hours). After 10 wrong codes for one address or number in 24 hours, verifying is refused for it (`429 TOO_MANY_FAILED_CODES`). When Google proves an address, an unconfirmed email sign-up for it is deleted first. Passwords found in known breaches (Have I Been Pwned range API, only a 5-character hash prefix is sent) are refused with `400 PASSWORD_COMPROMISED` at sign-up and reset; if that service is down the password is allowed and the failure is logged.

Set these in `apps/api/.env` (see `.env.example`):

| Variable | Purpose |
| --- | --- |
| `BETTER_AUTH_SECRET` | Required. `openssl rand -base64 32`. Without it accounts answer 503 `AUTH_NOT_CONFIGURED` (a fixed dev secret is used only with `NODE_ENV=development` and a localhost `BETTER_AUTH_URL`). |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Gmail SMTP for the codes (2-Step Verification on, then an app password). Without them, codes print to the console only when `NODE_ENV=development` and `BETTER_AUTH_URL` is unset or localhost; anywhere else accounts stay disabled (503 `AUTH_NOT_CONFIGURED`) and the startup log says why. |
| `BETTER_AUTH_URL`, `WEB_ORIGINS` | Optional: the API's public URL, and the web origins allowed to send cookies. Sign-in from the web fails with 403 INVALID_ORIGIN unless the page's origin (also the Google callback origin) is listed here. |
| `GOOGLE_WEB_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_ANDROID_CLIENT_ID`, `GOOGLE_IOS_CLIENT_ID` | Google sign-in. Blank web client ID turns Google off. The secret is only for the web redirect flow. |
| `SMS_ENDPOINT`, `SMS_TOKEN` | Phone sign-in. The API POSTs `{ "to": "+84...", "text": "..." }` with `Authorization: Bearer <SMS_TOKEN>`; adapt `httpSmsSender` in `apps/api/src/auth/sms.ts` to your provider. Without an endpoint, codes print to the console only when `NODE_ENV=development` and `BETTER_AUTH_URL` is unset or localhost; anywhere else phone sign-in is disabled (503 `SMS_UNAVAILABLE`). |

## Admin page

The operator's page ([ADR 0010](docs/adr/0010-admin-dashboard.md)) shows what needs attention, manages accounts and keeps a log of every action. It is **off by default** and opens only on the machine that runs the API.

1. In `apps/api/.env` set `ADMIN_EMAILS` to your email (several: comma-separated). It must belong to an account of the app with a confirmed email and a password. An account made with Google sets a password through "Quên mật khẩu" in the app.
2. Run `pnpm admin:build`, then `pnpm dev`. The API prints `Admin page: http://localhost:3000/admin`.
3. Open that address and sign in with the email and password.

| Page | What it does |
| --- | --- |
| Tổng quan | What needs attention, the trains running now, how fresh the data is, the latest actions |
| Tài khoản | Search accounts; sign one out everywhere, ban it, lift the ban or delete it. On an account in `ADMIN_EMAILS` you can only lift a ban |
| Nhật ký | Who did what, when and to which account. Entries stay after the account is deleted |

- From another machine, through the LAN address or through a tunnel, `/admin` answers 404 like any unknown address.
- The page and the passenger web on `localhost:8081` share one sign-in in the same browser: signing out of one signs out of both.
- A banned account loses its sessions at once and cannot sign in until the ban is lifted.
- To work on the page itself, run `pnpm dev` and `pnpm admin`, and open `http://localhost:5174/admin/` (with the last slash).

## Assistant

The assistant answers timetable questions in Vietnamese or English. It calls five typed tools backed by the same code as the REST API, so times come from the database, never from the model ([ADR 0002](docs/adr/0002-assistant-llm-provider.md)). The server is stateless: the app sends the conversation with each `POST /chat`.

### Get a Gemini key

1. Open [aistudio.google.com](https://aistudio.google.com) and sign in with a Google account (no payment card is needed for the free tier).
2. Create an API key from the "Get API key" page.
3. Copy `apps/api/.env.example` to `apps/api/.env` (git-ignored) and set:

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | The AI Studio key. Leave empty to run without the assistant (`/chat` returns 503). |
| `GEMINI_MODEL` | Required when a key is set; there is no default. Pick a Flash model that AI Studio lists for the free tier. Tested 2026-12-02: `gemini-3.5-flash-lite` answers in 1–4 s; `gemini-3.5-flash` took ~30 s per question (it hits the 30 s timeout); `gemini-3.8-flash` and `gemini-flash-latest` often return 503 "high demand"; `gemini-2.5-flash` is closed to new keys. |
| `GEMINI_MODEL_NEWS` | The model that reads [incident news](#incident-news). Empty means `GEMINI_MODEL`. Set `gemini-3.1-flash-lite`, the only one measured for it, before `INGEST_NEWS=shadow` or `on`. |

`pnpm dev` loads `apps/api/.env` and prints one of:

```
Assistant: Gemini <your GEMINI_MODEL>
Assistant: disabled (set GEMINI_API_KEY in apps/api/.env)
```

A key without `GEMINI_MODEL` stops the server at startup with an error message.

### Free-tier notes

- Rate limits are low, and one question usually uses 2-3 and at most 5 model calls (tool round trips plus the answer). When Gemini returns 429 the app shows "wait about a minute", then Retry.
- Google may use free-tier prompts for training. Do not type personal data; the tools only take stations, dates and train codes.
- Quota can run out during a demo; keep this in mind before a defense.
- Demo prep: keep a spare AI Studio key or a second free-tier model ready.
- Warning: a public tunnel exposes `/chat` (no auth, CORS `*`), so anyone with the URL can spend the key's quota. Share the tunnel URL only while demoing and stop the tunnel afterwards.

### Try it with curl

```bash
curl -N -X POST localhost:3000/chat -H "content-type: application/json"   -d '{"messages":[{"role":"user","text":"Tàu từ Hà Nội đi Đà Nẵng ngày mai"}],"lang":"vi"}'
```

The response is a server-sent event stream, one JSON payload per event:

```
event: tool
data: {"name":"search_trains","phase":"start"}

event: tool
data: {"name":"search_trains","phase":"end"}

event: text
data: {"delta":"Ngày mai có các chuyến ..."}

event: done
data: {}
```

On failure the stream carries `event: error` with `{"code":"RATE_LIMITED"}` (or `UNAVAILABLE`, `BAD_RESPONSE`, `INTERNAL`). A bad body gives 400 `INVALID_BODY`; no key gives 503 `ASSISTANT_UNAVAILABLE`. Times in the answer should match `/search?from=HNO&to=DNA&date=...`.

### Live test

The unit tests use a scripted fake and need no network. One real Gemini call (needs the key and model):

```bash
GEMINI_LIVE=1 node --env-file=apps/api/.env node_modules/vitest/vitest.mjs run apps/api/test/assistant-gemini.live.test.ts
```

PowerShell:

```powershell
$env:GEMINI_LIVE='1'; node --env-file=apps/api/.env node_modules/vitest/vitest.mjs run apps/api/test/assistant-gemini.live.test.ts
```

Without `GEMINI_LIVE` the test is skipped.

### Phone checklist (assistant)

With the API running (`pnpm dev`) and the dev build connected (see above):

- [ ] The "Hỏi Bol" / "Ask Bol" tab (the second tab) opens the assistant
- [ ] Tapping a suggestion streams an answer
- [ ] A train code chip (e.g. SE1) in an answer opens train detail
- [ ] On Map, Results, train and station detail and Settings the floating "Hỏi Bol" button opens and closes the chat window, and the conversation is the same; it is hidden on Home and on the Ask Bol tab
- [ ] The English toggle gives an English reply
- [ ] An out-of-scope question (e.g. "thời tiết Huế?") is politely refused
- [ ] With the LAN API URL, airplane mode shows a network error with Retry; over USB (adb reverse), stop the API (Ctrl+C) or unplug the cable instead
- [ ] The keyboard does not cover the composer, in the Ask Bol tab or in the chat window
- [ ] With reduce motion on, the track dot stops animating

## Smoke test

```bash
./scripts/smoke.sh http://localhost:3000    # or the LAN / tunnel URL
```

It checks search, the network with its track, the clock, the live snapshot, the runs of SE1, the active incidents, and that the live stream opens with a clock event. It prints `SMOKE OK` and exits 0, or prints the failure and exits 1.

## Tests

```bash
pnpm test
pnpm typecheck
```
