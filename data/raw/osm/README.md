# OpenStreetMap raw captures

Captured from the public Overpass API, mainly `https://overpass-api.de/api/interpreter` (POST, form field `data`). 4.3 MB in all, committed.

| File | What | Captured | Size |
| --- | --- | --- | --- |
| `overpass-relation-2709148.json` | Hà Nội – Sài Gòn | 2026-12-11 | 3,114 KB |
| `overpass-relation-8351998.json` | Hà Nội – Lào Cai | 2026-12-23 | 393 KB |
| `overpass-relation-3539672.json` | Hà Nội – Hải Phòng | 2026-12-23 | 96 KB |
| `overpass-relation-9101638.json` | Hà Nội – Đồng Đăng | 2026-12-23 | 389 KB |
| `overpass-relation-9101640.json` | Hà Nội – Quan Triều (Thái Nguyên) | 2026-12-23 | 63 KB |
| `overpass-branch-phan-thiet.json` | main tracks around Bình Thuận and Phan Thiết, and way 262894204, the siding that joins the two | 2026-12-23 | 31 KB |
| `overpass-branch-quy-nhon.json` | main tracks around Diêu Trì and Quy Nhơn | 2026-12-23 | 23 KB |
| `overpass-gaps.json` | two short stretches missing from relations 8351998 (78 m) and 9101638 (48 m) | 2026-12-23 | 14 KB |
| `overpass-stations-main-line.json` | stations, halts, yards and sites with a name within 1.5 km of relation 2709148, with tags and centers | 2026-12-24 | 57 KB |

- Relation query: `[out:json][timeout:180];rel(ID);way(r);out skel;node(w);out skel qt;`: way ids with their nodes, and node coordinates, no tags. The first capture (2709148) is older and has tags (`(._;>;);out body;`).
- The box queries are in `packages/scraper/src/osm-track-cli.ts`. They take `railway=rail` ways without a `service` tag.
- `overpass-stations-main-line.json`: its query is in `packages/scraper/src/main-line-places-cli.ts`. `pnpm data:places` builds `data/curated/main-line-places.json` from it without the network; `--refresh` asks Overpass again.
- Licence: Open Database Licence 1.0 (ODbL). Attribution: © OpenStreetMap contributors.
- Used by `pnpm data:track` to build `data/curated/line-tracks.json`. A file that is here is reused; `--refresh` asks Overpass for all of them again. The CLI prints the age of each capture's data, since a mirror can be months behind.
