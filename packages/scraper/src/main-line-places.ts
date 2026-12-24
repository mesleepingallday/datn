/** Stations and halts along the main line, with their km, from OpenStreetMap places. */
import { haversine, type LatLng, type LinePoint } from './osm-track';

/** A place as Overpass gives it with `out center`: a node has lat/lon, a way or relation a center. */
export type PlaceElement = {
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

export type KnownStation = LatLng & { nameVi: string; km: number };
export type Place = { nameVi: string; km: number };

export const MAX_OFF_TRACK_M = 1000;
/** Two passes of the track this close to each other in distance are the same rails. */
const SAME_RAILS_M = 25;
/** A place with a known station's name this close to it is that station. */
const SAME_STATION_M = 3000;
/** Two places with one name this close along the line are one, mapped twice. */
const SAME_PLACE_KM = 1;

/**
 * The km of the point of the track nearest to `p`, or null further than 1 km from it. Where the track
 * comes by twice (the spur into Đà Nẵng), the km of the first time.
 */
export function projectKm(p: LatLng, track: LinePoint[]): { km: number; distM: number } | null {
  // A local flat projection around `p`, in metres.
  const mPerDeg = 111_195;
  const x = (q: LatLng): number => (q.lng - p.lng) * mPerDeg * Math.cos((p.lat * Math.PI) / 180);
  const y = (q: LatLng): number => (q.lat - p.lat) * mPerDeg;
  const near: { km: number; distM: number }[] = [];
  for (let i = 0; i + 1 < track.length; i++) {
    const a = track[i]!;
    const b = track[i + 1]!;
    const ax = x(a);
    const ay = y(a);
    const dx = x(b) - ax;
    const dy = y(b) - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const distM = Math.hypot(ax + t * dx, ay + t * dy);
    if (distM <= MAX_OFF_TRACK_M) near.push({ km: a.km + t * (b.km - a.km), distM });
  }
  if (near.length === 0) return null;
  const closest = Math.min(...near.map((n) => n.distM));
  // `near` is in line order: the first pass that is as close as any, and the nearest segment of that pass.
  const first = near.find((n) => n.distM <= closest + SAME_RAILS_M)!;
  return near.filter((n) => Math.abs(n.km - first.km) < SAME_PLACE_KM).reduce((a, b) => (b.distM < a.distM ? b : a));
}

export const cleanName = (name: string): string =>
  name.normalize('NFC').replace(/\s+/g, ' ').trim().replace(/^(nhà )?ga (xe lửa )?/i, '');

/**
 * Vietnamese writes a tone on "oa", "oe" and "uy" at the end of a syllable in two ways: "Hoà" and "Hòa".
 * Written here as "Hòa", so that both are one name.
 */
const oneSpelling = (name: string): string =>
  name.replace(/([ou])([aey])([\u0300\u0301\u0303\u0309\u0323])(?![\p{L}\p{M}])/giu, '$1$3$2');
const nameKey = (name: string): string =>
  oneSpelling(name.normalize('NFD')).normalize('NFC').toLowerCase();

const isUrbanRail = (tags: Record<string, string>): boolean =>
  ['subway', 'light_rail', 'monorail'].includes(tags.station ?? '') ||
  tags.subway === 'yes' ||
  tags.light_rail === 'yes' ||
  /metro|đường sắt đô thị/i.test(`${tags.network ?? ''} ${tags.operator ?? ''}`);

export type PlacesResult = {
  stations: Place[];
  /** For each known station that OpenStreetMap has: the km of its place there against the stored one. */
  checks: { nameVi: string; storedKm: number; projectedKm: number; distM: number }[];
  /** Names that more than one place has. */
  sameName: string[];
};

/** Only stations and halts: urban rail, places without a name and places off the track are left out. Known stations are always in, with their own km. */
export function buildPlaces(elements: PlaceElement[], track: LinePoint[], known: KnownStation[]): PlacesResult {
  const found = elements.flatMap((e) => {
    const tags = e.tags ?? {};
    const written = cleanName(tags['name:vi'] ?? tags.name ?? '');
    const name = oneSpelling(written.normalize('NFD')).normalize('NFC');
    const at = e.center ?? e;
    if (!['station', 'halt'].includes(tags.railway ?? '') || !name || at.lat === undefined || at.lon === undefined || isUrbanRail(tags)) return [];
    const position = { lat: at.lat, lng: at.lon };
    const projected = projectKm(position, track);
    return projected ? [{ name, position, ...projected }] : [];
  });

  const used = new Set<(typeof found)[number]>();
  const stations: Place[] = [];
  const checks: PlacesResult['checks'] = [];
  for (const k of known) {
    const same = found
      .filter((f) => nameKey(f.name) === nameKey(k.nameVi) && haversine(f.position, k) <= SAME_STATION_M)
      .sort((a, b) => haversine(a.position, k) - haversine(b.position, k));
    for (const f of same) used.add(f);
    const nearest = same[0];
    if (nearest) checks.push({ nameVi: k.nameVi, storedKm: k.km, projectedKm: nearest.km, distM: nearest.distM });
    stations.push({ nameVi: k.nameVi, km: k.km });
  }

  const others: typeof found = [];
  // The nearest to the track first, so that it stands for a place mapped twice.
  for (const f of found.filter((x) => !used.has(x)).sort((a, b) => a.distM - b.distM)) {
    if (!others.some((o) => o.name === f.name && Math.abs(o.km - f.km) < SAME_PLACE_KM)) others.push(f);
  }
  stations.push(...others.map((o) => ({ nameVi: o.name, km: Math.round(o.km * 10) / 10 })));
  stations.sort((a, b) => a.km - b.km || a.nameVi.localeCompare(b.nameVi, 'vi'));

  const count = new Map<string, number>();
  for (const s of stations) count.set(s.nameVi, (count.get(s.nameVi) ?? 0) + 1);
  return { stations, checks, sameName: [...count].filter(([, n]) => n > 1).map(([name]) => name) };
}
