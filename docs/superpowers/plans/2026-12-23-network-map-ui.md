# Network map, PR 2: the map screen — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** A map in the manner of the gis.vn train simulation: seven lines, labelled trains that move smoothly, a train list with search, a line filter, following a train, time travel, and two good base maps, on phone and web.

**Architecture:** One set of MapLibre styles, sources and layers in `src/lib/map/`, used by `@maplibre/maplibre-react-native` on phones and `maplibre-gl` on the web. Screen state (line, selection, follow, shown time) lives in one reducer in `src/lib/map/map-state.ts`; the components only render it. Positions come from `positionAt` in `@vr/core` every second.

**Tech stack:** Expo 58, React Native 0.88, `@maplibre/maplibre-react-native` 11.5, `maplibre-gl` 6.23.1 (web only), NativeWind 4.2, TanStack Query 5, Vitest 5.

**Spec:** `docs/superpowers/specs/2026-12-23-network-map-design.md`, ADR-0009. Branch `feat/network-map-ui`, stacked on `feat/network-map`.

## Global Constraints

- No new native module: the owner must not need a new EAS build. `maplibre-gl` is imported only from `*.web.tsx` files, and only from the map route.
- `leaflet`, `react-leaflet`, `@types/leaflet` are removed.
- Base maps: `satellite` (default) and `street`. Satellite is Esri World Imagery only when `EXPO_PUBLIC_ARCGIS_API_KEY` is set (World Imagery is under the Esri Master License Agreement); without it Sentinel-2 cloudless 2024 by EOX, `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg` (256 px, CC BY-NC-SA 4.0).
- Attribution always readable on the map, with links: street "OpenFreeMap © OpenMapTiles, © OpenStreetMap"; EOX "Sentinel-2 cloudless 2024 © EOX (Copernicus Sentinel data 2024)"; Esri "Esri, Vantor, Earthstar Geographics, and the GIS User Community"; the track is "© OpenStreetMap (ODbL)" on every base.
- "Hoàng Sa (Việt Nam)" and "Trường Sa (Việt Nam)" are drawn on both base maps at every zoom from 4. No base label is shown inside the two archipelagos' areas, no "南海" / "South China Sea" label anywhere (Biển Đông instead), no nine-dash or administrative boundary line at sea.
- Fonts on the map: `Noto Sans Regular|Bold|Italic` from `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf`. Others there answer 404.
- The note "Vị trí ước tính theo giờ tàu, không phải GPS" and the timetable date are always visible on the map.
- Train colours: the present tones (`toneFill`). Status is never shown by colour alone in the list or the card.
- Touch targets at least 44 pt. Every control has a label for screen readers. Reduce motion: the camera jumps instead of flying.
- Text through i18n, vi and en. Design tokens through `useTheme()` / classes, never new hex values outside `src/lib/map/`.
- Polling and the one-second timer stop when the tab is not focused or the app is in the background.
- Tests first for everything in `src/lib`. Before the last commit of a task: `pnpm typecheck`, `pnpm vitest run apps/mobile`, and a look at the result in a browser.
- Commit messages are conventional and end with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Never push, never stash.

## From PR 1

`useNetwork()` → `NetworkDto { line, track, lines: { id, nameVi, nameEn, shortVi, shortEn, kmMarkers, timetableDate, stations, track: [lng, lat, km][] }[] }`. `GET /live` → `{ now, at, demo, runs, incidents }`, each run with `lineId`, `motion { toKm, toAt } | null`, `kmLabel: string | null`. `GET /live?at=ISO`. `positionAt(run, asOf, track, now)`. `LineChips`. `useLiveStatus().serverNow()`.

---

### Task 1: Base maps and one renderer

**Files:** create `apps/mobile/src/lib/map/{base-style,sovereignty,app-layers,geojson}.ts`, `apps/mobile/src/lib/map/styles/{liberty,dark}.json` (vendored from `https://tiles.openfreemap.org/styles/{liberty,dark}`, with their licence noted in `apps/mobile/src/lib/map/styles/README.md`), `apps/mobile/src/state/map-base.ts`; rewrite `NetworkMap.{web,native}.tsx`; modify `metro.config.cjs`, `package.json`, `.gitignore`, `.env.example`, `NetworkMap.types.ts`; delete `src/lib/{tiles,maplibre-style}.ts` once nothing uses them (their tests move).

**Produces:**
```ts
export type BaseMap = 'satellite' | 'street';
export function baseStyle(p: { base: BaseMap; scheme: 'light' | 'dark'; lang: Lang; arcgisKey?: string }): StyleSpecification; // pure
export function baseCredits(base: BaseMap, arcgisKey?: string): { label: string; url: string }[];
export function useBaseMap(): [BaseMap, (b: BaseMap) => void]; // remembered in AsyncStorage
export const appLayers: (colors: Palette, onDark: boolean) => LayerSpecification[]; // same ids on both platforms
```
- [ ] `street` is liberty (light) or dark; `satellite` is the raster plus liberty's place, water and road-name label layers with white text and a dark halo. Labels use `["coalesce", ["get","name:vi"], ["get","name:latin"], ["get","name"]]` in vi and `name:en` first in en.
- [ ] `sovereignty.ts`: polygons around Hoàng Sa (about 110.5–113.5 E, 15.3–17.5 N) and Trường Sa (about 111–118 E, 6.5–12.5 N, not touching Palawan or Borneo), a pure `applySovereignty(style)` that adds a "not within" filter to every symbol layer, drops sea boundary lines, renames the East Sea, and adds the two labels. A test walks every symbol layer of both vendored styles and proves the filter is there.
- [ ] Web worker as proven in the spike: `metro.config.cjs` copies `maplibre-gl/dist/maplibre-gl-worker.mjs` to `public/` (git-ignored); `setWorkerUrl(`${process.env.EXPO_BASE_URL ?? ''}/maplibre-gl-worker.mjs?v=${getVersion()}`)`. Reference code: `../network-map-spike/apps/mobile/src/components/NetworkMap.web.tsx`.
- [ ] Changing base or scheme keeps the camera and the app's layers (`setStyle` with `transformStyle` on web; React children on native).
- [ ] The present features work on the new renderer: line, stations, incidents, trains, selection, clear on empty press, region changes. Zoom buttons on web, themed.
- [ ] `[Nền]` button: a small two-choice control (Vệ tinh, Đường phố), top right.
- [ ] If tiles or fonts fail to load, the railway, stations and trains still show.

### Task 2: All lines, train labels, smooth movement

**Files:** create `apps/mobile/src/hooks/useTrainPositions.ts`, `apps/mobile/src/lib/map/{positions,map-state}.ts`; modify `NetworkMap.*`, `lib/map/{geojson,app-layers}.ts`, `app/(tabs)/map.tsx`.

**Produces:**
```ts
export type PlacedTrain = { key: string; run: RunSummaryDto; lat: number; lng: number; km: number };
export function placeTrains(snapshot: LiveSnapshotDto, lines: ReadonlyMap<string, NetworkLineDto>, now: Date): PlacedTrain[]; // pure
export function useTrainPositions(snapshot, lines, opts: { active: boolean }): PlacedTrain[]; // ticks every second
export type MapState = { line: string | null; selected: { kind: 'train' | 'station' | 'incident'; id: string } | null; following: boolean; at: Date | null };
export function mapReducer(state: MapState, action: MapAction): MapState;
```
- [ ] Every line's track drawn; the chosen line strong, others faded; with "Tất cả" all equal. PT and QN tracks lie on BN: draw BN on top so no double edge shows.
- [ ] Train labels: the code beside the dot, on a small pill or with a halo, readable on both bases, both schemes. Labels may hide each other when crowded, dots never; the selected train's label always shows. Zoomed out to the whole country, 35 trains must stay legible.
- [ ] Stations of the chosen line, or of all; names from zoom 7; ends of lines earlier.
- [ ] Line chips over the map (`Tất cả` first). Choosing a line fits the camera to it and filters trains, stations and list. A selected train of another line is deselected.
- [ ] The timer uses `serverNow()`, stops with `active: false`, and a frozen demo clock leaves the trains still. When a poll corrects a position by less than 3 km the dot moves there over the next second instead of jumping.
- [ ] Performance: only the trains source updates each second; stations and tracks keep their object identity. Check it with a render counter in a test or in the browser.

### Task 3: List, search, card, follow

**Files:** create `apps/mobile/src/components/map/{TrainPanel,TrainRow,TrainCard,MapPanel}.tsx`, `apps/mobile/src/lib/map/train-list.ts`; modify `components/live/MapLiveSheet.tsx`, `app/(tabs)/map.tsx`, `state/fab-lift.tsx` if needed, i18n.

- [ ] `train-list.ts` (pure, tested): rows from placed trains: code, origin → terminus, status, "next station · N min" (minutes to the arrival or, standing, "đang dừng ở ga X"); sort by code (SE2 before SE10) or by departure time; search over code and station names without accents (`normalizeVi`), `hd1` finds HĐ1 and HD1.
- [ ] Phone: a bar at the bottom "34 tàu đang chạy" opens a panel over the lower part of the map, with search, `Tàu | Ga`, and the list. It must not hide the chat button or be hidden by it. Wide: a 340 px column on the right, always open.
- [ ] `Ga` lists the stations of the chosen line(s), searchable; a press selects the station on the map.
- [ ] A press on a train flies to it (zoom 9 or closer) and opens its card: line name, "giữa A và B" or "đang dừng ở ga A", km marker if any, next station and time, status with delay, estimated speed (from the leg: km left over time left, whole km/h, hidden while standing or stopped), buttons "Bám theo" and "Xem chuyến tàu".
- [ ] Following keeps the train centred while it moves; the user panning ends it, zooming does not; choosing another train follows only if asked. The state is visible ("Đang bám theo SE7", press to stop).
- [ ] Empty states: no train on this line now (with the next departure if the data has it, else plain), nothing found, live data not loading (stations and lines stay usable).

### Task 4: Time travel

**Files:** create `apps/mobile/src/components/map/TimeSlider.tsx`, `apps/mobile/src/lib/map/time-slider.ts`; modify `lib/api.ts`, `state/queries.ts`, `app/(tabs)/map.tsx`, i18n.

- [ ] Slider of ±12 h around `serverNow()`, own code with `PanResponder`, steps of 5 min, works with touch, mouse and keyboard (arrows 5 min, page 1 h, Home = now), `accessibilityRole="adjustable"` with increment and decrement.
- [ ] While dragging the label follows the finger; `GET /live?at=` is asked 250 ms after the last move and the previous trains stay until the answer comes. Answers that arrive out of order are dropped (the query key holds the time).
- [ ] While `at` is set: a clear label "Đang xem 19:05, 24/12", smooth movement paused, polling off, following kept, "Hiện tại" button. Leaving the tab returns to now.
- [ ] The rest of the app never sees `at`: it stays in the map screen's state and in its own query key.
- [ ] Tests: slider maths (clamp, step, across midnight, demo clock), the api call, the reducer.

### Task 5: Notes, docs, whole-screen check

**Files:** modify `docs/demo/live-incident.md`, `docs/superpowers/plans/2026-11-26-roadmap.md` if it lists the map, `apps/mobile/.env.example`, README if it describes the map; screenshots stay out of git.

- [ ] The fixed note with the timetable date; it does not cover the attribution, the slider or the panel at 360 px width.
- [ ] Playwright pass, with the seeded network and a separate port and database: 390×844 and 1280×800, light and dark, both bases, vi and en. Filter, search, press, follow, pan to stop, slide, back to now, Sơ đồ tuyến, "Xem ga trên bản đồ" from a station, an incident of the scenario. No console errors.
- [ ] SE1–SE10 against gis.vn's simulation at the same moment: within a few km, differences explained.
