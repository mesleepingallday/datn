import AsyncStorage from "@react-native-async-storage/async-storage";
import { vnToday } from "@vr/core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  addFollow,
  findFollow,
  parseFollowsStore,
  pruneFollows,
  removeFollow,
  serializeFollowsStore,
  type Follow,
  type FollowsStore,
} from "../lib/follows";
import type { NoticeCursor } from "../lib/live-sync";

const KEY = "vr.follows";
const READ_TIMEOUT_MS = 1500;

type FollowsValue = {
  follows: Follow[];
  /** True once the stored follows and cursor have been read (or the read gave up). */
  ready: boolean;
  follow(f: Omit<Follow, "addedAt">): void;
  unfollow(trainCode: string, serviceDate: string): void;
  isFollowing(trainCode: string, serviceDate: string): boolean;
  /** The notice cursor, owned by LiveProvider; kept in a ref (no re-render) and persisted with the follows. */
  getCursor(): NoticeCursor | null;
  setCursor(c: NoticeCursor | null): void;
};

const FollowsContext = createContext<FollowsValue | null>(null);

async function readStore(): Promise<FollowsStore> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS);
  });
  try {
    const raw = await Promise.race([AsyncStorage.getItem(KEY), timeout]);
    return parseFollowsStore(raw ?? null);
  } catch {
    return { follows: [], cursor: null };
  } finally {
    clearTimeout(timer);
  }
}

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
    void readStore().then((store) => {
      if (cancelled) return;
      const kept = pruneFollows(store.follows, vnToday());
      followsRef.current = kept;
      // A cursor set by LiveProvider before the read finished is newer than the stored one.
      const early = cursorRef.current !== null;
      cursorRef.current ??= store.cursor;
      loadedRef.current = true;
      setFollows(kept);
      setReady(true);
      if (early || kept.length !== store.follows.length) persist();
    });
    return () => {
      cancelled = true;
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
    (f: Omit<Follow, "addedAt">) =>
      update(
        addFollow(followsRef.current, {
          ...f,
          addedAt: new Date().toISOString(),
        }),
      ),
    [update],
  );
  const unfollow = useCallback(
    (trainCode: string, serviceDate: string) =>
      update(removeFollow(followsRef.current, trainCode, serviceDate)),
    [update],
  );
  const isFollowing = useCallback(
    (trainCode: string, serviceDate: string) =>
      findFollow(follows, trainCode, serviceDate) !== undefined,
    [follows],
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
      getCursor,
      setCursor,
    }),
    [follows, ready, follow, unfollow, isFollowing, getCursor, setCursor],
  );
  return (
    <FollowsContext.Provider value={value}>{children}</FollowsContext.Provider>
  );
}

export function useFollows(): FollowsValue {
  const v = useContext(FollowsContext);
  if (!v) throw new Error("useFollows must be used inside FollowsProvider");
  return v;
}
