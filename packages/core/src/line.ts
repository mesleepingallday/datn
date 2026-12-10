/**
 * Line geometry along the North–South line. Km are line km from Hà Nội
 * (see live-types.ts); `line` arguments are in increasing km, as `lineOrder`
 * returns them.
 */
import type { LinePoint } from './live-types';
import type { NetworkStation } from './network';

/** Fallback geometry when no imported track exists: straight lines between stations. */
export function trackFromStations(line: NetworkStation[]): LinePoint[] {
  return line.map((s) => ({ lat: s.lat, lng: s.lng, km: s.km })).sort((a, b) => a.km - b.km);
}

/** The point at line km `km` on `track` (increasing km), clamped to its ends. */
export function geoAtKm(track: LinePoint[], km: number): { lat: number; lng: number } {
  const first = track[0];
  const last = track[track.length - 1];
  if (!first || !last) throw new RangeError('geoAtKm: empty track');
  if (km <= first.km) return { lat: first.lat, lng: first.lng };
  if (km >= last.km) return { lat: last.lat, lng: last.lng };

  // The last point at or before km: track[lo].km <= km < track[hi].km.
  let lo = 0;
  let hi = track.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((track[mid] as LinePoint).km <= km) lo = mid;
    else hi = mid;
  }
  const a = track[lo] as LinePoint;
  const b = track[hi] as LinePoint;
  const span = b.km - a.km;
  const f = span > 0 ? (km - a.km) / span : 0;
  return { lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f };
}

/**
 * The two consecutive line stations around `km`: `prev.km <= km <= next.km`.
 * A station's own km starts the section after it (Đà Nẵng's km gives Đà Nẵng and
 * the station south of it), except at the last station, which ends the last
 * section. Km beyond either end clamp to the end section. A one-station line
 * returns that station twice.
 */
export function sectionAt(line: NetworkStation[], km: number): { prev: NetworkStation; next: NetworkStation } {
  const first = line[0];
  if (!first) throw new RangeError('sectionAt: empty line');
  if (line.length === 1) return { prev: first, next: first };
  let i = 0;
  while (i < line.length - 2 && (line[i + 1] as NetworkStation).km <= km) i++;
  return { prev: line[i] as NetworkStation, next: line[i + 1] as NetworkStation };
}
