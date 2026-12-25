# giotaugiave.dsvn.vn raw capture

Captured 2026-11-26 by `packages/scraper/src/capture-giotaugiave.ts` (headless Chromium via Playwright; read-only, ~6 requests to the API/site beyond static assets).

Source: https://giotaugiave.dsvn.vn/ (Blazor WASM SPA, "Giờ tàu thống nhất", tab "Tàu khách Bắc Nam").

## Endpoints
- `GET /api/banggiotau/L` — chiều L (Hà Nội → Sài Gòn): trains SE7, SE5, SE9, SE3, SE1. Saved verbatim: `banggiotau-L.json`.
- `GET /api/banggiotau/C` — chiều C (Sài Gòn → Hà Nội): trains SE8, SE6, SE10, SE4, SE2. Saved verbatim: `banggiotau-C.json`.
- No auth, no body. These are the only two API calls the page makes; there is no separate station-list endpoint.

Response shape: `{chieu, macTaus[], rows:[{maGa, tenGa, km, gioTaus:{<train>:{gioDi:"HH:mm:ss", ngaySo:<day offset>}}}]}`.
A train absent from a row's `gioTaus` does not stop at that station (page shows "—").

## Files
- `banggiotau-L.json`, `banggiotau-C.json`: verbatim API responses (authoritative; also the station list: maGa, tenGa, km; no coordinates).
- `SE1.json` ... `SE10.json`: derived per-train filters of the two responses (stops where the train has an entry); no values altered.
- `_page-text.txt`: rendered page text for cross-checking. `_observed-requests.json`, `_appsettings.json`: capture metadata (appsettings only holds a GA id).

## Caveats
- Only one time per stop (`gioDi`, departure) is exposed; no separate arrival time or dwell. The page footnote reads "Giờ tàu đi tại mỗi ga". For the terminal station the value is presumably arrival (page shows it as that train's time there).
- `ngaySo` = day offset (+1/+2) from departure of origin.
- The site states NO effective date for the timetable; footer: "Thông tin mang tính tham khảo và có thể thay đổi theo kế hoạch chạy tàu." Effective date: unknown.
- TN1/TN2 are not listed (this table has SE1-SE10 only). The other trains and lines are in `network/`.

## network/: every train, by date

Captured 2026-12-23 for the service dates 2026-12-24 to 2026-12-30 by `pnpm data:network --from 2026-12-24` (plain HTTP, one request at a time, 150 ms apart). One file per date:
`{ date, capturedAt, lists: [{ option, maTuyen, chieu, macTaus }], trains: [{ paTau, macTau, gas, gioTaus }] }`. `macTaus`, `gas` and `gioTaus` are the responses, unchanged.

- `GET /api/mactaus?ngayDi=&maTuyen=&chieu=&option=`: the trains of a date, `[{ paTau, macTau }]`. `option` 2 and 3 are asked, `maTuyen` 1 to 9, `chieu` 1 (away from Hà Nội) and 0. An empty list is `[]`.
- `GET /api/mactaus/{paTau}/gas`: its stations, `[{ maGa, tenGa, km }]`. Asked once per `paTau`.
- `GET /api/giotaus?paTau=&fromKm=0&toKm=&ngayDi=`: its times, `[{ tenGa, km, ngayDi, gioDi, gioDen }]`. There is no station code; `km` matches `gas`.

A new capture replaces the whole week. `pnpm data:convert` converts it without the network.
