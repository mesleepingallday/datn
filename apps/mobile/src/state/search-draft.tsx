import type { LocalDate } from '@vr/core';
import { createContext, useCallback, useContext, useMemo, useReducer, type ReactNode } from 'react';
import { addRecent as withRecent, parseRecents, serializeRecents, type RecentRoute } from '../lib/recents';
import { draftReducer, initialDraft, type SearchDraft, type Side } from '../lib/search-draft';
import { useSettings } from './settings';

type SearchDraftValue = {
  draft: SearchDraft;
  /** Fills one end of the trip; the station already on the other end swaps over. */
  setStation(side: Side, code: string): void;
  swap(): void;
  setDate(date: LocalDate): void;
  applyRoute(from: string, to: string): void;
};

const SearchDraftContext = createContext<SearchDraftValue | null>(null);

/**
 * The search being put together on Home, shared with the station picker and the station screen.
 * It lives in memory for the session. Mounted once, in the root layout.
 */
export function SearchDraftProvider({ children }: { children: ReactNode }) {
  const [draft, dispatch] = useReducer(draftReducer, initialDraft);
  const setStation = useCallback((side: Side, code: string) => dispatch({ type: 'setStation', side, code }), []);
  const swap = useCallback(() => dispatch({ type: 'swap' }), []);
  const setDate = useCallback((date: LocalDate) => dispatch({ type: 'setDate', date }), []);
  const applyRoute = useCallback((from: string, to: string) => dispatch({ type: 'applyRoute', from, to }), []);
  const value = useMemo<SearchDraftValue>(
    () => ({ draft, setStation, swap, setDate, applyRoute }),
    [draft, setStation, swap, setDate, applyRoute],
  );
  return <SearchDraftContext.Provider value={value}>{children}</SearchDraftContext.Provider>;
}

export function useSearchDraft(): SearchDraftValue {
  const ctx = useContext(SearchDraftContext);
  if (!ctx) throw new Error('useSearchDraft must be used inside SearchDraftProvider');
  return ctx;
}

/** Recent searches, newest first (at most 3), persisted through the settings (`vr.recents`). */
export function useRecents(): { recents: RecentRoute[]; addRecent(route: RecentRoute): void } {
  const { recents: stored, setRecents } = useSettings();
  const recents = useMemo(() => parseRecents(stored), [stored]);
  const addRecent = useCallback(
    (route: RecentRoute) => {
      const next = withRecent(recents, route);
      if (next !== recents) setRecents(serializeRecents(next));
    },
    [recents, setRecents],
  );
  return { recents, addRecent };
}
