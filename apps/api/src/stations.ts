import { normalizeVi } from '@vr/core';
import { getStation, listStations, type Db, type Station } from '@vr/db';

/**
 * Resolves user input to a station: exact code (case-insensitive), then exact
 * normalized name, then a unique name prefix. Ambiguous or unknown -> null.
 */
export async function resolveStation(db: Db, input: string): Promise<Station | null> {
  const q = normalizeVi(input);
  if (!q) return null;
  const byCode = await getStation(db, input.trim().toUpperCase());
  if (byCode) return byCode;
  const all = await listStations(db);
  const exact = all.find((s) => normalizeVi(s.nameVi) === q);
  if (exact) return exact;
  const prefixed = all.filter((s) => normalizeVi(s.nameVi).startsWith(q));
  return prefixed.length === 1 ? (prefixed[0] ?? null) : null;
}

/** Stations whose code equals `q` or whose normalized name contains it. Empty `q` matches all. */
export function filterStations(all: Station[], q: string): Station[] {
  const n = normalizeVi(q);
  if (!n) return all;
  const code = q.trim().toUpperCase();
  const hits = all.filter((s) => s.code === code || normalizeVi(s.nameVi).includes(n));
  // Exact code first, then name-prefix matches, then substring matches.
  const rank = (s: Station) => (s.code === code ? 0 : normalizeVi(s.nameVi).startsWith(n) ? 1 : 2);
  return hits.sort((a, b) => rank(a) - rank(b));
}

/** Great-circle distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}
