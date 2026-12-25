import { focusManager, useQueryClient } from '@tanstack/react-query';
import type { ClockDto, NoticeDto } from '@vr/core';
import { fetch as expoFetch } from 'expo/fetch';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { createApi } from '../lib/api';
import { isLiveKey } from '../lib/live-keys';
import { nextBackoffMs, streamLive } from '../lib/live-stream';
import {
  advanceCursor,
  clockSample,
  freshNotices,
  serverNowMs,
  epochStep,
  watchdogExpired,
  type ClockSample,
} from '../lib/live-sync';
import { useFollows } from './follows';
import { failedOn } from '../lib/offline-cache';
import { useSettings } from './settings';

export type LiveConnection = 'connecting' | 'open' | 'reconnecting';
export type NoticeListener = (notice: NoticeDto) => void;
export type EpochListener = (epoch: string, previous: string | null) => void;

type LiveValue = {
  connection: LiveConnection;
  /** Server time now (demo time when the demo clock runs), extrapolated locally; device time until the first reading. */
  serverNow(): Date;
  speed: number;
  epoch: string | null;
  demo: boolean;
  /** Called once per new notice (stream or catch-up, deduped by id), oldest first. Returns unsubscribe. */
  subscribeNotices(fn: NoticeListener): () => void;
  /** Called when the server's epoch changes (demo clock reset). Returns unsubscribe. */
  subscribeEpoch(fn: EpochListener): () => void;
};

const LiveContext = createContext<LiveValue | null>(null);

const WATCHDOG_CHECK_MS = 5000;
const SEEN_CAP = 500;
const streamFetch = (Platform.OS === 'web' ? fetch : (expoFetch as unknown as typeof fetch)) as typeof fetch;

// React Query's React Native pattern: app foreground = window focus. Web keeps its default listener.
if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const sub = AppState.addEventListener('change', (s) => setFocused(s === 'active'));
    return () => sub.remove();
  });
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const t = setTimeout(done, ms);
    function done() {
      clearTimeout(t);
      signal.removeEventListener('abort', done);
      resolve();
    }
    signal.addEventListener('abort', done);
  });

export function LiveProvider({ children }: { children: ReactNode }) {
  const { apiUrl } = useSettings();
  const { ready, getCursor, setCursor } = useFollows();
  const qc = useQueryClient();

  const [connection, setConnection] = useState<LiveConnection>('connecting');
  const [clock, setClock] = useState<{
    speed: number;
    epoch: string | null;
    demo: boolean;
  }>({
    speed: 1,
    epoch: null,
    demo: false,
  });
  const sampleRef = useRef<ClockSample | null>(null);
  const epochRef = useRef<string | null>(null);
  const seenRef = useRef<Set<string>>(new Set());
  const noticeSubs = useRef(new Set<NoticeListener>());
  const epochSubs = useRef(new Set<EpochListener>());
  /** Aborts the current connection (not the loop), e.g. on foreground: reconnect now. */
  const kickRef = useRef<(() => void) | null>(null);

  const serverNow = useCallback(() => {
    const s = sampleRef.current;
    return new Date(s ? serverNowMs(s, Date.now()) : Date.now());
  }, []);

  useEffect(() => {
    if (!ready) return;
    const life = new AbortController();
    const api = createApi(apiUrl);
    let lastEventMs = Date.now();
    let caughtUp = false;

    const invalidate = (withClock: boolean) => {
      void qc.invalidateQueries({
        predicate: ({ queryKey: key }) => isLiveKey(apiUrl, key) || (withClock && key[0] === apiUrl && key[1] === 'clock'),
      });
    };

    const emit = (list: readonly NoticeDto[]) => {
      const fresh = freshNotices(seenRef.current, list);
      for (const n of fresh) {
        seenRef.current.add(n.id);
        const c = getCursor();
        if (c) setCursor(advanceCursor(c, n.at));
        for (const fn of noticeSubs.current) fn(n);
      }
      if (seenRef.current.size > SEEN_CAP) seenRef.current = new Set([...seenRef.current].slice(-SEEN_CAP / 2));
      return fresh.length;
    };

    /**
     * A server reading (clock event or heartbeat): sync clock, epoch and cursor. `advance` moves the cursor to
     * `now`; it is false for a connection's first reading, so the catch-up still asks from the old cursor.
     */
    const onReading = (
      now: string,
      speed: number | undefined,
      epoch: string | undefined,
      advance: boolean,
      demo?: boolean,
    ) => {
      const sample = clockSample(now, speed ?? sampleRef.current?.speed ?? 1, Date.now());
      if (sample) sampleRef.current = sample;
      setClock((c) => {
        const next = {
          speed: sample?.speed ?? c.speed,
          epoch: epoch ?? c.epoch,
          demo: demo ?? c.demo,
        };
        return next.speed === c.speed && next.epoch === c.epoch && next.demo === c.demo ? c : next;
      });
      const prev = epochRef.current;
      const step = epochStep(epoch, prev, getCursor(), now);
      if (!step || epoch === undefined) return;
      const { cursor } = step;
      epochRef.current = epoch;
      if (step.changed) {
        seenRef.current = new Set();
        setCursor(cursor);
        invalidate(true);
        for (const fn of epochSubs.current) fn(epoch, prev);
      } else setCursor(advance ? advanceCursor(cursor, now) : cursor);
    };

    const catchUp = async () => {
      const c = getCursor();
      if (!c) return;
      try {
        const list = await api.notices(c.since);
        if (!life.signal.aborted) emit(list); // unmounted or apiUrl changed meanwhile: drop it
      } catch {
        // the next reconnect or foreground tries again
      }
    };

    const watchdog = setInterval(() => {
      if (watchdogExpired(lastEventMs, Date.now())) kickRef.current?.();
    }, WATCHDOG_CHECK_MS);

    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') kickRef.current?.();
    });

    void (async () => {
      let attempt = 0;
      let first = true;
      while (!life.signal.aborted) {
        const conn = new AbortController();
        const pause = new AbortController();
        const abortConn = () => conn.abort();
        life.signal.addEventListener('abort', abortConn);
        // A kick drops the connection, or cuts the backoff wait short.
        kickRef.current = () => {
          conn.abort();
          pause.abort();
        };
        lastEventMs = Date.now();
        caughtUp = false;
        setConnection(first ? 'connecting' : 'reconnecting');
        try {
          for await (const ev of streamLive(apiUrl, {
            fetchImpl: streamFetch,
            signal: conn.signal,
          })) {
            // Every await (the stream, the catch-up) can resume after unmount or an apiUrl change.
            if (life.signal.aborted) break;
            lastEventMs = Date.now();
            attempt = 0;
            if (ev.type === 'clock') {
              const c: ClockDto = ev.clock;
              qc.setQueryData([apiUrl, 'clock'], c);
              onReading(c.now, c.speed, c.epoch, caughtUp, c.demo);
              invalidate(false);
              if (!caughtUp) {
                caughtUp = true;
                setConnection('open');
                // The server answers again: also refresh the timetable screens that failed meanwhile.
                void qc.invalidateQueries({ predicate: (q) => failedOn(apiUrl, q) });
                await catchUp();
                if (life.signal.aborted) break;
                const cur = getCursor();
                if (cur) setCursor(advanceCursor(cur, c.now));
              }
            } else if (ev.type === 'heartbeat') {
              onReading(ev.now, ev.speed, ev.epoch, caughtUp);
            } else if (emit([ev.notice]) > 0) invalidate(false);
          }
        } catch {
          // ApiError: fall through to back off
        } finally {
          life.signal.removeEventListener('abort', abortConn);
        }
        if (life.signal.aborted) break;
        first = false;
        // Nothing else asks while a screen stays open: the answer, or its failure, tells how old the screen is.
        if (caughtUp) invalidate(false);
        setConnection('reconnecting');
        // A kick (foreground / watchdog) after a healthy stream reconnects at once.
        const wait = conn.signal.aborted && attempt === 0 ? 0 : nextBackoffMs(attempt);
        attempt++;
        const stop = () => pause.abort();
        life.signal.addEventListener('abort', stop);
        // A kick during the connection already aborted `pause`; only a kick during the wait should cut it.
        if (wait > 0 && !pause.signal.aborted) await sleep(wait, pause.signal);
        life.signal.removeEventListener('abort', stop);
      }
    })();

    return () => {
      life.abort();
      clearInterval(watchdog);
      appState.remove();
      kickRef.current = null;
    };
  }, [ready, apiUrl, qc, getCursor, setCursor]);

  const subscribeNotices = useCallback((fn: NoticeListener) => {
    noticeSubs.current.add(fn);
    return () => {
      noticeSubs.current.delete(fn);
    };
  }, []);
  const subscribeEpoch = useCallback((fn: EpochListener) => {
    epochSubs.current.add(fn);
    return () => {
      epochSubs.current.delete(fn);
    };
  }, []);

  const value = useMemo<LiveValue>(
    () => ({
      connection,
      serverNow,
      ...clock,
      subscribeNotices,
      subscribeEpoch,
    }),
    [connection, serverNow, clock, subscribeNotices, subscribeEpoch],
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLiveStatus(): LiveValue {
  const v = useContext(LiveContext);
  if (!v) throw new Error('useLiveStatus must be used inside LiveProvider');
  return v;
}
