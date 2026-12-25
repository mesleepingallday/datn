import type { Stop, Train } from './schedule';

export type StopChange = { stationCode: string; before: string | null; after: string | null };

/** What differs between two timetables. A time reads "21:45+0": the clock and the day offset. */
export type TimetableDiff = {
  added: string[];
  removed: string[];
  changed: { trainCode: string; stops: StopChange[] }[];
};

const two = (n: number) => String(n).padStart(2, '0');

function timeText(s: Stop): string {
  const min = s.depMin ?? s.arrMin ?? 0;
  return `${two(Math.floor(min / 60))}:${two(min % 60)}+${s.dayOffset}`;
}

/** `km` in tenths. The database stores km as float32, so it is rounded before comparing. */
export const tenthsOfKm = (km: number): number => Math.round(Math.fround(km) * 10);

function stopChanges(before: Stop[], after: Stop[]): StopChange[] {
  const old = new Map(before.map((s) => [s.stationCode, s]));
  const fresh = new Map(after.map((s) => [s.stationCode, s]));
  return [...new Map([...old, ...fresh]).values()]
    .sort((a, b) => a.km - b.km)
    .flatMap(({ stationCode }): StopChange[] => {
      const a = old.get(stationCode);
      const b = fresh.get(stationCode);
      if (!a || !b) return [{ stationCode, before: a ? timeText(a) : null, after: b ? timeText(b) : null }];
      const moved = tenthsOfKm(a.km) !== tenthsOfKm(b.km);
      const text = (s: Stop) => (moved ? `${timeText(s)} km ${(tenthsOfKm(s.km) / 10).toFixed(1)}` : timeText(s));
      return text(a) === text(b) ? [] : [{ stationCode, before: text(a), after: text(b) }];
    });
}

export function diffTimetable(before: Train[], after: Train[]): TimetableDiff {
  const old = new Map(before.map((t) => [t.code, t]));
  const fresh = new Map(after.map((t) => [t.code, t]));
  const onlyIn = (a: Map<string, Train>, b: Map<string, Train>) => [...a.keys()].filter((c) => !b.has(c)).sort();
  const changed = [...old.keys()].sort().flatMap((trainCode) => {
    const next = fresh.get(trainCode);
    const stops = next ? stopChanges(old.get(trainCode)!.stops, next.stops) : [];
    return stops.length > 0 ? [{ trainCode, stops }] : [];
  });
  return { added: onlyIn(fresh, old), removed: onlyIn(old, fresh), changed };
}

export function isEmptyDiff(d: TimetableDiff): boolean {
  return d.added.length === 0 && d.removed.length === 0 && d.changed.length === 0;
}
