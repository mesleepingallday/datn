# Public data sources for live status

Checked on 2026-12-22. The decision based on this is ADR-0007.

## What is public

| Data | Public? | Source |
|---|---|---|
| Timetable of SE1–SE10 | Yes: JSON, no sign-in | `giotaugiave.dsvn.vn/api/banggiotau/{L,C}` |
| Incident news | Yes, as articles | RSS of Tuổi Trẻ, VnExpress and Báo Chính phủ; the `vr.com.vn` home page |
| GPS, delay minutes, incident API | **None found** | A third-party train map says it only interpolates from the timetable |

## Feed and page URLs

- Tuổi Trẻ: `https://tuoitre.vn/rss/thoi-su.rss`
- VnExpress: `https://vnexpress.net/rss/thoi-su.rss`
- Báo Chính phủ: `https://baochinhphu.vn/rss`
- VNR home page: `https://vr.com.vn/`

## Notes per source

- **`giotaugiave.dsvn.vn`**: a test call returned 200 with data identical to the copy taken on 26 November. The response has no ETag and no effective date.
- **`vr.com.vn`**: HTML. Articles carry a date but no time of day. `robots.txt` disallows `/api` and `/admin`.

## Terms

- **VnExpress and Tuổi Trẻ RSS**: free for individuals and non-profit organisations, with the source credited. So every incident from a newspaper shows the newspaper's name and a link.
- No terms are recorded here for the other sources.

## How the app reads them

- Periods: timetable every 6 hours, RSS every 10 minutes, `vr.com.vn` every 30 minutes; the wait doubles after an error, up to the larger of 1 hour and the period.
- Timeout 10 s, at most 2 MB, only the source's listed hosts (also after redirects).
- `User-Agent: TimetableSync/1.0 (non-commercial; low volume)`, with no name, email or project name.
- No booking endpoint, and no `/api` or `/admin` of `vr.com.vn`.
- Article text is not stored or committed.
