import { normalizeVi } from '@vr/core';
import { listStations, type Db, type Station } from '@vr/db';

/** Accent-, case- and space-insensitive form: "TP. Hồ Chí Minh" -> "tphochiminh". */
function compact(s: string): string {
  return normalizeVi(s).replace(/[^\p{L}\p{N}]+/gu, '');
}

/** Everything a station may be typed as, compacted. */
function nameKeys(s: Station): string[] {
  return [s.nameVi, s.nameEn].map(compact);
}
function aliasKeys(s: Station): string[] {
  return s.aliases.map(compact);
}
function allKeys(s: Station): string[] {
  return [compact(s.code), ...aliasKeys(s), ...nameKeys(s)];
}

export type Resolution =
  | { kind: 'found'; station: Station }
  | { kind: 'ambiguous'; candidates: Station[] }
  | { kind: 'none' };

function decide(matches: Station[]): Resolution | null {
  if (matches.length === 0) return null;
  if (matches.length === 1) return { kind: 'found', station: matches[0]! };
  return { kind: 'ambiguous', candidates: [...matches].sort((a, b) => a.code.localeCompare(b.code)) };
}

/**
 * Resolves user input to a station. Tiers, first hit wins: exact code
 * (case-insensitive) -> exact alias -> exact nameVi/nameEn -> prefix of any of
 * those. All but the code tier compare accent-, case- and space-insensitively.
 * Two or more stations in the winning tier -> ambiguous.
 */
export async function resolveStation(db: Db, input: string): Promise<Resolution> {
  const q = compact(input);
  if (!q) return { kind: 'none' };
  const code = input.trim().toUpperCase();
  const all = await listStations(db);
  const tiers: ((s: Station) => boolean)[] = [
    (s) => s.code.toUpperCase() === code,
    (s) => aliasKeys(s).includes(q),
    (s) => nameKeys(s).includes(q),
    (s) => allKeys(s).some((k) => k.startsWith(q)),
  ];
  for (const tier of tiers) {
    const r = decide(all.filter(tier));
    if (r) return r;
  }
  return { kind: 'none' };
}

/**
 * Stations whose code, alias, nameVi or nameEn contains `q` (same keys and
 * normalization as resolveStation). Empty `q` matches all.
 */
export function filterStations(all: Station[], q: string): Station[] {
  const n = compact(q);
  if (!n) return all;
  const code = q.trim().toUpperCase();
  // Exact code, then exact alias/name, then prefix, then substring.
  const rank = (s: Station): number | null => {
    if (s.code.toUpperCase() === code) return 0;
    const keys = allKeys(s);
    if (keys.includes(n)) return 1;
    if (keys.some((k) => k.startsWith(n))) return 2;
    if (keys.some((k) => k.includes(n))) return 3;
    return null;
  };
  return all
    .map((s) => ({ s, r: rank(s) }))
    .filter((x): x is { s: Station; r: number } => x.r !== null)
    .sort((a, b) => a.r - b.r)
    .map((x) => x.s);
}

/** Great-circle distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}
