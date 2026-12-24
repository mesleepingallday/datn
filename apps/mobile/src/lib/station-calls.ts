import type { StationCall } from '@vr/core';

/**
 * Station detail: which way each train runs and the departure groups. Pure: no react-native import.
 */
export type Direction = 'south' | 'north';

/** A station's km from Hà Nội, or undefined when it is not on the line. */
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
  direction: Direction;
  /** The train ends at this station: show its arrival, not a departure. */
  terminates: boolean;
  /** Minutes past midnight to show: departure, else arrival (the reverse when it terminates); null when neither is published. */
  timeMin: number | null;
  /** The station whose board this is. */
  stationCode: string;
};

export type CallGroups = { south: CallRow[]; north: CallRow[] };

/** Splits the calls (kept in their order) by direction and flags trains ending at `stationCode`. */
export function groupCalls(calls: readonly StationCall[], stationCode: string, kmOf: KmOf): CallGroups {
  const groups: CallGroups = { south: [], north: [] };
  for (const c of calls) {
    const terminates = c.terminusCode === stationCode;
    const row: CallRow = {
      ...c,
      direction: directionOf(c, kmOf),
      terminates,
      stationCode,
      timeMin: terminates ? (c.arrMin ?? c.depMin) : (c.depMin ?? c.arrMin),
    };
    groups[row.direction].push(row);
  }
  return groups;
}

/** Where `km` sits between the line's ends, 0 (Hà Nội) to 1 (Sài Gòn); 0 when unknown. */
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
