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
- TN1/TN2 are not listed (this table has SE1-SE10 only). Other routes in the dropdown (Hà Nội–Lào Cai etc.) were not captured.
