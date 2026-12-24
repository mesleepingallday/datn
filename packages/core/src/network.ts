import type { Station, Train } from './schedule';
import type { LocalDate } from './time';

/** `BN`, `LC`, `HP`, `DD`, `TN`, `PT` or `QN`. */
export type RailLineId = string;

/** The North–South line. */
export const MAIN_LINE_ID = 'BN';

/** A station with its km on a line. */
export type NetworkStation = Station & { km: number };

/** A rail line's names and how km on it are shown. */
export type RailLine = {
  id: string;
  nameVi: string;
  nameEn: string;
  shortVi: string;
  shortEn: string;
  /** Whether its km are railway km markers passengers can be shown. */
  kmMarkers: boolean;
  /** The day its timetable was captured, YYYY-MM-DD; null when unknown. */
  timetableDate: LocalDate | null;
};

/** A line with its stations in increasing km. */
export type NetworkLine = RailLine & { stations: NetworkStation[] };

/** `track` points are `[lng, lat, km]`, in increasing km. */
export type NetworkLineDto = NetworkLine & { track: [number, number, number][] };

/** `GET /network`. `line` and `track` (`[lng, lat]`) are the North–South line. */
export type NetworkDto = { line: NetworkStation[]; track: [number, number][]; lines: NetworkLineDto[] };

/** One train's call at a station, with its route endpoints. */
export type StationCall = {
  trainCode: string;
  nameVi: string;
  nameEn: string;
  lineId: string;
  /** 7-bit mask, bit 0 = Monday, of the days the train leaves its origin. */
  operatingDays: number;
  originCode: string;
  terminusCode: string;
  dayOffset: number;
  arrMin: number | null;
  depMin: number | null;
};

/**
 * The stations served by `trains`, ordered north to south with km from the
 * northern end. Stop km is measured from each train's own origin, so a train
 * running south to north is flipped against its last stop. Stations no train
 * serves are omitted; where trains disagree the smallest km wins.
 */
export function lineOrder(trains: Train[], stations: Station[]): NetworkStation[] {
  const byCode = new Map(stations.map((s) => [s.code, s]));
  const kmByCode = new Map<string, number>();
  for (const train of trains) {
    const first = train.stops[0];
    const last = train.stops[train.stops.length - 1];
    if (!first || !last) continue;
    const firstLat = byCode.get(first.stationCode)?.lat;
    const lastLat = byCode.get(last.stationCode)?.lat;
    if (firstLat === undefined || lastLat === undefined) continue;
    const fromNorth = firstLat > lastLat;
    for (const stop of train.stops) {
      const km = fromNorth ? stop.km : last.km - stop.km;
      const prev = kmByCode.get(stop.stationCode);
      if (prev === undefined || km < prev) kmByCode.set(stop.stationCode, km);
    }
  }
  const result: NetworkStation[] = [];
  for (const [code, km] of kmByCode) {
    const station = byCode.get(code);
    if (station) result.push({ ...station, km });
  }
  return result.sort((a, b) => a.km - b.km || a.code.localeCompare(b.code));
}

/** Every train stopping at `stationCode`, by departure (or arrival) time, then train code. */
export function stationCalls(trains: Train[], stationCode: string): StationCall[] {
  const calls: StationCall[] = [];
  for (const train of trains) {
    const stop = train.stops.find((s) => s.stationCode === stationCode);
    const first = train.stops[0];
    const last = train.stops[train.stops.length - 1];
    if (!stop || !first || !last) continue;
    calls.push({
      trainCode: train.code,
      nameVi: train.nameVi,
      nameEn: train.nameEn,
      lineId: train.lineId,
      operatingDays: train.operatingDays,
      originCode: first.stationCode,
      terminusCode: last.stationCode,
      dayOffset: stop.dayOffset,
      arrMin: stop.arrMin,
      depMin: stop.depMin,
    });
  }
  const time = (c: StationCall) => c.depMin ?? c.arrMin ?? 0;
  return calls.sort((a, b) => time(a) - time(b) || a.trainCode.localeCompare(b.trainCode));
}
