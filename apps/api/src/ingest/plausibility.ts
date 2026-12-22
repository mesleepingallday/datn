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

/** The first leg that takes no time: its two station codes. */
function zeroLeg(t: Train): [string, string] | null {
  for (const [i, to] of t.stops.entries()) {
    const from = t.stops[i - 1];
    if (!from) continue;
    const left = from.dayOffset * 1440 + (from.depMin ?? from.arrMin!);
    const reached = to.dayOffset * 1440 + (to.arrMin ?? to.depMin!);
    if (left === reached) return [from.stationCode, to.stationCode];
  }
  return null;
}

function problem(next: Train, old: Train | undefined): string | null {
  if (old) {
    if (next.stops[0]!.stationCode !== old.stops[0]!.stationCode) return 'origin changed';
    if (next.stops.at(-1)!.stationCode !== old.stops.at(-1)!.stationCode) return 'terminus changed';
    if (next.stops.length * 2 < old.stops.length) return 'too few stops';
  }
  const speed = averageKmh(next);
  if (speed < MIN_KMH || speed > MAX_KMH) return 'speed';
  const leg = zeroLeg(next);
  return leg ? `no time between ${leg[0]} and ${leg[1]}` : null;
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
