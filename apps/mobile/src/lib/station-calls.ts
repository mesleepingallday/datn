import { MAIN_LINE_ID, type StationCall, type Train } from '@vr/core';
import { WEEKDAY_LONG_EN, WEEKDAY_VI } from './dates';
import { segmentIndexes } from './timeline';

/**
 * Station detail: the departure groups, by direction on the main line and by terminus elsewhere. Pure: no react-native import.
 */
export type Direction = 'south' | 'north';

/** A station's km from Hà Nội on the main line, or undefined when it is not on it. */
export type KmOf = (code: string) => number | undefined;

/**
 * South (towards Sài Gòn) when the terminus is further down the line than the origin. Falls back
 * to the train number when either km is unknown or they are equal: odd numbers run south.
 */
export function directionOf(
  call: Pick<StationCall, 'trainCode' | 'originCode' | 'terminusCode'>,
  kmOf: KmOf,
): Direction {
  const from = kmOf(call.originCode);
  const to = kmOf(call.terminusCode);
  if (from !== undefined && to !== undefined && from !== to) return to > from ? 'south' : 'north';
  const digits = /(\d+)\D*$/.exec(call.trainCode)?.[1];
  if (digits === undefined) return 'south';
  return Number(digits) % 2 === 1 ? 'south' : 'north';
}

export type CallRow = StationCall & {
  /** The train ends at this station: show its arrival, not a departure. */
  terminates: boolean;
  /** Minutes past midnight to show: departure, else arrival (the reverse when it terminates); null when neither is published. */
  timeMin: number | null;
  /** The station whose board this is. */
  stationCode: string;
};

/** Trains of the other lines to one terminus; `terminusCode` is null for those ending at this station. */
export type TerminusGroup = { terminusCode: string | null; rows: CallRow[] };

export type CallGroups = {
  /** Null when no main line train calls here. */
  main: Record<Direction, CallRow[]> | null;
  others: TerminusGroup[];
};

/**
 * Groups the calls (kept in their order) and flags trains ending at `stationCode`: main line trains
 * by direction, the rest by terminus, in the order of `lineIds`, with those ending here last.
 */
export function groupCalls(calls: readonly StationCall[], stationCode: string, kmOf: KmOf, lineIds: readonly string[]): CallGroups {
  let main: CallGroups['main'] = null;
  const others = new Map<string | null, CallRow[]>();
  for (const c of calls) {
    const terminates = c.terminusCode === stationCode;
    const row: CallRow = {
      ...c,
      terminates,
      stationCode,
      timeMin: terminates ? (c.arrMin ?? c.depMin) : (c.depMin ?? c.arrMin),
    };
    // An old server sends no line: its trains are all on the main line.
    if ((c.lineId ?? MAIN_LINE_ID) === MAIN_LINE_ID) {
      main ??= { south: [], north: [] };
      main[directionOf(c, kmOf)].push(row);
      continue;
    }
    const key = terminates ? null : c.terminusCode;
    const rows = others.get(key);
    if (rows) rows.push(row);
    else others.set(key, [row]);
  }
  // A group's place is its first line's; trains ending here come after every line.
  const rank = ({ terminusCode, rows }: TerminusGroup) =>
    terminusCode === null ? lineIds.length : Math.min(...rows.map((r) => lineIds.indexOf(r.lineId)));
  const groups = [...others].map(([terminusCode, rows]) => ({ terminusCode, rows }));
  return { main, others: groups.sort((a, b) => rank(a) - rank(b)) };
}

/**
 * The weekdays a train is at the station, Monday first ("Thứ Sáu, Chủ Nhật"); null when daily.
 * `operatingDays` are the days it leaves its origin, so a call on a later day moves them on.
 */
export function stationDays(call: Pick<StationCall, 'operatingDays' | 'dayOffset'>, lang: string): string | null {
  const mask = (call.operatingDays ?? 127) & 127;
  if (mask === 127) return null;
  const names = lang === 'vi' ? WEEKDAY_VI : WEEKDAY_LONG_EN;
  // The mask starts on Monday, the names on Sunday.
  return [0, 1, 2, 3, 4, 5, 6]
    .filter((day) => (mask >> ((((day - call.dayOffset) % 7) + 7) % 7)) & 1)
    .map((day) => names[(day + 1) % 7])
    .join(', ');
}

/** The days a train can be boarded where the segment shown starts (its origin without one); null when daily. */
export function trainDays(train: Pick<Train, 'operatingDays' | 'stops'>, lang: string, from?: string, to?: string): string | null {
  const { board } = segmentIndexes(train.stops, from, to);
  return stationDays({ operatingDays: train.operatingDays, dayOffset: train.stops[board]?.dayOffset ?? 0 }, lang);
}

/** Where `km` sits between the line's ends, 0 to 1; 0 when unknown. */
export function locatorFraction(km: number | undefined, totalKm: number): number {
  if (km === undefined || !Number.isFinite(km) || !(totalKm > 0)) return 0;
  return Math.min(1, Math.max(0, km / totalKm));
}

/** Opens the train as boarded at this station, which is where a reminder is then for; nobody boards where it ends. */
export function trainLink({ trainCode, stationCode, terminates }: Pick<CallRow, 'trainCode' | 'stationCode' | 'terminates'>) {
  const params: { code: string; from?: string } = { code: trainCode };
  if (!terminates) params.from = stationCode;
  return { pathname: '/train/[code]' as const, params };
}
