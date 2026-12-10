/** A searched route, by station code. Direction matters: the return trip is another route. */
export type RecentRoute = { from: string; to: string };

export const MAX_RECENTS = 3;

const isSearch = (r: RecentRoute) => r.from !== '' && r.to !== '' && r.from !== r.to;
const same = (a: RecentRoute, b: RecentRoute) => a.from === b.from && a.to === b.to;

/** The list with `route` first, without an older copy of it, at most `MAX_RECENTS` long. */
export function addRecent(list: readonly RecentRoute[], route: RecentRoute): RecentRoute[] {
  if (!isSearch(route)) return list as RecentRoute[];
  const entry = { from: route.from, to: route.to };
  return [entry, ...list.filter((r) => !same(r, entry))].slice(0, MAX_RECENTS);
}

/** Reads the stored recents (settings `recents`). Anything unreadable gives an empty list. */
export function parseRecents(json: string | null | undefined): RecentRoute[] {
  if (!json) return [];
  let value: unknown;
  try {
    value = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(value)) return [];
  const out: RecentRoute[] = [];
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue;
    const { from, to } = item as Record<string, unknown>;
    if (typeof from !== 'string' || typeof to !== 'string') continue;
    const route = { from, to };
    if (!isSearch(route) || out.some((r) => same(r, route))) continue;
    out.push(route);
    if (out.length === MAX_RECENTS) break;
  }
  return out;
}

export function serializeRecents(list: readonly RecentRoute[]): string {
  return JSON.stringify(list.map(({ from, to }) => ({ from, to })));
}

/** The stations in the recents, each once: most recent route first, departure before arrival. */
export function recentStations(list: readonly RecentRoute[]): string[] {
  return [...new Set(list.flatMap((r) => [r.from, r.to]))];
}
