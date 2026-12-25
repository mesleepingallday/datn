# 9. Rail lines, and a timetable for the whole network

Date: 2026-12-23

## Status

Accepted. Extends ADR-0003 (live status) and ADR-0007 (timetable sync). Number 8 is used by the unmerged booking work.

## Context

Everything assumed one line: km counted from Hà Nội along the North–South line, and only SE1–SE10. The owner wants every train on every line on the map and wherever trains appear. The official site publishes the other trains through different endpoints than the North–South table that ADR-0007 syncs.

## Decision

1. **A rail line is data.** `rail_lines` names it, `line_stations` gives each station's km on it, `line_points` its track. A train belongs to exactly one line. A station can be on several, with a different km on each.
2. **The engine runs per line.** `runState` keeps its shape and gets the train's own line.
3. **Branches are lines of their own.** Phan Thiết and Quy Nhơn trains get an axis from their branch terminus to Sài Gòn. Their km are not railway km markers, so none are shown.
4. **Station km are stored, not derived.** `lineOrder` measured km from each train's origin, which is wrong for a train that starts mid-line, such as HĐ1 from Huế.
5. **Two sources, kept apart.** `trains.source` is `thongnhat` (synced) or `network` (captured by `pnpm data:network` and committed). The sync touches only `thongnhat`.
6. **The app interpolates.** The server says where a run is and what it does next; `positionAt` in `@vr/core` fills the seconds between. This is the option ADR-0003 kept open. Status, delay and notices still come only from the server.
7. **Looking at another time never reveals the script.** `GET /live?at=` reads the feed visible at `min(at, now)`.

## Considered options

- **One graph of the whole network with routes over it.** More general, but km markers, incidents and the engine all work on one axis per train, and no train here needs more.
- **Use the endpoint behind the gis.vn simulation.** It has only SE1–SE10, no documentation and no terms.
- **Sync every line automatically.** About 300 requests per check, and operating days need a week of data. Deferred.

## Consequences

- The network timetable is as old as its capture. The app shows the date. It must be captured again for Tết.
- Old app versions keep working: `/network` still has `line` and `track`, both North–South.
- `kmLabel` can be null, and every screen must handle that.
- Incidents, simulated or from news (ADR-0007), are on the North–South line only, and news marks only trains of that line as affected. Phan Thiết and Quy Nhơn trains use part of its track but have their own km axis, so they are not marked.
- A database that was migrated but not seeded again shows only the North–South line.
