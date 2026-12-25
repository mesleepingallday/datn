# Network map: every train on every line, estimated live

Date: 2026-12-23
Status: approved by the owner on 2026-12-23. Items marked *(call)* were decided while building.
Related: ADR-0003 (live status), ADR-0007 (real data ingest), ADR-0009 (rail lines and a network timetable).

## 1. Intent

The Map tab shows one line (North–South) and ten trains (SE1–SE10) as unlabelled dots that jump every 10 seconds on a plain OpenStreetMap raster. The owner wants what the train simulation of gis.vn gives: every line, trains that move smoothly, a list to pick from, and a detailed base map.

The owner decided:

- The new trains appear wherever the North–South trains do: map, search, station page, train page, Follow tab, Bol.
- Positions are estimates from the timetable, not GPS. The app says so.
- Also wanted: train list with search, a line filter, following a train, moving through time, and a better base map.

## 2. Sources (checked 2026-12-23)

| Source | Has | Used |
|---|---|---|
| `giotaugiave.dsvn.vn/api` (official) | About 70 train codes a day, arrival and departure at each stop | Yes, the timetable |
| OpenStreetMap | Track of the Hải Phòng, Lào Cai, Đồng Đăng and Quán Triều lines | Yes, the geometry (ODbL) |
| `gis.vn/api` | Coordinate conversion, elevation, cadastre, population; no trains | No |
| Private endpoint of the gis.vn simulation | SE1–SE10 and the North–South shape; no terms | No, layout ideas only |
| `gis.vn/assets/json/DM_LICH_TAU_CHAY.json` | Eleven lines as of 20 September, many trains missing | Cross-check only |

Endpoints: `/mactaus?ngayDi=YYYY-MM-DD&maTuyen=N&chieu=1|0&option=2|3`, `/mactaus/{paTau}/gas`, `/giotaus?paTau=&fromKm=&toKm=&ngayDi=`.

## 3. Rail lines

A **rail line** has its own km axis, stations and track. The live engine already takes the line as input, so it runs per line; there is no second engine.

| Id | Line | Km axis | Km markers shown |
|---|---|---|---|
| BN | Hà Nội – Sài Gòn | from Hà Nội | yes |
| LC | Hà Nội – Lào Cai | from Hà Nội | yes |
| HP | Hà Nội – Hải Phòng | from Hà Nội | yes |
| DD | Hà Nội – Đồng Đăng | from Hà Nội | yes |
| TN | Hà Nội – Thái Nguyên | from Hà Nội | yes |
| PT | Phan Thiết – Sài Gòn | from Phan Thiết | no: "between A and B" |
| QN | Quy Nhơn – Sài Gòn | from Quy Nhơn | no: "between A and B" |

- BN carries every train that stays on it, also SE11–SE24, SNT, HĐ, HQ, NA, PL.
- PT and QN are a branch joined to a part of BN.
- Kép – Hạ Long is left out: the source has no trains on it on the days checked.
- The international train MR1 is cut at Đồng Đăng.
- Incidents are on BN only.

## 4. Data rules

- Seven days in a row are captured. A train's `operatingDays` are the weekdays it appears on.
- SE1–SE10 keep coming from the North–South table (`source = 'thongnhat'`), which PR #15 syncs. Every other train has `source = 'network'`. The sync compares and replaces only its own trains.
- A train whose stops and departure times equal another's is dropped and reported (JSE17 is SE17).
- The source writes `HÐ1` with U+00D0. It is stored as `HĐ1` (U+0110). It is never merged with `HD2`, a Hải Dương train.
- A stop that spans midnight (arrival 23:55, departure 00:00) keeps only its departure *(call)*: the model has one day offset per stop.
- "Phan Thiết" now names the station PTH. It is no longer an alias of Bình Thuận *(call)*.

## 5. Live positions

- A run stands still at a station from its arrival to its departure when both are published.
- `GET /live` gives each run `motion {toKm, toAt}`: where it is heading and when it gets there. `positionAt` in `@vr/core` turns that into a position at any moment, so the app moves trains every second and asks the server every 10.
- `GET /live?at=` answers for another moment within ±24 hours. It uses only reports visible at `min(at, now)`, so a scripted scenario never leaks. For a later moment, a stopped run whose reopening is estimated moves again at that estimate; without an estimate it stays stopped *(call)*.

## 6. Map screen

Layout, base maps, list, follow, time slider and the fixed note are in the approved plan and in `docs/superpowers/plans/2026-12-23-network-map-ui.md`. Fixed points:

- Two base maps: **Satellite** (default) and **Street**. Vietnamese labels. "Hoàng Sa (Việt Nam)" and "Trường Sa (Việt Nam)" are always drawn, and base labels that contradict this are hidden.
- One set of layers for phone and web (MapLibre). No new native module.
- The note "Vị trí ước tính theo giờ tàu, không phải GPS" and the timetable date are always visible.

## 7. Out of scope

Real GPS; automatic sync of the new lines (run `pnpm data:network` again when needed, above all for the Tết timetable); journeys with a change of train; Kép – Hạ Long.
