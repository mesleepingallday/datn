# 1. Schedule time model: day offset + local minutes, fixed UTC+7, boarding-date search

Date: 2026-11-26

## Status

Accepted

## Context

Vietnam Railways timetables are published as local clock times, and North–South trains (SE, TN) run for 30+ hours, so one service passes local midnight once or twice. We need to store timetables, decide which calendar days a train runs, and answer "trains from A to B on date D" correctly for passengers who board mid-route.

## Decision

1. **Stop times are `day_offset` + minutes since local midnight, never timestamps.** A stop at 04:30 on the second day of a service is `(day_offset = 1, minutes = 270)`. A timetable is a pattern that repeats on each operating day, not a set of instants. Storing it this way keeps the data the same as the published timetable, stays valid for every service date, and makes overnight order explicit (`day_offset` and then `minutes` sort the stops). We get a concrete instant only when a service date is known: `toInstant(serviceDate, dayOffset, minutes)`.

2. **All local time is Asia/Ho_Chi_Minh as a fixed UTC+7 offset, with no timezone library.** Vietnam has used a single UTC+7 offset with no DST since 1975. Plain arithmetic (`local = UTC + 7h`) is exact, fast, and the same on server, phone and test runner, whatever the host timezone is. A `LocalDate` (`YYYY-MM-DD`) is a VN calendar date. Code never calls host-local `Date` methods; it uses UTC methods on shifted values only. If Vietnam ever adopts DST, this module (`packages/core/src/time.ts`) is the single place to change.

3. **Journey search resolves the date at the boarding station.** A passenger searching "Đà Nẵng → Sài Gòn on 2 Dec" means a train that *departs Đà Nẵng* on 2 Dec local time, not one that left Hà Nội on 2 Dec. For a boarding stop with `day_offset = k`, the service date is `D − k`. That service must be operating (`isOperating(operatingDays, D − k)`), and this is the date its other stop times are resolved against. `operatingDays` is a 7-bit mask (bit 0 = Monday … bit 6 = Sunday, `127` = daily), and it applies to the service date, the departure day at the origin.

## Consequences

- Overnight trains are correct for mid-route boarding: a passenger reached on day 2 gets the service that left the origin the day before.
- Instants (`Date`) exist only at the edges (API responses, "now"). Storage and core logic deal in `LocalDate` + `day_offset` + minutes.
- Times outside Vietnam are out of scope. Cross-border services would need a real timezone model.
