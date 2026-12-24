import { readFileSync } from 'node:fs';
import type { NetworkStation } from '@vr/core';
import { cleanText, lowerVi } from './news-text';

/** What an article can name as the place of an incident. `isSmall`: no passenger train stops there. */
export type LinePlace = Pick<NetworkStation, 'nameVi' | 'nameEn' | 'aliases' | 'km'> & { isSmall?: true };

const FILE = new URL('../../../../data/curated/main-line-places.json', import.meta.url);

const key = (name: string): string => lowerVi(cleanText(name));
const withoutAccents = (name: string): string => name.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');

/**
 * The stations of the North–South line with those where no passenger train
 * stops, by km. News often names only these. A station already in `line` stays as it is.
 */
export function withSmallStations(line: readonly LinePlace[]): LinePlace[] {
  const { stations } = JSON.parse(readFileSync(FILE, 'utf8')) as { stations: { nameVi: string; km: number }[] };
  const known = new Set(line.map((s) => key(s.nameVi)));
  const small = stations.filter((s) => !known.has(key(s.nameVi))).map((s) => ({ ...s, nameEn: withoutAccents(s.nameVi), aliases: [], isSmall: true as const }));
  return [...line, ...small].sort((a, b) => a.km - b.km);
}
