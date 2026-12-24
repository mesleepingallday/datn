import AsyncStorage from '@react-native-async-storage/async-storage';
import { vnToday } from '@vr/core';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  addFollow,
  findFollow,
  markReminded as withReminded,
  mergeLateStore,
  parseFollowsStore,
  pruneFollows,
  removeFollow,
  serializeFollowsStore,
  type Follow,
} from '../lib/follows';
import type { NoticeCursor } from '../lib/live-sync';

const KEY = 'vr.follows';
const READ_TIMEOUT_MS = 1500;

type FollowsValue = {
  follows: Follow[];
  /** True once the stored follows and cursor have been read, or after READ_TIMEOUT_MS (a late read still merges in). */
  ready: boolean;
  follow(f: Omit<Follow, 'addedAt'>): void;
  unfollow(trainCode: string, serviceDate: string): void;
  isFollowing(trainCode: string, serviceDate: string): boolean;
  /** Notes that a run's boarding reminder was given in `epoch`, so it is not given again. */
  markReminded(trainCode: string, serviceDate: string, epoch: string): void;
  /** The notice cursor, owned by LiveProvider; kept in a ref (no re-render) and persisted with the follows. */
  getCursor(): NoticeCursor | null;
  setCursor(c: NoticeCursor | null): void;
};

const FollowsContext = createContext<FollowsValue | null>(null);

export function FollowsProvider({ children }: { children: ReactNode }) {
  const [follows, setFollows] = useState<Follow[]>([]);
  const [ready, setReady] = useState(false);
  const followsRef = useRef<Follow[]>([]);
  const cursorRef = useRef<NoticeCursor | null>(null);
  const loadedRef = useRef(false);

  // Writing before the read is done would overwrite the stored follows with none.
  const persist = useCallback(() => {
    if (!loadedRef.current) return;
    const raw = serializeFollowsStore({
      follows: followsRef.current,
      cursor: cursorRef.current,
    });
    AsyncStorage.setItem(KEY, raw).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    // A hung read must not hold the app: start empty after READ_TIMEOUT_MS, but keep persisting off until the
    // real read lands (then merge into it), so a slow read never overwrites the stored follows with none.
    const timer = setTimeout(() => setReady(true), READ_TIMEOUT_MS);
    AsyncStorage.getItem(KEY).then(
      (raw) => {
        if (cancelled) return;
        clearTimeout(timer);
        const stored = parseFollowsStore(raw);
        const merged = mergeLateStore(stored, { follows: followsRef.current, cursor: cursorRef.current });
        const kept = pruneFollows(merged.follows, vnToday());
        followsRef.current = kept;
        cursorRef.current = merged.cursor;
        loadedRef.current = true;
        setFollows(kept);
        setReady(true);
        if (raw !== serializeFollowsStore({ follows: kept, cursor: merged.cursor })) persist();
      },
      () => {
        // Unreadable storage: run without persisting rather than risk overwriting it.
        if (cancelled) return;
        clearTimeout(timer);
        setReady(true);
      },
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [persist]);

  const update = useCallback(
    (next: Follow[]) => {
      followsRef.current = next;
      setFollows(next);
      persist();
    },
    [persist],
  );

  const follow = useCallback(
    (f: Omit<Follow, 'addedAt'>) =>
      update(
        addFollow(followsRef.current, {
          ...f,
          addedAt: new Date().toISOString(),
        }),
      ),
    [update],
  );
  const unfollow = useCallback(
    (trainCode: string, serviceDate: string) => update(removeFollow(followsRef.current, trainCode, serviceDate)),
    [update],
  );
  const isFollowing = useCallback(
    (trainCode: string, serviceDate: string) => findFollow(follows, trainCode, serviceDate) !== undefined,
    [follows],
  );
  const markReminded = useCallback(
    (trainCode: string, serviceDate: string, epoch: string) =>
      update(withReminded(followsRef.current, trainCode, serviceDate, epoch)),
    [update],
  );
  const getCursor = useCallback(() => cursorRef.current, []);
  const setCursor = useCallback(
    (c: NoticeCursor | null) => {
      if (c === cursorRef.current) return;
      cursorRef.current = c;
      persist();
    },
    [persist],
  );

  const value = useMemo<FollowsValue>(
    () => ({
      follows,
      ready,
      follow,
      unfollow,
      isFollowing,
      markReminded,
      getCursor,
      setCursor,
    }),
    [follows, ready, follow, unfollow, isFollowing, markReminded, getCursor, setCursor],
  );
  return <FollowsContext.Provider value={value}>{children}</FollowsContext.Provider>;
}

export function useFollows(): FollowsValue {
  const v = useContext(FollowsContext);
  if (!v) throw new Error('useFollows must be used inside FollowsProvider');
  return v;
}
