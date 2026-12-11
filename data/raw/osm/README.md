# OpenStreetMap raw capture

- File: `overpass-relation-2709148.json` (about 3 MB, committed).
- Captured: 2026-12-11 from `https://overpass-api.de/api/interpreter` (POST, form field `data`).
- Query: `[out:json][timeout:180];rel(2709148);way(r);(._;>;);out body;`
  - Relation 2709148 is "Đường sắt Bắc Nam" (North-South railway).
- Licence: Open Database Licence 1.0 (ODbL). Attribution: © OpenStreetMap contributors.
- Used by `pnpm data:track` (`packages/scraper/src/osm-track-cli.ts`) to build `data/curated/line-track.json`. Re-run with `--offline` to reuse this file instead of querying Overpass.
- If the relation alone does not give a valid path, the CLI falls back to a corridor query (`way["railway"="rail"]` with `usage=main` or `ref~"ĐSBN"` near the stations), saved here as `overpass-corridors.json`. That fallback was not needed.
