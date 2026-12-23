# Network map, PR 1: data, engine and API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Every train on seven rail lines, with stops, days, track and live positions, served by the API and visible in the existing screens.

**Architecture:** A `RailLine` is data (stations with km, track). The live engine `runState` already takes the line as input; it gets each train's own line. The network timetable is captured by a script, committed as curated JSON, seeded next to the synced North–South timetable, and kept apart from it by `trains.source`.

**Tech stack:** TypeScript 7, pnpm workspaces, Vitest 5, Drizzle + PGlite, Hono, Expo 58 / React Native.

**Spec:** `docs/superpowers/specs/2026-12-23-network-map-design.md`, ADR-0009.

## Global Constraints

- Line ids, exactly: `BN`, `LC`, `HP`, `DD`, `TN`, `PT`, `QN`. `BN` is the main line; incidents are on it only.
- km axis: from Hà Nội for BN, LC, HP, DD, TN; from Phan Thiết for PT; from Quy Nhơn for QN. `kmMarkers` is false for PT and QN and their `kmLabel` is null.
- `trains.source` is `'thongnhat'` or `'network'`. The timetable sync compares and replaces only `thongnhat`.
- `HÐ` (U+00D0) and `hð` (U+00F0) become `HĐ` (U+0110). `HĐ2` and `HD2` stay two trains.
- `GET /network` keeps `line` and `track` (North–South, `track` as `[lng, lat]`), `GET /live` keeps every field it has. Only additions, and `kmLabel` may be null.
- No read returns a feed row dated after the clock's `now`.
- Positions are estimates. No text calls them GPS or real-time positions.
- Passenger-facing text goes through i18n, in vi and en.
- Tests first. Run `pnpm vitest run <file>` while working. Before the last commit of a task run `pnpm typecheck` and the test folders of the packages touched (`pnpm vitest run packages/core packages/db`, and so on).
- Code comments follow the repo's style: short, about why. No new dependency.
- Commit messages are conventional (`feat(core): …`) and end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Never touch `feat/booking-flow`, never `git stash`, never push.

## Shared types (packages/core, defined in Task 1)

```ts
export type RailLineId = string;
export const MAIN_LINE_ID = 'BN';
/** A rail line's names and how km on it are shown. */
export type RailLine = {
  id: string;
  nameVi: string; nameEn: string;      // "Hà Nội – Lào Cai" / "Ha Noi – Lao Cai"
  shortVi: string; shortEn: string;    // "Lào Cai" / "Lao Cai"; BN: "Bắc–Nam" / "North–South"
  kmMarkers: boolean;
  /** The day its timetable was captured, YYYY-MM-DD; null when unknown. */
  timetableDate: LocalDate | null;
};
export type NetworkLine = RailLine & { stations: NetworkStation[] };       // increasing km
export type NetworkLineDto = NetworkLine & { track: [number, number, number][] }; // [lng, lat, km], increasing km
export type NetworkDto = { line: NetworkStation[]; track: [number, number][]; lines: NetworkLineDto[] };
export type RunMotion = { toKm: number; toAt: Date };
export type RunMotionDto = { toKm: number; toAt: Iso };
```

`Train` gains a required `lineId: string`. `StationCall` gains `lineId: string` and `operatingDays: number`.

---

### Task 1: Core — lines, standing at stations, motion

**Files:** modify `packages/core/src/{schedule,network,live,live-types,feed,line,text,index}.ts`; create `packages/core/src/position.ts`; tests in `packages/core/test/`. Fix every `Train` literal the new required field breaks, in all packages (fixtures: `lineId: 'BN'`; `convertGiotaugiave` returns `lineId: MAIN_LINE_ID`; `packages/db/src/queries.ts` may return the constant until Task 4 adds the column).

**Produces:** the shared types above, and:

```ts
// text.ts — NFC, no spaces or dashes, upper case, Ð/ð (U+00D0/U+00F0) → Đ
export function normalizeTrainCode(code: string): string;
// position.ts
export type Moving = { km: number; motion: RunMotionDto | null };
/** Where a run is at `now`, from a reading taken at `asOf`: linear to `motion.toKm`, then it waits there. */
export function kmAtTime(run: Moving, asOf: Date, now: Date): number;
export function positionAt(run: Moving, asOf: Date, track: LinePoint[], now: Date): { km: number; lat: number; lng: number };
// RunState gains
motion: RunMotion | null;
// FeedEnv: `line` is replaced by
lineOf: (train: Train) => NetworkStation[];
stationName?: …   // default now looks the code up in every line of env.trains
```

- [ ] **Standing at a station.** In `live.ts`, `Point` becomes `{ code, km, arr, t }`: `t` is the departure (the arrival at the terminus) as today, `arr` the arrival when the stop has both times, else `arr = t`. A leg runs from `a.t` to `b.arr`. Between `b.arr` and `b.t` km stays at `b.km`, phase is `running`, `atStationCode` is the station, `nextStop` is that stop. `scheduledAt`, `passed` (strictly past `t`) and all delay rules stay as they are. `timeAtKm` at a station's own km gives the arrival there. Update the file's header comment, which says there is no dwell data. With no `arrMin` at intermediate stops every existing test must pass unchanged.
- [ ] **Motion.** `motion` is null unless `phase === 'running'`. On a leg: `{ toKm: b.km, toAt: b.arr + d }`. Standing: `{ toKm: km, toAt: b.t + d }` (`d` is the delay in force).
- [ ] **`kmAtTime` / `positionAt`.** `now <= asOf` gives `km`; `now >= toAt` gives `toKm`; `toAt <= asOf` gives `toKm`; no motion gives `km`. Works in both directions.
- [ ] **Feed.** `noticesFromFeed` uses `env.lineOf(train)`. `placeOf` in `notices.ts` and the "Tàu dừng tại Km…" text must not print a km marker for a line without markers: add `kmText?: (state: RunState) => string | null` to the notice context, default `kmLabel`; when it gives null use the section text ("giữa A và B"), and leave out the km sentence.
- [ ] **Station calls** carry `lineId` and `operatingDays`. `lineOrder` stays (the sync uses it for BN).
- [ ] Tests to write first: standing between 01:55 and 02:00 with km constant and `atStationCode` set, on time and with a 7 min delay; motion on a leg, while standing, when stopped, before departure; a stop report while standing; `positionAt` before, between, after, southbound and northbound; `HÐ1`, `hð 1`, `hđ-1`, `HD1` normalisation; a run on a second line in a feed; a notice on a line without km markers.
- [ ] `apps/api/src/services.ts` re-exports `normalizeTrainCode` from core; the app's own copy in `apps/mobile/src/lib/incident.ts` uses the core function for its cleaning step.

### Task 2: Capture and convert the network timetable

**Files:** create `packages/scraper/src/{network-api,capture-network-cli,to-network}.ts`, tests `packages/scraper/test/to-network.test.ts`; modify `packages/scraper/src/{to-curated,to-curated-cli}.ts`, `packages/scraper/package.json`, root `package.json`, `data/curated/station-coords.json`, `data/curated/SOURCES.md`, `data/raw/giotaugiave/README.md`; generate `data/raw/giotaugiave/network/*.json`, `data/curated/{network-trains,lines,stations}.json`.

**Produces:**

- `pnpm data:network [--from YYYY-MM-DD]` captures 7 days from the date (default today in Vietnam), then converts. `pnpm data:convert` only converts, offline.
- Raw: one file per day, `data/raw/giotaugiave/network/YYYY-MM-DD.json` = `{ date, capturedAt, lists: [{ option, maTuyen, chieu, macTaus }], trains: [{ paTau, macTau, gas, gioTaus }] }`, responses verbatim.
- `data/curated/network-trains.json`: `(Train & { type: string })[]`, without SE1–SE10.
- `data/curated/lines.json`: `{ lines: (RailLine & { stations: { code: string; km: number }[] })[] }`, in the order BN, LC, HP, DD, TN, PT, QN.

Facts found by probing on 2026-12-23:

- `chieu` is 1 or 0, `option` 2 and 3, `maTuyen` 1–9. An empty list is `[]`. `/giotaus` with `fromKm=0&toKm=<last km of gas>` gives `[{ tenGa, km, ngayDi, gioDi, gioDen }]`, with no station code: join to `gas` by km and check the name. At the origin `gioDen = gioDi`, at the terminus too.
- `maTuyen`: 1 BN, 2 HP, 3 DD, 4 TN, 5 LC, 8 PT, 9 QN. A train listed under 1 and also under 8 or 9 belongs to PT or QN. BT61/BT62 run Phan Thiết – Bình Thuận (PT). BHL1–4 run Hà Nội – Từ Sơn (DD).
- km counts from the train's own origin, whichever way it runs. MR1 starts at Gia Lâm (km 5 of DD) and ends in China: keep its stops up to `DDA`; Đồng Đăng becomes the terminus with the arrival time.
- The network trains of 2026-12-23: SE11 SE12 SE17–SE24 SE46 SE61 SNT1–6 HĐ1–4 HQ1 HQ2 NA1 NA2 PL1 PL2 JSE17 JSE18; BT61 BT62 SPT1–4; SE29 SE30; HP1 HP2 HP15 HP16 LP2 LP3 LP5–LP10 HD2 GL1 GL2; BHL1–4 MR1; QT1 QT2; SP3 SP4 SP7 SP8 SP15 SP16. Other days may add more.

- [ ] **API client** (`network-api.ts`): sequential, 150 ms apart, 3 tries, a 15 s timeout, a generic user agent (`vr-thesis-timetable-import/1.0`), zod-checked shapes. A list or train that still fails stops the capture with a non-zero exit; a partial week is never converted. `gas` is asked once per `paTau`; times once per `paTau` and day.
- [ ] **Convert** (`to-network.ts`, pure: raw days in, `{ trains, lines, dropped, notes }` out):
  - `operatingDays` bit 0 = Monday, from the days the code appears. When a code's times differ between days, take the version seen on most days (the latest on a tie) and add a note.
  - `code = normalizeTrainCode(macTau)`. `nameVi: "Tàu SP3"`, `nameEn: "Train SP3"`, `type`: the letters of the code (`SP`, `HĐ`).
  - Stops: `dayOffset` = `ngayDi` − service date in days; origin `arrMin: null`; terminus `depMin: null`; other stops both times. When arrival is later than departure (across midnight) keep the departure, `arrMin: null`, and add a note.
  - Duplicates: same stations and same departure at every stop (and same terminus arrival) as another train on the same days → drop the longer code (JSE17, JSE18) into `dropped` with the code it equals. A duplicate on other days than its twin is not dropped.
  - SE1–SE10 are left out: the North–South table has them.
  - Line km: seed each axis (`BN`: HNO 0; `LC HP DD TN`: HNO 0, GLA 5; `PT`: PTH 0; `QN`: QNH 0), then place trains one after another: a train that shares a placed station fixes its offset and direction (two shared stations, or one shared and the known direction from the list's `chieu` and the endpoints), and its other stations get km. Two trains that disagree by more than 1.5 km on a station are an error. BN starts from `lineOrder(SE1–SE10)`. PT and QN also contain every BN station south of the junction (MMA, DTR), at `junction km on the branch + (BN km − BN km of the junction)`.
  - A train must have strictly monotonic km on its line, else throw.
- [ ] **Coordinates.** Add every new station to `station-coords.json` (about 25: GBA, LCO, TLC, PTH, QNH, GLA, LBI, CGA, HDU, PTA, THL, HPH, TSO, BGI, DDA, DAN, PHY, LXA, YVI, PYE, PTO, YBA, BHA, PLU, LCA, and what other days add) with `source`: Wikidata/vi.wikipedia first, else the OSM station node. Provinces as after the 2025 merger, like the existing entries. Check each: within 1 km of an OSM `railway=station|halt` of that name.
- [ ] `stations.json` holds the stations of both timetables (the existing 38 first, unchanged order). Remove the aliases `Phan Thiết`, `Phan Thiet` from `MMA`. `apps/api/test/curated.test.ts` keeps passing except where it relied on that alias.
- [ ] Tests first, on small fixtures: operating days; most common version; `HÐ1` → `HĐ1` next to `HD2`; JSE17 dropped; km of HĐ1 (HUE 688, LCO 755, DNA 791) and of the reverse HĐ2; PT and QN axes (SGO 185 and 640); MR1 cut at DDA; midnight stop; disagreement throws.
- [ ] A check over the generated files (`packages/scraper/test/network-data.test.ts`): `validateDataset` accepts stations + network trains; every stop is on the train's line; average speed 20–120 km/h for every train of 30 km or more; SP3 leaves HNO 22:00 and reaches LCA 05:50 on day 1.
- [ ] SOURCES.md: endpoints, days captured, rules above, what was dropped.

### Task 3: Track of every line from OpenStreetMap

**Files:** modify `packages/scraper/src/{osm-track,osm-track-cli}.ts`, `packages/scraper/test/osm-track.test.ts`, `data/curated/SOURCES.md`, `data/raw/osm/README.md`; generate `data/curated/line-tracks.json` and raw captures.

**Consumes:** `data/curated/lines.json`, `stations.json` (Task 2). **Produces:** `data/curated/line-tracks.json` = `{ source, license, attribution, capturedAt, lines: { [id]: { relations: number[]; method: 'osm' | 'straight'; points: {lat,lng,km}[] } } }` for **all seven** lines. `line-track.json` is removed, and `apps/api`, `packages/db` and docs read the new file (the seed CLI and data-check switch in Task 4; until then keep the old file).

- [ ] The CLI builds one graph from relations 2709148 (cached), 3539672, 8351998, 9101638, 9101640 and the two branches (Phan Thiết – Bình Thuận, Quy Nhơn – Diêu Trì; find their ways by relation or by a bounding-box query), then per line `buildPath`, `calibrateKm`, `simplify` (25 m), `validateTrackQuality`, anchored on the line's stations from `lines.json`.
- [ ] Short segments fail a 15 % rule on whole-km data: allow `max(15 %, 1.5 km)` per segment and `max(3 %, 2 km)` in total. The BN result must keep passing at the old limits.
- [ ] A station dead end or a wrong connection can make a path double back. Report, per line, any place where the track turns by more than 150° between vertices more than 50 m apart, and fail the line on it unless the station is a known reversal; write down which.
- [ ] A line that fails falls back to straight lines between its stations (`method: 'straight'`) and the CLI prints that loudly and exits 0 only with `--allow-straight`.
- [ ] Keep raw captures small: only `way` ids/nodes and `node` coordinates are needed (`out skel`), and note the size in the README.
- [ ] Look at the result: render all seven lines to one PNG or SVG in the scratchpad and check it against the known shape.

### Task 4: Database — lines, sources, sync

**Files:** modify `packages/db/src/{schema,seed,seed-cli,dataset,data-check-cli,queries,live-queries,timetable-store}.ts`, `apps/api/src/ingest/timetable.ts`; create `packages/db/drizzle/0006_rail_lines.sql` (via `pnpm db:generate --name rail_lines`), tests in `packages/db/test` and `apps/api/test/ingest-timetable.test.ts`.

**Produces:**

```ts
// schema
railLines   rail_lines(id pk, seq int, name_vi, name_en, short_vi, short_en, km_markers bool, timetable_date text null)
lineStations line_stations(line_id → rail_lines, station_code → stations, km double, pk(line_id, station_code))
linePoints  gains line_id text not null default 'BN', pk (line_id, seq)
trains      gains line_id text not null default 'BN', source text not null default 'thongnhat'
// seed
type NetworkSeed = { trains: Train[]; lines: (RailLine & { stations: {code: string; km: number}[] })[]; tracks: Record<string, LinePoint[]> };
seedDataset(db, { stations, trains, track?, network?: NetworkSeed })
// queries
listTrains(db, opts?: { source?: TrainSource }): Promise<Train[]>;   // Train.lineId from the column
listNetworkLines(db): Promise<(NetworkLine & { track: LinePoint[] })[]>;  // by seq, stations by km
```

- [ ] The migration keeps an existing database usable: it inserts the BN row in `rail_lines` (names as in the spec) so old `line_points` and `trains` rows stay valid. `listNetworkLines` falls back to `lineOrder(thongnhat trains)` for BN when it has no `line_stations`, and to straight lines when a line has no points.
- [ ] `seedDataset` without `network` seeds BN alone, its stations from `lineOrder(trains)`. With it, all lines, both sources. Still idempotent, and the dataset is the whole truth: anything not in it is deleted.
- [ ] `applyTimetable` (the sync) replaces only `thongnhat` trains and their stops, upserts BN `line_stations` from `lineOrder` of the new trains (adds and updates, never deletes), and leaves every other train, line and track. A `thongnhat` train whose code exists as `network` takes it over.
- [ ] `syncTimetable` compares, checks plausibility and builds the diff against `listTrains(tx, { source: 'thongnhat' })`.
- [ ] `validateDataset` accepts any non-empty `type`, requires `lineId`; new `validateNetwork(stations, trains, lines, tracks)`: known line ids, line stations known and strictly increasing in km, every stop of every train on its line with monotonic km, unique codes across both sources, tracks as `validateTrack` and spanning the line's km. `data:check` runs it on the curated files. `db:seed` prints counts per line.
- [ ] Tests first. The one that matters most: seed both sources, run the sync twice with a changed North–South table so it is applied, and find every `network` train, its stops, every line and every track unchanged.

### Task 5: API — network, live, other times

**Files:** modify `apps/api/src/live/{service,routes,ops}.ts`, `apps/api/src/{app,services}.ts`, `apps/api/src/assistant/{tools,prompt}.ts`, `packages/core/src/live-types.ts`; tests `apps/api/test/{live-routes,network,assistant-live-tools,assistant-tools,curated,api}.test.ts`.

**Produces (core DTOs):** `RunSummaryDto` gains `lineId: string`, `motion: RunMotionDto | null`; `kmLabel: string | null`. `LiveSnapshotDto` gains `at: Iso` (the moment shown; `now` stays the server's clock).

- [ ] The service loads lines once with the other statics. `stateOf`, `summary`, `geoAtKm` and notices use the train's own line and track. Incidents use BN.
- [ ] `GET /network` → `NetworkDto`. `line`/`track` stay exactly as now. Track numbers rounded to 5 decimals, km to 3. Send `Cache-Control: no-cache` with an `ETag` only if the app already does so elsewhere; otherwise leave caching alone.
- [ ] `GET /live?at=<ISO>`: bad value → 400 `INVALID_QUERY` (or the code the route helpers already use); outside `now ± 24 h` → 400 `TIME_OUT_OF_RANGE`. The feed is loaded at `min(at, now)` and states are computed at `at`. When `at > now`, a run stopped with a current resume estimate `<= at` is computed with an added resume report at that estimate. Incidents listed are those visible at `min(at, now)`.
- [ ] `trainByCode` and live lookups use `normalizeTrainCode`. `/trains` gains `lineId`. `/stations/:code/trains` gains the two new fields.
- [ ] Bol: `train_status` returns `line` and leaves out `kmLabel` when null (the section stays); `get_station` calls carry `operatingDays` when not daily; the prompt says the app covers the seven lines, that codes such as `HĐ1` and `HD2` are different trains, and that positions come from the timetable plus a simulated feed.
- [ ] Tests first: a service over two lines; `kmLabel` null on PT; `motion` in `/live`; `/live?at=` in the past, in the future, out of range, invalid; **no leak**: with a scenario stored ahead, `/live?at=` for a time after its first step shows no delay, stop or incident until the clock gets there; `/network` old fields unchanged; end to end over the real curated files with the network seeded (SP3 at Yên Bái at 01:57, HĐ1 between Lăng Cô and Đà Nẵng, SE1–SE10 as before).
- [ ] Time `/live` over the full dataset: under 150 ms on this machine after the first call. If slower, find out why first (building each schedule again per request is the likely cause) and cache schedules per train and date in the service.

### Task 6: The Hải Vân scenario stops every train

**Files:** modify `apps/api/src/live/scenarios/hai-van.ts`, `apps/api/src/live/ops.ts`, `apps/api/test/scenario-hai-van.test.ts`, `docs/demo/live-incident.md`.

- [ ] `ScenarioInput.trains` is every BN train; `line` is BN's stations. SE1, SE4 and SE2 keep their times, texts and notices, minute for minute.
- [ ] Every other BN run that would get to Km 765.2 from T0 until the line reopens (T0+56) is stopped: at its last timetable stop before the site if it is due out of it at or after T0, else on the line at the whole minute before the site. It resumes after SE2 (T0+62), 3 minutes apart, in the order they would pass. A run whose turn would come after it is on time anyway is not stopped. Runs that get to the site after reopening but before the queue has cleared are left alone.
- [ ] On the timetable of 2026-12-23 that means at least SE11 (southbound, left Huế 11:31), SE17 (left Huế 11:05) and SE24 (due out of Đà Nẵng 13:38). Work out the rest from the data, for all seven weekdays.
- [ ] Each stop and resume is a step with a vi and en title. A test proves that during [T0, T0+56] no BN run crosses Km 765.2, for each weekday, and that the three original trains' notices are what they were.
- [ ] `docs/demo/live-incident.md`: the new table of steps, taken from running the scenario.

### Task 7: Existing screens with more than one line

**Files:** modify `apps/mobile/src/components/{StationPicker,line/LineDiagram,station/DepartureGroups,live/LiveStatusCard,live/LiveLocator,live/MapLiveSheet,train/Timeline,train/TrainHero}.tsx`, `apps/mobile/app/{(tabs)/map,station/[code],train/[code]}.tsx`, `apps/mobile/src/lib/{api,station-calls,line-diagram,live-join,incident}.ts`, `apps/mobile/src/state/queries.ts`, i18n `map|station|picker|train|live` in vi and en; create `apps/mobile/src/components/line/LineChips.tsx`; tests in `apps/mobile/test`.

- [ ] `useNetwork()` gives `NetworkDto`; an old server without `lines` gives one BN line built from `line` (a pure function in `src/lib/network-lines.ts`, tested). One request, not two: `useNetworkTrack` goes away if nothing else needs it.
- [ ] `LineChips`: a horizontal row of the existing `chip` component, one per line, short names, the chosen one marked for screen readers. Used in Sơ đồ tuyến and in the station picker's browse list. The line diagram shows km only when the line has markers. Major stations per line: its two ends, plus the present list on BN.
- [ ] Station page: a call on BN is grouped by direction as today. Calls on other lines are grouped by terminus ("Đi Lào Cai"), a train ending here under "Kết thúc tại ga này". A station on BN and other lines (Hà Nội) shows both kinds, BN first. A train that does not run daily shows its days ("Thứ Sáu, Chủ Nhật"). The locator bar uses BN when the station is on it, else the station's line.
- [ ] Train page, status card, locator, timeline, map sheet: with a null `kmLabel` they show the section ("Giữa Bình Thuận và Suối Kiết") and no km. The page shows the line's name. Routes with `HĐ1` in them work: open, reload on web, follow, unfollow.
- [ ] Texts that say "Tàu Thống Nhất" or "Hướng Hà Nội/Sài Gòn" for every train are only used for BN.
- [ ] Tests first for the pure parts: grouping (BN, other line, both), days text, null km, old server.
- [ ] Look at it: `pnpm db:seed`, `pnpm dev`, `pnpm mobile:web`, screenshots at 390×844 and 1280×800 of station HNO, station LCA, train SP3, train HĐ1, train SE29, picker, line diagram. Use a separate `DATABASE_URL` and port so the owner's own servers are left alone.
