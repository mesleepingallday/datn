/** Timetable and live reads worth keeping for offline use (the second part of each query key). */
const PERSISTED = new Set([
  'stations',
  'station',
  'stationTrains',
  'train',
  'search',
  'network',
  'train-runs',
  'train-live',
  'live',
  'incidents',
  'incident',
]);

/** Saved data older than this is dropped on start (a long trip plus the days before it). */
export const OFFLINE_MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Query keys look like [apiUrl, kind, ...]. Only the kinds above are saved; the server clock,
 * the large map track, and anything about the account or the chat never are.
 */
export function shouldPersistQuery(key: readonly unknown[]): boolean {
  return typeof key[0] === 'string' && typeof key[1] === 'string' && PERSISTED.has(key[1]);
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const pad = (n: number) => String(n).padStart(2, '0');

export type CachedNote = { time: string; date?: string };

/**
 * When the screen shows saved data because the latest fetch failed, the "data as of" note:
 * HH:MM in Vietnam time, plus dd/MM when it is from an earlier day.
 */
export function cachedDataNote(
  q: { hasData: boolean; isError: boolean; dataUpdatedAt: number },
  now: number,
): CachedNote | null {
  if (!q.hasData || !q.isError || !q.dataUpdatedAt) return null;
  const d = new Date(q.dataUpdatedAt + VN_OFFSET_MS);
  const n = new Date(now + VN_OFFSET_MS);
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  const sameDay = d.toISOString().slice(0, 10) === n.toISOString().slice(0, 10);
  return sameDay ? { time } : { time, date: `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}` };
}

/**
 * The server time (ms) of a live reading, for "updated HH:MM": when it was fetched, so saved data
 * never looks fresh. During a demo the clock is frozen and jumps, so it is the demo clock itself.
 */
export function readingTime(o: { dataUpdatedAt: number; localNow: number; serverNow: number; demo: boolean }): number {
  return o.demo ? o.serverNow : o.serverNow - (o.localNow - o.dataUpdatedAt);
}

/** Whether a query of this server failed (it may still show saved data): fetch it again on reconnect. */
export function failedOn(apiUrl: string, q: { queryKey: readonly unknown[]; state: { status: string } }): boolean {
  return q.queryKey[0] === apiUrl && q.state.status === 'error';
}
