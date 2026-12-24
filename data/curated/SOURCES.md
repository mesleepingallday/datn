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

- File: `line-tracks.json`, the seven lines of `lines.json`, each `{ relations, method, points: { lat, lng, km }[] }`, built by `pnpm data:track`.
- Source: OpenStreetMap via the Overpass API. Captured 2026-12-11 (relation 2709148, North–South) and 2026-12-23 (the rest). Raw captures and their queries are in `data/raw/osm/`.
- Licence: ODbL 1.0. Attribution: "© OpenStreetMap contributors".
- Relations: BN 2709148, LC 8351998, HP 3539672, DD 9101638, TN 9101640. No relation has the Phan Thiết and Quy Nhơn branches; their ways come from box queries. PT and QN follow their branch to Bình Thuận or Diêu Trì, then have BN's own points to Sài Gòn; `relations` names 2709148 for them.
- Method: all ways form one undirected graph (edge weight is haversine metres). Each station of a line is snapped to the nearest node of the largest connected component, and Dijkstra paths between consecutive stations are joined.
- Where the path would enter a siding and come back out, the station does not steer it and is anchored to the nearest vertex of the direct path instead: Yên Viên on LC, Gia Lâm on HP, Bình Thuận on PT.
- km calibration: each station anchor takes its km from `lines.json`. Every vertex between two anchors gets km by linear interpolation on path length. The line is then simplified with Douglas-Peucker (25 m tolerance, anchors kept).
- Station coordinates are not snapped to the track.
- Checks: each segment within 15 % or 1.5 km of its km difference, whichever is more; the total within 3 % or 2 km; stations within 1 km of the path; km strictly increasing; all points inside Vietnam's bounding box; no turn over 150° except at a known reversal. The only one is Đà Nẵng, a terminus on a spur, on BN.
- A line that fails gets `method: "straight"`, and only with `--allow-straight`. None did.

| Line | Path km | Line km | Points | Farthest station from the path |
| --- | --- | --- | --- | --- |
| BN | 1731.5 | 1726 | 1,850 | 104 m |
| LC | 293.7 | 294 | 627 | 184 m |
| HP | 101.8 | 102 | 86 | 44 m |
| DD | 161.1 | 162 | 237 | 68 m |
| TN | 68.3 | 68 | 43 | 317 m |
| PT | 185.2 | 185 | 217 | 72 m |
| QN | 643.6 | 640 | 693 | 104 m |

- Over 15 % but within 1.5 km: Hà Nội – Giáp Bát (path 5.1 km, timetable 4 km) on BN, and Long Biên – Gia Lâm (path 3.5 km, timetable 3 km) on HP, DD and TN.

## Stations of the main line

- File: `main-line-places.json`, `{ nameVi, km }` for stations and halts from Hà Nội to Sài Gòn, also those where no passenger train stops, built by `pnpm data:places`. Only the news agent is meant to use it: not the app, the timetable or the database.
- Source: OpenStreetMap via the Overpass API, captured 2026-12-24: `data/raw/osm/overpass-stations-main-line.json`. Licence: ODbL 1.0. Attribution: "© OpenStreetMap contributors".
- Kept: `railway=station` and `halt` with a name, within 1 km of the BN track of `line-tracks.json`. Left out: urban rail (Hanoi Metro), and `yard` and `site`, which are depots and works here.
- km: the point is projected on the track, whose km is interpolated; 1 decimal. The 42 stations of `lines.json` keep their own km and name. Their projected km differs by 0.33 at most (median 0.02). That is not an independent check, since the track was calibrated on those stations.
- The track comes into Đà Nẵng and goes out on the same spur. A place on it gets the km of the way in: Thanh Khê is 788.1, not 793.8.
- Names: without "Ga "; a tone on "oa", "oe", "uy" at the end of a syllable is written as in "Hòa", except in the 42 stored names ("Thanh Hoá").
- Kà Rôm is at two places (km 1382.1 and 1389.7). Both are kept, as mapped.

## Spot-check (pending, by the user)

Compare against https://giotaugiave.dsvn.vn/ and tick when verified.

- [ ] SE1: origin Hà Nội dep 21:45; middle Huế dep 10:30 (day 1); terminus Sài Gòn 06:30 (day 2)
- [ ] SE4: origin Sài Gòn dep 19:20; middle Đà Nẵng dep 12:28 (day 1); terminus Hà Nội 04:36 (day 2)
- [ ] SE7: origin Hà Nội dep 06:00; middle Đông Hà dep 18:25 (day 0); terminus Sài Gòn 17:00 (day 1)
