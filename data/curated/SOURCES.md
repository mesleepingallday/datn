# Data sources

## Timetable

- Source: https://giotaugiave.dsvn.vn/ (official Vietnam Railways timetable site).
- Endpoints: `/api/banggiotau/L` and `/api/banggiotau/C`, captured 2026-11-26. Raw captures are in `data/raw/giotaugiave/`.
- The site states no effective date.
- Field meanings: `gioDi` is the departure time at each station; `ngaySo` is the day offset from the train's origin date. `km` counts from the train's own origin.

## Modeling notes

- Intermediate stops have departure times only, so arrivals there are unknown (`arrMin: null`); the API marks them `arrivalIsEstimate`.
- The single time published at the terminus is treated as the arrival. This is an assumption to be verified in the spot-check below.
- All trains are modeled as `type: "SE"`, `operatingDays: 127` (daily).
- TN trains are not published on the site.

## Network timetable

- Files: `network-trains.json` (every train but SE1–SE10) and `lines.json` (seven lines, their stations and km), built by `pnpm data:network`, or offline by `pnpm data:convert`.
- Source: the "train times by date" API of https://giotaugiave.dsvn.vn/: `/api/mactaus`, `/api/mactaus/{paTau}/gas` and `/api/giotaus`. Captured 2026-12-23 for the seven service dates 2026-12-24 (Thursday) to 2026-12-30. Raw responses are in `data/raw/giotaugiave/network/`.
- It is one week, repeated: `operatingDays` has the weekdays a code appeared on. Holiday trains and later changes are not in it.
- Lines (`maTuyen`): 1 BN, 2 HP, 3 DD, 4 TN, 5 LC, 8 PT, 9 QN. A train listed under 8 or 9 is on that branch if it calls at Phan Thiết or Quy Nhơn. The site lists runs under 9 that do not (those of SE48, a charter, left out below).
- Codes: `HÐ` (U+00D0) is written `HĐ` (U+0110). HĐ2 (Đà Nẵng – Huế) and HD2 (Hải Dương – Hà Nội) are two trains.
- SE1–SE10 are left out: `trains.json` has them, from the North–South table.
- Dropped as second codes of the same train: JSE17 (SE17) and JSE18 (SE18). Same stations, days, start and end; departures on the way may differ by up to 10 minutes (JSE17 leaves Đông Hà 8 minutes after SE17).
- MR1 goes on to China; it ends at Đồng Đăng here, with its arrival there.
- SE21 stands at Bình Thuận from 23:55 to 00:00. A stop has one date, so only its departure is kept.
- When a code has other times on some days, those of most days are used, the latest on a tie. No code had this in the captured week.
- Charters are left out: a code whose stations change from day to day (SE45, SE46, SE48, SE61), and a train seen on one day only that equals one of their runs (SE47 on Thursday is SE45's Tuesday run, Đà Nẵng – Bình Thuận). They run elsewhere the next week.
- SP9 (Hà Nội – Lào Cai) was seen on one day only, 2026-12-28; it is kept, as a Monday train.
- GL2 (Gia Lâm – Hà Nội) was listed on 2026-12-23 but on none of the captured dates, so it is not included.
- `timetableDate` in `lines.json` is the day of capture, 2026-12-23. BN carries it too, for its network trains, although it also has SE1–SE10 from the North–South table captured 2026-11-26: it has one date, and most of its trains are from the later capture.
- Line km: BN from the North–South table; LC, HP, DD and TN from Hà Nội (km 0) and Gia Lâm (km 5); PT from Phan Thiết; QN from Quy Nhơn. Each train's own distances place its other stations, and trains may not disagree by more than 1.5 km. PT and QN go on down the main line from Bình Thuận (km 10) and Diêu Trì (km 10).

## Coordinates

- Coordinates come from vi.wikipedia / Wikidata; each entry in `station-coords.json` carries its own `source`.
- Nam Định's province was inferred.
- The 26 stations of the network timetable were added 2026-12-23 from Wikidata and checked against the OpenStreetMap `railway=station` node of the same name: all within 0.3 km. Phong Nha (TLC) is on Wikidata under its old name, Thọ Lộc. Provinces are those after the 2025 merger.
- `nameEn` values are romanizations.

## Track geometry

- File: `line-track.json` (1,847 points, `{ lat, lng, km }`), built by `pnpm data:track`.
- Source: OpenStreetMap relation 2709148 ("Đường sắt Bắc Nam"), via the Overpass API, captured 2026-12-11. Raw capture in `data/raw/osm/`.
- Licence: ODbL 1.0. Attribution: "© OpenStreetMap contributors".
- Method: the relation's ways form an undirected graph (edge weight is haversine metres). Each of the 38 stations is snapped to the nearest node of the largest connected component. Dijkstra paths between consecutive stations (in `lineOrder` order) are concatenated into one Hà Nội to Sài Gòn polyline of about 16,000 vertices.
- km calibration: each station anchor takes its line km from `lineOrder` (HNO 0, SGO 1726). Every vertex between two anchors gets km by linear interpolation on path length. The line is then simplified with Douglas-Peucker (25 m tolerance, anchors kept).
- Station coordinates are not snapped to the track; they sit up to about 100 m from it.
- Validation (all passed): total path 1731.5 km vs 1726 km (+0.3 %); maximum station distance from the path 104 m; every segment within 15 % of its km difference (worst: BHO-DIA -7.2 %, DIA-SGO +5.1 %, DNA-TKI +4.5 %); km strictly increasing; all points inside Vietnam's bounding box.

## Spot-check (pending, by the user)

Compare against https://giotaugiave.dsvn.vn/ and tick when verified.

- [ ] SE1: origin Hà Nội dep 21:45; middle Huế dep 10:30 (day 1); terminus Sài Gòn 06:30 (day 2)
- [ ] SE4: origin Sài Gòn dep 19:20; middle Đà Nẵng dep 12:28 (day 1); terminus Hà Nội 04:36 (day 2)
- [ ] SE7: origin Hà Nội dep 06:00; middle Đông Hà dep 18:25 (day 0); terminus Sài Gòn 17:00 (day 1)
