import { useEffect, useReducer } from 'react';
import { liveStateOf, staleFromMs, type LiveState } from '../lib/map/live-state';

type Query = { data: unknown; isError: boolean; dataUpdatedAt: number; errorUpdatedAt: number };

/** How well the trains are known now. Looks again by itself when the last answer gets old. */
export function useLiveState(query: Query, showing: boolean, shownSinceMs: number): LiveState {
  const [, lookAgain] = useReducer((n: number) => n + 1, 0);
  const hasData = query.data !== undefined;
  const polled = { receivedMs: query.dataUpdatedAt, shownSinceMs, failedMs: query.errorUpdatedAt };
  const from = staleFromMs(polled);
  useEffect(() => {
    const left = from - Date.now();
    if (!showing || !hasData || left <= 0) return;
    // A timer may fire a little early.
    const timer = setTimeout(lookAgain, left + 50);
    return () => clearTimeout(timer);
  }, [from, showing, hasData]);
  return liveStateOf({ ...polled, hasData, isError: query.isError }, Date.now());
}
