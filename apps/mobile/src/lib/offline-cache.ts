/** Timetable and live reads worth keeping for offline use (the second part of each query key). */
const PERSISTED = new Set([
  'stations',
  'station',
  'stationTrains',
  'train',
  'search',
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
 * the network with the large tracks of its lines, and anything about the account or the chat never are.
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
  return noteOf(q.dataUpdatedAt, now);
}

function noteOf(ms: number, now: number): CachedNote {
  const d = new Date(ms + VN_OFFSET_MS);
  const n = new Date(now + VN_OFFSET_MS);
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  const sameDay = d.toISOString().slice(0, 10) === n.toISOString().slice(0, 10);
  return sameDay ? { time } : { time, date: `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}` };
}

/** A moment as text: `HH:mm` in Vietnam time, with `dd/MM` when it is from another day than `now`. */
export function momentLabel(ms: number, now: number): string {
  const { time, date } = noteOf(ms, now);
  return date ? `${time}, ${date}` : time;
}

/** Whether the server said that what was asked for does not exist (any more). */
export const isGone = (error: unknown): boolean => (error as { status?: unknown } | null | undefined)?.status === 404;

/** Drops the answer the app still has of something that is gone: it is not data "as of" any time. */
export function forgetGone(error: unknown, query: { state: { data: unknown }; setState(state: { data: undefined }): void }): void {
  if (isGone(error) && query.state.data !== undefined) query.setState({ data: undefined });
}

/** When this run of the app began: readings from before it are saved ones. */
const STARTED_MS = Date.now();

/** A live reading may be shown as current for this long without the server confirming it. */
const CONFIRM_MS = 60_000;

/**
 * Whether a live reading is an old one that the server has not confirmed: asking failed, or the answer is still
 * on its way. It must not be shown as how things are now.
 */
export function isUnconfirmed(
  q: { data: unknown; isError: boolean; isFetchedAfterMount: boolean; dataUpdatedAt: number },
  now: number,
  startedMs = STARTED_MS,
): boolean {
  // Restoring the saved answers can count as a fetch for a screen that is already there.
  const isSaved = q.dataUpdatedAt < startedMs;
  return q.data !== undefined && (q.isError || !q.isFetchedAfterMount || isSaved) && now - q.dataUpdatedAt > CONFIRM_MS;
}

/** The saved queries that are not too old. The saved copy as a whole is as new as the last use of the app. */
export function withoutOld<Q extends { state: { dataUpdatedAt: number } }>(queries: readonly Q[], now: number): Q[] {
  return queries.filter((q) => now - q.state.dataUpdatedAt <= OFFLINE_MAX_AGE_MS);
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
