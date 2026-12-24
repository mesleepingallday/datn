import { MAIN_LINE_ID, type NetworkDto, type NetworkLineDto, type NetworkStation, type RailLine } from '@vr/core';
import type { Lang } from './i18n';

/**
 * The rail lines of `GET /network` and how stations and trains find theirs. Pure: no react-native import.
 */

/** `/network` as any server sends it: an old one has no `lines`, and may have no `track`. */
export type NetworkResponse = Pick<NetworkDto, 'line'> & Partial<Omit<NetworkDto, 'line'>>;

/** The network, with a single North–South line built from `line` when the server knows no others. */
export function toNetwork(res: NetworkResponse): NetworkDto {
  return { line: res.line, track: res.track ?? [], lines: res.lines ?? [mainLineOf(res.line)] };
}

function mainLineOf(stations: NetworkStation[]): NetworkLineDto {
  return {
    id: MAIN_LINE_ID,
    nameVi: 'Hà Nội – Sài Gòn',
    nameEn: 'Ha Noi – Sai Gon',
    shortVi: 'Bắc–Nam',
    shortEn: 'North–South',
    kmMarkers: true,
    timetableDate: null,
    stations,
    track: stations.map((s) => [s.lng, s.lat, s.km]),
  };
}

/** The line with this id. An old server names none: its trains are all on the main line. */
export function lineById(lines: readonly NetworkLineDto[], id: string | undefined): NetworkLineDto | undefined {
  return lines.find((l) => l.id === (id ?? MAIN_LINE_ID));
}

const has = (line: NetworkLineDto, code: string) => line.stations.some((s) => s.code === code);

/** The line to show a station on: the main line when it is there, else the first line that has it. */
export function lineOfStation(lines: readonly NetworkLineDto[], code: string): NetworkLineDto | undefined {
  const main = lineById(lines, MAIN_LINE_ID);
  return main && has(main, code) ? main : lines.find((l) => has(l, code));
}

/** A station with its km on `lineOfStation`. */
export function stationOnNetwork(lines: readonly NetworkLineDto[], code: string): NetworkStation | undefined {
  return lineOfStation(lines, code)?.stations.find((s) => s.code === code);
}

/** "Lào Cai" / "Lao Cai", for chips. The full name comes from `localName`. */
export function shortLineName(line: Pick<RailLine, 'shortVi' | 'shortEn'>, lang: Lang): string {
  return lang === 'en' ? line.shortEn : line.shortVi;
}
