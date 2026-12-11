import type { NetworkStation } from '@vr/core';

/**
 * The line diagram: the whole network ordered by km from Hà Nội, with the major stations flagged.
 * Pure: no react-native import.
 */
export const MAJOR_STATIONS: readonly string[] = ['HNO', 'VIN', 'HUE', 'DNA', 'NTR', 'SGO'];

export type DiagramRow = NetworkStation & {
  major: boolean;
  first: boolean;
  last: boolean;
};

export function isMajor(code: string): boolean {
  return MAJOR_STATIONS.includes(code);
}

/** Stations sorted by km (ties keep their order), each flagged major/first/last. */
export function diagramRows(stations: readonly NetworkStation[]): DiagramRow[] {
  const sorted = stations
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.km - b.s.km || a.i - b.i)
    .map(({ s }) => s);
  return sorted.map((s, i) => ({ ...s, major: isMajor(s.code), first: i === 0, last: i === sorted.length - 1 }));
}

/** `1726` → `1.726` (vi) / `1,726` (en); km are shown whole. */
export function formatKm(km: number, lang: string): string {
  return String(Math.round(km)).replace(/\B(?=(\d{3})+(?!\d))/g, lang === 'vi' ? '.' : ',');
}
