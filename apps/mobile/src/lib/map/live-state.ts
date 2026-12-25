/** Without an answer for this long, a few polls, the trains shown are old. */
export const STALE_MS = 30_000;

/** Whether the trains are known, and how well: `stale` ones are shown with the time they are from. */
export type LiveState = 'loading' | 'failed' | 'stale' | 'ready';

/** All in the device's own time: the server's clock can be a demo clock, which steps. */
export type Polled = {
  /** When the last answer came. */
  receivedMs: number;
  /** When the tab was last shown again. */
  shownSinceMs: number;
  /** When asking last failed, its retries included; 0 if it never did. */
  failedMs: number;
};

/**
 * From when on the last answer is stale. Nothing is asked while the tab is away, so on a return the
 * new answer gets the same time to come, unless asking has failed since.
 */
export function staleFromMs({ receivedMs, shownSinceMs, failedMs }: Polled): number {
  return (failedMs > shownSinceMs ? receivedMs : Math.max(receivedMs, shownSinceMs)) + STALE_MS;
}

export function liveStateOf(p: Polled & { hasData: boolean; isError: boolean }, localMs: number): LiveState {
  if (!p.hasData) return p.isError ? 'failed' : 'loading';
  return localMs >= staleFromMs(p) ? 'stale' : 'ready';
}
