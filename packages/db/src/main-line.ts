import { lineOrder, type Station, type Stop, type Train } from '@vr/core';

export type LineStation = { code: string; km: number };

const kmOfTrip = (t: Train): number => t.stops.at(-1)!.km - t.stops[0]!.km;

/** Whether the train runs from one of these stations to the other, either way. */
function runsBetween(t: Train, a: string, b: string): boolean {
  const [from, to] = [t.stops[0]!.stationCode, t.stops.at(-1)!.stationCode];
  return (from === a && to === b) || (from === b && to === a);
}

/** 1 when km on the line rise along the train's way, -1 when they fall. */
function directionOf(t: Train, shared: Stop[], kmOf: Map<string, number>, latOf: Map<string, number>): number {
  const lineKm = (s: Stop) => kmOf.get(s.stationCode)!;
  const lat = (s: Stop) => latOf.get(s.stationCode) ?? 0;
  // One shared stop does not tell the way; the line runs from north to south.
  const rises = shared.length > 1 ? lineKm(shared.at(-1)!) > lineKm(shared[0]!) : lat(t.stops[0]!) > lat(t.stops.at(-1)!);
  return rises ? 1 : -1;
}

/**
 * The main line's stations by km, from the trains of the North–South table and
 * the km `stored` so far. A train's km count from its own origin, so only
 * trains that run the whole line give or change a station's km. Any other
 * train only adds stations that have none, measured from its nearest stop that
 * has one; without such a stop it adds nothing. With nothing stored, the
 * longest trip is the whole line.
 */
export function mainLineStations(trains: Train[], stations: Station[], stored: LineStation[] = []): LineStation[] {
  const running = trains.filter((t) => t.stops.length >= 2);
  const byKm = [...stored].sort((a, b) => a.km - b.km);
  const longest = running.reduce<Train | null>((best, t) => (best && kmOfTrip(best) >= kmOfTrip(t) ? best : t), null);
  const first = byKm[0]?.code ?? longest?.stops[0]?.stationCode;
  const last = byKm.at(-1)?.code ?? longest?.stops.at(-1)?.stationCode;
  if (first === undefined || last === undefined) return [];

  const whole = running.filter((t) => runsBetween(t, first, last));
  const kmOf = new Map(byKm.map((s) => [s.code, s.km]));
  for (const s of lineOrder(whole, stations)) kmOf.set(s.code, s.km);

  const latOf = new Map(stations.map((s) => [s.code, s.lat]));
  const added = new Map<string, number>();
  for (const t of running) {
    const shared = t.stops.filter((s) => kmOf.has(s.stationCode));
    if (shared.length === 0) continue;
    const direction = directionOf(t, shared, kmOf, latOf);
    for (const stop of t.stops) {
      if (kmOf.has(stop.stationCode) || !latOf.has(stop.stationCode)) continue;
      const away = (s: Stop) => Math.abs(s.km - stop.km);
      const nearest = shared.reduce((best, s) => (away(s) < away(best) ? s : best));
      const km = kmOf.get(nearest.stationCode)! + direction * (stop.km - nearest.km);
      // Where trains disagree the smallest km wins, as in lineOrder.
      added.set(stop.stationCode, Math.min(km, added.get(stop.stationCode) ?? km));
    }
  }
  return [...kmOf, ...added].map(([code, km]) => ({ code, km })).sort((a, b) => a.km - b.km || a.code.localeCompare(b.code));
}
