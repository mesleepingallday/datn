import type { NetworkLine, Train } from '@vr/core';

/** What was reported already: the trains are read again and again. */
const reported = new Set<string>();

/** Why `train` has no position on its line, null when it has one. */
function problemOf(train: Train, lines: ReadonlyMap<string, ReadonlySet<string>>): string | null {
  const codes = lines.get(train.lineId);
  if (!codes) return `no rail line ${train.lineId}`;
  if (train.stops.length === 0) return 'no stops';
  const off = train.stops.find((s) => !codes.has(s.stationCode));
  if (off) return `station ${off.stationCode} is not on line ${train.lineId}`;
  const untimed = train.stops.find((s) => s.arrMin === null && s.depMin === null);
  return untimed ? `stop ${untimed.stationCode} has no time` : null;
}

/**
 * The trains the live engine can place: their line exists and every stop is on
 * it, with a time. The engine throws for any other, so one bad row would take
 * down every live answer; each is logged once and left out instead.
 */
export function placeableTrains(trains: Train[], lines: readonly NetworkLine[]): Train[] {
  const codes = new Map(lines.map((l) => [l.id, new Set(l.stations.map((s) => s.code))]));
  return trains.filter((train) => {
    const problem = problemOf(train, codes);
    if (problem === null) return true;
    const message = `Live status leaves out train ${train.code}: ${problem}`;
    if (!reported.has(message)) console.error(message);
    reported.add(message);
    return false;
  });
}
