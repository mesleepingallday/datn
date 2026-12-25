import type { Train } from '@vr/core';

/**
 * A table can be well formed and still be wrong, and the source can give the
 * same wrong table twice. These rules catch what no real timetable change does.
 */

const MIN_KMH = 20;
const MAX_KMH = 120;
/** The longest leg in the official timetable of 2026-12 takes 410 minutes (SE1, NTR to BHO). */
const MAX_LEG_MIN = 600;

/** Average speed from origin to terminus. Infinite or negative when the times do not move forward. */
function averageKmh(t: Train): number {
  const first = t.stops[0]!;
  const last = t.stops[t.stops.length - 1]!;
  const minutes = (last.dayOffset - first.dayOffset) * 1440 + last.arrMin! - first.depMin!;
  return ((last.km - first.km) / minutes) * 60;
}

/** The ways between consecutive stops, with the time each takes. */
function legsOf(t: Train): { from: string; to: string; minutes: number }[] {
  return t.stops.slice(1).map((to, i) => {
    const from = t.stops[i]!;
    const left = from.dayOffset * 1440 + (from.depMin ?? from.arrMin!);
    const reached = to.dayOffset * 1440 + (to.arrMin ?? to.depMin!);
    return { from: from.stationCode, to: to.stationCode, minutes: reached - left };
  });
}

function problem(next: Train, old: Train | undefined): string | null {
  if (old) {
    if (next.stops[0]!.stationCode !== old.stops[0]!.stationCode) return 'origin changed';
    if (next.stops.at(-1)!.stationCode !== old.stops.at(-1)!.stationCode) return 'terminus changed';
    if (next.stops.length * 2 < old.stops.length) return 'too few stops';
  }
  // Day 0 is the day a train leaves its origin; a later day would move the whole run.
  if (next.stops[0]!.dayOffset !== 0) return 'origin day';
  const speed = averageKmh(next);
  if (speed < MIN_KMH || speed > MAX_KMH) return 'speed';
  const legs = legsOf(next);
  const zero = legs.find((l) => l.minutes === 0);
  if (zero) return `no time between ${zero.from} and ${zero.to}`;
  const long = legs.find((l) => l.minutes > MAX_LEG_MIN);
  return long ? `leg ${long.from} to ${long.to} too long` : null;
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
