import type { RecentRoute } from './recents';

/** Shown on Home before the first search: busy pairs on the North–South line. */
export const POPULAR_ROUTES: readonly RecentRoute[] = [
  { from: 'HNO', to: 'HUE' },
  { from: 'HNO', to: 'DNA' },
  { from: 'DNA', to: 'NTR' },
  { from: 'SGO', to: 'NTR' },
];

export type HomeRoutes = { kind: 'recent' | 'popular'; routes: readonly RecentRoute[] };

/** Home's route list: the recents when there are any, otherwise the popular routes. */
export function homeRoutes(recents: readonly RecentRoute[]): HomeRoutes {
  return recents.length > 0 ? { kind: 'recent', routes: recents } : { kind: 'popular', routes: POPULAR_ROUTES };
}

/** `date` relative to `today` (both `YYYY-MM-DD`): 'today', 'tomorrow', or null for other days. */
export function relativeDay(today: string, date: string): 'today' | 'tomorrow' | null {
  if (date === today) return 'today';
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10) === date ? 'tomorrow' : null;
}
