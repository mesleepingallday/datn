import { MAIN_LINE_ID, type NetworkStation } from '@vr/core';

/**
 * The line diagram: one line's stations ordered by km, with the major ones flagged.
 * Pure: no react-native import.
 */

/** The main line's major stations. */
export const MAJOR_STATIONS: readonly string[] = ['HNO', 'VIN', 'HUE', 'DNA', 'NTR', 'SGO'];

export type DiagramRow = NetworkStation & {
  major: boolean;
  first: boolean;
  last: boolean;
};

/** Stations sorted by km (ties keep their order). A line's two ends are major, and the main line has more. */
export function diagramRows(stations: readonly NetworkStation[], lineId: string): DiagramRow[] {
  const sorted = stations
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.km - b.s.km || a.i - b.i)
    .map(({ s }) => s);
  return sorted.map((s, i) => {
    const first = i === 0;
    const last = i === sorted.length - 1;
    return { ...s, major: first || last || (lineId === MAIN_LINE_ID && MAJOR_STATIONS.includes(s.code)), first, last };
  });
}

/** `1726` → `1.726` (vi) / `1,726` (en); km are shown whole. */
export function formatKm(km: number, lang: string): string {
  return String(Math.round(km)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'vi' ? '.' : ',');
}
