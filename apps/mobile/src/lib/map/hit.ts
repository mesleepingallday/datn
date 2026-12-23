type Point = { x: number; y: number };

/** The hit nearest to a press; of two at the same place the first, which is the one drawn on top. */
export function nearestHit<T extends Point>(press: Point, hits: readonly T[]): T | undefined {
  let best: T | undefined;
  let bestDistance = Infinity;
  for (const hit of hits) {
    const distance = Math.hypot(hit.x - press.x, hit.y - press.y);
    if (distance < bestDistance) {
      best = hit;
      bestDistance = distance;
    }
  }
  return best;
}
