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

## Spot-check (pending, by the user)

Compare against https://giotaugiave.dsvn.vn/ and tick when verified.

- [ ] SE1: origin Hà Nội dep 21:45; middle Huế dep 10:30 (day 1); terminus Sài Gòn 06:30 (day 2)
- [ ] SE4: origin Sài Gòn dep 19:20; middle Đà Nẵng dep 12:28 (day 1); terminus Hà Nội 04:36 (day 2)
- [ ] SE7: origin Hà Nội dep 06:00; middle Đông Hà dep 18:25 (day 0); terminus Sài Gòn 17:00 (day 1)
