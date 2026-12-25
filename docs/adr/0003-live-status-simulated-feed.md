# 3. Live train status: computed from the timetable and an operations feed, simulated by scenarios

Date: 2026-12-11

## Status

Accepted. Amends ADR-0002 point 3 (the assistant now has seven tools) and two lines of `docs/superpowers/specs/2026-11-25-mvp-design.md`: real-time tracking moves into scope as simulated live status, and the "real push notification" answer becomes app-generated notifications for now.

## Context

Passengers want to find out for themselves where their train is (km marker, previous and next station), whether it is on time, delayed or stopped, what incident is affecting it and how far that incident has got, and when they will arrive. Vietnam Railways publishes no live positions, delays or incidents, so no real data source exists. The defense demo must be reliable and repeatable, it runs on a laptop and an Android phone over USB, the budget is free tier only, and the repository is public.

## Decision

1. **The live status of a run is computed, not received.** A pure engine in `@vr/core` (`runState`) combines the timetable with reports from an **operations feed**: `delay` (the run is N minutes late), `stop` (the run stopped, usually because of an incident), `resume`, and incident updates (stage and expected reopening time). The position between reports is an estimate; the app says so.
2. **Km markers are line km from Hà Nội** (HNO 0 → SGO 1726), taken from the dsvn timetable per station and shown as `Km 765+200`. The map line and positions use the real track shape from OpenStreetMap, calibrated to those km at the stations; if the import fails its checks, the stations joined by straight lines are the fallback.
3. **The feed is simulated in this milestone.** Scripted scenarios write their reports ahead of time with absolute times. A demo clock owned by the server and persisted in the database decides what is visible: every read filters `at ≤ now` in one query module. Step mode jumps the clock to the next report. A real feed would write the same rows, so nothing downstream changes. *Amended by ADR-0007: real incident news will write the same rows.*
4. **Changes reach clients as notices.** Each newly visible feed item becomes zero or more notices through a significance gate: stops, resumes and incident stage changes always count; a delay counts only when it differs by 10 minutes or more from the last notified delay; a revised reopening or resume estimate counts only when it moves by 10 minutes or more. Notices stream over `GET /live/stream` (SSE with heartbeats); snapshots come from REST endpoints.
5. **Notifications are app-generated.** The app keeps the runs a passenger follows on the device and raises local Android notifications (expo-notifications) for notices about them, one per run. The web shows in-app notices. There is no remote push and no Firebase for now; a push sender could later subscribe to the same notices.
6. **Scenario control is not a passenger feature.** The `/ops/*` endpoints that start, step and reset scenarios need the `OPS_KEY` header and are disabled when the key is unset. There are no staff screens. *Amended by ADR-0010: the admin dashboard.*
7. **The assistant reads the same engine** through two new tools, `train_status` and `incidents`, so it never guesses a delay or a position.

## Considered options

- **Compute positions on each device** from the timetable and the event log. Smoother markers, but the logic and the notification rules would run on every device and depend on syncing the demo clock. Rejected; the engine stays pure so the app can still interpolate later.
- **Polling only.** Simplest server, but notices would arrive only at the poll interval and every device would diff snapshots itself. Rejected; polling stays as the fallback for positions.
- **Remote push through Expo and Firebase.** Works with the app closed, but needs a Firebase project, a key uploaded to EAS, and internet on the laptop and phone during the defense. Deferred.
- **Passenger reports** ("the train has stopped"). Unverified, which contradicts the goal of accurate information. Rejected.

## Consequences

- Every position and expected time is an estimate from the timetable and the latest report, and the app labels it as one.
- Notices arrive only while the app runs (foreground or recently backgrounded), which matches the demo.
- The boarding reminder (added 2026-12-24) also comes with the app closed. Its time is known ahead, so the phone keeps it as a local alarm, which the app moves when the expected time changes. A change reported while the app is closed does not move it: with a new delay it comes too early, with a delay made up it can come too late. On the demo clock only an open app reminds, because the phone's alarms go by real time.
- For that alarm to be on time to the minute, the app declares Android's exact-alarm permissions; without them Android 12 and later may be up to an hour late with it. Google Play allows `USE_EXACT_ALARM` only for alarm and calendar apps. The app is installed from an EAS build, so that does not apply yet; remove the permission before publishing there.
- Pre-written future rows must never leak; all live reads go through `packages/db/src/live-queries.ts`, which is tested for it.
- The demo clock also moves "today" for search and for the assistant, so the whole app agrees on the time.
- Connecting a real Vietnam Railways feed means writing an adapter that inserts `run_events` and `incident_updates`.
