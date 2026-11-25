# M1 follow-ups (deferred minor findings)

These were set aside during the M1 reviews as safe to wait. Pick them up when the code is next touched.

## Open user items (blocking M3)
- Spot-check SE1, SE4 and SE7 against giotaugiave.dsvn.vn (checklist in `data/curated/SOURCES.md`). Confirm that the terminus time is the arrival.
- Confirm that SE1–SE10 run daily (`operatingDays: 127` is assumed).

## db
- No test for file-backed PGlite persistence across a reopen.
- No CHECK constraints on `arr_min`/`dep_min` (0–1439) or `day_offset`.
- No index on `train_stops.station_code`.
- `loadTrainsServing` intersects in JS rather than SQL.
- `type` isn't on core `Train`; it rides as a runtime extra.
- Tests delete `DATABASE_URL` without restoring it.
- `REPO_ROOT` depth is tied to the source layout.

## data / validator
- The CLI prints a stack trace on malformed JSON.
- `seq` has no `min(1)`.
- CLI test temp dirs aren't cleaned up.
- Tests pin zod message text.
- No test for a null-arrival middle stop going backwards, or for skipping a to-stop with both times null.
- Converter station order isn't sorted.
- No tests for empty stops or duplicate trains in the converter.

## api
- The 500 test prints `console.error` noise.
- `shutdown` is `void`-ed, so a close rejection would go unhandled.
- `numberParam` accepts `0x10` and `1e1`.
- The prefix tier is broad (`h` lists several stations).
- The smoke script uses the host-local date.
