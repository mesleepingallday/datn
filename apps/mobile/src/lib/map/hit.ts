import type { MapSelection } from './map-state';

/** The layers a press can find; `app-train-room` only repeats the dots. */
export const PRESSABLE = [
  'app-train-label-selected',
  'app-train-labels',
  'app-train-dots',
  'app-incident-pins',
  'app-station-dots',
  'app-station-end-labels',
  'app-station-labels',
];

/** How far around a finger is looked, in points: a 44 pt target. */
export const FINGER_REACH = 22;

type Point = { x: number; y: number };

/**
 * What a press is for: of the hits with the lowest rank the nearest, and of two at the same place
 * the first, which is the one drawn on top.
 */
export function pickHit<T extends Point>(press: Point, hits: readonly T[], rank: (hit: T) => number = () => 0): T | undefined {
  let best: T | undefined;
  let bestRank = Infinity;
  let bestDistance = Infinity;
  for (const hit of hits) {
    const r = rank(hit);
    const distance = Math.hypot(hit.x - press.x, hit.y - press.y);
    if (r < bestRank || (r === bestRank && distance < bestDistance)) {
      best = hit;
      bestRank = r;
      bestDistance = distance;
    }
  }
  return best;
}

type Hit = Point & { properties: GeoJSON.GeoJsonProperties };

const RANK: Record<MapSelection['kind'], number> = { train: 0, incident: 1, station: 2 };

/** What a feature of the app's sources stands for: only trains have a `key`, only incidents an `id`. */
function selectionOf(p: GeoJSON.GeoJsonProperties): MapSelection {
  if (p?.key !== undefined) return { kind: 'train', id: String(p.key) };
  if (p?.id !== undefined) return { kind: 'incident', id: String(p.id) };
  return { kind: 'station', id: String(p?.code) };
}

/**
 * The thing a press selects, on web and phone. A train in reach comes before an incident, and both
 * before a station: zoomed out, a station is never far.
 */
export function selectionAt(press: Point, hits: readonly Hit[]): MapSelection | null {
  const hit = pickHit(press, hits, (h) => RANK[selectionOf(h.properties).kind]);
  return hit ? selectionOf(hit.properties) : null;
}
