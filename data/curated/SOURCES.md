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

## Coordinates

- Coordinates come from vi.wikipedia / Wikidata; each entry in `station-coords.json` carries its own `source`.
- Nam Định's province was inferred.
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
