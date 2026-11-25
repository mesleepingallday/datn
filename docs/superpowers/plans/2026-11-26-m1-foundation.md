# M1 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Each task header carries a model tag: run that task's implementer on that model.

**Goal:** A local backend that serves correct North–South schedules: stations, train detail, and A→B search, with dates resolved at the boarding station. The phone can reach it.

**Architecture:** A pnpm TypeScript monorepo. Pure scheduling logic lives in `packages/core` (no I/O, fully unit-tested). Persistence is `packages/db` (Drizzle + PGlite, an embedded Postgres; no Docker, no DB install). `apps/api` is a Hono server that wires the two together. The curated dataset is JSON in `data/curated/`, validated, then seeded.

**Tech Stack:** Node >=22 (dev machine: 26), pnpm 12 workspaces, TypeScript (strict), Vitest, Hono + @hono/node-server, Drizzle ORM + drizzle-kit, @electric-sql/pglite (drizzle-orm/pglite driver), Zod. No Docker.

**Spec:** `docs/superpowers/specs/2026-11-25-mvp-design.md` (roadmap: `docs/superpowers/plans/2026-11-26-roadmap.md`)

## Global Constraints
- All times are in **Asia/Ho_Chi_Minh** (UTC+7, no DST). Stop times are stored as `day_offset` + minutes since local midnight. They are never stored as timestamps.
- `search_trains` resolves the date **at the boarding station**, not at the origin.
- Coverage is the North–South line only: SE and TN trains, about 20 major stations.
- Geo: **no PostGIS**. Use haversine in TypeScript or SQL (a call made per the spec's free-tier budget).
- The curated dataset is the source of truth. Nothing from a scraper writes to it in M1.
- Every station and train has both Vietnamese (`nameVi`) and English (`nameEn`) names.
- Everything runs locally (`pnpm dev`; data persists in `.data/pglite/`, git-ignored). No cloud dependency is required.

## Review Focus
1. **Overnight trains:** someone boarding SE1 at a station reached the day after origin departure must get that day's train. Covered by a test in Task 2.
2. **Wrong direction:** searching Đà Nẵng→Hà Nội must not return southbound trains just because both stations are on them. Covered in Task 2.
3. **Diacritics-insensitive station lookup:** "Ha Noi", "hà nội" and "HN" should all resolve to Hà Nội. Covered in Task 6.
4. **Non-operating day:** a train with `operatingDays` excluding the resolved date must not appear. Covered in Task 2.
5. **Bad input:** an unknown station code, `from == to`, or a malformed date returns 400/404 with a JSON error, never a 500. Covered in Task 6.

---

### Task 1: Monorepo scaffold + time model  [Opus]

**Files:**
- Create: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `vitest.workspace.ts`, `.gitignore`, `.nvmrc` (22)
- Create: `packages/core/package.json`, `packages/core/src/time.ts`, `packages/core/src/index.ts`
- Test: `packages/core/test/time.test.ts`

**Interfaces:**
- Produces (`@vr/core`):
  - `type LocalDate = string` (`YYYY-MM-DD`, a VN calendar date)
  - `addDays(date: LocalDate, n: number): LocalDate`
  - `toInstant(serviceDate: LocalDate, dayOffset: number, minutes: number): Date` (a UTC instant for the VN local time)
  - `vnToday(now?: Date): LocalDate`
  - `isOperating(operatingDays: number, date: LocalDate): boolean`. `operatingDays` is a 7-bit mask, bit 0 = Monday, and `127` = daily.

- [ ] **Step 1: Scaffold the workspace.** Root scripts: `test` = `vitest run`, `typecheck` = `tsc -b`. Run `pnpm install`. Expected: no errors.
- [ ] **Step 2: Write the failing tests**
```ts
expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
expect(toInstant('2026-12-01', 1, 4*60+30).toISOString()).toBe('2026-12-01T21:30:00.000Z'); // 02-Dec 04:30 VN
expect(toInstant('2026-12-01', 0, 0).toISOString()).toBe('2026-11-30T17:00:00.000Z');
expect(vnToday(new Date('2026-12-01T18:00:00Z'))).toBe('2026-12-02');
expect(isOperating(127, '2026-12-06')).toBe(true);
expect(isOperating(0b0011111, '2026-12-06')).toBe(false); // Mon–Fri only; 06-Dec-2026 is a Sunday
```
- [ ] **Step 3: Run `pnpm test`.** Expected: FAIL (module not found).
- [ ] **Step 4: Implement `packages/core/src/time.ts`.** Use fixed +7h offset arithmetic on UTC and no timezone library (Vietnam has no DST). Record this decision as `docs/adr/0001-schedule-time-model.md`: why day_offset + minutes, why the fixed offset, and the boarding-date rule.
- [ ] **Step 5: Run `pnpm test && pnpm typecheck`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat(core): workspace scaffold and VN time model`

### Task 2: Pure trip search  [Opus]

**Files:**
- Create: `packages/core/src/schedule.ts` (types), `packages/core/src/search.ts`
- Test: `packages/core/test/search.test.ts`, with fixture `packages/core/test/fixtures.ts` (3 stations HN/DN/SG, SE1 southbound and SE2 northbound, plus one Mon–Fri-only train)

**Interfaces:**
- Consumes: Task 1 time functions.
- Produces:
  - `type Stop = { stationCode: string; seq: number; dayOffset: number; arrMin: number | null; depMin: number | null; km: number }`
  - `type Train = { code: string; nameVi: string; nameEn: string; operatingDays: number; stops: Stop[] }`
  - `type Journey = { trainCode: string; serviceDate: LocalDate; from: Stop; to: Stop; departAt: Date; arriveAt: Date; durationMin: number; distanceKm: number; intermediateStops: number }`
  - `searchJourneys(trains: Train[], fromCode: string, toCode: string, boardingDate: LocalDate): Journey[]`. The result is sorted by `departAt`.

- [ ] **Step 1: Write the failing tests**
  - `finds southbound SE1 HN→SG`: one journey, with `durationMin` matching the fixture.
  - `ignores wrong direction`: DN→HN returns only SE2.
  - `resolves boarding date at boarding station`: the fixture has SE1 leaving HN on day 0 and reaching DN at dayOffset 1. `searchJourneys(trains,'DN','SG','2026-12-02')` returns `serviceDate === '2026-12-01'`.
  - `respects operating days`: the Mon–Fri train is absent on Sunday `2026-12-06` at its *origin* service date.
  - `from === to` returns `[]`.
- [ ] **Step 2: Run `pnpm test`.** Expected: FAIL.
- [ ] **Step 3: Implement `searchJourneys`.** For each train with both stops where `from.seq < to.seq`, set `serviceDate = addDays(boardingDate, -from.dayOffset)` and require `isOperating(train.operatingDays, serviceDate)`. Compute instants with `toInstant` (departure uses `depMin`, arrival uses `arrMin`).
- [ ] **Step 4: Run `pnpm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): boarding-date-aware journey search`

### Task 3: Database schema + embedded Postgres (PGlite)  [Sonnet]

**Files:**
- Create: `.env.example` (`DATABASE_URL`: unset or `pglite:.data/pglite` uses embedded PGlite at that path; `pglite:memory` uses in-memory; a `postgres://` URL is reserved for a later hosted deploy and is NOT implemented in M1)
- Create: `packages/db/src/schema.ts`, `packages/db/src/client.ts`, `packages/db/src/queries.ts`, `packages/db/drizzle.config.ts`
- Test: `packages/db/test/queries.test.ts` (each test file uses `createDb("pglite:memory")` + `migrate(db)`; no external DB)

**Interfaces:**
- Consumes: `Train`, `Stop` types from `@vr/core`.
- Produces (`@vr/db`):
  - Tables: `stations(code pk text, name_vi, name_en, name_search text /*lowercase, no diacritics*/, province, lat double, lng double, facilities jsonb default '[]')`, `trains(code pk, name_vi, name_en, type text /*'SE'|'TN'*/, operating_days smallint default 127)`, `train_stops(train_code fk, seq int, station_code fk, day_offset smallint, arr_min smallint null, dep_min smallint null, km real, pk(train_code, seq))`
  - `createDb(url?: string): Promise<Db>` (default `pglite:.data/pglite`)
  - `migrate(db: Db): Promise<void>` (applies drizzle migrations from `packages/db/drizzle/`)
  - `listStations(db): Promise<Station[]>`, `getStation(db, code): Promise<Station | null>`
  - `getTrain(db, code): Promise<Train | null>` (stops ordered by seq)
  - `loadTrainsServing(db, fromCode, toCode): Promise<Train[]>` (only trains that stop at both stations)
  - `type Station = { code; nameVi; nameEn; province; lat; lng; facilities: string[] }`

- [ ] **Step 1: Write the failing tests.** Insert 2 stations and 1 train with 2 stops. `getTrain` returns stops in seq order. `loadTrainsServing(db,'HN','XX')` returns `[]`. `getStation(db,'NOPE')` returns `null`.
- [ ] **Step 2: Run `pnpm --filter @vr/db test`.** Expected: FAIL.
- [ ] **Step 3: Implement the schema, migrations (`drizzle-kit generate`), client and queries.** Add a `db:migrate` script.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(db): schema, migrations, read queries`

### Task 4: Curated dataset format + validator  [Sonnet]

**Files:**
- Create: `data/curated/stations.json`, `data/curated/trains.json` (seed with the 3-station fixture only; Task 5 fills them)
- Create: `packages/db/src/dataset.ts` (Zod schemas + `validateDataset`)
- Test: `packages/db/test/dataset.test.ts`

**Interfaces:**
- Produces: `validateDataset(stations: unknown, trains: unknown): { ok: true; data: { stations: Station[]; trains: Train[] } } | { ok: false; errors: string[] }`. Also the script `pnpm data:check`.

- [ ] **Step 1: Write failing tests that each produce a specific error string.** Cases: an unknown station code in a stop (`"SE1 stop 3: unknown station XYZ"`); seq not strictly increasing; time going backwards (`dayOffset*1440 + depMin` must not decrease along stops); km not increasing; missing `nameEn`; lat/lng outside Vietnam's bbox (lat 8–24, lng 102–110).
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement with Zod plus cross-reference checks.** Collect all errors, don't stop at the first.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(data): curated dataset schema and validator`

### Task 5: Transcribe the North–South dataset  [Haiku]

**Files:**
- Modify: `data/curated/stations.json`, `data/curated/trains.json`
- Create: `data/curated/SOURCES.md` (source URL and access date per train)

Scope: about 20 major stations (at least Hà Nội, Phủ Lý, Nam Định, Ninh Bình, Thanh Hóa, Vinh, Đồng Hới, Đông Hà, Huế, Đà Nẵng, Tam Kỳ, Quảng Ngãi, Diêu Trì, Tuy Hòa, Nha Trang, Tháp Chàm, Mương Mán, Biên Hòa, Dĩ An, Sài Gòn). Trains: SE1–SE4 and SE7/SE8 at minimum, plus TN1/TN2 if published. Include stops at those stations only.

- [ ] **Step 1: Transcribe from the current official timetable on dsvn.vn.** If it is unreachable, the user supplies the source. **Never invent a time.** Mark any value you couldn't confirm in `SOURCES.md` under "Unverified".
- [ ] **Step 2: Run `pnpm data:check`.** Expected: `OK: N stations, M trains`.
- [ ] **Step 3: Commit** `data: curated North–South dataset`
- [ ] **Step 4: Human spot-check.** The user compares 3 random trains against the source before M3 starts. This is listed as a blocking item in the hand-off.

### Task 6: Read API  [Sonnet]

**Files:**
- Create: `apps/api/src/app.ts` (exports `createApp(db)`), `apps/api/src/server.ts` (listens on `0.0.0.0:${PORT ?? 3000}`), `apps/api/src/stations.ts`
- Create: `packages/db/src/seed.ts` (`pnpm db:seed`: validate, then upsert the curated JSON)
- Create: `packages/core/src/text.ts`: `normalizeVi(s: string): string` (lowercase, strip diacritics, đ→d)
- Test: `apps/api/test/api.test.ts` (uses `app.request()` against a seeded test DB), `packages/core/test/text.test.ts`

**Interfaces:**
- Consumes: `searchJourneys` (Task 2), the `@vr/db` queries (Task 3), `validateDataset` (Task 4).
- Produces HTTP endpoints (all JSON; errors are `{ error: { code: string, message: string } }`):
  - `GET /health` → `{ ok: true }`
  - `GET /stations?q=` → `Station[]`. `q` matches `code` exactly or `name_search` by prefix or substring, after `normalizeVi`.
  - `GET /stations/:code` → `Station`, or 404 `STATION_NOT_FOUND`
  - `GET /stations/nearest?lat&lng&limit=3` → `(Station & { distanceKm: number })[]` (haversine, in TS)
  - `GET /trains/:code` → `Train`, or 404 `TRAIN_NOT_FOUND`
  - `GET /search?from&to&date` → `Journey[]`. `date` defaults to `vnToday()`. Returns 400 `INVALID_DATE`, 400 `SAME_STATION`, or 404 `STATION_NOT_FOUND`.
- Also `resolveStation(db, input: string): Promise<Station | null>`, which accepts a code or a name and is reused by the M3 assistant tools.

- [ ] **Step 1: Write the failing tests.**
  - `normalizeVi('Hà Nội') === 'ha noi'`, `normalizeVi('Đà Nẵng') === 'da nang'`
  - `/stations?q=ha noi` and `?q=Hà Nội` both include `HN`
  - `/search?from=HN&to=HN` → 400 `SAME_STATION`. `?date=2026-13-01` → 400 `INVALID_DATE`. `?from=ZZ` → 404.
  - `/search?from=HN&to=SG&date=2026-12-01` returns SE1 with an ISO `departAt`
  - `/stations/nearest?lat=16.07&lng=108.21` puts `DN` first
- [ ] **Step 2: Run tests.** Expected: FAIL.
- [ ] **Step 3: Implement.** Register `/stations/nearest` before `/stations/:code`. Use Zod for query validation and an `onError` handler that maps to the error shape. Unknown errors return 500 with no stack trace.
- [ ] **Step 4: Run `pnpm test && pnpm typecheck`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): stations, trains, search endpoints`

### Task 7: Phone reachability + README  [Sonnet]

**Files:**
- Create: `README.md` (setup: `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm dev`; LAN URL; tunnel option), `scripts/smoke.sh`

- [ ] **Step 1: Write `scripts/smoke.sh <baseUrl>`.** It curls `/health` and `/search?from=HN&to=SG` and exits non-zero unless both return 200 and the search is non-empty.
- [ ] **Step 2: Run `pnpm dev` and `./scripts/smoke.sh http://localhost:3000`.** Expected: `SMOKE OK`.
- [ ] **Step 3: Document the tunnel option.** Use `cloudflared tunnel --url http://localhost:3000` (free, no account needed for quick tunnels). The user runs `smoke.sh` against the tunnel URL from another network, or opens `/health` in the Android phone's browser. Expected: `{"ok":true}`.
- [ ] **Step 4: Commit** `docs: local setup and phone reachability`

---

**Milestone exit (Opus review):** a whole-branch review against the spec; `pnpm test`, `pnpm typecheck` and `smoke.sh` all pass; the user has done the Task 5 spot-check. Then write the M2 plan.
