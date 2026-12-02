# M2 follow-ups (deferred findings)

These were set aside during the M2 reviews as safe to wait. Pick them up when the code is next touched.

## Demo / build
- Add a standalone `preview` EAS profile (APK with embedded JS) for the defense day: it needs no Metro, only the API reachable.
- README: `--visibility sensitive` means `eas env:pull` cannot return the key.
- DNS-independent native map (moved to M6): serve the label glyph PBFs from the API instead of demotiles.maplibre.org, document a fallback tile URL reachable on VNPT DNS, and `LogBox.ignoreLogs(['MapLibre Native [ERROR]'])` so tile/glyph lookup failures don't show red LogBox errors during the demo.
- Web map tiles: tile.openstreetmap.org does not resolve on VNPT DNS. Choose a tile provider reachable on the demo network and set `EXPO_PUBLIC_TILE_URL` (user decision).

## api / core / db
- `lineOrder` assumes every train runs the whole line; a train starting or ending mid-line (TN trains, SE19/SE21) would give too-small km and a zig-zag map line. Compute km only from full-line trains or anchor on the longest train; add a test with a partial train.
- The CORS test covers only a 200 response; add an assertion on a 4xx (headers were verified present manually).
- The `listTrains` test seeds only one train.
- Comment that `stationCalls` sorts by time of day (ignores `dayOffset`).

## mobile lib
- `ApiError.candidates` shape is cast unchecked.
- No test for a non-2xx JSON body without the error envelope.
- The `Translations` type is a loose string record; the parity test passes with only `_one` on `en`.
- Extract the `/results` param guard into `src/lib` and test it.
- Unused i18n keys: `tabs.stations`, `search.title`, `train.title/timetable/station/distance/operatingDays/daily`, `station.title/arrive/depart`, `map.title/focusStation/unavailable`, `settings.title`.

## mobile screens
- Station picker: the list flickers per keystroke (use `keepPreviousData`); stale results show briefly on reopen; a closed picker still queries (`enabled: open`).
- Date chips go stale across midnight.
- Route codes are used verbatim: a lower-case code in a URL gives not-found / no highlight.
- `nameOf` is copy-pasted in three screens; duplicated style blocks; repeated query-hook boilerplate; `KNOWN_CODES` duplicates the ApiError codes; hardcoded `#E8F1FB` in StopList; the station name is shown in both header and card.
- Results `keyExtractor` assumes one journey per train per service date.
- A hung AsyncStorage read would leave a blank first screen; `Settings.ready` is never read.
- Station facilities rendering was never observed (the seed has none).
- Web map: the selected marker can sit under neighbours; markers are not keyboard-accessible; a failed refetch replaces a loaded map with the error view.
- `NetworkMap.d.ts` can drift from the two implementations.

## tooling
- `expo-status-bar` is installed but unused.
- The mobile tsconfig does not exclude `dist`.
- Mobile `typecheck` runs `expo customize tsconfig.json` every time (could rewrite the tracked tsconfig after an Expo upgrade).
- The Google Maps key warning prints on every config evaluation (noise in typecheck/web).
- Shadowed `en` in `i18n.test.ts`.
