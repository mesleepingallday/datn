# M4 — Live train status & incidents for passengers

> For agentic workers: execute with superpowers:subagent-driven-development (user preference: Sonnet/Opus subagents implement, review after each task). Model tag per task. This file is both the design and the plan. The wire contract is `packages/core/src/live-types.ts` (written in Task 0).

## Context

The thesis app (Expo Android + web, Hono API, PGlite) answers timetable questions; the AI assistant is the centerpiece. The user now wants it to solve the railway-incident scenario **for passengers only** (no staff or dispatcher tools): a passenger looks up a train and sees, without asking staff, where it is (km marker, previous/next station), whether it is on time, delayed or stopped, which incident affects it and how far along that incident is (announced → resolved), updated arrival times ahead, and only the notifications that matter. It must fit the existing architecture and screens (feature work, not a redesign), on a new branch, on Android and web.

**Constraint stated to the user:** Vietnam Railways (VNR) publishes no live positions, delays or incidents (the MVP spec put real-time tracking out of scope for that reason). Live status is therefore **computed from the timetable plus an operations feed** of reports (delays, stops, incident updates). In this milestone that feed is **simulated by scripted scenarios on a demo clock**, behind an interface a real VNR feed could replace. Positions and times ahead are labelled as estimates.

**User decisions (2026-12-11):**
- Passenger information lookup only; staff/dispatcher features are out.
- Notifications are **app-generated**: the app listens to the live feed and raises real Android notifications (expo-notifications, local) for followed runs while it runs; no Firebase. Web shows in-app notices. Firebase push can be added later on the same feed.
- **Import the real track shape from OpenStreetMap**, calibrated to station km, so train markers and incident pins sit on the railway.
- A **new "Theo dõi" tab** (between Search and Map) for train-number lookup, followed runs and current incidents. Train detail, Map and Search results also get live status.

**Calls made by Claude (open to correction):**
- This milestone becomes **M4** in the roadmap ("Live status & incidents"), replacing M4's simulated tracking + push. Trip reminders, `create_trip`/`schedule_reminder` and the pre-departure checklist stay deferred.
- The assistant gets two tools, `train_status` and `incidents`, so "SE3 đang ở đâu?" is answered from the same engine.
- One demo scenario ships: heavy rain → fallen tree at the Hải Vân pass (between Huế Km 688 and Đà Nẵng Km 791), with SE3 stopped and a northbound train held.
- Followed runs live on the device (AsyncStorage); no device id or server-side subscriptions are needed for local notifications.
- A demo clock (server-owned, persisted, optional speed) drives everything, including Search's "today" and the assistant's date.

## Revisions after the design review (2026-12-11)

These override the sections below where they disagree.

- **Two PRs.** A parallel session is redesigning the whole app on `feat/redesign`. User decision: M4's screens are built on the redesign. **PR 1** (this branch) = engine, data, track, API, scenario, demo CLI, assistant tools, and the pure mobile data layer (`src/lib`, query hooks), with no screen, i18n or native changes. **PR 2** = the M4 screens, providers and notifications on the redesign's components (Tasks 13–16), plus expo-notifications in the redesign's final dev build.
- **Step-only scenario, no ticker.** The demo clock freezes (speed 0) during a scenario. `POST /ops/scenario/next` sets the clock to the next step, builds the notices for rows in `(previous now, new now]` with the same pure function as `GET /notices`, publishes them on the SSE bus and returns them. No 2-s ticker, no auto mode, no speed, no `/ops/clock`. Every clock change also sends an SSE `clock` event; heartbeats and `/clock` carry `epoch` (the scenario run id) and `speed`.
- **Scenario fitted to the timetable.** SE3 leaves Huế 07:55 and Đà Nẵng 10:43, and no northbound train meets it near the site. Target **SE1** instead: with a +10 delay it reaches the site (Km ~765+200, Hải Vân pass) around 12:54; **SE4** is a few km short on the south side and stops on the line; **SE2** is held at Đà Nẵng (~13:21). Add one delay report below the 10-min gate (e.g. 68 → 63) so the demo shows a report that is not notified. `start` = reset + insert + set clock; it targets the run whose service date is today, so the clock always jumps forward and a "Hôm nay" HNO→DNA search finds the followed run. Row ids carry a per-start nonce so rehearsals are not hidden by the app's seen-set.
- **Engine.** `timeAtKm` for placing the incident where the delayed train will be; `atStationCode`; a stop is passed only when the position is strictly beyond it; passed stops keep the time they were passed; a resume estimate in the past counts as no estimate; one notice per feed item (a stage change with a new estimate is one `incident_stage` notice); the delay gate compares with the last delay any notice stated.
- **API helpers** moved to `apps/api/src/http.ts` (`ApiError` with 401/409, `parseQuery`, `numberParam`, `unwrap`); `createApp` keeps `now` as the single clock injection and gains `clock` for `/clock` and `/ops/*`.
- **For PR 2 (from the review):** route param `service` for the service date (redesign naming); search date chips and freshness from server time; a demo-time badge when the clock is not real; SSE watchdog (no heartbeat for 30 s → reconnect); `focusManager` wired to AppState and polling only while focused; invalidate `[apiUrl, ...]` keys; notification channel created before the permission prompt; tap handling inside the root stack (after fonts and onboarding); `notifications.native.ts`/`.web.ts` split; collapse notices per run per step into one system notification; dismiss run notifications when the epoch changes; persist the notice cursor with the follows; train codes in the selection card rather than MapLibre labels (glyph dependency).

## Approaches considered

| | How | Trade-off |
|---|---|---|
| **A (chosen)** | Server computes each run's live state with a pure engine in `@vr/core`; REST snapshots; an SSE stream of **notices** (significant changes) + heartbeats; the app refreshes on notices and on a slow poll, and raises local notifications for followed runs. | One authoritative clock and rule set; notices are consistent across devices and testable; ~10 s marker granularity. |
| B | App computes positions locally from timetable + event log every second. | Smoother markers, but duplicated logic per device, demo-clock sync, notification rules on each device. |
| C | Polling only, app diffs snapshots to decide notifications. | Simplest server; notices lag by the poll interval; diff logic on every device. |

A is chosen because the demo needs one deterministic source of truth (scripted scenario + demo clock) and immediate, identical notices on phone and web. The engine is pure core code, so the app can still use it later for smooth interpolation (B) if wanted.

## Domain (for GLOSSARY.md, via mattpocock-skills:domain-modeling)

- **Run** (chuyến tàu): one train code on one service date (SE3 of 10 Dec). Live status belongs to a run. Up to 16 runs are on the line at once; the same code can be on the line twice.
- **Running status** (tình trạng chạy tàu): not departed / on time / delayed (≥ 5 min) / stopped / arrived.
- **Delay** (thời gian chậm): minutes a run is behind its timetable.
- **Incident** (sự cố): an event on the line that disrupts runs (heavy rain, flooding, fallen tree, landslide, technical fault), at a km marker (optionally a section).
- **Incident stage**: Announced (Đã ghi nhận) → Being handled (Đang khắc phục) → Line reopened (Đã thông tuyến) → Normal operations (Chạy tàu bình thường).
- **Km marker** (lý trình): position along the line as km from Hà Nội, written `Km 765+200`. Station km come from the dsvn timetable (whole km; chainage vs fare distance unconfirmed), metres are interpolated.
- **Estimated position** (vị trí ước tính), **expected time** (giờ dự kiến): computed from the timetable and the latest reports. Distinct from the existing "Estimated arrival" (unpublished intermediate arrival); the glossary task resolves the wording.
- **Followed run** (chuyến đang theo dõi), **Notice** (thông báo), **Operations feed** (nguồn dữ liệu vận hành), **Scenario** (kịch bản).

## Design

### Engine (`packages/core`, pure, shared by API and mobile)
New `line.ts`: `LineTrack = { points: {lat,lng,km}[] }` (km from Hà Nội, increasing); `trackFromStations(line)` (fallback = station points); `geoAtKm(track, km)`; `kmLabel(km) → "Km 765+200"`; `sectionAt(line, km) → {prev, next}` stations.
New `live.ts`:
- `RunEvent = {kind:'delay', at, delayMin} | {kind:'stop', at, incidentId|null, expectedResumeAt|null} | {kind:'resume', at}`.
- `candidateServiceDates(train, now)`: the service dates whose run can be on the line or leave soon (lookback from the train's max dayOffset + 1, plus tomorrow); `isOnLine(state)` keeps the running and stopped ones.
- `runState({train, serviceDate, line, events, incidents?}, now): RunState` (`incidents` is a map by id; a stop's resume estimate comes from its own report or its incident's latest visible clear time) with `phase`, `status`, `delayMin`, `km`, `direction`, `prev`/`next` line stations (incl. pass-through), `nextStop {code, scheduledAt, expectedAt|null, notBefore?}`, `stoppedSince`, `expectedResumeAt`, `incidentIds`, `stops[] {code, lineKm, scheduledAt, expectedAt|null, notBefore?, passed}`, `lastReportAt`.
- Algorithm: schedule profile = each stop at **line km** (from `lineOrder`, not per-train `stop.km`) with `toInstant(serviceDate, dayOffset, depMin ?? arrMin)`; pass-through stations interpolated by km; position at schedule-time τ interpolates km between stops (no dwell data). Delay timeline from visible events: `delay` sets d; `stop` at t0 freezes position at `sched(t0 − d0)` and delay grows `d0 + (now − t0)`; `resume` at t1 fixes `d = d0 + (t1 − t0)`. Expected times: running → `T_i + d`; stopped with resume estimate R (event or incident's latest `expectedClearAt`) → `T_i + d0 + (max(R, now) − t0)`; stopped without → `expectedAt: null`, `notBefore = T_i + d0 + (now − t0)`.
- DTO types (`RunSummary`, `RunDetail`, `IncidentSummary`, `IncidentDetail`, `Notice`) exported from core for the API and the app.
New `notices.ts`: event-driven notices with a significance gate: stop, resume, incident stage change → always; `delay` report → only if |Δ| ≥ 10 min vs the last notified delay of that run; expected resume/clear time revised by ≥ 10 min → notice. A notice carries run key, incident id, kind, vi/en title + body, and the run's expected times so the app can personalise ("Đến Đà Nẵng dự kiến 14:35, chậm 38'").

### Data (`packages/db`, migration 0002)
- `incidents` (id text PK, kind, `km_m` int metres [avoid float4 noise], `km_end_m` int null, title_vi/en, place_vi/en, announced_at timestamptz, scenario_id null).
- `incident_updates` (id, incident_id → incidents cascade, at, stage, message_vi/en, expected_clear_at null).
- `run_events` (id, train_code text [no FK: seed deletes trains], service_date text, at, kind, delay_min null, incident_id null → incidents cascade, expected_resume_at null, scenario_id null).
- `demo_clock` (single row: anchor_real, anchor_demo, speed).
- `line_points` (seq PK, lat, lng, km) seeded from `data/curated/line-track.json` by `seedDataset` (fallback: none → engine uses station points).
- `live-queries.ts`: every read takes `now` and filters `announced_at/at ≤ now` (pre-written future scenario rows must never leak) — one place, tested.

### Track import (`packages/scraper`, offline, Task 2)
`pnpm data:track`: Overpass query for the North–South railway (OSM relation 2709148 "Đường sắt Bắc Nam", ways tagged ref ĐSBN, usage main) → raw JSON in `data/raw/osm/` → graph → shortest path between consecutive stations' nearest nodes → calibrate km piecewise at station anchors → Douglas–Peucker (~25 m) → `data/curated/line-track.json` `{source, license:'ODbL', capturedAt, points}`. Validation (fail → keep fallback, report): every station ≤ 1 km from the path, per-segment path length within ±10 % of the km difference, total within ±3 %, km monotonic. SOURCES.md gets the ODbL attribution. `data:check` validates the file when present.

### API (`apps/api`)
- `clock.ts`: `DemoClock` (`now()`, `set(demoNow, speed)`, `reset()`), persisted in `demo_clock`, loaded at start. `createApp(db, { llm, clock })`; `searchTrips` default date and the assistant use `clock.now()`.
- Live routes (a `registerLiveRoutes(app, deps)` helper is fine; reuse `ApiError`/`unwrap`):
  `GET /clock`; `GET /live` (all runs on the line: position, status, delay, km label, next stop; active incidents); `GET /trains/:code/runs`; `GET /trains/:code/live?date=` (service date; default the active run, picker info included); `GET /incidents?active=`; `GET /incidents/:id` (updates ≤ now, stage, expected clear, affected runs with expected times); `GET /notices?since=`; `GET /live/stream` (SSE `notice` + `heartbeat` every 15 s with `now`; subscribe via in-process bus, `stream.onAbort` unsubscribes). `/network` gains `track: [lng,lat][]`.
- `live/ticker.ts` (started only in `server.ts`, every 2 s): finds events/updates that became visible since the last tick, builds notices, publishes on the bus; `tick(now)` is callable from tests. Restart-safe: last tick starts at boot time.
- Ops routes `/ops/*` (header `x-ops-key` = env `OPS_KEY`; unset → disabled, 404): `POST /ops/scenario/start {id, mode:'step'|'auto', speed?}`, `POST /ops/scenario/next` (jump the clock to the next step), `POST /ops/scenario/reset` (delete rows by scenario_id, clock to real time), `POST /ops/clock`. Widen the `ApiError` status union (401).
- Scenario `live/scenarios/hai-van.ts`: steps relative to T0 = when SE3 reaches the incident km; start resolves the target run, sets the clock to T0 − lead and inserts all rows with absolute times. Sketch: T0−20 delay +10 (speed restriction in heavy rain) → T0 stop + incident announced (fallen tree, Km ~765+200) → +5 northbound run held at Đà Nẵng → +12 handling, clear expected +45 → +30 clear estimate revised +15 → +58 reopened, resume both → +90 normal operations. The Opus task fits it to the real timetable.
- `demo-cli.ts` + root script `pnpm demo <start|next|reset|status>` (reads `OPS_KEY`, API URL from `apps/api/.env`).
- Assistant: tools `train_status(code, date?)`, `incidents(active?)`; `ToolContext` gains `now`; prompt: live questions use these tools, positions/times are "ước tính/dự kiến", never guess delays; tool-count and schema tests updated. No mobile changes in PR 1: the "Tàu SE3 đang ở đâu?" suggestion becomes one of Bol's suggestion pills in PR 2, and the `assistant.tool.train_status` / `assistant.tool.incidents` labels go into the redesign's `i18n/{vi,en}/assistant.ts` then (until PR 2 the app shows its generic tool label).

### Mobile (`apps/mobile`, StyleSheet + `theme.ts` like the other non-chat screens)
- `src/lib` (pure, tested): `api.ts` methods for the new GETs; `live-stream.ts` (reuses `createSseParser`, `errorEnvelope`; long-lived GET, no 10 s timeout); `follows.ts` (add/remove/prune arrived runs); `notify.ts` (notice → notification text, personalised by the followed boarding/alighting stations; dedupe by notice id; only followed runs; only fresh notices); `live-format.ts` (status key/colour, `+25'`, VN `HH:mm`); `maplibre-style.ts` builders `trackGeoJson`, `trainsGeoJson`, `incidentsGeoJson`.
- `src/state`: `LiveProvider` (opens the stream with `expo/fetch`, reconnect backoff 1→10 s, refetch + `GET /notices?since=` on reconnect/foreground, invalidates `live`/`train-live`/`incidents` queries, server clock offset from heartbeats); `FollowsProvider` (AsyncStorage `vr.follows`); `notifications.ts` wrapper (expo-notifications: permission on first follow, Android channel "train-updates", one notification per run updated in place via the same identifier, tap → `/train/SE3?date=…`; web no-op).
- UI:
  - `app/(tabs)/track.tsx` **Theo dõi** tab (+ `_layout.tsx`, `TAB_ROUTES` in `ChatBubble.tsx`): train-number box + SE1–SE10 chips; followed runs (status, expected time at destination); current incidents.
  - `app/train/[code].tsx`: run picker (when 2 runs are live), `RunStatusCard`, `StopList` with an optional `estimates` prop (scheduled vs expected, passed stops dimmed, "train is here" row), follow button; `date` param = service date (keeps `from`/`to`).
  - `app/incident/[id].tsx` (new): stage stepper, location (km label, section, "Xem trên bản đồ"), expected reopening, affected runs, "your trip" impact, update timeline.
  - `app/(tabs)/map.tsx` + `NetworkMap` native/web: `track`, `trains`, `incidents` props (new GeoJSON sources/layers on MapLibre; CircleMarker/divIcon on leaflet); status-coloured train dots with code labels; incident pin; selection cards; 10 s poll while focused; **keep stale data on refetch failure** (do not swap a loaded map for the error view).
  - `JourneyCard`/`results.tsx`: live chip ("Đúng giờ" / "Chậm 25'" / "Đang dừng") joined from `/live` by train + service date; navigate with `date`.
  - `LiveBanner` (in-app notice toast, mounted in `app/_layout.tsx` like `ChatBubble`); Settings: notifications toggle.
  - i18n namespaces `live`, `track`, `incident`, `notify` in vi + en (parity test). Status is text + colour, never colour alone; no fixed heights (phone font scale 1.3).
- Native: `npx expo install expo-notifications` + plugin in `app.config.ts` → **new EAS dev build** (user step).

Sketches:
```
Train detail                                   Theo dõi tab
SE3 · Hà Nội → Sài Gòn        [☆ Theo dõi]     [ Tra cứu tàu: SE3      🔍 ]
Chuyến 10/12  [10/12][11/12]                    SE1 SE2 SE3 … SE10
● Đang dừng · chậm 38 phút                      Đang theo dõi
Km 765+200 · giữa Huế và Đà Nẵng                 SE3 10/12 · HN → Đà Nẵng
Đã qua Huế → tiếp theo Đà Nẵng                    ● Đang dừng · đến 14:35 (dự kiến)
Đến Đà Nẵng dự kiến 14:35 (lịch 13:57)          Sự cố đang diễn ra
⚠ Cây đổ · đèo Hải Vân · Đang khắc phục ›        ⚠ Cây đổ · Km 765 · Đang khắc phục
Vị trí ước tính · cập nhật 11:02
 Ga        Lịch    Dự kiến
 ✓ Huế     10:10   10:20
 ▶ tàu đang ở Km 765+200
   Đà Nẵng 13:57   14:35
```

## Tasks

### Task 0 — Branch and docs [Sonnet]
`git checkout main && git pull && git checkout -b feat/m4-live-status`; save this plan and the design spec; update `docs/superpowers/plans/2026-11-26-roadmap.md` M4 row; commit.

### Task 1 — ADR-0003 + glossary [Opus]
`docs/adr/0003-live-status-simulated-feed.md`: no VNR live data; status = timetable + operations feed; simulated scenarios + demo clock; app-generated notifications (supersedes the spec's remote-push answer for now; push later as another notice sink); assistant gains two tools (amends ADR-0002 point 3). GLOSSARY terms above.

### Task 2 — OSM track import [Sonnet; Opus reviews validation] (independent, parallel with 3–5)
Files: `packages/scraper/src/osm-track.ts`, `osm-track-cli.ts`, test with a tiny fixture graph; `data/raw/osm/`, `data/curated/line-track.json`, `SOURCES.md`; `packages/db/src/dataset.ts` (validate); root script `data:track`.

### Task 3 — Core line helpers [Sonnet, TDD]
`packages/core/src/line.ts` + tests: `trackFromStations`, `geoAtKm`, `kmLabel`, `sectionAt`.

### Task 4 — Core run-state engine [Opus, TDD]
`packages/core/src/live.ts` + tests: not started / running / delayed / stopped with and without resume estimate / resumed / arrived; pass-through stations; northbound and southbound; two runs of one code on the line; service-date rule across midnight.

### Task 5 — Core notices + DTOs [Opus, TDD]
`packages/core/src/notices.ts` + DTO types; significance-gate tests (delay noise below 10 min ignored, revisions ≥ 10 min notified, stage changes always).

### Task 6 — DB schema, migration, live queries, track seed [Sonnet]
`schema.ts`, `pnpm db:generate` → `drizzle/0002_*`, `live-queries.ts`, `seed.ts` (line points), tests (future rows never returned).

### Task 7 — Demo clock + injection [Sonnet]
`apps/api/src/clock.ts`, `app.ts`, `services.ts` (`searchTrips` uses the clock), `server.ts`; `GET /clock`; tests.

### Task 8 — Live read routes [Sonnet; Opus review]
`apps/api/src/live/service.ts`, routes, `/network` track; route tests with fixtures + scripted events; leak tests per endpoint.

### Task 9 — Ticker, bus, SSE stream [Opus]
`live/bus.ts`, `live/ticker.ts`, `GET /live/stream`, `GET /notices`; tests read the stream with `getReader()` then `cancel()`.

### Task 10 — Ops routes, scenario, demo CLI [Opus]
`/ops/*` with `OPS_KEY`, `live/scenarios/hai-van.ts`, `demo-cli.ts`, root `demo` script, `apps/api/.env.example`; tests: start → next (clock jumps, notices) → reset.

### Task 11 — Assistant tools [Opus]
`tools.ts`, `prompt.ts`, `agent.ts` (`now` in `ToolContext`), tests. No mobile or i18n changes: the suggestion chip and tool labels are PR 2.

### Task 12 — Mobile pure libs [Sonnet, TDD]
`src/lib/api.ts`, `live-stream.ts`, `follows.ts`, `notify.ts`, `live-format.ts`, `maplibre-style.ts` + tests; i18n keys.

### Task 13 — Map overlays (native + web) + map screen [Sonnet; Opus review]
`NetworkMap.types.ts`, `.native.tsx`, `.web.tsx`, `app/(tabs)/map.tsx`, `src/state/queries.ts` hooks.

### Task 14 — Train detail live + results chip [Sonnet]
`app/train/[code].tsx`, `src/components/RunStatusCard.tsx`, `StatusPill.tsx`, `StopList.tsx`, `JourneyCard.tsx`, `app/results.tsx`.

### Task 15 — Theo dõi tab + incident screen [Sonnet]
`app/(tabs)/track.tsx`, `app/(tabs)/_layout.tsx`, `ChatBubble.tsx` (`TAB_ROUTES`), `app/incident/[id].tsx`, `IncidentCard.tsx`, `IncidentTimeline.tsx`.

### Task 16 — Live provider, notifications, banner, settings [Opus]
`src/state/live.tsx`, `follows.tsx`, `notifications.ts`, `src/components/LiveBanner.tsx`, `app/_layout.tsx`, `app/(tabs)/settings.tsx`, `package.json` + `app.config.ts` (expo-notifications). Check the expo-notifications SDK 58 API with Context7 first.

### Task 17 — Docs [Sonnet]
README (Live status section, endpoints, `OPS_KEY`, demo commands, phone + web checklists), `docs/demo/live-incident.md` (defense script), `docs/superpowers/plans/2026-12-11-m4-followups.md`.

### Task 18 — Verify, review, PR [Opus]
Full verification below, whole-branch review (superpowers:requesting-code-review), fixes, PR to `main` (mattpocock-skills:pr).

**User steps:** new EAS dev build with expo-notifications (`npx eas-cli build --profile development --platform android` from `apps/mobile`) and install on the S21; set `OPS_KEY` in `apps/api/.env`; run the phone checklist.

## Verification
1. `pnpm test` and `pnpm typecheck` pass; `npx expo export -p web` succeeds.
2. API: `pnpm dev`, then `pnpm demo start hai-van`; `curl localhost:3000/live`, `/trains/SE3/live`, `/incidents`; `curl -N localhost:3000/live/stream` shows `notice` events on each `pnpm demo next`; expected times at Đà Nẵng shift by the stop duration; `pnpm demo reset` restores real time and removes the incident.
3. Web (`pnpm mobile:web`, Playwright screenshots from `packages/scraper`): Theo dõi tab, train detail live card + stop estimates, map with train dots on the track and the incident pin, incident page timeline, in-app banner on each step.
4. Phone (new dev build, `adb reverse` 8081/3000): follow SE3 from a search result HNO→DNA; each `pnpm demo next` raises one Android notification for SE3 that updates in place; tapping opens SE3's live detail; stale or unfollowed notices do not alert; API restart → app reconnects; airplane mode → error with Retry, the map keeps its last data.
5. Assistant: "Tàu SE3 đang ở đâu?" during the scenario names the km marker, the section, the delay and "dự kiến" times that match `/trains/SE3/live`.

## Risks
- Overpass/OSM data may be fragmented; validation + straight-line fallback keep the feature working.
- Android may suspend the app's stream in the background; notifications are guaranteed only while the app is foreground or recently backgrounded (accepted with the app-generated choice).
- Future scenario rows must never leak; all reads go through `live-queries.ts` with tests per endpoint.
- Demo-clock jumps move every train at once; the defense script uses step mode on purpose.
