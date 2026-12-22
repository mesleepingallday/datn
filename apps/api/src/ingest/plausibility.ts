import type { Train } from '@vr/core';

/**
 * A table can be well formed and still be wrong, and the source can give the
 * same wrong table twice. These rules catch what no real timetable change does.
 */

const MIN_KMH = 20;
const MAX_KMH = 120;

/** Average speed from origin to terminus. Infinite or negative when the times do not move forward. */
function averageKmh(t: Train): number {
  const first = t.stops[0]!;
  const last = t.stops[t.stops.length - 1]!;
  const minutes = (last.dayOffset - first.dayOffset) * 1440 + last.arrMin! - first.depMin!;
  return ((last.km - first.km) / minutes) * 60;
}

function problem(next: Train, old: Train | undefined): string | null {
  if (old) {
    if (next.stops[0]!.stationCode !== old.stops[0]!.stationCode) return 'origin changed';
    if (next.stops.at(-1)!.stationCode !== old.stops.at(-1)!.stationCode) return 'terminus changed';
    if (next.stops.length * 2 < old.stops.length) return 'too few stops';
  }
  const speed = averageKmh(next);
  return speed >= MIN_KMH && speed <= MAX_KMH ? null : 'speed';
}

/**
 * What is implausible about `next`, as "<train> <problem>", or null. `current`
 * is the timetable in use. `next` must have passed validateDataset.
 */
export function implausibility(current: Train[], next: Train[]): string | null {
  const old = new Map(current.map((t) => [t.code, t]));
  for (const train of next) {
    const found = problem(train, old.get(train.code));
    if (found) return `${train.code} ${found}`;
  }
  return null;
}
