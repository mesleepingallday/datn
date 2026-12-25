import type { IncidentSummaryDto, LiveSnapshotDto } from '@vr/core';
import { useEffect, useRef, useState } from 'react';
import { STALE_MS, type LiveState } from '../lib/map/live-state';
import { travelPhase, type TravelPhase } from '../lib/map/time-slider';
import { useLiveStatus } from '../state/live';
import { useIncidents, useLive, useLiveAt } from '../state/queries';
import { useFreshOnReturn } from './useFreshOnReturn';
import { useLiveState } from './useLiveState';

/** How often the trains and incidents are asked for. */
const POLL_MS = 10_000;
/** A chosen moment is asked for when the slider has stood still for this long. */
const SETTLE_MS = 250;

/** `at` once it has not changed for a while; null until then. */
function useSettled(at: Date | null): Date | null {
  const [settled, setSettled] = useState<Date | null>(null);
  useEffect(() => {
    if (!at) return setSettled(null);
    const timer = setTimeout(() => setSettled(at), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [at]);
  return settled === at ? at : null;
}

type Shown = {
  snapshot: LiveSnapshotDto | undefined;
  /** The local time it came. */
  receivedMs: number;
  incidents: readonly IncidentSummaryDto[] | undefined;
};

export type MapLive = Shown & {
  /** How well the trains shown are known. */
  state: LiveState;
  /** The answer is good enough to move the trains by. */
  moving: boolean;
  /** Now, but the answer is from before the tab, or now itself, was left. */
  waiting: boolean;
  /** How far the answer for the chosen moment is. Until it is there the former trains stay. */
  phase: TravelPhase;
  /** The server's clock has left the chosen moment behind. */
  outOfRange: boolean;
  refetch(): void;
};

/**
 * What the map shows: the trains of now, asked for again and again while it is showing, or those of
 * the moment `at`, asked for once and again when something is announced.
 */
export function useMapLive(at: Date | null, showing: boolean): MapLive {
  const { epoch } = useLiveStatus();
  const showingNow = showing && at === null;
  const poll = showingNow ? POLL_MS : false;
  const live = useLive({ refetchInterval: poll });
  const active = useIncidents(true, { refetchInterval: poll });
  // Back after a while, the trains stand still until the new answer comes.
  const { waiting, shownSince } = useFreshOnReturn(live, showingNow, POLL_MS);
  useFreshOnReturn(active, showingNow, POLL_MS);
  const liveState = useLiveState(live, showingNow, shownSince);
  // Asked for apart from the trains: the list that came with them serves until its own answer, or when that is old.
  const oldList = live.data !== undefined && live.dataUpdatedAt - active.dataUpdatedAt > STALE_MS;
  const incidentsNow = active.data && !oldList ? active.data : live.data?.incidents;

  const asked = useSettled(at);
  const travel = useLiveAt(asked, epoch);
  const phase = travelPhase({ at, asked, hasData: travel.data !== undefined, isError: travel.isError });

  const shown = useRef<Shown>({ snapshot: undefined, receivedMs: 0, incidents: undefined });
  if (phase === 'now')
    shown.current = { snapshot: live.data, receivedMs: live.dataUpdatedAt, incidents: incidentsNow };
  else if (phase !== 'loading' && travel.data)
    shown.current = { snapshot: travel.data, receivedMs: travel.dataUpdatedAt, incidents: travel.data?.incidents };

  return {
    ...shown.current,
    // Old trains are not stale here: the label says which moment they are of.
    state: phase === 'now' ? liveState : shown.current.snapshot ? 'ready' : phase === 'failed' ? 'failed' : 'loading',
    moving: showingNow && !waiting && liveState !== 'stale',
    waiting,
    phase,
    outOfRange: phase === 'failed' && (travel.error as { code?: string } | null)?.code === 'TIME_OUT_OF_RANGE',
    // A slow answer on its way is waited for.
    refetch: () => void (at === null ? live : travel).refetch({ cancelRefetch: false }),
  };
}
