# M4 follow-ups

PR 1 (`feat/m4-live-status`) holds:
- the live-status engine
- the feed tables and the OSM track
- the live API: endpoints, notices and SSE stream
- the Hải Vân scenario and the demo CLI
- the assistant's `train_status` and `incidents` tools
- the app's pure data layer: `src/lib` and the query hooks

PR 1 has no screens, no i18n and no native changes. The rest is listed below.

## PR 2: the screens, built on the redesign (done on `feat/m4-live-screens`)

All items below are built. What was left out is under "Deferred from PR 2" at the end. Native code (notifications, MapLibre overlays) has not been run on a device yet: it needs the new EAS dev build and the phone checklist in the README.

Build these with `feat/redesign`'s components. The section "M4 live-status alignment" in its plan lists the slots it leaves for them.

**Theo dõi tab**
- Placed between Home and Map.
- Lets the user look up a train number, and lists followed runs and current incidents.

**Train detail**
- A run picker.
- A status card in the `TrainHero` slot.
- `Timeline` rows: `expected`, `passed` and `here` (with its km marker).
- A follow button.
- The route param `service` carries the service date.

**Incident page** (`app/incident/[id].tsx`)
- A stage stepper.
- The location, with its km marker and section.
- The expected reopening time.
- The affected runs.
- The update timeline.

**Search results**
- A live chip ("Đúng giờ" / "Chậm 25'" / "Đang dừng") in the `status` slot of `JourneyRow`.

**Map**
- Train dots and incident pins, on both platforms.
- Feed the OSM track into the existing `track` source (`lineGeoJson`) instead of adding a second source.
- Show train codes in the selection card, so the map doesn't depend on MapLibre glyphs.
- Keep the stale data when a refetch fails.
- Show the ODbL attribution on the map itself.

**`LiveProvider`**
- SSE with reconnect backoff.
- A watchdog: no heartbeat for 30 s means reconnect.
- `focusManager` wired to `AppState`; poll only while the screen is focused.
- Invalidate the `[apiUrl, …]` query keys.
- Catch up with `/notices?since=`, and reset the cursor when the epoch changes.

**`FollowsProvider`**
- Stored in AsyncStorage under `vr.follows`.
- Keep the notice cursor with the follows, so a cold start doesn't alert again on old notices.

**Notifications**
- Put expo-notifications in the redesign's single final dev build.
- Create the `train-updates` channel before the permission prompt.
- Show one system notification per run, and collapse the notices of one demo step into it.
- Dismiss run notifications when the epoch changes.
- Handle taps inside the root stack, after fonts and onboarding have loaded.
- Split the code into `notifications.native.ts` and `notifications.web.ts`.
- On the web, show in-app notices (LiveBanner).
- Add a "Thông báo" row in Settings.

**Server time in the app**
- The search date chips, the freshness labels and a demo-time badge come from `/clock` and the heartbeats, not from the device clock.

**i18n**, in the redesign's namespace files
- `live`, `track`, `incident` and `notify`.
- `KNOWN_CODES` and the `errors.*` strings for `RUN_NOT_FOUND` and `INCIDENT_NOT_FOUND`.
- `assistant.tool.train_status` and `assistant.tool.incidents`. Until then the assistant shows the generic "…" while those tools run.
- The demo question as one of Bol's suggestion pills.
- Keys written for the old single-file layout are on commit `de76a9d`, for reference.

## Later
- Firebase push as another sink for notices, with server-side subscriptions.
- A real operations feed adapter, if Vietnam Railways ever publishes one.
- An auto mode for the scenario: a CLI loop that calls `next`.
- Smooth train markers: run the engine on the device between polls.
- OSM import:
  - fall back to a straight line per segment
  - a unit test for `largestComponent`
  - a separate check of the Huế–Đà Nẵng (Hải Vân) segment against the km difference
- Confirm whether the dsvn station km are chainage (lý trình) or fare distance.
- Items from the original M4 that stay deferred: trip reminders, `create_trip`/`schedule_reminder` and the pre-departure checklist.

## Deferred from the PR 1 review
- Done in PR 2: the mobile `live-stream.ts` now also reads `clock` events and the `speed` and `epoch` fields.
- `/notices` checks whether a stop's incident was announced yet at the window's `until` time, not at the stop's own time. The scenario never writes rows that trigger this.
- The scenario controls are not atomic. Two `next` calls at once can take the same step, and `start` uses no transaction. Running `start` or `reset` again repairs the state.

## Deferred from PR 2
- Not run on a device: the native notifications, the MapLibre overlays (train dots, incident pins, OSM credit) and the dev build. Run the README live checklist.
- Notifications left in the tray from before an app restart are not cleared when the epoch changes; only those posted in the current session are.
- A notification permission denial is silent: scheduling errors are swallowed.
- The notification toggle in Settings turns notifications on without the pre-prompt.
- The banner opens a run by train code only; the same train on a different service date counts as "already open". It also ignores the run's service and encoding when checking if you are on that train.
- The banner can show before onboarding is finished.
- The banner has no exit animation.
- A followed run unfollowed while the follows are still loading after a read timeout can come back.
- Live screens show no error state when the live feed fails; they keep the last data.
- On train detail, the "here" row can sit in a collapsed section, an incident that is not the run's own can show as a fallback, and the arrival line still shows after the train has passed.
- "Cập nhật" times use the phone clock for `updatedAt`, not the server clock.
- Follows are pruned against the device date (`vnToday()` in `src/state/follows.tsx`), not server time.
- The notice cursor advances to the heartbeat `now`. That is safe only while all notices are pre-seeded with the scenario; a real feed that back-fills past-dated notices would be skipped.
- The incident page's "Xem trên bản đồ" focuses the previous station, not the incident pin.
- The incident page retries on INCIDENT_NOT_FOUND, which cannot succeed; its subtitle can wrap at font scale 1.3.
- Web train markers and incident pins have no tooltip or accessible name.
- English copy for a not-yet-known arrival may show a station code instead of a name.
- Smaller code cleanups: the arrival-line logic is duplicated in `track.tsx` and `LiveStatusCard`; `track.noRuns` is unused; LiveProvider persists the cursor on every heartbeat and does not reset the epoch when the API URL changes; no provider render tests.
