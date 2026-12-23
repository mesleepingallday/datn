import { APP_SOURCES } from './geojson';
import type { MapSelection } from './map-state';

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

type Hit = Point & { source: string; properties: Record<string, unknown> | null };

const RANK: Record<string, number> = {
  [APP_SOURCES.trainRoom]: 0,
  [APP_SOURCES.trainLabels]: 0,
  [APP_SOURCES.trains]: 0,
  [APP_SOURCES.incidents]: 1,
};

/**
 * The thing a press selects. A train or an incident in reach comes before a station, as on the
 * phone, whose map asks the topmost source first: zoomed out, a station is never far.
 */
export function selectionAt(press: Point, hits: readonly Hit[]): MapSelection | null {
  const hit = pickHit(press, hits, (h) => RANK[h.source] ?? 2);
  if (!hit) return null;
  const p = hit.properties;
  switch (hit.source) {
    case APP_SOURCES.trains:
    case APP_SOURCES.trainLabels:
    case APP_SOURCES.trainRoom:
      return { kind: 'train', id: String(p?.key) };
    case APP_SOURCES.incidents:
      return { kind: 'incident', id: String(p?.id) };
    default:
      return { kind: 'station', id: String(p?.code) };
  }
}
